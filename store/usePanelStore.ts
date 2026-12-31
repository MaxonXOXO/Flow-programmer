'use client'

import { create } from 'zustand'
import type { DockviewApi, SerializedDockview } from 'dockview-react'

export type PanelId = 'sidebar' | 'properties' | 'modifiers'
export type DockablePanelId = PanelId | 'code' | 'simulation' | 'reverse'

export const STORAGE_KEY = 'flow-ide-dockview-layout-v1'
export const LAYOUT_SCHEMA_VERSION = 2

export interface PersistedDockviewLayout {
  version: number
  layout: SerializedDockview
  panelWidths: Record<PanelId, number>
}

const VALID_PANEL_COMPONENTS = new Set(['workspace', 'sidebar', 'properties', 'modifiers', 'code', 'simulation', 'reverse'])

export interface PanelMeta {
  id: PanelId
  title: string
  isVisible: boolean
}

const DEFAULT_PANELS: Record<PanelId, PanelMeta> = {
  sidebar: {
    id: 'sidebar',
    title: 'Explorer',
    isVisible: true,
  },
  properties: {
    id: 'properties',
    title: 'Properties',
    isVisible: true,
  },
  modifiers: {
    id: 'modifiers',
    title: 'Modifiers',
    isVisible: false,
  },
}

export const DEFAULT_PANEL_WIDTHS: Record<PanelId, number> = {
  sidebar: 240,
  properties: 280,
  modifiers: 280,
}

const PANEL_DEFAULTS: Record<PanelId, { direction: 'left' | 'right'; minimumWidth: number }> = {
  sidebar: { direction: 'left', minimumWidth: 180 },
  properties: { direction: 'right', minimumWidth: 220 },
  modifiers: { direction: 'right', minimumWidth: 240 },
}

const MIN_SIDE_WIDTH = 180
const MAX_SIDE_WIDTH = 500

export function clampSidePanelWidth(width: number): number {
  return Math.max(MIN_SIDE_WIDTH, Math.min(MAX_SIDE_WIDTH, Math.round(width)))
}

export function serializeDockviewLayout(
  api: DockviewApi,
  panelWidths: Record<PanelId, number>
): PersistedDockviewLayout {
  return {
    version: LAYOUT_SCHEMA_VERSION,
    layout: api.toJSON(),
    panelWidths: {
      sidebar: clampSidePanelWidth(panelWidths.sidebar),
      properties: clampSidePanelWidth(panelWidths.properties),
      modifiers: clampSidePanelWidth(panelWidths.modifiers ?? DEFAULT_PANEL_WIDTHS.modifiers),
    },
  }
}

export function parsePersistedDockviewLayout(
  raw: string | null
): PersistedDockviewLayout | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.version !== LAYOUT_SCHEMA_VERSION ||
      !parsed.layout ||
      typeof parsed.layout !== 'object' ||
      !parsed.layout.grid ||
      !parsed.layout.panels ||
      typeof parsed.layout.panels !== 'object'
    ) {
      return null
    }
    const panels = parsed.layout.panels as Record<string, { contentComponent?: string }>
    if (!panels.workspace) return null
    for (const panelDef of Object.values(panels)) {
      if (!panelDef?.contentComponent || !VALID_PANEL_COMPONENTS.has(panelDef.contentComponent)) {
        return null
      }
    }
    const rawWidths =
      parsed.panelWidths && typeof parsed.panelWidths === 'object' ? parsed.panelWidths : {}
    return {
      version: LAYOUT_SCHEMA_VERSION,
      layout: parsed.layout as SerializedDockview,
      panelWidths: {
        sidebar:
          typeof rawWidths.sidebar === 'number'
            ? clampSidePanelWidth(rawWidths.sidebar)
            : DEFAULT_PANEL_WIDTHS.sidebar,
        properties:
          typeof rawWidths.properties === 'number'
            ? clampSidePanelWidth(rawWidths.properties)
            : DEFAULT_PANEL_WIDTHS.properties,
        modifiers:
          typeof rawWidths.modifiers === 'number'
            ? clampSidePanelWidth(rawWidths.modifiers)
            : DEFAULT_PANEL_WIDTHS.modifiers,
      },
    }
  } catch {
    return null
  }
}

/**
 * Keeps docked side panels (`sidebar`, `properties`) pinned to their saved widths
 * so only the central `workspace` absorbs or yields space during structural edits.
 */
export function restoreSidePanelWidths(api: DockviewApi, widths: Record<PanelId, number>) {
  const wsGroupId = api.getPanel('workspace')?.group?.id
  for (const id of ['sidebar', 'properties', 'modifiers'] as PanelId[]) {
    const panel = api.getPanel(id)
    if (!panel || !panel.group) continue
    if (panel.group.api.location.type !== 'grid') continue
    if (wsGroupId && panel.group.id === wsGroupId) continue
    panel.group.api.setSize({ width: widths[id] })
  }
}

export function applyDefaultLayout(api: DockviewApi, sidebarTitle: string = 'Explorer') {
  api.clear()

  const workspacePanel = api.addPanel({
    id: 'workspace',
    component: 'workspace',
    title: 'Workspace',
  })
  workspacePanel.group.header.hidden = true

  api.addPanel({
    id: 'sidebar',
    component: 'sidebar',
    title: sidebarTitle,
    position: { referencePanel: 'workspace', direction: 'left' },
    initialWidth: DEFAULT_PANEL_WIDTHS.sidebar,
    minimumWidth: PANEL_DEFAULTS.sidebar.minimumWidth,
  })

  api.addPanel({
    id: 'properties',
    component: 'properties',
    title: 'Properties',
    position: { referencePanel: 'workspace', direction: 'right' },
    initialWidth: DEFAULT_PANEL_WIDTHS.properties,
    minimumWidth: PANEL_DEFAULTS.properties.minimumWidth,
  })

  restoreSidePanelWidths(api, DEFAULT_PANEL_WIDTHS)

  // Keep center workspace focused
  workspacePanel.api.setActive()
}

interface PanelStore {
  api: DockviewApi | null
  panels: Record<PanelId, PanelMeta>
  panelWidths: Record<PanelId, number>
  setApi: (api: DockviewApi | null) => void
  setPanelWidth: (id: PanelId, width: number) => void
  syncPanelVisibility: (id: PanelId, isVisible: boolean) => void
  togglePanel: (id: PanelId) => void
  showPanel: (id: PanelId) => void
  hidePanel: (id: PanelId) => void
  floatPanel: (id: DockablePanelId, apiOverride?: DockviewApi) => void
  dockPanel: (id: DockablePanelId, apiOverride?: DockviewApi) => void
  popoutPanel: (id: DockablePanelId, apiOverride?: DockviewApi) => void
  openCodePanel: () => void
  openSimulationPanel: () => void
  openDockedSidebarPanel: (id: 'code' | 'simulation' | 'reverse') => void
  resetLayout: () => void
}

export const usePanelStore = create<PanelStore>((set, get) => ({
  api: null,
  panels: {
    sidebar: { ...DEFAULT_PANELS.sidebar },
    properties: { ...DEFAULT_PANELS.properties },
    modifiers: { ...DEFAULT_PANELS.modifiers },
  },
  panelWidths: { ...DEFAULT_PANEL_WIDTHS },

  setApi: (api) => set({ api }),

  setPanelWidth: (id, width) => {
    const clamped = clampSidePanelWidth(width)
    set((s) => {
      if (s.panelWidths[id] === clamped) return s
      return {
        panelWidths: {
          ...s.panelWidths,
          [id]: clamped,
        },
      }
    })
  },

  syncPanelVisibility: (id, isVisible) =>
    set((s) => {
      if (s.panels[id].isVisible === isVisible) return s
      return {
        panels: {
          ...s.panels,
          [id]: { ...s.panels[id], isVisible },
        },
      }
    }),

  togglePanel: (id) => {
    const { api, panels } = get()
    // Trust live Dockview panel existence whenever the API is mounted
    const isVisible = api ? Boolean(api.getPanel(id)) : panels[id].isVisible
    if (isVisible) {
      get().hidePanel(id)
    } else {
      get().showPanel(id)
    }
  },

  showPanel: (id) => {
    const { api, panels, panelWidths } = get()
    if (api) {
      const existing = api.getPanel(id)
      if (existing) {
        existing.api.setActive()
      } else {
        const cfg = PANEL_DEFAULTS[id]
        const hasWorkspace = Boolean(api.getPanel('workspace'))
        const existingPropsGroup = id === 'modifiers' ? api.getPanel('properties')?.group : undefined
        const added = api.addPanel({
          id,
          component: id,
          title: panels[id].title,
          ...(existingPropsGroup
            ? { position: { referenceGroup: existingPropsGroup, direction: 'within' } }
            : hasWorkspace
              ? { position: { referencePanel: 'workspace', direction: cfg.direction } }
              : {}),
          initialWidth: panelWidths[id],
          minimumWidth: cfg.minimumWidth,
        })
        added.api.setActive()
        if (!existingPropsGroup) {
          restoreSidePanelWidths(api, panelWidths)
        }
      }
    }
    set((s) => ({
      panels: {
        ...s.panels,
        [id]: { ...s.panels[id], isVisible: true },
      },
    }))
  },

  hidePanel: (id) => {
    const { api, panelWidths } = get()
    if (api) {
      const existing = api.getPanel(id)
      if (existing) {
        existing.api.close()
        restoreSidePanelWidths(api, panelWidths)
      }
    }
    set((s) => ({
      panels: {
        ...s.panels,
        [id]: { ...s.panels[id], isVisible: false },
      },
    }))
  },

  floatPanel: (id, apiOverride) => {
    const activeApi = apiOverride ?? get().api
    const { panelWidths } = get()
    if (!activeApi) return
    const panel = activeApi.getPanel(id)
    if (!panel) return
    if (panel.group?.api.location.type === 'floating') return

    if (id === 'code') {
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
      const vh = typeof window !== 'undefined' ? window.innerHeight : 800
      const width = Math.min(1100, Math.round(vw * 0.82))
      const height = Math.min(720, Math.round(vh * 0.82))
      activeApi.addFloatingGroup(panel, {
        width,
        height,
        x: Math.max(24, Math.round((vw - width) / 2)),
        y: Math.max(40, Math.round((vh - height) / 2)),
      })
    } else if (id === 'simulation') {
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
      const vh = typeof window !== 'undefined' ? window.innerHeight : 800
      const width = Math.min(760, Math.round(vw * 0.55))
      const height = Math.min(680, Math.round(vh * 0.8))
      activeApi.addFloatingGroup(panel, {
        width,
        height,
        x: Math.max(24, Math.round(vw - width - 48)),
        y: Math.max(48, Math.round((vh - height) / 2)),
      })
    } else if (id === 'reverse') {
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
      const vh = typeof window !== 'undefined' ? window.innerHeight : 800
      const width = Math.min(540, Math.round(vw * 0.44))
      const height = Math.min(680, Math.round(vh * 0.8))
      activeApi.addFloatingGroup(panel, {
        width,
        height,
        x: Math.max(24, Math.round((vw - width) / 2)),
        y: Math.max(48, Math.round((vh - height) / 2)),
      })
    } else {
      const width = Math.max(panelWidths[id], 240)
      const x =
        id === 'sidebar'
          ? 64
          : typeof window !== 'undefined'
            ? Math.max(80, window.innerWidth - width - 48)
            : 720
      activeApi.addFloatingGroup(panel, {
        width,
        height: 520,
        x,
        y: 64,
      })
    }
    restoreSidePanelWidths(activeApi, panelWidths)
  },

  dockPanel: (id, apiOverride) => {
    const activeApi = apiOverride ?? get().api
    const { panels, panelWidths } = get()
    if (!activeApi) return
    const panel = activeApi.getPanel(id)
    if (!panel) return
    if (panel.group?.api.location.type !== 'floating') return
    const wsGroup = activeApi.getPanel('workspace')?.group
    if (id === 'code' || id === 'simulation' || id === 'reverse') {
      const sidebarGroup = activeApi.getPanel('sidebar')?.group
      if (sidebarGroup) {
        panel.api.moveTo({ group: sidebarGroup, position: 'center' })
      } else if (wsGroup) {
        panel.api.moveTo({ group: wsGroup, position: 'left' })
      }
      restoreSidePanelWidths(activeApi, panelWidths)
      return
    }
    const cfg = PANEL_DEFAULTS[id]
    if (wsGroup) {
      // V-10: Move existing panel back into the grid to preserve React component state
      panel.api.moveTo({ group: wsGroup, position: cfg.direction })
    } else {
      const title = panels[id].title
      panel.api.close()
      activeApi.addPanel({
        id,
        component: id,
        title,
        initialWidth: panelWidths[id],
        minimumWidth: cfg.minimumWidth,
      })
    }
    restoreSidePanelWidths(activeApi, panelWidths)
  },

  popoutPanel: (id, apiOverride) => {
    const activeApi = apiOverride ?? get().api
    if (!activeApi) return
    const panel = activeApi.getPanel(id)
    if (!panel) return
    if (panel.group?.api.location.type === 'popout') return
    void activeApi.addPopoutGroup(panel, {
      popoutUrl: '/popout.html',
      position: {
        width: id === 'code' ? 1080 : id === 'simulation' ? 680 : 420,
        height: id === 'simulation' ? 680 : 700,
        left: 100,
        top: 80,
      },
    })
  },

  openCodePanel: () => {
    const { api } = get()
    if (!api) return
    const existing = api.getPanel('code')
    if (existing) {
      existing.api.setActive()
      return
    }
    const panel = api.addPanel({
      id: 'code',
      component: 'code',
      title: 'Code & Build',
      minimumWidth: 420,
    })
    get().floatPanel('code', api)
    panel.api.setActive()
  },

  openSimulationPanel: () => {
    const { api } = get()
    if (!api) return
    const existing = api.getPanel('simulation')
    if (existing) {
      existing.api.setActive()
      return
    }
    const panel = api.addPanel({
      id: 'simulation',
      component: 'simulation',
      title: 'Simulation Panel',
      minimumWidth: 340,
    })
    get().floatPanel('simulation', api)
    panel.api.setActive()
  },

  openDockedSidebarPanel: (id) => {
    const { api, panelWidths } = get()
    if (!api) return
    const meta: Record<'code' | 'simulation' | 'reverse', { title: string; width: number; minWidth: number }> = {
      code: { title: 'Code & Build', width: 460, minWidth: 320 },
      simulation: { title: 'Simulation', width: 380, minWidth: 280 },
      reverse: { title: 'Code → Flow', width: 400, minWidth: 300 },
    }
    const cfg = meta[id]
    // Ensure the left sidebar panel exists so we attach cleanly in the left group (Option A)
    let sidebarPanel = api.getPanel('sidebar')
    if (!sidebarPanel) {
      get().showPanel('sidebar')
      sidebarPanel = api.getPanel('sidebar')
    }
    const sidebarGroup = sidebarPanel?.group
    const existing = api.getPanel(id)
    if (existing) {
      // Move into left group if it was floating previously
      if (sidebarGroup && existing.group?.id !== sidebarGroup.id) {
        existing.api.moveTo({ group: sidebarGroup, position: 'center' })
      }
      existing.api.setActive()
    } else {
      const hasWorkspace = Boolean(api.getPanel('workspace'))
      const added = api.addPanel({
        id,
        component: id,
        title: cfg.title,
        ...(sidebarGroup
          ? { position: { referenceGroup: sidebarGroup, direction: 'within' } }
          : hasWorkspace
            ? { position: { referencePanel: 'workspace', direction: 'left' } }
            : {}),
        initialWidth: cfg.width,
        minimumWidth: cfg.minWidth,
      })
      added.api.setActive()
    }
    const targetGroup = api.getPanel(id)?.group
    if (targetGroup && targetGroup.api.location.type === 'grid') {
      const desired = Math.max(cfg.width, panelWidths.sidebar)
      targetGroup.api.setSize({ width: desired })
    }
  },

  resetLayout: () => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(STORAGE_KEY)
      } catch {
        // Ignore storage errors
      }
    }
    const { api, panels } = get()
    set({
      panelWidths: { ...DEFAULT_PANEL_WIDTHS },
      panels: {
        sidebar: { ...DEFAULT_PANELS.sidebar, title: panels.sidebar.title, isVisible: true },
        properties: { ...DEFAULT_PANELS.properties, isVisible: true },
        modifiers: { ...DEFAULT_PANELS.modifiers, isVisible: false },
      },
    })
    if (api) {
      applyDefaultLayout(api, panels.sidebar.title)
    }
  },
}))
