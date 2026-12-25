'use client'

import { create } from 'zustand'
import type { DockviewApi } from 'dockview-react'

export type PanelId = 'sidebar' | 'properties'

export const STORAGE_KEY = 'flow-ide-dockview-layout-v1'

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
}

export const DEFAULT_PANEL_WIDTHS: Record<PanelId, number> = {
  sidebar: 240,
  properties: 280,
}

const PANEL_DEFAULTS: Record<PanelId, { direction: 'left' | 'right'; minimumWidth: number }> = {
  sidebar: { direction: 'left', minimumWidth: 180 },
  properties: { direction: 'right', minimumWidth: 220 },
}

const MIN_SIDE_WIDTH = 180
const MAX_SIDE_WIDTH = 500

export function clampSidePanelWidth(width: number): number {
  return Math.max(MIN_SIDE_WIDTH, Math.min(MAX_SIDE_WIDTH, Math.round(width)))
}

/**
 * Keeps docked side panels (`sidebar`, `properties`) pinned to their saved widths
 * so only the central `workspace` absorbs or yields space during structural edits.
 */
export function restoreSidePanelWidths(api: DockviewApi, widths: Record<PanelId, number>) {
  const wsGroupId = api.getPanel('workspace')?.group?.id
  for (const id of ['sidebar', 'properties'] as PanelId[]) {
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
  floatPanel: (id: PanelId) => void
  dockPanel: (id: PanelId) => void
  resetLayout: () => void
}

export const usePanelStore = create<PanelStore>((set, get) => ({
  api: null,
  panels: {
    sidebar: { ...DEFAULT_PANELS.sidebar },
    properties: { ...DEFAULT_PANELS.properties },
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
    const isVisible = get().panels[id].isVisible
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
        api.addPanel({
          id,
          component: id,
          title: panels[id].title,
          ...(hasWorkspace ? { position: { referencePanel: 'workspace', direction: cfg.direction } } : {}),
          initialWidth: panelWidths[id],
          minimumWidth: cfg.minimumWidth,
        })
        restoreSidePanelWidths(api, panelWidths)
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

  floatPanel: (id) => {
    const { api, panelWidths } = get()
    if (!api) return
    const panel = api.getPanel(id)
    if (!panel) return
    if (panel.group?.api.location.type === 'floating') return
    const width = Math.max(panelWidths[id], 240)
    const x =
      id === 'sidebar'
        ? 64
        : typeof window !== 'undefined'
          ? Math.max(80, window.innerWidth - width - 48)
          : 720
    api.addFloatingGroup(panel, {
      width,
      height: 520,
      x,
      y: 64,
    })
    restoreSidePanelWidths(api, panelWidths)
  },

  dockPanel: (id) => {
    const { api, panels, panelWidths } = get()
    if (!api) return
    const panel = api.getPanel(id)
    if (!panel) return
    if (panel.group?.api.location.type !== 'floating') return
    const cfg = PANEL_DEFAULTS[id]
    const title = panels[id].title
    panel.api.close()
    const hasWorkspace = Boolean(api.getPanel('workspace'))
    api.addPanel({
      id,
      component: id,
      title,
      ...(hasWorkspace ? { position: { referencePanel: 'workspace', direction: cfg.direction } } : {}),
      initialWidth: panelWidths[id],
      minimumWidth: cfg.minimumWidth,
    })
    restoreSidePanelWidths(api, panelWidths)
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
      },
    })
    if (api) {
      applyDefaultLayout(api, panels.sidebar.title)
    }
  },
}))
