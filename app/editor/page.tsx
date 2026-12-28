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
  GitBranch, 
  AlertCircle, 
  AlertTriangle, 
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
      <div style={{
        height: 24,
        background: 'var(--color-bg-header)',
        borderTop: '1px solid var(--color-border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 8px',
        fontSize: 11,
        fontFamily: 'var(--font-sans)',
        color: 'var(--color-text-dim)',
        userSelect: 'none',
        zIndex: 50,
      }}>
        {/* Left Segment: VCS, Diagnostics, Selection */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {/* Git Branch */}
          <div
            title="Git Branch: master"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              padding: '2px 8px',
              borderRadius: 3,
              cursor: 'pointer',
              transition: 'background 0.1s',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = 'var(--color-bg-hover)' }}
            onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}
          >
            <GitBranch className="w-3 h-3 text-[#38bdf8]" />
            <span style={{ color: 'var(--color-text-normal)', fontWeight: 600 }}>master</span>
          </div>

          {/* Diagnostics / Problems */}
          <div
            title="Problems: 0 errors, 0 warnings"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '2px 8px',
              borderRadius: 3,
              cursor: 'pointer',
              transition: 'background 0.1s',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = 'var(--color-bg-hover)' }}
            onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
              <AlertCircle className="w-3 h-3 text-[#10b981]" />
              <span style={{ color: 'var(--color-text-dim)' }}>0</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
              <AlertTriangle className="w-3 h-3 text-[#f59e0b]" />
              <span style={{ color: 'var(--color-text-dim)' }}>0</span>
            </div>
          </div>

          <div style={{ width: 1, height: 12, background: 'var(--color-border)', margin: '0 2px' }} />

          {/* Active Selection */}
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
                <Layers className="w-3 h-3 text-[#38bdf8]" />
                <span style={{ color: 'var(--color-text-bright)', fontWeight: 500 }}>{selectedLabel}</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3 h-3 text-[#10b981]" />
                <span style={{ color: 'var(--color-text-dim)' }}>Ready</span>
              </>
            )}
          </div>
        </div>

        {/* Right Segment: Board Target, Document View, Simulation, Encoding */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {/* Target Board */}
          <div
            title={`Target Architecture: ${project?.hardware?.targetId || project?.hardware?.boardId || project?.platform || 'No Target Configured'}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              padding: '2px 8px',
              borderRadius: 3,
              cursor: 'pointer',
              transition: 'background 0.1s',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = 'var(--color-bg-hover)' }}
            onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}
          >
            <Cpu className="w-3 h-3 text-[#00c4b4]" />
            <span style={{ color: 'var(--color-text-normal)', fontWeight: 500 }}>
              {project?.hardware?.targetId || project?.hardware?.boardId || (project?.platform ? project.platform.toUpperCase() : 'No Target')}
            </span>
          </div>

          <div style={{ width: 1, height: 12, background: 'var(--color-border)', margin: '0 2px' }} />

          {/* Active Canvas / View */}
          <div
            title={`Active Workspace: ${activeDocument?.title || 'Main Flow'}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              padding: '2px 8px',
              borderRadius: 3,
            }}
          >
            <Workflow className="w-3 h-3 text-[#f59e0b]" />
            <span style={{ color: 'var(--color-text-normal)' }}>
              {String(activeDocument?.title || 'Main Flow').replace(/^(📦|🔓)\s*/, '')}
            </span>
            {subFlowStack.length > 0 && (
              <span style={{ color: '#38bdf8', fontSize: 10, fontWeight: 700 }}>
                (L{subFlowStack.length})
              </span>
            )}
          </div>

          <div style={{ width: 1, height: 12, background: 'var(--color-border)', margin: '0 2px' }} />

          {/* Simulation Status */}
          <button
            type="button"
            onClick={() => usePanelStore.getState().openSimulationPanel()}
            title={`Simulation Engine: ${simState.running ? 'Running' : 'Idle'} — click to open Simulation Panel`}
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
              fontFamily: 'var(--font-sans)',
            }}
          >
            <Activity className="w-3 h-3" style={{ color: simState.running ? '#22c55e' : '#64748b' }} />
            <span style={{ color: simState.running ? '#22c55e' : 'var(--color-text-dim)' }}>
              Sim: {simState.running ? 'Running' : 'Idle'}
            </span>
          </button>

          <div style={{ width: 1, height: 12, background: 'var(--color-border)', margin: '0 2px' }} />

          {/* Encoding */}
          <div
            style={{
              padding: '2px 8px',
              color: 'var(--color-text-dim)',
              fontSize: 11,
            }}
          >
            UTF-8
          </div>
        </div>
      </div>

      <PreferencesModal />
    </div>
  )
}