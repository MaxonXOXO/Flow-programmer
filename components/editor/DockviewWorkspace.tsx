'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  DockviewReact,
  type DockviewApi,
  type DockviewReadyEvent,
  type IDockviewHeaderActionsProps,
  type IDockviewPanelProps,
} from 'dockview-react'
import 'dockview/dist/styles/dockview.css'
import { ExternalLink, PictureInPicture2, PanelLeft } from 'lucide-react'

import FlowCanvas from '@/components/editor/FlowCanvas'
import SchemaCanvas from '@/components/schema/SchemaCanvas'
import CodePanel, { InlineCodeEditor } from '@/components/editor/CodePanel'
import SimulationPanel from '@/components/editor/SimulationPanel'
import ReverseParsePanel from '@/components/editor/ReverseParsePanel'
import ModifiersPanel from '@/components/editor/ModifiersPanel'
import WorkspaceTabBar from '@/components/editor/WorkspaceTabBar'
import Sidebar from '@/components/editor/Sidebar'
import PropertiesPanel from '@/components/editor/PropertiesPanel'
import { useFlowStore } from '@/store/userFlowStore'
import {
  applyDefaultLayout,
  DEFAULT_PANEL_WIDTHS,
  parsePersistedDockviewLayout,
  restoreSidePanelWidths,
  serializeDockviewLayout,
  STORAGE_KEY,
  usePanelStore,
  type DockablePanelId,
  type PanelId,
} from '@/store/usePanelStore'

/**
 * Single centralized bridge keeping `usePanelStore` and `useFlowStore`
 * panel visibility flags aligned with Dockview's authoritative panel tree.
 */
function syncPanelVisibilityToStores(id: PanelId, isVisible: boolean) {
  usePanelStore.getState().syncPanelVisibility(id, isVisible)
  const flowState = useFlowStore.getState()
  if (id === 'sidebar' && flowState.showSidebar !== isVisible) {
    useFlowStore.setState({ showSidebar: isVisible })
  } else if (id === 'properties' && flowState.showProperties !== isVisible) {
    useFlowStore.setState({ showProperties: isVisible })
  }
}

function getSidebarTitle(activeSidebarPanel: string): string {
  switch (activeSidebarPanel) {
    case 'components':
      return 'Components'
    case 'code':
      return 'Code & Build'
    case 'simulation':
      return 'Simulation'
    case 'reverse':
      return 'Code → Flow'
    case 'blocks':
      return 'Blocks'
    default:
      return 'Explorer'
  }
}

function updateWorkspaceHeaderVisibility(api: DockviewApi) {
  const wsPanel = api.getPanel('workspace')
  if (!wsPanel) return
  const group = wsPanel.group
  if (!group) return
  group.header.hidden = group.panels.length === 1 && group.panels[0]?.id === 'workspace'
}

function WorkspacePanelContent(_props: IDockviewPanelProps) {
  const documents = useFlowStore((s) => s.documents)
  const activeDocumentId = useFlowStore((s) => s.activeDocumentId)
  const activeDocument = documents.find((d) => d.id === activeDocumentId) || documents[0]

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden', position: 'relative' }}>
      <WorkspaceTabBar />
      <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
        {activeDocument?.type === 'schema' ? (
          <SchemaCanvas />
        ) : activeDocument?.type === 'code' ? (
          <InlineCodeEditor />
        ) : (
          <FlowCanvas />
        )}
      </div>
    </div>
  )
}

function SidebarPanelContent(_props: IDockviewPanelProps) {
  return (
    <div style={{ width: '100%', height: '100%', overflow: 'hidden' }}>
      <Sidebar />
    </div>
  )
}

function PropertiesPanelContent(_props: IDockviewPanelProps) {
  return (
    <div style={{ width: '100%', height: '100%', overflow: 'hidden' }}>
      <PropertiesPanel />
    </div>
  )
}

function CodePanelContent(_props: IDockviewPanelProps) {
  return (
    <div style={{ width: '100%', height: '100%', overflow: 'hidden' }}>
      <CodePanel />
    </div>
  )
}

function SimulationPanelContent(_props: IDockviewPanelProps) {
  return (
    <div style={{ width: '100%', height: '100%', overflow: 'hidden' }}>
      <SimulationPanel />
    </div>
  )
}

function ReverseParsePanelContent(_props: IDockviewPanelProps) {
  return (
    <div style={{ width: '100%', height: '100%', overflow: 'hidden' }}>
      <ReverseParsePanel />
    </div>
  )
}

function ModifiersPanelContent(_props: IDockviewPanelProps) {
  return (
    <div style={{ width: '100%', height: '100%', overflow: 'hidden' }}>
      <ModifiersPanel />
    </div>
  )
}

function RightHeaderActions(props: IDockviewHeaderActionsProps) {
  const [locationType, setLocationType] = useState(
    () => props.group.api.location.type
  )

  useEffect(() => {
    setLocationType(props.group.api.location.type)
    const sub = props.group.api.onDidLocationChange((event) => {
      setLocationType(event.location.type)
    })
    return () => sub.dispose()
  }, [props.group])

  const activePanelId = props.activePanel?.id
  if (
    activePanelId !== 'sidebar' &&
    activePanelId !== 'properties' &&
    activePanelId !== 'modifiers' &&
    activePanelId !== 'code' &&
    activePanelId !== 'simulation' &&
    activePanelId !== 'reverse'
  ) {
    return null
  }
  const panelId = activePanelId as DockablePanelId
  const isFloating = locationType === 'floating'
  const isPopout = locationType === 'popout'

  const handleFloatToggle = (e: React.MouseEvent) => {
    e.stopPropagation()
    e.preventDefault()
    const store = usePanelStore.getState()
    if (isFloating) {
      store.dockPanel(panelId, props.containerApi)
    } else {
      store.floatPanel(panelId, props.containerApi)
    }
  }

  const handlePopout = (e: React.MouseEvent) => {
    e.stopPropagation()
    e.preventDefault()
    usePanelStore.getState().popoutPanel(panelId, props.containerApi)
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 2, paddingRight: 4, height: '100%' }}>
      {!isPopout && (
        <>
          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={handleFloatToggle}
            title={isFloating ? 'Dock panel' : 'Float panel'}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 22,
              height: 22,
              borderRadius: 3,
              border: 'none',
              background: 'transparent',
              color: 'var(--color-text-dim)',
              cursor: 'pointer',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(255, 255, 255, 0.08)'
              e.currentTarget.style.color = 'var(--color-text-bright)'
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'transparent'
              e.currentTarget.style.color = 'var(--color-text-dim)'
            }}
          >
            {isFloating ? <PanelLeft className="w-3.5 h-3.5" /> : <PictureInPicture2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={handlePopout}
            title="Pop out to new window"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 22,
              height: 22,
              borderRadius: 3,
              border: 'none',
              background: 'transparent',
              color: 'var(--color-text-dim)',
              cursor: 'pointer',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(255, 255, 255, 0.08)'
              e.currentTarget.style.color = 'var(--color-text-bright)'
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'transparent'
              e.currentTarget.style.color = 'var(--color-text-dim)'
            }}
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </>
      )}
    </div>
  )
}

const PANEL_COMPONENTS: Record<string, React.FunctionComponent<IDockviewPanelProps>> = {
  workspace: WorkspacePanelContent,
  sidebar: SidebarPanelContent,
  properties: PropertiesPanelContent,
  modifiers: ModifiersPanelContent,
  code: CodePanelContent,
  simulation: SimulationPanelContent,
  reverse: ReverseParsePanelContent,
}

export default function DockviewWorkspace() {
  const activeSidebarPanel = useFlowStore((s) => s.activeSidebarPanel)
  const [dockApi, setDockApi] = useState<DockviewApi | null>(null)
  const layoutInitializedRef = useRef(false)
  const isStructurallyMutatingRef = useRef(false)

  const onReady = useCallback((event: DockviewReadyEvent) => {
    const api = event.api

    if (!layoutInitializedRef.current) {
      layoutInitializedRef.current = true
      const initialSidebarTitle = getSidebarTitle(useFlowStore.getState().activeSidebarPanel)

      let restored = false
      try {
        const persisted = parsePersistedDockviewLayout(localStorage.getItem(STORAGE_KEY))
        if (persisted) {
          api.fromJSON(persisted.layout)
          if (api.getPanel('workspace')) {
            restored = true
            usePanelStore.getState().setPanelWidth('sidebar', persisted.panelWidths.sidebar)
            usePanelStore.getState().setPanelWidth('properties', persisted.panelWidths.properties)
            restoreSidePanelWidths(api, persisted.panelWidths)
          }
        }
      } catch {
        restored = false
      }

      if (!restored) {
        applyDefaultLayout(api, initialSidebarTitle)
        try {
          localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(serializeDockviewLayout(api, DEFAULT_PANEL_WIDTHS))
          )
        } catch {
          // Ignore quota / private-mode storage errors
        }
      }

      // Seed stored widths from restored docked side panels
      const wsGroupId = api.getPanel('workspace')?.group?.id
      for (const id of ['sidebar', 'properties', 'modifiers'] as PanelId[]) {
        const panel = api.getPanel(id)
        if (
          panel?.group &&
          panel.group.api.location.type === 'grid' &&
          panel.group.id !== wsGroupId
        ) {
          const w = panel.group.api.width
          if (w >= 180 && w <= 500) {
            usePanelStore.getState().setPanelWidth(id, w)
          }
        }
      }
    }

    usePanelStore.getState().setApi(api)
    setDockApi(api)
  }, [])

  // React StrictMode-safe listener registration & API registration
  useEffect(() => {
    if (!dockApi) return
    const api = dockApi

    usePanelStore.getState().setApi(api)
    updateWorkspaceHeaderVisibility(api)

    const syncVisibility = () => {
      syncPanelVisibilityToStores('sidebar', Boolean(api.getPanel('sidebar')))
      syncPanelVisibilityToStores('properties', Boolean(api.getPanel('properties')))
      syncPanelVisibilityToStores('modifiers', Boolean(api.getPanel('modifiers')))
    }
    syncVisibility()

    const scheduleRestoreWidths = () => {
      isStructurallyMutatingRef.current = true
      requestAnimationFrame(() => {
        restoreSidePanelWidths(api, usePanelStore.getState().panelWidths)
        requestAnimationFrame(() => {
          isStructurallyMutatingRef.current = false
        })
      })
    }

    const d1 = api.onDidAddPanel((panel) => {
      if (panel.id === 'sidebar' || panel.id === 'properties' || panel.id === 'modifiers') {
        syncPanelVisibilityToStores(panel.id as PanelId, true)
        if (panel.id === 'sidebar') {
          panel.api.setTitle(getSidebarTitle(useFlowStore.getState().activeSidebarPanel))
        }
      }
      updateWorkspaceHeaderVisibility(api)
      scheduleRestoreWidths()
    })

    const d2 = api.onDidRemovePanel((panel) => {
      if (panel.id === 'sidebar' || panel.id === 'properties' || panel.id === 'modifiers') {
        syncPanelVisibilityToStores(panel.id as PanelId, false)
      } else if (panel.id === 'workspace') {
        const ws = api.addPanel({
          id: 'workspace',
          component: 'workspace',
          title: 'Workspace',
        })
        ws.group.header.hidden = true
      }
      updateWorkspaceHeaderVisibility(api)
      scheduleRestoreWidths()
    })

    const d3 = api.onDidMovePanel(() => {
      updateWorkspaceHeaderVisibility(api)
      scheduleRestoreWidths()
    })

    const d4 = api.onDidLayoutChange(() => {
      updateWorkspaceHeaderVisibility(api)

      if (!isStructurallyMutatingRef.current) {
        const currentWsGroupId = api.getPanel('workspace')?.group?.id
        const panelStore = usePanelStore.getState()
        for (const id of ['sidebar', 'properties'] as PanelId[]) {
          const panel = api.getPanel(id)
          if (
            panel?.group &&
            panel.group.api.location.type === 'grid' &&
            panel.group.id !== currentWsGroupId
          ) {
            const w = Math.round(panel.group.api.width)
            if (w >= 180 && w <= 500 && w !== panelStore.panelWidths[id]) {
              panelStore.setPanelWidth(id, w)
            }
          }
        }
      }

      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify(serializeDockviewLayout(api, usePanelStore.getState().panelWidths))
        )
      } catch {
        // Ignore quota / private-mode storage errors
      }
    })

    return () => {
      d1.dispose()
      d2.dispose()
      d3.dispose()
      d4.dispose()
      if (usePanelStore.getState().api === api) {
        usePanelStore.getState().setApi(null)
      }
    }
  }, [dockApi])

  // Keep sidebar tab title and comfortable width in sync with ActivityBar selection
  useEffect(() => {
    const title = getSidebarTitle(activeSidebarPanel)
    const panel = dockApi?.getPanel('sidebar')
    if (panel) {
      panel.api.setTitle(title)
      if (panel.group && panel.group.api.location.type === 'grid') {
        if (activeSidebarPanel === 'code') {
          panel.group.api.setSize({ width: Math.max(460, panel.group.api.width) })
        } else if (activeSidebarPanel === 'reverse' || activeSidebarPanel === 'simulation') {
          panel.group.api.setSize({ width: Math.max(380, panel.group.api.width) })
        } else {
          const saved = usePanelStore.getState().panelWidths.sidebar
          if (saved) panel.group.api.setSize({ width: saved })
        }
      }
    }
  }, [activeSidebarPanel, dockApi])

  return (
    <div style={{ flex: 1, minWidth: 0, height: '100%', position: 'relative' }}>
      <DockviewReact
        className="dockview-theme-flow"
        components={PANEL_COMPONENTS}
        rightHeaderActionsComponent={RightHeaderActions}
        proportionalLayout={false}
        floatingGroupBounds="boundedWithinViewport"
        onReady={onReady}
      />
    </div>
  )
}
