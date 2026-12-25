'use client'

import { useCallback, useEffect, useRef } from 'react'
import {
  DockviewReact,
  type DockviewApi,
  type DockviewReadyEvent,
  type IDockviewHeaderActionsProps,
  type IDockviewPanelProps,
} from 'dockview-react'
import 'dockview/dist/styles/dockview.css'
import { PictureInPicture2, PanelLeft } from 'lucide-react'

import FlowCanvas from '@/components/editor/FlowCanvas'
import SchemaCanvas from '@/components/schema/SchemaCanvas'
import { InlineCodeEditor } from '@/components/editor/CodePanel'
import WorkspaceTabBar from '@/components/editor/WorkspaceTabBar'
import Sidebar from '@/components/editor/Sidebar'
import PropertiesPanel from '@/components/editor/PropertiesPanel'
import { useFlowStore } from '@/store/userFlowStore'
import {
  applyDefaultLayout,
  restoreSidePanelWidths,
  STORAGE_KEY,
  usePanelStore,
  type PanelId,
} from '@/store/usePanelStore'

function getSidebarTitle(activeSidebarPanel: string): string {
  switch (activeSidebarPanel) {
    case 'components':
      return 'Components'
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

function RightHeaderActions(props: IDockviewHeaderActionsProps) {
  const activePanelId = props.activePanel?.id
  if (activePanelId !== 'sidebar' && activePanelId !== 'properties') {
    return null
  }
  const panelId = activePanelId as PanelId
  const isFloating = props.group.api.location.type === 'floating'

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    const store = usePanelStore.getState()
    if (isFloating) {
      store.dockPanel(panelId)
    } else {
      store.floatPanel(panelId)
    }
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', paddingRight: 4, height: '100%' }}>
      <button
        type="button"
        onClick={handleClick}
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
    </div>
  )
}

const PANEL_COMPONENTS: Record<string, React.FunctionComponent<IDockviewPanelProps>> = {
  workspace: WorkspacePanelContent,
  sidebar: SidebarPanelContent,
  properties: PropertiesPanelContent,
}

export default function DockviewWorkspace() {
  const activeSidebarPanel = useFlowStore((s) => s.activeSidebarPanel)
  const disposablesRef = useRef<Array<{ dispose: () => void }>>([])
  const apiRef = useRef<DockviewApi | null>(null)
  const isStructurallyMutatingRef = useRef(false)

  const onReady = useCallback((event: DockviewReadyEvent) => {
    const api = event.api
    apiRef.current = api
    usePanelStore.getState().setApi(api)

    const initialSidebarTitle = getSidebarTitle(useFlowStore.getState().activeSidebarPanel)

    let restored = false
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        api.fromJSON(parsed)
        if (api.getPanel('workspace')) {
          restored = true
        }
      }
    } catch {
      restored = false
    }

    if (!restored) {
      applyDefaultLayout(api, initialSidebarTitle)
    }

    // Seed stored widths from restored docked side panels
    const wsGroupId = api.getPanel('workspace')?.group?.id
    for (const id of ['sidebar', 'properties'] as PanelId[]) {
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

    updateWorkspaceHeaderVisibility(api)

    // Sync initial visibility into stores
    const syncVisibility = () => {
      const sidebarVisible = Boolean(api.getPanel('sidebar'))
      const propertiesVisible = Boolean(api.getPanel('properties'))
      usePanelStore.getState().syncPanelVisibility('sidebar', sidebarVisible)
      usePanelStore.getState().syncPanelVisibility('properties', propertiesVisible)
      useFlowStore.setState({
        showSidebar: sidebarVisible,
        showProperties: propertiesVisible,
      })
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
      if (panel.id === 'sidebar' || panel.id === 'properties') {
        usePanelStore.getState().syncPanelVisibility(panel.id as PanelId, true)
        if (panel.id === 'sidebar') {
          useFlowStore.setState({ showSidebar: true })
          panel.api.setTitle(getSidebarTitle(useFlowStore.getState().activeSidebarPanel))
        } else {
          useFlowStore.setState({ showProperties: true })
        }
      }
      updateWorkspaceHeaderVisibility(api)
      scheduleRestoreWidths()
    })

    const d2 = api.onDidRemovePanel((panel) => {
      if (panel.id === 'sidebar' || panel.id === 'properties') {
        usePanelStore.getState().syncPanelVisibility(panel.id as PanelId, false)
        useFlowStore.setState(
          panel.id === 'sidebar' ? { showSidebar: false } : { showProperties: false }
        )
      } else if (panel.id === 'workspace') {
        // Keep primary center workspace alive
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
        localStorage.setItem(STORAGE_KEY, JSON.stringify(api.toJSON()))
      } catch {
        // Ignore quota / private-mode storage errors
      }
    })

    disposablesRef.current = [d1, d2, d3, d4]
  }, [])

  // Keep sidebar tab title in sync with ActivityBar selection
  useEffect(() => {
    const title = getSidebarTitle(activeSidebarPanel)
    const api = apiRef.current
    const panel = api?.getPanel('sidebar')
    if (panel) {
      panel.api.setTitle(title)
    }
  }, [activeSidebarPanel])

  useEffect(() => {
    return () => {
      disposablesRef.current.forEach((d) => d.dispose())
      disposablesRef.current = []
      usePanelStore.getState().setApi(null)
      apiRef.current = null
    }
  }, [])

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
