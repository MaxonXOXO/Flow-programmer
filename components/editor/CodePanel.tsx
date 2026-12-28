'use client'

import { useEffect, useMemo, useState, useCallback, useRef } from 'react'
import dynamic from 'next/dynamic'
import { useFlowStore } from '@/store/userFlowStore'
import { buildCompileRequestFromState } from '@/store/compileRequest'
import { compile, decompile, type CompileResult } from '@/lib/compiler/api'
import type { CompilerDiagnostic } from '@/lib/compiler/diagnostics/types'
import {
  FileCode,
  FileJson,
  FileText,
  Folder,
  Copy,
  Download,
  X,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Info,
  Package,
  Crosshair,
  Wrench,
  PanelLeftClose,
  PanelLeftOpen,
  ArrowLeftRight,
} from 'lucide-react'

import { getBoard } from '@/lib/registry/boards'
import { useSettingsStore } from '@/store/useSettingsStore'

const MonacoEditor = dynamic(() => import('@monaco-editor/react'), { ssr: false })

function getLanguageForFile(filename: string): string {
  const lower = filename.toLowerCase()
  if (lower.endsWith('.json')) return 'json'
  if (lower.endsWith('.yaml') || lower.endsWith('.yml')) return 'yaml'
  if (lower.endsWith('.ini')) return 'ini'
  if (lower.endsWith('.md')) return 'markdown'
  return 'cpp'
}

function getDiagnosticNodeId(diag: CompilerDiagnostic): string | undefined {
  return diag.source?.nodeId || diag.source?.componentId
}

export default function CodePanel({ onClose }: { onClose?: () => void }) {
  const {
    schemaNodes,
    schemaEdges,
    flowNodes,
    flowEdges,
    subFlows,
    subflowInstances,
    project,
    setFlowNodes,
    setFlowEdges,
    setSchemaNodes,
    setSchemaEdges,
    focusNodeOnCanvas,
    openDocument,
    setActiveDocument,
  } = useFlowStore()

  const containerRef = useRef<HTMLDivElement>(null)
  const [isCompactToolbar, setIsCompactToolbar] = useState(false)
  const [compileResult, setCompileResult] = useState<CompileResult | null>(null)
  const [reverseDiagnostics, setReverseDiagnostics] = useState<CompilerDiagnostic[]>([])
  const [syncBanner, setSyncBanner] = useState<{ text: string; isError: boolean } | null>(null)
  const [showFileTree, setShowFileTree] = useState(true)
  const [generatedSketch, setGeneratedSketch] = useState<{ main: string; files: Record<string, string> }>({
    main: '',
    files: {},
  })
  const [activeTab, setActiveTab] = useState<string>('ino')
  const [bottomTab, setBottomTab] = useState<'diagnostics' | 'dependencies'>('diagnostics')
  const [copied, setCopied] = useState(false)
  const themePref = useSettingsStore((s) => s.settings.appearance.theme)
  const isLightTheme =
    themePref === 'light' ||
    (themePref === 'system' &&
      typeof window !== 'undefined' &&
      !window.matchMedia('(prefers-color-scheme: dark)').matches)
  const monacoTheme = isLightTheme ? 'light' : 'vs-dark'

  const boardId = project?.hardware?.boardId || project?.platform || ''
  const targetId = project?.hardware?.targetId || ''
  const boardDef = boardId ? getBoard(boardId) : undefined

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    setIsCompactToolbar(el.clientWidth < 560)
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setIsCompactToolbar(entry.contentRect.width < 560)
      }
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const runCompile = useCallback(() => {
    const request = buildCompileRequestFromState({
      project,
      flowNodes: flowNodes as any,
      flowEdges: flowEdges as any,
      schemaNodes: schemaNodes as any,
      schemaEdges: schemaEdges as any,
      subFlows: subFlows as any,
      subflowInstances,
    })

    const result = compile(request)
    setCompileResult(result)
    setReverseDiagnostics([])

    if (result.generatedCode) {
      setGeneratedSketch({
        main: result.generatedCode.main,
        files: { ...result.generatedCode.files },
      })
    } else {
      setGeneratedSketch({ main: '', files: {} })
    }

    return result
  }, [project, flowNodes, flowEdges, schemaNodes, schemaEdges, subFlows, subflowInstances])

  useEffect(() => {
    const result = runCompile()
    if (!result.success) {
      setBottomTab('diagnostics')
    }
  }, [runCompile])

  const diagnostics = useMemo(
    () => [...(compileResult?.diagnostics || []), ...reverseDiagnostics],
    [compileResult, reverseDiagnostics]
  )
  const errorCount = diagnostics.filter((d) => d.severity === 'error').length
  const warningCount = diagnostics.filter((d) => d.severity === 'warning').length
  const dependencies = compileResult?.dependencies
  const buildManifest = compileResult?.buildManifest
  const manifestFiles = useMemo(() => buildManifest?.files || {}, [buildManifest])

  const handleFocusDiagnosticNode = (diag: CompilerDiagnostic) => {
    const nodeId = getDiagnosticNodeId(diag)
    if (!nodeId) return

    if (schemaNodes.some((n) => n.id === nodeId)) {
      openDocument(
        { id: 'schema', title: 'Schema Designer', type: 'schema', closable: false },
        true
      )
      focusNodeOnCanvas(nodeId)
      onClose?.()
      return
    }

    if (flowNodes.some((n) => n.id === nodeId)) {
      openDocument(
        { id: 'main_flow', title: 'Main Flow', type: 'flow', closable: false },
        true
      )
      focusNodeOnCanvas(nodeId)
      onClose?.()
      return
    }

    for (const [sfId, sf] of Object.entries(subFlows)) {
      if (sf.nodes.some((n) => n.id === nodeId)) {
        const fnDocId = `subflow_${sfId}`
        openDocument(
          { id: fnDocId, title: `ƒ ${sfId}`, type: 'function', targetId: sfId },
          true
        )
        focusNodeOnCanvas(nodeId)
        onClose?.()
        return
      }
    }

    for (const docId of Object.keys(subflowInstances)) {
      const inst = subflowInstances[docId]
      if (inst?.nodes?.some((n) => n.id === nodeId)) {
        setActiveDocument(docId)
        focusNodeOnCanvas(nodeId)
        onClose?.()
        return
      }
    }

    focusNodeOnCanvas(nodeId)
    onClose?.()
  }

  const getDiagramJson = () => {
    const components = schemaNodes.map((n) => ({
      id: n.id,
      type: (n.data as any)?.componentType || 'mcu',
      packageId: (n.data as any)?.packageId,
      instanceName: (n.data as any)?.instanceName,
      name: (n.data as any)?.label || n.id,
      position: n.position,
    }))
    const wiring = schemaEdges.map((e) => ({
      from: `${e.source}.${e.sourceHandle}`,
      to: `${e.target}.${e.targetHandle}`,
    }))
    return JSON.stringify(
      {
        version: '2.0',
        hardware: compileResult?.hardware || project?.hardware || null,
        components,
        wiring,
      },
      null,
      2
    )
  }

  const getWiringGuide = () => {
    const hwName =
      compileResult?.hardware?.boardName ||
      boardDef?.name ||
      boardId ||
      'Target Board'

    if (schemaEdges.length === 0) {
      return `# System Wiring Manual\n\nNo active connection wires found in the Schema Designer.\nGo to the Schema Designer and connect component pins to the **${hwName}** pin rails.`
    }

    let md = `# System Wiring Manual\n\n`
    md += `Follow this table to wire your physical hardware components to the **${hwName}** development board.\n\n`
    md += `| Component Pin | Wire Connection | Target Board Pin |\n`
    md += `| :--- | :---: | :--- |\n`

    schemaEdges.forEach((edge) => {
      const sourceNode = schemaNodes.find((n) => n.id === edge.source)
      const targetNode = schemaNodes.find((n) => n.id === edge.target)

      const sourceName = (sourceNode?.data as any)?.label || edge.source
      const targetName = (targetNode?.data as any)?.label || edge.target

      const sourcePort = edge.sourceHandle || 'Pin'
      const targetPort = edge.targetHandle || 'Pin'

      md += `| **${sourceName}** (${sourcePort}) | ──> | **${targetName}** (${targetPort}) |\n`
    })

    md += `\n\n*Double-check all positive rails (5V / 3.3V) and ground (GND) connections before powering your board.*`
    return md
  }

  const resolveActiveFilePayload = (): { content: string; filename: string } => {
    if (activeTab === 'ino') {
      return {
        content: generatedSketch.main,
        filename: buildManifest?.entrypoint || 'sketch.ino',
      }
    }
    if (activeTab.startsWith('fn:')) {
      const fnFile = activeTab.slice(3)
      return { content: generatedSketch.files[fnFile] || '', filename: fnFile }
    }
    if (activeTab.startsWith('manifest:')) {
      const manifestPath = activeTab.slice(9)
      return { content: manifestFiles[manifestPath] || '', filename: manifestPath }
    }
    if (activeTab === 'json') {
      return { content: getDiagramJson(), filename: 'diagram.json' }
    }
    if (activeTab === 'md') {
      return { content: getWiringGuide(), filename: 'wiring.md' }
    }
    return { content: '', filename: 'output.txt' }
  }

  const handleExport = () => {
    const { content, filename } = resolveActiveFilePayload()
    const blob = new Blob([content], { type: 'text/plain' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = filename.split('/').pop() || filename
    a.click()
  }

  const handleSyncToCanvas = () => {
    if (!generatedSketch.main.trim() || !boardId || !targetId) return
    const result = decompile({
      source: generatedSketch.main,
      hardware: { boardId, targetId },
    })
    setReverseDiagnostics(result.diagnostics)
    if (!result.success || !result.graph) {
      setBottomTab('diagnostics')
      setSyncBanner({ text: 'Sync failed — see Diagnostics', isError: true })
      setTimeout(() => setSyncBanner(null), 3500)
      return
    }

    setFlowNodes(result.graph.flow.nodes as any)
    setFlowEdges(result.graph.flow.edges as any)
    const syncedSchema = result.graph.schema.nodes.length > 1
    if (syncedSchema) {
      setSchemaNodes(result.graph.schema.nodes as any)
      setSchemaEdges(result.graph.schema.edges as any)
    }
    const fnCount = Object.keys(result.graph.subFlows || {}).length
    useFlowStore.setState({ subFlows: result.graph.subFlows as any })
    if (result.diagnostics.length > 0) {
      setBottomTab('diagnostics')
    }
    const parts = ['Flow']
    if (syncedSchema) parts.push('Schema')
    if (fnCount > 0) parts.push(`${fnCount} fn`)
    setSyncBanner({
      text: `Synced ${parts.join(' + ')}`,
      isError: false,
    })
    setTimeout(() => setSyncBanner(null), 2500)
  }

  const handleCopyToClipboard = () => {
    const { content } = resolveActiveFilePayload()
    navigator.clipboard.writeText(content)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const isSyncEnabled = Boolean(generatedSketch.main.trim() && boardId && targetId)

  const editorTabs = [
    {
      key: 'ino',
      label: 'sketch.ino',
      icon: <FileCode className="w-3.5 h-3.5 text-[#3d8bff]" />,
    },
    ...Object.keys(generatedSketch.files).map((fileName) => ({
      key: `fn:${fileName}`,
      label: fileName,
      icon: <FileCode className="w-3.5 h-3.5 text-[#a5b3cd]" />,
    })),
    ...Object.keys(manifestFiles).map((fileName) => ({
      key: `manifest:${fileName}`,
      label: fileName,
      icon: <Package className="w-3.5 h-3.5 text-[#c084fc]" />,
    })),
    {
      key: 'json',
      label: 'diagram.json',
      icon: <FileJson className="w-3.5 h-3.5 text-[#e67e22]" />,
    },
    {
      key: 'md',
      label: 'wiring.md',
      icon: <FileText className="w-3.5 h-3.5 text-[#2ecc71]" />,
    },
  ]

  return (
    <div
      ref={containerRef}
      style={{
        width: '100%',
        height: '100%',
        background: 'var(--color-bg-panel)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      {/* Toolbar Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          padding: '8px 12px',
          background: 'var(--color-bg-header)',
          borderBottom: '1px solid var(--color-border)',
          gap: 10,
          userSelect: 'none',
          flexShrink: 0,
        }}
      >
        <button
          type="button"
          onClick={() => setShowFileTree((v) => !v)}
          title={showFileTree ? 'Hide project files' : 'Show project files'}
          style={{
            background: 'transparent',
            border: '1px solid var(--color-border)',
            color: 'var(--color-text-dim)',
            padding: '4px',
            borderRadius: 4,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {showFileTree ? <PanelLeftClose className="w-3.5 h-3.5" /> : <PanelLeftOpen className="w-3.5 h-3.5" />}
        </button>

        <div style={{ flex: 1 }} />

        {/* Real Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          {syncBanner && (
            <span
              style={{
                fontSize: 10,
                color: syncBanner.isError ? '#ef5f5f' : '#45b872',
                fontFamily: 'monospace',
                marginRight: 4,
                whiteSpace: 'nowrap',
              }}
            >
              {syncBanner.text}
            </span>
          )}
          <button
            onClick={handleSyncToCanvas}
            disabled={!isSyncEnabled}
            title="Sync to Canvas — Parse C++ into canonical IR and update Flow & Schema canvases"
            aria-label="Sync to Canvas"
            style={{
              background: '#16a34a',
              border: 'none',
              color: '#ffffff',
              fontSize: 11,
              width: isCompactToolbar ? 26 : undefined,
              height: isCompactToolbar ? 26 : undefined,
              padding: isCompactToolbar ? 0 : '4px 9px',
              borderRadius: 4,
              cursor: isSyncEnabled ? 'pointer' : 'not-allowed',
              opacity: isSyncEnabled ? 1 : 0.45,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              fontWeight: 600,
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            <ArrowLeftRight className="w-3 h-3" />
            {!isCompactToolbar && 'Sync to Canvas'}
          </button>
          <button
            onClick={handleCopyToClipboard}
            title={copied ? 'Copied' : 'Copy'}
            aria-label={copied ? 'Copied' : 'Copy'}
            style={{
              background: 'transparent',
              border: '1px solid var(--color-border)',
              color: copied ? '#45b872' : 'var(--color-text-normal)',
              fontSize: 11,
              width: isCompactToolbar ? 26 : undefined,
              height: isCompactToolbar ? 26 : undefined,
              padding: isCompactToolbar ? 0 : '4px 8px',
              borderRadius: 4,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            <Copy className="w-3 h-3" />
            {!isCompactToolbar && (copied ? 'Copied' : 'Copy')}
          </button>
          <button
            onClick={handleExport}
            title="Download File"
            aria-label="Download File"
            style={{
              background: 'var(--color-accent)',
              border: 'none',
              color: '#151515',
              fontSize: 11,
              width: isCompactToolbar ? 26 : undefined,
              height: isCompactToolbar ? 26 : undefined,
              padding: isCompactToolbar ? 0 : '4px 10px',
              borderRadius: 4,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            <Download className="w-3 h-3 stroke-[2.5]" />
            {!isCompactToolbar && 'Download File'}
          </button>
          {onClose && (
            <button
              onClick={onClose}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--color-text-dim)',
                fontSize: 11,
                cursor: 'pointer',
                padding: 4,
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#fff')}
              onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--color-text-dim)')}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

        {/* IDE Editor Shell Split */}
        <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
          {/* IDE Explorer Sidebar (collapsible) */}
          {showFileTree && (
          <div
            style={{
              width: 210,
              flexShrink: 0,
              background: 'var(--color-bg-panel)',
              borderRight: '1px solid var(--color-border)',
              display: 'flex',
              flexDirection: 'column',
              userSelect: 'none',
              overflowY: 'auto',
            }}
          >
            <div
              style={{
                padding: '6px 12px',
                fontSize: 9,
                fontWeight: 700,
                color: 'var(--color-text-dim)',
                letterSpacing: '0.8px',
              }}
            >
              PROJECT WORKSPACE
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', padding: '0 4px', gap: 1 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '5px 8px',
                  fontSize: 11,
                  color: 'var(--color-text-normal)',
                  fontWeight: 600,
                }}
              >
                <Folder className="w-3.5 h-3.5 text-[#e67e22] fill-current" /> src
              </div>

              <button
                onClick={() => setActiveTab('ino')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '5px 8px 5px 20px',
                  background: activeTab === 'ino' ? 'var(--color-bg-hover)' : 'transparent',
                  border: 'none',
                  borderRadius: 4,
                  width: '100%',
                  textAlign: 'left',
                  fontSize: 11,
                  fontFamily: 'monospace',
                  color: activeTab === 'ino' ? 'var(--color-text-bright)' : 'var(--color-text-normal)',
                  cursor: 'pointer',
                }}
              >
                <FileCode className="w-3.5 h-3.5 text-[#3d8bff]" /> sketch.ino
              </button>

              {Object.keys(generatedSketch.files).map((fileName) => {
                const tabKey = `fn:${fileName}`
                return (
                  <button
                    key={fileName}
                    onClick={() => setActiveTab(tabKey)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '5px 8px 5px 20px',
                      background: activeTab === tabKey ? 'var(--color-bg-hover)' : 'transparent',
                      border: 'none',
                      borderRadius: 4,
                      width: '100%',
                      textAlign: 'left',
                      fontSize: 11,
                      fontFamily: 'monospace',
                      color: activeTab === tabKey ? 'var(--color-text-bright)' : 'var(--color-text-normal)',
                      cursor: 'pointer',
                    }}
                  >
                    <FileCode className="w-3.5 h-3.5 text-[#a5b3cd]" /> {fileName}
                  </button>
                )
              })}

              {Object.keys(manifestFiles).length > 0 && (
                <>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '8px 8px 4px',
                      fontSize: 11,
                      color: 'var(--color-text-normal)',
                      fontWeight: 600,
                    }}
                  >
                    <Folder className="w-3.5 h-3.5 text-[#a855f7] fill-current" /> build manifest
                  </div>
                  {Object.keys(manifestFiles).map((fileName) => {
                    const tabKey = `manifest:${fileName}`
                    return (
                      <button
                        key={fileName}
                        onClick={() => setActiveTab(tabKey)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '5px 8px 5px 20px',
                          background: activeTab === tabKey ? 'var(--color-bg-hover)' : 'transparent',
                          border: 'none',
                          borderRadius: 4,
                          width: '100%',
                          textAlign: 'left',
                          fontSize: 11,
                          fontFamily: 'monospace',
                          color:
                            activeTab === tabKey ? 'var(--color-text-bright)' : 'var(--color-text-normal)',
                          cursor: 'pointer',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <Package className="w-3.5 h-3.5 text-[#c084fc] shrink-0" /> {fileName}
                      </button>
                    )
                  })}
                </>
              )}

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 8px 4px',
                  fontSize: 11,
                  color: 'var(--color-text-normal)',
                  fontWeight: 600,
                }}
              >
                <Folder className="w-3.5 h-3.5 text-[#2ecc71] fill-current" /> docs
              </div>

              <button
                onClick={() => setActiveTab('json')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '5px 8px 5px 20px',
                  background: activeTab === 'json' ? 'var(--color-bg-hover)' : 'transparent',
                  border: 'none',
                  borderRadius: 4,
                  width: '100%',
                  textAlign: 'left',
                  fontSize: 11,
                  fontFamily: 'monospace',
                  color: activeTab === 'json' ? 'var(--color-text-bright)' : 'var(--color-text-normal)',
                  cursor: 'pointer',
                }}
              >
                <FileJson className="w-3.5 h-3.5 text-[#e67e22]" /> diagram.json
              </button>

              <button
                onClick={() => setActiveTab('md')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '5px 8px 5px 20px',
                  background: activeTab === 'md' ? 'var(--color-bg-hover)' : 'transparent',
                  border: 'none',
                  borderRadius: 4,
                  width: '100%',
                  textAlign: 'left',
                  fontSize: 11,
                  fontFamily: 'monospace',
                  color: activeTab === 'md' ? 'var(--color-text-bright)' : 'var(--color-text-normal)',
                  cursor: 'pointer',
                }}
              >
                <FileText className="w-3.5 h-3.5 text-[#2ecc71]" /> wiring.md
              </button>
            </div>
          </div>
          )}

          {/* Right Editor Area */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: 'var(--color-bg-base)', minWidth: 0 }}>
            {/* Editor File Tabs Row */}
            <div
              style={{
                display: 'flex',
                background: 'var(--color-bg-header)',
                borderBottom: '1px solid var(--color-border)',
                height: 30,
                userSelect: 'none',
                overflowX: 'auto',
              }}
            >
              {editorTabs.map((tab) => (
                <div
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '0 14px',
                    background: activeTab === tab.key ? 'var(--color-bg-base)' : 'var(--color-bg-header)',
                    borderRight: '1px solid var(--color-border)',
                    borderTop: activeTab === tab.key ? '2px solid var(--color-accent)' : 'none',
                    fontSize: 11,
                    fontFamily: 'monospace',
                    color: activeTab === tab.key ? 'var(--color-text-bright)' : 'var(--color-text-dim)',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  {tab.icon}
                  {tab.label}
                </div>
              ))}
            </div>

            {/* Monaco Editor */}
            <div style={{ flex: 1, position: 'relative', height: '100%', minHeight: 0 }}>
              {activeTab === 'ino' && (
                <MonacoEditor
                  height="100%"
                  language="cpp"
                  theme={monacoTheme}
                  value={
                    generatedSketch.main ||
                    (compileResult && !compileResult.success
                      ? `// Compilation failed with ${errorCount} error(s).\n// Inspect the Diagnostics tab below to focus affected nodes.`
                      : '')
                  }
                  onChange={(val) => setGeneratedSketch((prev) => ({ ...prev, main: val || '' }))}
                  options={{
                    fontSize: 12,
                    fontFamily: 'var(--font-mono)',
                    minimap: { enabled: true },
                    scrollBeyondLastLine: false,
                    lineNumbers: 'on',
                    padding: { top: 12 },
                    cursorBlinking: 'smooth',
                  }}
                />
              )}
              {activeTab.startsWith('fn:') && (
                <MonacoEditor
                  height="100%"
                  language="cpp"
                  theme={monacoTheme}
                  value={generatedSketch.files[activeTab.slice(3)] || ''}
                  onChange={(val) => {
                    const fnFile = activeTab.slice(3)
                    setGeneratedSketch((prev) => ({
                      ...prev,
                      files: { ...prev.files, [fnFile]: val || '' },
                    }))
                  }}
                  options={{
                    fontSize: 12,
                    fontFamily: 'var(--font-mono)',
                    minimap: { enabled: true },
                    scrollBeyondLastLine: false,
                    lineNumbers: 'on',
                    padding: { top: 12 },
                    cursorBlinking: 'smooth',
                  }}
                />
              )}
              {activeTab.startsWith('manifest:') && (
                <MonacoEditor
                  height="100%"
                  language={getLanguageForFile(activeTab.slice(9))}
                  theme={monacoTheme}
                  value={manifestFiles[activeTab.slice(9)] || ''}
                  options={{
                    fontSize: 12,
                    fontFamily: 'var(--font-mono)',
                    readOnly: true,
                    minimap: { enabled: false },
                    scrollBeyondLastLine: false,
                    lineNumbers: 'on',
                    padding: { top: 12 },
                  }}
                />
              )}
              {activeTab === 'json' && (
                <MonacoEditor
                  height="100%"
                  language="json"
                  theme={monacoTheme}
                  value={getDiagramJson()}
                  options={{
                    fontSize: 12,
                    fontFamily: 'var(--font-mono)',
                    readOnly: true,
                    minimap: { enabled: false },
                    scrollBeyondLastLine: false,
                    padding: { top: 12 },
                  }}
                />
              )}
              {activeTab === 'md' && (
                <MonacoEditor
                  height="100%"
                  language="markdown"
                  theme={monacoTheme}
                  value={getWiringGuide()}
                  options={{
                    fontSize: 12,
                    fontFamily: 'var(--font-mono)',
                    readOnly: true,
                    minimap: { enabled: false },
                    scrollBeyondLastLine: false,
                    wordWrap: 'on',
                    padding: { top: 12 },
                  }}
                />
              )}
            </div>

            {/* Unified Diagnostics / Dependencies & Manifest / Output Terminal Panel */}
            <div
              style={{
                height: 195,
                background: 'var(--color-bg-header)',
                borderTop: '1px solid var(--color-border)',
                display: 'flex',
                flexDirection: 'column',
                fontFamily: 'var(--font-mono)',
              }}
            >
              {/* Bottom Panel Header Tabs */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0 12px',
                  height: 30,
                  background: 'var(--color-bg-panel)',
                  borderBottom: '1px solid var(--color-border)',
                  fontSize: 10.5,
                  userSelect: 'none',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <button
                    onClick={() => setBottomTab('diagnostics')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '4px 10px',
                      background: bottomTab === 'diagnostics' ? 'var(--color-bg-hover)' : 'transparent',
                      border: 'none',
                      borderBottom:
                        bottomTab === 'diagnostics' ? '2px solid var(--color-accent)' : '2px solid transparent',
                      color:
                        bottomTab === 'diagnostics' ? 'var(--color-text-bright)' : 'var(--color-text-dim)',
                      cursor: 'pointer',
                      fontSize: 10.5,
                      fontWeight: 600,
                    }}
                  >
                    <AlertCircle className="w-3.5 h-3.5" style={{ color: errorCount > 0 ? '#ef5f5f' : '#45b872' }} />
                    Diagnostics ({diagnostics.length})
                    {errorCount > 0 && (
                      <span style={{ color: '#ef5f5f', fontSize: 9.5 }}>· {errorCount} err</span>
                    )}
                    {warningCount > 0 && (
                      <span style={{ color: '#f59e0b', fontSize: 9.5 }}>· {warningCount} warn</span>
                    )}
                  </button>

                  <button
                    onClick={() => setBottomTab('dependencies')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '4px 10px',
                      background: bottomTab === 'dependencies' ? 'var(--color-bg-hover)' : 'transparent',
                      border: 'none',
                      borderBottom:
                        bottomTab === 'dependencies' ? '2px solid var(--color-accent)' : '2px solid transparent',
                      color:
                        bottomTab === 'dependencies' ? 'var(--color-text-bright)' : 'var(--color-text-dim)',
                      cursor: 'pointer',
                      fontSize: 10.5,
                      fontWeight: 600,
                    }}
                  >
                    <Package className="w-3.5 h-3.5 text-[#c084fc]" />
                    Dependencies & Manifest
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {compileResult?.success && (
                    <span style={{ color: '#45b872', display: 'flex', alignItems: 'center', gap: 3, fontSize: 10 }}>
                      <CheckCircle2 className="w-3 h-3" /> IR & CODE READY
                    </span>
                  )}
                  {compileResult && !compileResult.success && (
                    <span style={{ color: '#ef5f5f', display: 'flex', alignItems: 'center', gap: 3, fontSize: 10 }}>
                      <AlertCircle className="w-3 h-3" /> {errorCount} ERROR{errorCount === 1 ? '' : 'S'}
                    </span>
                  )}
                </div>
              </div>

              {/* Bottom Tab Content */}
              <div style={{ flex: 1, overflowY: 'auto', padding: '8px 12px', fontSize: 11 }}>
                {bottomTab === 'diagnostics' && (
                  diagnostics.length === 0 ? (
                    <div style={{ color: '#45b872', display: 'flex', alignItems: 'center', gap: 6, padding: '6px 0' }}>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Zero compiler diagnostics. Pipeline passed across all stages.</span>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {diagnostics.map((diag, idx) => {
                        const nodeId = getDiagnosticNodeId(diag)
                        const isErr = diag.severity === 'error'
                        const isWarn = diag.severity === 'warning'
                        const accentColor = isErr ? '#ef5f5f' : isWarn ? '#f59e0b' : '#38bdf8'

                        return (
                          <div
                            key={`${diag.code}-${idx}`}
                            style={{
                              display: 'flex',
                              alignItems: 'flex-start',
                              justifyContent: 'space-between',
                              gap: 10,
                              padding: '6px 10px',
                              borderRadius: 4,
                              background: isErr
                                ? 'rgba(239, 95, 95, 0.08)'
                                : isWarn
                                  ? 'rgba(245, 158, 11, 0.08)'
                                  : 'rgba(56, 189, 248, 0.08)',
                              border: `1px solid ${accentColor}33`,
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, minWidth: 0 }}>
                              {isErr ? (
                                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: accentColor }} />
                              ) : isWarn ? (
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: accentColor }} />
                              ) : (
                                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: accentColor }} />
                              )}
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                  <span
                                    style={{
                                      fontSize: 9,
                                      fontWeight: 700,
                                      textTransform: 'uppercase',
                                      color: accentColor,
                                      border: `1px solid ${accentColor}55`,
                                      borderRadius: 3,
                                      padding: '0 4px',
                                    }}
                                  >
                                    {diag.severity}
                                  </span>
                                  <span
                                    style={{
                                      fontSize: 9,
                                      color: '#cbd5e1',
                                      background: 'rgba(255,255,255,0.06)',
                                      borderRadius: 3,
                                      padding: '0 5px',
                                      textTransform: 'uppercase',
                                    }}
                                  >
                                    {diag.stage}
                                  </span>
                                  <span style={{ fontSize: 10, color: '#94a3b8', fontWeight: 600 }}>
                                    {diag.code}
                                  </span>
                                </div>
                                <div style={{ color: '#e2e8f0', lineHeight: 1.45, fontFamily: 'var(--font-sans)' }}>
                                  {diag.message}
                                </div>
                                {diag.hint && (
                                  <div style={{ color: '#94a3b8', fontSize: 10, fontFamily: 'var(--font-sans)' }}>
                                    Hint: {diag.hint}
                                  </div>
                                )}
                              </div>
                            </div>

                            {nodeId && (
                              <button
                                onClick={() => handleFocusDiagnosticNode(diag)}
                                title={`Focus node ${nodeId} on canvas`}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  padding: '3px 8px',
                                  borderRadius: 4,
                                  border: '1px solid rgba(59, 130, 246, 0.35)',
                                  background: 'rgba(59, 130, 246, 0.12)',
                                  color: '#60a5fa',
                                  fontSize: 10,
                                  cursor: 'pointer',
                                  whiteSpace: 'nowrap',
                                  flexShrink: 0,
                                }}
                              >
                                <Crosshair className="w-3 h-3" />
                                Focus {nodeId}
                              </button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )
                )}

                {bottomTab === 'dependencies' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div
                      style={{
                        background: 'rgba(255,255,255,0.02)',
                        border: '1px solid var(--color-border)',
                        borderRadius: 5,
                        padding: '8px 10px',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          fontSize: 10,
                          fontWeight: 700,
                          color: '#c084fc',
                          marginBottom: 6,
                        }}
                      >
                        <Package className="w-3.5 h-3.5" /> RESOLVED DEPENDENCIES
                      </div>
                      {dependencies ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 10.5, color: '#cbd5e1' }}>
                          <div>
                            <span style={{ color: '#94a3b8' }}>Includes: </span>
                            {dependencies.includes.length > 0
                              ? dependencies.includes.join(', ')
                              : 'None'}
                          </div>
                          <div>
                            <span style={{ color: '#94a3b8' }}>Libraries: </span>
                            {dependencies.libraries.length > 0
                              ? dependencies.libraries
                                  .map((lib) => `${lib.name}${lib.version ? `@${lib.version}` : ''}`)
                                  .join(', ')
                              : 'None (Standard Core)'}
                          </div>
                          <div>
                            <span style={{ color: '#94a3b8' }}>Runtime Requirements: </span>
                            {dependencies.runtimeRequirements.length > 0
                              ? dependencies.runtimeRequirements.join(', ')
                              : 'None'}
                          </div>
                        </div>
                      ) : (
                        <div style={{ color: '#64748b', fontSize: 10.5 }}>
                          Dependencies unavailable until pipeline reaches lowering stage.
                        </div>
                      )}
                    </div>

                    <div
                      style={{
                        background: 'rgba(255,255,255,0.02)',
                        border: '1px solid var(--color-border)',
                        borderRadius: 5,
                        padding: '8px 10px',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          fontSize: 10,
                          fontWeight: 700,
                          color: '#38bdf8',
                          marginBottom: 6,
                        }}
                      >
                        <Wrench className="w-3.5 h-3.5" /> BUILD MANIFEST
                      </div>
                      {buildManifest ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 10.5, color: '#cbd5e1' }}>
                          <div>
                            <span style={{ color: '#94a3b8' }}>Entrypoint: </span>
                            {buildManifest.entrypoint}
                          </div>
                          <div>
                            <span style={{ color: '#94a3b8' }}>Toolchain: </span>
                            {buildManifest.toolchain.framework} · {buildManifest.toolchain.compiler}
                            {buildManifest.toolchain.uploadProtocol
                              ? ` · ${buildManifest.toolchain.uploadProtocol}`
                              : ''}
                          </div>
                          <div>
                            <span style={{ color: '#94a3b8' }}>Manifest Files: </span>
                            {Object.keys(buildManifest.files).join(', ')}
                          </div>
                        </div>
                      ) : (
                        <div style={{ color: '#64748b', fontSize: 10.5 }}>
                          Build manifest unavailable (fix compiler errors to emit manifest).
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
    </div>
  )
}

export function InlineCodeEditor() {
  const {
    schemaNodes,
    schemaEdges,
    flowNodes,
    flowEdges,
    subFlows,
    subflowInstances,
    activeDocumentId,
    project,
  } = useFlowStore()
  const [content, setContent] = useState<string>('')
  const [language, setLanguage] = useState<string>('cpp')
  const [filename, setFilename] = useState<string>('sketch.ino')
  const themePref = useSettingsStore((s) => s.settings.appearance.theme)
  const isLightTheme =
    themePref === 'light' ||
    (themePref === 'system' &&
      typeof window !== 'undefined' &&
      !window.matchMedia('(prefers-color-scheme: dark)').matches)
  const monacoTheme = isLightTheme ? 'light' : 'vs-dark'

  useEffect(() => {
    try {
      const activeBoardId = project?.hardware?.boardId || project?.platform || ''
      const activeBoard = activeBoardId ? getBoard(activeBoardId) : undefined
      const boardLabel = activeBoard?.name || activeBoardId || 'Unconfigured Target'

      if (activeDocumentId === 'code_wiring') {
        setLanguage('markdown')
        setFilename('wiring.md')
        if (schemaEdges.length === 0) {
          setContent(
            `# System Wiring Manual\n\nNo active connection wires found in the Schema Designer.\nGo to the Schema Designer and connect component pins to the **${boardLabel}** pin rails.`
          )
        } else {
          let md = `# System Wiring Manual\n\n`
          md += `Follow this table to wire your physical hardware components to the **${boardLabel}** development board.\n\n`
          md += `| Component Pin | Wire Connection | Target Board Pin |\n`
          md += `| :--- | :---: | :--- |\n`
          schemaEdges.forEach((edge) => {
            const sourceNode = schemaNodes.find((n) => n.id === edge.source)
            const targetNode = schemaNodes.find((n) => n.id === edge.target)
            const sourceName = (sourceNode?.data as any)?.label || edge.source
            const targetName = (targetNode?.data as any)?.label || edge.target
            md += `| **${sourceName}** (${edge.sourceHandle || 'Pin'}) | ──> | **${targetName}** (${edge.targetHandle || 'Pin'}) |\n`
          })
          setContent(md)
        }
      } else if (activeDocumentId === 'code_pinmap') {
        setLanguage('json')
        setFilename('pinmap.json')
        const pinMap = schemaNodes.map((n) => ({
          component: (n.data as any)?.label || n.id,
          packageId: (n.data as any)?.packageId,
          instanceName: (n.data as any)?.instanceName,
          type: (n.data as any)?.componentType || 'mcu',
          pins: schemaEdges
            .filter((e) => e.source === n.id || e.target === n.id)
            .map((e) => ({
              port: e.source === n.id ? e.sourceHandle : e.targetHandle,
              connectedTo: e.source === n.id ? e.target : e.source,
            })),
        }))
        setContent(
          JSON.stringify(
            {
              hardware: project?.hardware || null,
              targetBoard: activeBoardId || null,
              components: pinMap,
            },
            null,
            2
          )
        )
      } else {
        setLanguage('cpp')
        setFilename('sketch.ino')
        const result = compile(
          buildCompileRequestFromState({
            project,
            flowNodes: flowNodes as any,
            flowEdges: flowEdges as any,
            schemaNodes: schemaNodes as any,
            schemaEdges: schemaEdges as any,
            subFlows: subFlows as any,
            subflowInstances,
          })
        )
        if (result.success && result.generatedCode) {
          setContent(result.generatedCode.main)
        } else {
          const diagLines = result.diagnostics.map(
            (d) =>
              `// [${d.severity.toUpperCase()}] [${d.stage}:${d.code}] ${d.message}${getDiagnosticNodeId(d) ? ` (node: ${getDiagnosticNodeId(d)})` : ''}`
          )
          setContent(
            `/* Compilation failed (${result.diagnostics.filter((d) => d.severity === 'error').length} error(s)) */\n${diagLines.join('\n')}`
          )
        }
      }
    } catch (e: any) {
      setContent(`/* Compilation Error: ${e.message} */`)
    }
  }, [schemaNodes, schemaEdges, flowNodes, flowEdges, subFlows, subflowInstances, activeDocumentId, project])

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--color-bg-base)',
        overflow: 'hidden',
      }}
    >
      {/* Subtle Read-Only Banner */}
      <div
        style={{
          height: 24,
          padding: '0 12px',
          background: 'rgba(249, 115, 22, 0.08)',
          borderBottom: '1px solid rgba(249, 115, 22, 0.15)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: 10,
          color: '#f97316',
          userSelect: 'none',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
          <span>🔒</span>
          <span>{filename}</span>
          <span style={{ opacity: 0.5 }}>— Generated Document (Read Only)</span>
        </div>
        <span style={{ fontSize: 9, opacity: 0.7, fontFamily: 'monospace' }}>
          Stateless Compiler Pipeline
        </span>
      </div>

      <div style={{ flex: 1, position: 'relative' }}>
        <MonacoEditor
          height="100%"
          language={language}
          theme={monacoTheme}
          value={content}
          options={{
            readOnly: true,
            minimap: { enabled: true },
            fontSize: 13,
            lineNumbers: 'on',
            scrollBeyondLastLine: false,
            automaticLayout: true,
            fontFamily: 'Consolas, "Courier New", monospace',
            padding: { top: 12, bottom: 12 },
          }}
        />
      </div>
    </div>
  )
}
