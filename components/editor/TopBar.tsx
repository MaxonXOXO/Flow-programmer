'use client'

import { useFlowStore } from '@/store/userFlowStore'
import { Play, Code, LogOut, Cpu, Zap, Box, X } from 'lucide-react'
import { useState, useEffect, useRef } from 'react'
import { getBoard } from '@/lib/registry/boards'
import { exportProjectFromState, serializeProject, importProject, extractStoreState } from '@/lib/project/projectManager'
import { useSettingsStore } from '@/store/useSettingsStore'
import { usePanelStore } from '@/store/usePanelStore'
import ArduinoIcon from '@/components/Customkit/ArduinoIcon'

export default function TopBar({
  onCodeOpen,
  onSimulationOpen,
}: {
  onCodeOpen: () => void
  onSimulationOpen?: () => void
}) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { 
    simState, 
    project, 
    activeCanvas, 
    setActiveCanvas,
    documents,
    activeDocumentId,
    setActiveDocument,
    closeDocument,
    flowNodes,
    flowEdges,
    schemaNodes,
    schemaEdges,
    subFlows,
    componentPackages,
    subflowInstances,
    activePackageId,
    showSidebar,
    showProperties,
    toggleSidebar,
    toggleProperties,
    undo,
    redo,
    copySelectedNode,
    cutSelectedNode,
    pasteNode,
    deleteSelectedNode,
    loadProjectState
  } = useFlowStore()
  const showGrid = useSettingsStore((s) => s.settings.canvas.showGrid)
  const showMinimap = useSettingsStore((s) => s.settings.editor.showMinimap)
  const [activeMenu, setActiveMenu] = useState<string | null>(null)
  const [importError, setImportError] = useState<string | null>(null)

  // Keyboard shortcut listeners for Undo / Redo / Cut / Copy / Paste / Delete
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger canvas shortcuts if focus is inside an input, contenteditable, or Monaco editor
      const target = e.target as HTMLElement | null
      const activeEl = document.activeElement as HTMLElement | null
      if (
        (target &&
          (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
            target.isContentEditable ||
            Boolean(target.closest?.('.monaco-editor')))) ||
        Boolean(activeEl?.closest?.('.monaco-editor'))
      ) {
        return
      }

      const activeDoc = documents.find(d => d.id === activeDocumentId)
      const isReadOnly = Boolean(activeDoc?.type === 'subflow' && (activeDoc as any).readOnly !== false)

      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault()
        useSettingsStore.getState().openPreferences()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (isReadOnly) return
        if (e.shiftKey) {
          e.preventDefault()
          redo()
        } else {
          e.preventDefault()
          undo()
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        if (isReadOnly) return
        e.preventDefault()
        redo()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        e.preventDefault()
        copySelectedNode()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x') {
        if (isReadOnly) return
        e.preventDefault()
        cutSelectedNode()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        if (isReadOnly) return
        e.preventDefault()
        pasteNode()
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (isReadOnly) return
        e.preventDefault()
        deleteSelectedNode()
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [undo, redo, copySelectedNode, cutSelectedNode, pasteNode, deleteSelectedNode]);

  const handleSaveProject = () => {
    if (!project) return
    const flowProject = exportProjectFromState({
      project,
      schemaNodes,
      schemaEdges,
      flowNodes,
      flowEdges,
      subFlows,
      componentPackages,
      subflowInstances,
    })
    const jsonStr = serializeProject(flowProject)
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(jsonStr)
    const downloadAnchorNode = document.createElement('a')
    downloadAnchorNode.setAttribute("href", dataStr)
    downloadAnchorNode.setAttribute("download", `${project.name || 'project'}.flow`)
    document.body.appendChild(downloadAnchorNode)
    downloadAnchorNode.click()
    downloadAnchorNode.remove()
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (event) => {
      const content = event.target?.result as string
      const result = importProject(content)
      if (result.success && result.project) {
        setImportError(null)
        loadProjectState(extractStoreState(result.project))
        const boardId = result.project.hardware?.boardId || result.project.board?.id || ''
        localStorage.setItem('fp_project', JSON.stringify({
          name: result.project.metadata.name,
          platform: boardId,
          ...(result.project.hardware ? { hardware: result.project.hardware } : {}),
        }))
      } else {
        setImportError(`Could not load project file: ${(result.errors || ['Invalid project format.']).join(' ')}`)
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  const menus = {
    File: ['New Project', 'Open...', 'Save Project', 'Export Arduino C++', 'Preferences'],
    Edit: ['Undo', 'Redo', 'Cut', 'Copy', 'Paste', 'Delete Node'],
    Board: ['Change Platform...', 'Pin Configuration', 'Flash Firmware'],
    View: ['Toggle Sidebar', 'Toggle Grid', 'Toggle Minimap', 'Toggle Properties', 'Code & Build', 'Simulation Panel', 'Reset Layout', 'Reset Zoom'],
    Help: ['Getting Started', 'Keyboard Shortcuts', 'API Reference', 'About Flow IDE']
  }

  const handleMenuAction = (menu: string, action: string) => {
    setActiveMenu(null)
    if (action === 'Export Arduino C++') {
      onCodeOpen()
    } else if (action === 'Preferences') {
      useSettingsStore.getState().openPreferences()
    } else if (action === 'New Project') {
      localStorage.removeItem('fp_project')
      window.location.href = '/'
    } else if (action === 'Save Project') {
      handleSaveProject()
    } else if (action === 'Open...') {
      fileInputRef.current?.click()
    } else if (action === 'Toggle Sidebar') {
      toggleSidebar()
    } else if (action === 'Toggle Grid') {
      useSettingsStore.getState().updateSetting('canvas', 'showGrid', !showGrid)
    } else if (action === 'Toggle Minimap') {
      useSettingsStore.getState().updateSetting('editor', 'showMinimap', !showMinimap)
    } else if (action === 'Toggle Properties') {
      toggleProperties()
    } else if (action === 'Code & Build') {
      usePanelStore.getState().openCodePanel()
    } else if (action === 'Simulation Panel') {
      if (onSimulationOpen) {
        onSimulationOpen()
      } else {
        usePanelStore.getState().openSimulationPanel()
      }
    } else if (action === 'Reset Layout') {
      usePanelStore.getState().resetLayout()
    } else if (action === 'Undo') {
      undo()
    } else if (action === 'Redo') {
      redo()
    } else if (action === 'Cut') {
      cutSelectedNode()
    } else if (action === 'Copy') {
      copySelectedNode()
    } else if (action === 'Paste') {
      pasteNode()
    } else if (action === 'Delete Node') {
      deleteSelectedNode()
    } else if (action === 'Reset Zoom') {
      window.dispatchEvent(new CustomEvent('flow:reset-zoom'))
    }
  }

  return (
    <div style={{
      height: 40,
      background: 'var(--color-bg-header)',
      borderBottom: '1px solid var(--color-border)',
      display: 'flex',
      alignItems: 'center',
      padding: '0 12px',
      gap: 8,
      zIndex: 100,
      flexShrink: 0,
      userSelect: 'none',
    }}>
      <input
        type="file"
        ref={fileInputRef}
        style={{ display: 'none' }}
        accept=".flow,.json"
        onChange={handleFileChange}
      />
      {/* Brand App Icon & Logo */}
      <button
        type="button"
        onClick={() => window.location.href = '/'}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          marginRight: 10,
          cursor: 'pointer',
          background: 'transparent',
          border: 'none',
          padding: '2px 4px',
          borderRadius: 5,
        }}
      >
        <img
          src="/flowide.png"
          alt=""
          style={{
            width: 20,
            height: 20,
            objectFit: 'contain',
          }}
        />
        <span style={{
          fontWeight: 700,
          fontSize: 12.5,
          color: 'var(--color-text-bright)',
          letterSpacing: '-0.01em',
        }}>
          Flow IDE
        </span>
      </button>

      {/* Desktop App Dropdown Menus */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 2, marginRight: 12 }}>
        {Object.entries(menus).map(([menuName, items]) => (
          <div key={menuName} style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setActiveMenu(activeMenu === menuName ? null : menuName)}
              onMouseEnter={() => activeMenu && setActiveMenu(menuName)}
              className="ui-hover-surface"
              style={{
                background: activeMenu === menuName ? 'var(--color-bg-hover)' : 'transparent',
                border: 'none',
                color: activeMenu === menuName ? 'var(--color-text-bright)' : 'var(--color-text-normal)',
                fontSize: 12,
                padding: '4px 8px',
                borderRadius: 4,
                cursor: 'pointer',
              }}
            >
              {menuName}
            </button>
            {activeMenu === menuName && (
              <>
                <div 
                  onClick={() => setActiveMenu(null)}
                  style={{ position: 'fixed', inset: 0, zIndex: 10 }}
                />
                <div style={{
                  position: 'absolute',
                  top: 28,
                  left: 0,
                  background: 'var(--color-dropdown-bg)',
                  backdropFilter: 'blur(12px)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 6,
                  boxShadow: '0 12px 32px var(--color-shadow)',
                  minWidth: 175,
                  zIndex: 20,
                  padding: '4px 0',
                }}>
                  {items.map(item => {
                    const isChecked = 
                      (menuName === 'View' && item === 'Toggle Sidebar' && showSidebar) ||
                      (menuName === 'View' && item === 'Toggle Grid' && showGrid) ||
                      (menuName === 'View' && item === 'Toggle Minimap' && showMinimap) ||
                      (menuName === 'View' && item === 'Toggle Properties' && showProperties)

                    return (
                      <button
                        type="button"
                        key={item}
                        onClick={() => handleMenuAction(menuName, item)}
                        className="ui-menu-item"
                      >
                        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span className="ui-menu-check">
                            {isChecked ? '✓' : ''}
                          </span>
                          {item}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </>
            )}
          </div>
        ))}
      </div>

      {/* Inline import error banner */}
      {importError && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: 'var(--color-danger-bg)',
            border: '1px solid var(--color-danger-border)',
            color: 'var(--color-danger)',
            borderRadius: 5,
            padding: '2px 8px',
            fontSize: 11,
            maxWidth: 340,
          }}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{importError}</span>
          <button
            type="button"
            onClick={() => setImportError(null)}
            aria-label="Dismiss import error"
            className="ui-icon-btn"
            style={{ color: 'var(--color-danger)', padding: 1 }}
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* Package Validation Status */}
      {activeCanvas === 'flow' && activePackageId && componentPackages[activePackageId] && (() => {
        const errors = componentPackages[activePackageId].validationErrors || []
        const hasErrors = errors.length > 0
        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingLeft: 4 }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              background: hasErrors ? 'var(--color-danger-bg)' : 'var(--color-success-bg)',
              border: `1px solid ${hasErrors ? 'var(--color-danger-border)' : 'var(--color-success-border)'}`,
              borderRadius: 4,
              padding: '2px 8px',
              height: 22,
            }}>
              <div style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: hasErrors ? 'var(--color-danger)' : 'var(--color-success)',
              }} />
              <span style={{
                fontSize: 11,
                fontWeight: 600,
                color: hasErrors ? 'var(--color-danger)' : 'var(--color-success)',
              }}>
                {hasErrors ? `${errors.length} ${errors.length === 1 ? 'issue' : 'issues'}` : 'Package valid'}
              </span>
            </div>

            {hasErrors && (
              <span style={{ fontSize: 11, color: 'var(--color-danger)', marginLeft: 2 }}>
                {errors.map(e => e.message).join(', ')}
              </span>
            )}
          </div>
        )
      })()}

      {/* Center Spacer */}
      <div style={{ flex: 1 }} />

      {/* Right Side Info & Workspace Actions */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {project && (() => {
          const activeBoardId = project.hardware?.boardId || project.platform || ''
          const boardLabel = (activeBoardId && getBoard(activeBoardId)?.name) || activeBoardId || 'Unconfigured'
          return (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              background: 'var(--color-bg-subtle)',
              borderRadius: 5,
              padding: '4px 10px',
              fontSize: 11.5,
              color: 'var(--color-text-normal)',
            }}>
              {activeBoardId.toLowerCase().includes('arduino') ? (
                <ArduinoIcon size={14} color="var(--color-power)" />
              ) : (
                <Cpu className="w-3.5 h-3.5" style={{ color: 'var(--color-accent)' }} />
              )}
              <span style={{ fontWeight: 600, color: 'var(--color-text-bright)' }}>{project.name}</span>
              <span style={{ color: 'var(--color-border)' }}>|</span>
              <span style={{ fontSize: 11, color: 'var(--color-text-dim)' }}>
                {boardLabel}
              </span>
            </div>
          )
        })()}

        <button
          type="button"
          className="ui-topbar-btn"
          onClick={() => {
            if (onSimulationOpen) {
              onSimulationOpen()
            } else {
              usePanelStore.getState().openSimulationPanel()
            }
          }}
        >
          <Play className="w-3.5 h-3.5" style={{ color: 'var(--color-success)' }} />
          Simulation
          {simState.running && (
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: 'var(--color-success)',
              }}
            />
          )}
        </button>

        <button
          type="button"
          className="ui-topbar-btn"
          onClick={onCodeOpen}
        >
          <Code className="w-3.5 h-3.5" style={{ color: 'var(--color-warning)' }} /> Code
        </button>

        <button
          type="button"
          className="ui-topbar-exit"
          onClick={() => { localStorage.removeItem('fp_project'); window.location.href = '/' }}
        >
          <LogOut className="w-3.5 h-3.5" /> Exit
        </button>
      </div>
    </div>
  )
}
