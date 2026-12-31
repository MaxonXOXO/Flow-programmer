'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import TopBar from '@/components/editor/TopBar'
import { useFlowStore } from '@/store/userFlowStore'
import ActivityBar from '@/components/editor/ActivityBar'
import PreferencesModal from '@/components/settings/PreferencesModal'
import DockviewWorkspace from '@/components/editor/DockviewWorkspace'
import { usePanelStore } from '@/store/usePanelStore'

import { useSettingsStore } from '@/store/useSettingsStore'
import { 
  Cpu, 
  Workflow, 
  Activity, 
  CheckCircle2, 
  Layers 
} from 'lucide-react'

export default function EditorPage() {
  const { setProject } = useFlowStore()
  const router = useRouter()
  const initSettings = useSettingsStore((s) => s.initSettings)

  useEffect(() => {
    initSettings()
  }, [initSettings])

  useEffect(() => {
    const raw = localStorage.getItem('fp_project')
    if (!raw) { router.push('/'); return }
    setProject(JSON.parse(raw))
  }, [router, setProject])

  const { 
    selectedNodeId, 
    simState, 
    project, 
    documents, 
    activeDocumentId, 
    activeCanvas, 
    subFlowStack,
    flowNodes,
    schemaNodes,
  } = useFlowStore()
  const activeDocument = documents.find(d => d.id === activeDocumentId) || documents[0]

  const selectedNode = selectedNodeId 
    ? (activeCanvas === 'schema' 
        ? schemaNodes.find(n => n.id === selectedNodeId)
        : flowNodes.find(n => n.id === selectedNodeId))
    : null
  const selectedLabel = selectedNode 
    ? ((selectedNode.data as any)?.label || (selectedNode.data as any)?.params?.name || selectedNode.id)
    : null

  // Handle window beforeunload if confirmUnsaved is enabled and dirty tabs exist
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const confirmUnsaved = useSettingsStore.getState().settings.general.confirmUnsaved
      const hasDirty = documents.some(d => d.dirty)
      if (confirmUnsaved && hasDirty) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [documents])

  // Read authoritative panel visibility state from Dockview wrapper store
  const panels = usePanelStore((s) => s.panels)

  // Synchronize userFlowStore with Dockview panel visibility state
  useEffect(() => {
    useFlowStore.setState({
      showSidebar: panels.sidebar.isVisible,
      showProperties: panels.properties.isVisible,
    })
  }, [panels.sidebar.isVisible, panels.properties.isVisible])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100vw', height: '100vh', background: 'var(--color-bg-base)' }}>
      <TopBar
        onCodeOpen={() => usePanelStore.getState().openCodePanel()}
        onSimulationOpen={() => usePanelStore.getState().openSimulationPanel()}
      />
      
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden', minHeight: 0 }}>
        <ActivityBar />
        <DockviewWorkspace />
      </div>
      
      {/* IDE Status Bar */}
      <footer
        style={{
          height: 24,
          background: 'var(--color-bg-header)',
          borderTop: '1px solid var(--color-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 8px',
          fontSize: 11,
          color: 'var(--color-text-dim)',
          userSelect: 'none',
          zIndex: 50,
        }}
      >
        {/* Left Segment: Active Selection */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              padding: '2px 8px',
              borderRadius: 3,
            }}
          >
            {selectedLabel ? (
              <>
                <Layers className="w-3 h-3" style={{ color: 'var(--color-accent)' }} />
                <span style={{ color: 'var(--color-text-bright)', fontWeight: 500 }}>{selectedLabel}</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3 h-3" style={{ color: 'var(--color-success)' }} />
                <span style={{ color: 'var(--color-text-dim)' }}>Ready</span>
              </>
            )}
          </div>
        </div>

        {/* Center Segment: Blender-style Shortcut Hints */}
        <div
          className="font-mono"
          style={{
            fontSize: 10,
            color: 'var(--color-text-muted)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <span>V Select</span>
          <span>K Knife</span>
          <span>M Mute</span>
          <span>Shift+A Add</span>
          <span>F Frame</span>
        </div>

        {/* Right Segment: Board Target, Document View, Simulation */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <div
            title={`Target architecture: ${project?.hardware?.targetId || project?.hardware?.boardId || project?.platform || 'No target configured'}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              padding: '2px 8px',
              borderRadius: 3,
            }}
          >
            <Cpu className="w-3 h-3" style={{ color: 'var(--color-power)' }} />
            <span style={{ color: 'var(--color-text-normal)', fontWeight: 500 }}>
              {project?.hardware?.targetId || project?.hardware?.boardId || (project?.platform ? project.platform : 'No target')}
            </span>
          </div>

          <div style={{ width: 1, height: 12, background: 'var(--color-border)', margin: '0 2px' }} />

          <div
            title={`Active workspace: ${activeDocument?.title || 'Main Flow'}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              padding: '2px 8px',
              borderRadius: 3,
            }}
          >
            <Workflow className="w-3 h-3" style={{ color: 'var(--color-warning)' }} />
            <span style={{ color: 'var(--color-text-normal)' }}>
              {String(activeDocument?.title || 'Main Flow').replace(/^(📦|🔓)\s*/, '')}
            </span>
            {subFlowStack.length > 0 && (
              <span style={{ color: 'var(--color-accent)', fontSize: 10.5, fontWeight: 600 }}>
                (L{subFlowStack.length})
              </span>
            )}
          </div>

          <div style={{ width: 1, height: 12, background: 'var(--color-border)', margin: '0 2px' }} />

          <button
            type="button"
            onClick={() => usePanelStore.getState().openSimulationPanel()}
            title={`Simulation engine: ${simState.running ? 'Running' : 'Idle'}. Click to open Simulation panel.`}
            className="ui-hover-surface"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              padding: '2px 8px',
              borderRadius: 3,
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              fontSize: 11,
              fontFamily: 'inherit',
            }}
          >
            <Activity className="w-3 h-3" style={{ color: simState.running ? 'var(--color-success)' : 'var(--color-text-dim)' }} />
            <span style={{ color: simState.running ? 'var(--color-success)' : 'var(--color-text-dim)' }}>
              Sim: {simState.running ? 'Running' : 'Idle'}
            </span>
          </button>
        </div>
      </footer>

      <PreferencesModal />
    </div>
  )
}