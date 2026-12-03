'use client'

import { useEffect, useMemo, useState, useCallback } from 'react'
import dynamic from 'next/dynamic'
import { useFlowStore } from '@/store/userFlowStore'
import { buildCompileRequestFromState } from '@/store/compileRequest'
import { compile, type CompileResult } from '@/lib/compiler/api'
import type { CompilerDiagnostic } from '@/lib/compiler/diagnostics/types'
import { CPPLexer, CPPParser } from '@/lib/ir/cppParser'
import { IRToFlowLayout } from '@/lib/ir/layout'
import {
  FileCode,
  FileJson,
  FileText,
  Folder,
  Copy,
  Download,
  X,
  Terminal,
  Play,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Info,
  RefreshCw,
  Package,
  Crosshair,
  Wrench,
} from 'lucide-react'

import ArduinoIcon from '@/components/Customkit/ArduinoIcon'
import { getBoard, getTarget, getMCU } from '@/lib/registry/boards'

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

export default function CodePanel({ onClose }: { onClose: () => void }) {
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
    focusNodeOnCanvas,
    openDocument,
    setActiveDocument,
  } = useFlowStore()

  const [compileResult, setCompileResult] = useState<CompileResult | null>(null)
  const [generatedSketch, setGeneratedSketch] = useState<{ main: string; files: Record<string, string> }>({
    main: '',
    files: {},
  })
  const [activeTab, setActiveTab] = useState<string>('ino')
  const [bottomTab, setBottomTab] = useState<'diagnostics' | 'dependencies' | 'terminal'>('diagnostics')
  const [verifyStatus, setVerifyStatus] = useState<'idle' | 'compiling' | 'success' | 'error'>('idle')
  const [terminalLog, setTerminalLog] = useState<string[]>(['Flow-IDE Compiler Pipeline Ready.'])

  const boardId = project?.hardware?.boardId || project?.platform || ''
  const targetId = project?.hardware?.targetId || ''
  const boardDef = boardId ? getBoard(boardId) : undefined
  const targetDef = targetId ? getTarget(targetId) : undefined
  const mcu = boardDef?.mcuId ? getMCU(boardDef.mcuId) : undefined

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

    if (result.generatedCode) {
      setGeneratedSketch({
        main: result.generatedCode.main,
        files: { ...result.generatedCode.files },
      })
    } else {
      setGeneratedSketch({ main: '', files: {} })
    }

    const hw = result.hardware
    const mcuName =
      mcu?.name ||
      (typeof boardDef?.mcu === 'string' ? boardDef.mcu : boardDef?.mcu?.name) ||
      hw?.mcuId ||
      'Unresolved MCU'

    const errorCount = result.diagnostics.filter((d) => d.severity === 'error').length
    const warningCount = result.diagnostics.filter((d) => d.severity === 'warning').length
    const infoCount = result.diagnostics.filter((d) => d.severity === 'info').length

    const logs: string[] = [
      `Board: ${hw?.boardName || boardDef?.name || boardId || 'Unconfigured'} | MCU: ${mcuName} | Target: ${hw?.targetName || targetDef?.name || targetId || 'Unconfigured'}`,
      `Compile finished (${result.success ? 'SUCCESS' : 'FAILED'}): ${errorCount} errors, ${warningCount} warnings, ${infoCount} info.`,
    ]

    result.diagnostics.forEach((diag) => {
      const nodeTag = getDiagnosticNodeId(diag) ? ` [node: ${getDiagnosticNodeId(diag)}]` : ''
      logs.push(`[${diag.severity.toUpperCase()}] [${diag.stage}:${diag.code}] ${diag.message}${nodeTag}`)
    })

    if (result.buildManifest) {
      logs.push(
        `[BUILD] Entrypoint: ${result.buildManifest.entrypoint} | Files: ${Object.keys(result.buildManifest.files).length} | Toolchain: ${result.buildManifest.toolchain.framework} (${result.buildManifest.toolchain.compiler})`
      )
    }

    setTerminalLog(logs)
    setVerifyStatus(result.success ? 'success' : 'error')
    return result
  }, [project, flowNodes, flowEdges, schemaNodes, schemaEdges, subFlows, subflowInstances, boardDef, targetDef, mcu, boardId, targetId])

  useEffect(() => {
    const result = runCompile()
    if (!result.success) {
      setBottomTab('diagnostics')
    }
  }, [runCompile])

  const diagnostics = compileResult?.diagnostics || []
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
      onClose()
      return
    }

    if (flowNodes.some((n) => n.id === nodeId)) {
      openDocument(
        { id: 'main_flow', title: 'Main Flow', type: 'flow', closable: false },
        true
      )
      focusNodeOnCanvas(nodeId)
      onClose()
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
        onClose()
        return
      }
    }

    for (const docId of Object.keys(subflowInstances)) {
      const inst = subflowInstances[docId]
      if (inst?.nodes?.some((n) => n.id === nodeId)) {
        setActiveDocument(docId)
        focusNodeOnCanvas(nodeId)
        onClose()
        return
      }
    }

    focusNodeOnCanvas(nodeId)
    onClose()
  }

  const handleSyncCodeToCanvas = () => {
    try {
      const lexer = new CPPLexer(generatedSketch.main)
      const tokens = lexer.tokenize()
      const parser = new CPPParser(tokens)
      const program = parser.parse()

      const layouter = new IRToFlowLayout()
      const { nodes: newNodes, edges: newEdges } = layouter.convert(program)

      setFlowNodes(newNodes)
      setFlowEdges(newEdges)

      setTerminalLog((prev) => [
        ...prev,
        '[SYS] Successfully parsed C++ code back to visual nodes and updated Logic Editor!',
      ])
      alert('Sync successful! Visual Logic Editor canvas has been updated.')
    } catch (e: any) {
      setTerminalLog((prev) => [
        ...prev,
        `[SYS ERROR] Reverse Parser failed: ${e.message}`,
      ])
      alert(`Reverse Parser Error: ${e.message}`)
    }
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

  const handleCopyToClipboard = () => {
    const { content, filename } = resolveActiveFilePayload()
    navigator.clipboard.writeText(content)
    setTerminalLog((prev) => [...prev, `[SYS] Copied ${filename} contents to clipboard.`])
  }

  const handleVerifyCode = () => {
    setVerifyStatus('compiling')
    runCompile()
  }

  const headerBoardLabel =
    compileResult?.hardware?.boardName ||
    boardDef?.name ||
    boardId ||
    'UNCONFIGURED'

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
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(10,10,10,0.75)',
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backdropFilter: 'blur(3px)',
      }}
    >
      <div
        style={{
          width: '84vw',
          height: '86vh',
          background: '#1a1a1a',
          border: '1px solid var(--color-border)',
          borderRadius: 8,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 12px 48px rgba(0,0,0,0.8)',
        }}
      >
        {/* Title Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            padding: '8px 12px',
            background: 'var(--color-bg-header)',
            borderBottom: '1px solid var(--color-border)',
            gap: 12,
            userSelect: 'none',
          }}
        >
          <div style={{ display: 'flex', gap: 6, marginRight: 4 }}>
            <button
              onClick={onClose}
              style={{
                width: 11,
                height: 11,
                borderRadius: '50%',
                background: '#ff5f56',
                border: 'none',
                cursor: 'pointer',
              }}
            />
            <div style={{ width: 11, height: 11, borderRadius: '50%', background: '#ffbd2e', border: 'none' }} />
            <div style={{ width: 11, height: 11, borderRadius: '50%', background: '#27c93f', border: 'none' }} />
          </div>

          <span style={{ fontSize: 11, color: 'var(--color-text-dim)', fontWeight: 600 }}>
            WORKSPACE IDE
          </span>
          <div style={{ width: 1, height: 14, background: 'var(--color-border)' }} />
          <span style={{ fontSize: 11, color: 'var(--color-text-bright)', fontFamily: 'monospace' }}>
            {project?.name || 'sketch_project'}
          </span>
          <span
            style={{
              fontSize: 9,
              background: boardId ? 'rgba(0, 196, 180, 0.1)' : 'rgba(244, 63, 94, 0.12)',
              border: `1px solid ${boardId ? 'rgba(0, 196, 180, 0.25)' : 'rgba(244, 63, 94, 0.35)'}`,
              color: boardId ? '#00c4b4' : '#fb7185',
              padding: '2px 6px',
              borderRadius: 4,
              fontFamily: 'monospace',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            {boardId.toLowerCase().includes('arduino') && <ArduinoIcon size={12} color="#00c4b4" />}
            {headerBoardLabel.toUpperCase()}
          </span>

          {targetId && (
            <span
              style={{
                fontSize: 9,
                background: 'rgba(59, 130, 246, 0.1)',
                border: '1px solid rgba(59, 130, 246, 0.25)',
                color: '#60a5fa',
                padding: '2px 6px',
                borderRadius: 4,
                fontFamily: 'monospace',
              }}
            >
              {targetId}
            </span>
          )}

          <div style={{ flex: 1 }} />

          {/* IDE Action Buttons */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              onClick={handleVerifyCode}
              disabled={verifyStatus === 'compiling'}
              style={{
                background: '#23382b',
                border: '1px solid #2d4c38',
                color: '#45b872',
                fontSize: 11,
                padding: '4px 10px',
                borderRadius: 4,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                fontWeight: 600,
              }}
            >
              {verifyStatus === 'compiling' ? (
                <RefreshCw className="w-3 h-3 animate-spin" />
              ) : (
                <Play className="w-3 h-3 fill-current" />
              )}
              Compile & Verify
            </button>
            <button
              onClick={handleSyncCodeToCanvas}
              disabled={!generatedSketch.main}
              style={{
                background: '#1d273a',
                border: '1px solid #2b3e5a',
                color: '#3d8bff',
                fontSize: 11,
                padding: '4px 10px',
                borderRadius: 4,
                cursor: generatedSketch.main ? 'pointer' : 'not-allowed',
                opacity: generatedSketch.main ? 1 : 0.5,
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                fontWeight: 600,
              }}
            >
              <RefreshCw className="w-3 h-3" /> Sync to Canvas
            </button>
            <button
              onClick={handleCopyToClipboard}
              style={{
                background: 'transparent',
                border: '1px solid var(--color-border)',
                color: 'var(--color-text-normal)',
                fontSize: 11,
                padding: '4px 8px',
                borderRadius: 4,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <Copy className="w-3 h-3" /> Copy
            </button>
            <button
              onClick={handleExport}
              style={{
                background: 'var(--color-accent)',
                border: 'none',
                color: '#151515',
                fontSize: 11,
                padding: '4px 10px',
                borderRadius: 4,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                fontWeight: 700,
              }}
            >
              <Download className="w-3 h-3 stroke-[2.5]" /> Download File
            </button>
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
          </div>
        </div>

        {/* IDE Editor Shell Split */}
        <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
          {/* IDE Explorer Sidebar */}
          <div
            style={{
              width: 210,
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
                  background: activeTab === 'ino' ? '#2d2d2d' : 'transparent',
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
                      background: activeTab === tabKey ? '#2d2d2d' : 'transparent',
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
                          background: activeTab === tabKey ? '#2d2d2d' : 'transparent',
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
                  background: activeTab === 'json' ? '#2d2d2d' : 'transparent',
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
                  background: activeTab === 'md' ? '#2d2d2d' : 'transparent',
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

          {/* Right Editor Area */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: '#1e1e1e', minWidth: 0 }}>
            {/* Editor File Tabs Row */}
            <div
              style={{
                display: 'flex',
                background: '#151515',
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
                    background: activeTab === tab.key ? '#1e1e1e' : '#151515',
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
                  theme="vs-dark"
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
                  theme="vs-dark"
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
                  theme="vs-dark"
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
                  theme="vs-dark"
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
                  theme="vs-dark"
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
                background: '#151515',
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
                  background: '#1a1a1a',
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
                      background: bottomTab === 'diagnostics' ? '#252525' : 'transparent',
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
                      background: bottomTab === 'dependencies' ? '#252525' : 'transparent',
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

                  <button
                    onClick={() => setBottomTab('terminal')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '4px 10px',
                      background: bottomTab === 'terminal' ? '#252525' : 'transparent',
                      border: 'none',
                      borderBottom:
                        bottomTab === 'terminal' ? '2px solid var(--color-accent)' : '2px solid transparent',
                      color: bottomTab === 'terminal' ? 'var(--color-text-bright)' : 'var(--color-text-dim)',
                      cursor: 'pointer',
                      fontSize: 10.5,
                      fontWeight: 600,
                    }}
                  >
                    <Terminal className="w-3.5 h-3.5" />
                    Output Terminal
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {verifyStatus === 'success' && (
                    <span style={{ color: '#45b872', display: 'flex', alignItems: 'center', gap: 3, fontSize: 10 }}>
                      <CheckCircle2 className="w-3 h-3" /> BUILD READY
                    </span>
                  )}
                  {verifyStatus === 'error' && (
                    <span style={{ color: '#ef5f5f', display: 'flex', alignItems: 'center', gap: 3, fontSize: 10 }}>
                      <AlertCircle className="w-3 h-3" /> BUILD FAILED
                    </span>
                  )}
                  {verifyStatus === 'compiling' && (
                    <span style={{ color: 'var(--color-accent)', display: 'flex', alignItems: 'center', gap: 3, fontSize: 10 }}>
                      <RefreshCw className="w-3 h-3 animate-spin" /> COMPILING...
                    </span>
                  )}
                  {bottomTab === 'terminal' && (
                    <button
                      onClick={() => setTerminalLog(['Console cleared.'])}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--color-text-dim)',
                        cursor: 'pointer',
                        fontSize: 9.5,
                      }}
                    >
                      Clear Log
                    </button>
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

                {bottomTab === 'terminal' && (
                  <div style={{ color: '#aaa', lineHeight: 1.6 }}>
                    {terminalLog.map((log, idx) => (
                      <div
                        key={idx}
                        style={{
                          color: log.startsWith('[ERROR]')
                            ? '#ef5f5f'
                            : log.startsWith('[WARNING]')
                              ? '#f59e0b'
                              : log.startsWith('[BUILD]')
                                ? '#45b872'
                                : log.startsWith('[SYS]')
                                  ? 'var(--color-accent-blue)'
                                  : '#aaa',
                        }}
                      >
                        {log}
                      </div>
                    ))}
                  </div>
                )}
              </div>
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
        background: '#1e1e1e',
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
          theme="vs-dark"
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
