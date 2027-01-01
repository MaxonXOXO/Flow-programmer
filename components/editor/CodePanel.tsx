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
  ChevronDown,
  ChevronRight,
  ShieldCheck,
  Upload,
  Terminal,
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
    selectedNodeId,
    setSelectedNode,
    focusNodeOnCanvas,
    openDocument,
    setActiveDocument,
  } = useFlowStore()

  const containerRef = useRef<HTMLDivElement>(null)
  const mainEditorRef = useRef<any>(null)
  const monacoRef = useRef<any>(null)
  const decorationsRef = useRef<string[]>([])
  const sourceMapRef = useRef<Array<{ nodeId: string; startLine: number; endLine: number }>>([])
  const [isCompactToolbar, setIsCompactToolbar] = useState(false)
  const [compileResult, setCompileResult] = useState<CompileResult | null>(null)
  const [reverseDiagnostics, setReverseDiagnostics] = useState<CompilerDiagnostic[]>([])
  const [verifyDiagnostics, setVerifyDiagnostics] = useState<CompilerDiagnostic[]>([])
  const [syncBanner, setSyncBanner] = useState<{ text: string; isError: boolean } | null>(null)
  const [showFileTree, setShowFileTree] = useState(true)
  const [showManifestFiles, setShowManifestFiles] = useState(false)
  const [generatedSketch, setGeneratedSketch] = useState<{ main: string; files: Record<string, string> }>({
    main: '',
    files: {},
  })
  const [activeTab, setActiveTab] = useState<string>('ino')
  const [bottomTab, setBottomTab] = useState<'diagnostics' | 'dependencies' | 'build'>('diagnostics')
  const [copied, setCopied] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [flashing, setFlashing] = useState(false)
  const [ports, setPorts] = useState<Array<{ address: string; protocol: string; boardName?: string; fqbn?: string }>>([])
  const [selectedPort, setSelectedPort] = useState<string>('')
  const [buildOutput, setBuildOutput] = useState<{
    status: 'ok' | 'error' | 'unavailable'
    title: string
    output: string
  } | null>(null)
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
    setVerifyDiagnostics([])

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

  const resolveCanvasNodeId = useCallback(
    (rawNodeId: string): string | null => {
      if (!rawNodeId) return null
      if (flowNodes.some((n) => n.id === rawNodeId)) return rawNodeId
      if (schemaNodes.some((n) => n.id === rawNodeId)) return rawNodeId
      for (const sfId of Object.keys(subFlows)) {
        if (subFlows[sfId].nodes.some((n) => n.id === rawNodeId)) return rawNodeId
      }
      // Expanded component subflow statements use `${componentNodeId}_${innerNodeId}`
      const prefixFlow = flowNodes.find((n) => rawNodeId.startsWith(`${n.id}_`))
      if (prefixFlow) return prefixFlow.id
      const prefixSchema = schemaNodes.find((n) => rawNodeId.startsWith(`${n.id}_`))
      if (prefixSchema) return prefixSchema.id
      return null
    },
    [flowNodes, schemaNodes, subFlows]
  )

  const resolveCanvasNodeIdRef = useRef(resolveCanvasNodeId)
  useEffect(() => {
    resolveCanvasNodeIdRef.current = resolveCanvasNodeId
  }, [resolveCanvasNodeId])

  useEffect(() => {
    sourceMapRef.current = compileResult?.generatedCode?.sourceMap || []
  }, [compileResult])

  // Canvas → Code highlight
  useEffect(() => {
    const editor = mainEditorRef.current
    const monaco = monacoRef.current
    if (!editor || !monaco || activeTab !== 'ino') return

    const sourceMap = compileResult?.generatedCode?.sourceMap || []
    if (!selectedNodeId || sourceMap.length === 0) {
      decorationsRef.current = editor.deltaDecorations(decorationsRef.current, [])
      return
    }

    const matches = sourceMap.filter(
      (entry) =>
        entry.nodeId === selectedNodeId ||
        entry.nodeId.startsWith(`${selectedNodeId}_`)
    )

    if (matches.length === 0) {
      decorationsRef.current = editor.deltaDecorations(decorationsRef.current, [])
      return
    }

    decorationsRef.current = editor.deltaDecorations(
      decorationsRef.current,
      matches.map((entry) => ({
        range: new monaco.Range(entry.startLine, 1, entry.endLine, 1),
        options: {
          isWholeLine: true,
          className: 'flow-node-code-highlight',
          glyphMarginClassName: 'flow-node-code-glyph',
        },
      }))
    )

    editor.revealLineInCenterIfOutsideViewport(matches[0].startLine)
  }, [selectedNodeId, compileResult, activeTab])

  const diagnostics = useMemo(
    () => [
      ...(compileResult?.diagnostics || []),
      ...reverseDiagnostics,
      ...verifyDiagnostics,
    ],
    [compileResult, reverseDiagnostics, verifyDiagnostics]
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

  const resolveTargetFqbn = (): string => {
    const yaml = manifestFiles['sketch.yaml']
    if (yaml) {
      const match = yaml.match(/default_fqbn:\s*([^\s]+)/)
      if (match?.[1]) return match[1].trim()
    }
    const fallbacks: Record<string, string> = {
      arduino_uno: 'arduino:avr:uno',
      arduino_mega: 'arduino:avr:mega',
      esp32: 'esp32:esp32:esp32',
      nodemcu_v2: 'esp8266:esp8266:nodemcuv2',
    }
    return fallbacks[boardId] || 'arduino:avr:uno'
  }

  const refreshPorts = useCallback(async () => {
    try {
      const res = await fetch('/api/upload')
      const data = await res.json()
      if (!data.available) {
        setBuildOutput({
          status: 'unavailable',
          title: 'arduino-cli unavailable',
          output: data.reason || 'Install arduino-cli on the host machine to detect ports and flash hardware.',
        })
        setBottomTab('build')
        return []
      }
      const detected = Array.isArray(data.ports) ? data.ports : []
      setPorts(detected)
      if (detected.length > 0 && !detected.some((p: any) => p.address === selectedPort)) {
        setSelectedPort(detected[0].address)
      }
      return detected
    } catch (err: any) {
      setBuildOutput({
        status: 'error',
        title: 'Port scan failed',
        output: err?.message || String(err),
      })
      setBottomTab('build')
      return []
    }
  }, [selectedPort])

  const handleVerify = async () => {
    if (!generatedSketch.main.trim() || verifying) return
    setVerifying(true)
    setBottomTab('build')
    setBuildOutput({ status: 'ok', title: 'Verifying...', output: `Running arduino-cli compile for ${resolveTargetFqbn()}...` })
    try {
      const res = await fetch('/api/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fqbn: resolveTargetFqbn(),
          sketch: generatedSketch.main,
          files: generatedSketch.files,
          sketchYaml: manifestFiles['sketch.yaml'],
        }),
      })
      const data = await res.json()
      if (!data.available) {
        setBuildOutput({
          status: 'unavailable',
          title: 'arduino-cli unavailable',
          output: data.reason || 'Install arduino-cli locally or configure ARDUINO_VERIFY_WORKER_URL.',
        })
      } else {
        const combined = [data.stdout, data.stderr].filter(Boolean).join('\n').trim()
        if (data.success) {
          setVerifyDiagnostics([])
        } else if (combined) {
          const parsedVerifyDiags: CompilerDiagnostic[] = []
          const sm = compileResult?.generatedCode?.sourceMap || []
          const diagRegex = /sketch\.ino:(\d+):(\d+):\s*(error|warning):\s*(.+)/g
          let m: RegExpExecArray | null
          while ((m = diagRegex.exec(combined)) !== null) {
            const lineNum = parseInt(m[1], 10)
            const severity: 'error' | 'warning' = m[3] === 'warning' ? 'warning' : 'error'
            const message = m[4].trim()
            const candidates = sm.filter(
              (entry) => entry.startLine <= lineNum && lineNum <= entry.endLine
            )
            candidates.sort(
              (a, b) => (a.endLine - a.startLine) - (b.endLine - b.startLine)
            )
            const matchedNodeId = candidates[0]
              ? resolveCanvasNodeId(candidates[0].nodeId) || candidates[0].nodeId
              : undefined
            parsedVerifyDiags.push({
              code: severity === 'warning' ? 'ARDUINO_CLI_WARNING' : 'ARDUINO_CLI_ERROR',
              severity,
              stage: 'backend',
              message: `sketch.ino:${lineNum}: ${message}`,
              ...(matchedNodeId ? { source: { nodeId: matchedNodeId } } : {}),
            })
          }
          setVerifyDiagnostics(parsedVerifyDiags)
        }
        setBuildOutput({
          status: data.success ? 'ok' : 'error',
          title: data.success ? 'Verify succeeded' : 'Verify failed',
          output: combined || (data.success ? 'Compilation finished with no errors.' : 'Compilation failed.'),
        })
      }
    } catch (err: any) {
      setBuildOutput({
        status: 'error',
        title: 'Verify request failed',
        output: err?.message || String(err),
      })
    } finally {
      setVerifying(false)
    }
  }

  const handleFlash = async () => {
    if (!generatedSketch.main.trim() || flashing) return
    let portToUse = selectedPort
    if (!portToUse) {
      const detected = await refreshPorts()
      if (detected.length === 0) {
        setBuildOutput((prev) =>
          prev?.status === 'unavailable'
            ? prev
            : {
                status: 'error',
                title: 'No serial port selected',
                output: 'Connect a board via USB and click Flash again to upload.',
              }
        )
        setBottomTab('build')
        return
      }
      portToUse = detected[0].address
    }

    setFlashing(true)
    setBottomTab('build')
    setBuildOutput({
      status: 'ok',
      title: `Flashing ${portToUse}...`,
      output: `Uploading ${resolveTargetFqbn()} to ${portToUse}...`,
    })
    try {
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fqbn: resolveTargetFqbn(),
          port: portToUse,
          sketch: generatedSketch.main,
          files: generatedSketch.files,
          sketchYaml: manifestFiles['sketch.yaml'],
        }),
      })
      const data = await res.json()
      if (!data.available) {
        setBuildOutput({
          status: 'unavailable',
          title: 'arduino-cli unavailable',
          output: data.reason || 'Install arduino-cli on the host machine to upload firmware.',
        })
      } else {
        const combined = [data.stdout, data.stderr].filter(Boolean).join('\n').trim()
        setBuildOutput({
          status: data.success ? 'ok' : 'error',
          title: data.success ? `Flashed ${portToUse}` : 'Flash failed',
          output: combined || (data.success ? 'Upload complete.' : 'Upload failed.'),
        })
      }
    } catch (err: any) {
      setBuildOutput({
        status: 'error',
        title: 'Flash request failed',
        output: err?.message || String(err),
      })
    } finally {
      setFlashing(false)
    }
  }

  const editorTabs = [
    {
      key: 'ino',
      label: 'sketch.ino',
      icon: <FileCode className="w-3.5 h-3.5" style={{ color: activeTab === 'ino' ? 'var(--color-accent)' : 'var(--color-text-dim)' }} />,
    },
    ...Object.keys(generatedSketch.files).map((fileName) => {
      const tabKey = `fn:${fileName}`
      return {
        key: tabKey,
        label: fileName,
        icon: <FileCode className="w-3.5 h-3.5" style={{ color: activeTab === tabKey ? 'var(--color-accent)' : 'var(--color-text-dim)' }} />,
      }
    }),
    ...(activeTab.startsWith('manifest:') && manifestFiles[activeTab.slice(9)]
      ? [
          {
            key: activeTab,
            label: activeTab.slice(9),
            icon: <Package className="w-3.5 h-3.5" style={{ color: 'var(--color-accent)' }} />,
          },
        ]
      : []),
    {
      key: 'json',
      label: 'diagram.json',
      icon: <FileJson className="w-3.5 h-3.5" style={{ color: activeTab === 'json' ? 'var(--color-accent)' : 'var(--color-text-dim)' }} />,
    },
    {
      key: 'md',
      label: 'wiring.md',
      icon: <FileText className="w-3.5 h-3.5" style={{ color: activeTab === 'md' ? 'var(--color-accent)' : 'var(--color-text-dim)' }} />,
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
              className="font-mono"
              style={{
                fontSize: 10.5,
                color: syncBanner.isError ? 'var(--color-danger)' : 'var(--color-success)',
                marginRight: 4,
                whiteSpace: 'nowrap',
              }}
            >
              {syncBanner.text}
            </span>
          )}
          <button
            type="button"
            onClick={handleVerify}
            disabled={!generatedSketch.main.trim() || verifying}
            title="Verify sketch with arduino-cli"
            aria-label="Verify sketch"
            className="ui-topbar-btn"
            style={{
              height: 26,
              width: isCompactToolbar ? 26 : undefined,
              padding: isCompactToolbar ? 0 : '0 8px',
              justifyContent: 'center',
              borderColor: 'var(--color-border)',
              opacity: !generatedSketch.main.trim() || verifying ? 0.5 : 1,
              cursor: !generatedSketch.main.trim() || verifying ? 'not-allowed' : 'pointer',
              flexShrink: 0,
            }}
          >
            <ShieldCheck className="w-3 h-3" style={{ color: 'var(--color-text-dim)' }} />
            {!isCompactToolbar && (verifying ? 'Verifying...' : 'Verify')}
          </button>
          {ports.length > 0 && !isCompactToolbar && (
            <select
              value={selectedPort}
              onChange={(e) => setSelectedPort(e.target.value)}
              aria-label="Serial port"
              className="font-mono"
              style={{
                height: 26,
                background: 'var(--color-bg-input)',
                border: '1px solid var(--color-border)',
                borderRadius: 5,
                color: 'var(--color-text-bright)',
                fontSize: 11,
                padding: '0 6px',
                maxWidth: 130,
              }}
            >
              {ports.map((p) => (
                <option key={p.address} value={p.address}>
                  {p.address}{p.boardName ? ` (${p.boardName})` : ''}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={handleFlash}
            disabled={!generatedSketch.main.trim() || flashing}
            title="Upload firmware to connected board"
            aria-label="Flash firmware"
            className="ui-topbar-btn"
            style={{
              height: 26,
              width: isCompactToolbar ? 26 : undefined,
              padding: isCompactToolbar ? 0 : '0 8px',
              justifyContent: 'center',
              borderColor: 'var(--color-border)',
              opacity: !generatedSketch.main.trim() || flashing ? 0.5 : 1,
              cursor: !generatedSketch.main.trim() || flashing ? 'not-allowed' : 'pointer',
              flexShrink: 0,
            }}
          >
            <Upload className="w-3 h-3" style={{ color: 'var(--color-accent)' }} />
            {!isCompactToolbar && (flashing ? 'Flashing...' : 'Flash')}
          </button>
          <button
            type="button"
            onClick={handleSyncToCanvas}
            disabled={!isSyncEnabled}
            title="Sync to canvas (parse C++ back into Flow & Schema)"
            aria-label="Sync to canvas"
            className="ui-topbar-btn"
            style={{
              height: 26,
              width: isCompactToolbar ? 26 : undefined,
              padding: isCompactToolbar ? 0 : '0 9px',
              justifyContent: 'center',
              borderColor: 'var(--color-border)',
              cursor: isSyncEnabled ? 'pointer' : 'not-allowed',
              opacity: isSyncEnabled ? 1 : 0.45,
              flexShrink: 0,
            }}
          >
            <ArrowLeftRight className="w-3 h-3" style={{ color: 'var(--color-text-dim)' }} />
            {!isCompactToolbar && 'Sync to canvas'}
          </button>
          <button
            type="button"
            onClick={handleCopyToClipboard}
            title={copied ? 'Copied' : 'Copy'}
            aria-label={copied ? 'Copied' : 'Copy'}
            className="ui-topbar-btn"
            style={{
              height: 26,
              width: isCompactToolbar ? 26 : undefined,
              padding: isCompactToolbar ? 0 : '0 8px',
              justifyContent: 'center',
              borderColor: 'var(--color-border)',
              color: copied ? 'var(--color-success)' : undefined,
              flexShrink: 0,
            }}
          >
            <Copy className="w-3 h-3" />
            {!isCompactToolbar && (copied ? 'Copied' : 'Copy')}
          </button>
          <button
            type="button"
            onClick={handleExport}
            title="Download file"
            aria-label="Download file"
            style={{
              background: 'var(--color-accent)',
              border: 'none',
              color: '#ffffff',
              fontSize: 11.5,
              width: isCompactToolbar ? 26 : undefined,
              height: 26,
              padding: isCompactToolbar ? 0 : '0 10px',
              borderRadius: 5,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 5,
              fontWeight: 600,
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            <Download className="w-3 h-3" />
            {!isCompactToolbar && 'Download'}
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close code panel"
              className="ui-icon-btn"
              style={{ padding: 4 }}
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
                padding: '8px 12px 6px',
                fontSize: 11,
                fontWeight: 600,
                color: 'var(--color-text-dim)',
              }}
            >
              Files
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', padding: '0 4px', gap: 1 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '5px 8px',
                  fontSize: 11.5,
                  color: 'var(--color-text-normal)',
                  fontWeight: 500,
                }}
              >
                <Folder className="w-3.5 h-3.5" style={{ color: 'var(--color-text-dim)' }} /> src
              </div>

              <button
                type="button"
                onClick={() => setActiveTab('ino')}
                className={activeTab !== 'ino' ? 'ui-hover-surface' : undefined}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '5px 8px 5px 22px',
                  background: activeTab === 'ino' ? 'var(--color-bg-hover)' : 'transparent',
                  border: 'none',
                  borderRadius: 4,
                  width: '100%',
                  textAlign: 'left',
                  fontSize: 11,
                  fontFamily: 'var(--font-mono)',
                  color: activeTab === 'ino' ? 'var(--color-text-bright)' : 'var(--color-text-normal)',
                  cursor: 'pointer',
                }}
              >
                <FileCode className="w-3.5 h-3.5 shrink-0" style={{ color: activeTab === 'ino' ? 'var(--color-accent)' : 'var(--color-text-dim)' }} /> sketch.ino
              </button>

              {Object.keys(generatedSketch.files).map((fileName) => {
                const tabKey = `fn:${fileName}`
                const isActive = activeTab === tabKey
                return (
                  <button
                    type="button"
                    key={fileName}
                    onClick={() => setActiveTab(tabKey)}
                    className={!isActive ? 'ui-hover-surface' : undefined}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '5px 8px 5px 22px',
                      background: isActive ? 'var(--color-bg-hover)' : 'transparent',
                      border: 'none',
                      borderRadius: 4,
                      width: '100%',
                      textAlign: 'left',
                      fontSize: 11,
                      fontFamily: 'var(--font-mono)',
                      color: isActive ? 'var(--color-text-bright)' : 'var(--color-text-normal)',
                      cursor: 'pointer',
                    }}
                  >
                    <FileCode className="w-3.5 h-3.5 shrink-0" style={{ color: isActive ? 'var(--color-accent)' : 'var(--color-text-dim)' }} /> {fileName}
                  </button>
                )
              })}

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 8px 4px',
                  fontSize: 11.5,
                  color: 'var(--color-text-normal)',
                  fontWeight: 500,
                }}
              >
                <Folder className="w-3.5 h-3.5" style={{ color: 'var(--color-text-dim)' }} /> docs
              </div>

              <button
                type="button"
                onClick={() => setActiveTab('json')}
                className={activeTab !== 'json' ? 'ui-hover-surface' : undefined}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '5px 8px 5px 22px',
                  background: activeTab === 'json' ? 'var(--color-bg-hover)' : 'transparent',
                  border: 'none',
                  borderRadius: 4,
                  width: '100%',
                  textAlign: 'left',
                  fontSize: 11,
                  fontFamily: 'var(--font-mono)',
                  color: activeTab === 'json' ? 'var(--color-text-bright)' : 'var(--color-text-normal)',
                  cursor: 'pointer',
                }}
              >
                <FileJson className="w-3.5 h-3.5 shrink-0" style={{ color: activeTab === 'json' ? 'var(--color-accent)' : 'var(--color-text-dim)' }} /> diagram.json
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('md')}
                className={activeTab !== 'md' ? 'ui-hover-surface' : undefined}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '5px 8px 5px 22px',
                  background: activeTab === 'md' ? 'var(--color-bg-hover)' : 'transparent',
                  border: 'none',
                  borderRadius: 4,
                  width: '100%',
                  textAlign: 'left',
                  fontSize: 11,
                  fontFamily: 'var(--font-mono)',
                  color: activeTab === 'md' ? 'var(--color-text-bright)' : 'var(--color-text-normal)',
                  cursor: 'pointer',
                }}
              >
                <FileText className="w-3.5 h-3.5 shrink-0" style={{ color: activeTab === 'md' ? 'var(--color-accent)' : 'var(--color-text-dim)' }} /> wiring.md
              </button>

              {Object.keys(manifestFiles).length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowManifestFiles((v) => !v)}
                    className="ui-hover-surface"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '7px 8px 5px',
                      marginTop: 4,
                      borderTop: '1px solid var(--color-border-subtle)',
                      background: 'transparent',
                      borderLeft: 'none',
                      borderRight: 'none',
                      borderBottom: 'none',
                      borderRadius: 0,
                      width: '100%',
                      fontSize: 11,
                      color: 'var(--color-text-dim)',
                      fontWeight: 500,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    {showManifestFiles ? (
                      <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span style={{ flex: 1 }}>Build manifest</span>
                    <span className="font-mono tabular-nums" style={{ fontSize: 10, color: 'var(--color-text-muted)' }}>
                      {Object.keys(manifestFiles).length}
                    </span>
                  </button>
                  {showManifestFiles &&
                    Object.keys(manifestFiles).map((fileName) => {
                      const tabKey = `manifest:${fileName}`
                      const isActive = activeTab === tabKey
                      return (
                        <button
                          type="button"
                          key={fileName}
                          onClick={() => setActiveTab(tabKey)}
                          className={!isActive ? 'ui-hover-surface' : undefined}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '5px 8px 5px 22px',
                            background: isActive ? 'var(--color-bg-hover)' : 'transparent',
                            border: 'none',
                            borderRadius: 4,
                            width: '100%',
                            textAlign: 'left',
                            fontSize: 11,
                            fontFamily: 'var(--font-mono)',
                            color: isActive ? 'var(--color-text-bright)' : 'var(--color-text-normal)',
                            cursor: 'pointer',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <Package className="w-3.5 h-3.5 shrink-0" style={{ color: isActive ? 'var(--color-accent)' : 'var(--color-text-dim)' }} /> {fileName}
                        </button>
                      )
                    })}
                </>
              )}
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
                  onMount={(editor, monaco) => {
                    mainEditorRef.current = editor
                    monacoRef.current = monaco
                    editor.onMouseDown((e: any) => {
                      const lineNumber = e?.target?.position?.lineNumber
                      if (!lineNumber) return
                      const sm = sourceMapRef.current
                      if (!sm || sm.length === 0) return
                      const candidates = sm.filter(
                        (entry) => entry.startLine <= lineNumber && lineNumber <= entry.endLine
                      )
                      if (candidates.length === 0) return
                      candidates.sort(
                        (a, b) => (a.endLine - a.startLine) - (b.endLine - b.startLine)
                      )
                      const resolved = resolveCanvasNodeIdRef.current(candidates[0].nodeId)
                      if (resolved) {
                        setSelectedNode(resolved)
                        focusNodeOnCanvas(resolved)
                      }
                    })
                  }}
                  options={{
                    fontSize: 12,
                    fontFamily: 'var(--font-mono)',
                    minimap: { enabled: true },
                    scrollBeyondLastLine: false,
                    lineNumbers: 'on',
                    glyphMargin: true,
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
                    type="button"
                    onClick={() => setBottomTab('diagnostics')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                      height: 30,
                      padding: '0 10px',
                      background: 'transparent',
                      border: 'none',
                      borderBottom:
                        bottomTab === 'diagnostics' ? '2px solid var(--color-accent)' : '2px solid transparent',
                      color:
                        bottomTab === 'diagnostics' ? 'var(--color-text-bright)' : 'var(--color-text-dim)',
                      cursor: 'pointer',
                      fontSize: 11,
                      fontWeight: 500,
                    }}
                  >
                    <AlertCircle className="w-3.5 h-3.5" style={{ color: errorCount > 0 ? 'var(--color-danger)' : 'var(--color-text-dim)' }} />
                    Diagnostics ({diagnostics.length})
                    {errorCount > 0 && (
                      <span className="font-mono tabular-nums" style={{ color: 'var(--color-danger)', fontSize: 10 }}>
                        {errorCount} err
                      </span>
                    )}
                    {warningCount > 0 && (
                      <span className="font-mono tabular-nums" style={{ color: 'var(--color-warning)', fontSize: 10 }}>
                        {warningCount} warn
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setBottomTab('dependencies')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                      height: 30,
                      padding: '0 10px',
                      background: 'transparent',
                      border: 'none',
                      borderBottom:
                        bottomTab === 'dependencies' ? '2px solid var(--color-accent)' : '2px solid transparent',
                      color:
                        bottomTab === 'dependencies' ? 'var(--color-text-bright)' : 'var(--color-text-dim)',
                      cursor: 'pointer',
                      fontSize: 11,
                      fontWeight: 500,
                    }}
                  >
                    <Package className="w-3.5 h-3.5" style={{ color: 'var(--color-text-dim)' }} />
                    Dependencies
                  </button>

                  <button
                    type="button"
                    onClick={() => setBottomTab('build')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                      height: 30,
                      padding: '0 10px',
                      background: 'transparent',
                      border: 'none',
                      borderBottom:
                        bottomTab === 'build' ? '2px solid var(--color-accent)' : '2px solid transparent',
                      color:
                        bottomTab === 'build' ? 'var(--color-text-bright)' : 'var(--color-text-dim)',
                      cursor: 'pointer',
                      fontSize: 11,
                      fontWeight: 500,
                    }}
                  >
                    <Terminal className="w-3.5 h-3.5" style={{ color: 'var(--color-text-dim)' }} />
                    Build output
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {compileResult?.success && (
                    <span style={{ color: 'var(--color-success)', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11 }}>
                      <CheckCircle2 className="w-3 h-3" /> Ready
                    </span>
                  )}
                  {compileResult && !compileResult.success && (
                    <span className="tabular-nums" style={{ color: 'var(--color-danger)', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11 }}>
                      <AlertCircle className="w-3 h-3" /> {errorCount} {errorCount === 1 ? 'error' : 'errors'}
                    </span>
                  )}
                </div>
              </div>

              {/* Bottom Tab Content */}
              <div style={{ flex: 1, overflowY: 'auto', padding: 0, fontSize: 11 }}>
                {bottomTab === 'diagnostics' && (
                  diagnostics.length === 0 ? (
                    <div style={{ color: 'var(--color-text-dim)', padding: '12px 14px', fontFamily: 'var(--font-sans)' }}>
                      No issues.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      {diagnostics.map((diag, idx) => {
                        const nodeId = getDiagnosticNodeId(diag)
                        const isErr = diag.severity === 'error'
                        const isWarn = diag.severity === 'warning'
                        const accentColor = isErr ? 'var(--color-danger)' : isWarn ? 'var(--color-warning)' : 'var(--color-analog)'

                        return (
                          <div
                            key={`${diag.code}-${idx}`}
                            style={{
                              display: 'flex',
                              alignItems: 'flex-start',
                              justifyContent: 'space-between',
                              gap: 12,
                              padding: '7px 14px',
                              borderTop: idx === 0 ? 'none' : '1px solid var(--color-border-subtle)',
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
                                <div style={{ color: 'var(--color-text-bright)', lineHeight: 1.4, fontFamily: 'var(--font-sans)' }}>
                                  {diag.message}
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 10, color: 'var(--color-text-muted)' }}>
                                  <span style={{ color: accentColor, fontWeight: 500 }}>{diag.severity}</span>
                                  <span>{diag.stage}</span>
                                  <span className="font-mono">{diag.code}</span>
                                  {diag.hint && (
                                    <span style={{ color: 'var(--color-text-dim)', fontFamily: 'var(--font-sans)' }}>
                                      Hint: {diag.hint}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {nodeId && (
                              <button
                                type="button"
                                onClick={() => handleFocusDiagnosticNode(diag)}
                                title={`Focus node ${nodeId} on canvas`}
                                className="ui-topbar-btn"
                                style={{
                                  height: 22,
                                  padding: '0 7px',
                                  fontSize: 10,
                                  borderColor: 'var(--color-border)',
                                  color: 'var(--color-accent)',
                                  flexShrink: 0,
                                }}
                              >
                                <Crosshair className="w-3 h-3" />
                                Focus
                              </button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )
                )}

                {bottomTab === 'dependencies' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', height: '100%' }}>
                    <div style={{ borderRight: '1px solid var(--color-border)', padding: '10px 14px' }}>
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          color: 'var(--color-text-bright)',
                          fontFamily: 'var(--font-sans)',
                          marginBottom: 8,
                        }}
                      >
                        Dependencies
                      </div>
                      {dependencies ? (
                        <div style={{ display: 'flex', flexDirection: 'column', fontSize: 11 }}>
                          {[
                            ['Includes', dependencies.includes.length > 0 ? dependencies.includes.join(', ') : 'None'],
                            [
                              'Libraries',
                              dependencies.libraries.length > 0
                                ? dependencies.libraries
                                    .map((lib) => `${lib.name}${lib.version ? `@${lib.version}` : ''}`)
                                    .join(', ')
                                : 'Standard core',
                            ],
                            [
                              'Runtime',
                              dependencies.runtimeRequirements.length > 0
                                ? dependencies.runtimeRequirements.join(', ')
                                : 'None',
                            ],
                          ].map(([k, v], idx) => (
                            <div
                              key={k}
                              style={{
                                display: 'grid',
                                gridTemplateColumns: '84px 1fr',
                                gap: 8,
                                padding: '4px 0',
                                borderTop: idx === 0 ? 'none' : '1px solid var(--color-border-subtle)',
                              }}
                            >
                              <span style={{ color: 'var(--color-text-dim)', fontFamily: 'var(--font-sans)' }}>{k}</span>
                              <span style={{ color: 'var(--color-text-normal)', wordBreak: 'break-word' }}>{v}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div style={{ color: 'var(--color-text-muted)', fontSize: 11, fontFamily: 'var(--font-sans)' }}>
                          Available after compilation succeeds.
                        </div>
                      )}
                    </div>

                    <div style={{ padding: '10px 14px' }}>
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          color: 'var(--color-text-bright)',
                          fontFamily: 'var(--font-sans)',
                          marginBottom: 8,
                        }}
                      >
                        Build manifest
                      </div>
                      {buildManifest ? (
                        <div style={{ display: 'flex', flexDirection: 'column', fontSize: 11 }}>
                          {[
                            ['Entrypoint', buildManifest.entrypoint],
                            [
                              'Toolchain',
                              `${buildManifest.toolchain.framework} / ${buildManifest.toolchain.compiler}${
                                buildManifest.toolchain.uploadProtocol ? ` / ${buildManifest.toolchain.uploadProtocol}` : ''
                              }`,
                            ],
                            ['Files', Object.keys(buildManifest.files).join(', ')],
                          ].map(([k, v], idx) => (
                            <div
                              key={k}
                              style={{
                                display: 'grid',
                                gridTemplateColumns: '84px 1fr',
                                gap: 8,
                                padding: '4px 0',
                                borderTop: idx === 0 ? 'none' : '1px solid var(--color-border-subtle)',
                              }}
                            >
                              <span style={{ color: 'var(--color-text-dim)', fontFamily: 'var(--font-sans)' }}>{k}</span>
                              <span style={{ color: 'var(--color-text-normal)', wordBreak: 'break-word' }}>{v}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div style={{ color: 'var(--color-text-muted)', fontSize: 11, fontFamily: 'var(--font-sans)' }}>
                          Fix compiler errors to generate manifest.
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {bottomTab === 'build' && (
                  <div style={{ padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {!buildOutput ? (
                      <div style={{ color: 'var(--color-text-muted)', fontFamily: 'var(--font-sans)' }}>
                        Run Verify or Flash to see arduino-cli output here.
                      </div>
                    ) : (
                      <>
                        <div
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            fontFamily: 'var(--font-sans)',
                            color:
                              buildOutput.status === 'ok'
                                ? 'var(--color-success)'
                                : buildOutput.status === 'error'
                                  ? 'var(--color-danger)'
                                  : 'var(--color-warning)',
                          }}
                        >
                          {buildOutput.title}
                        </div>
                        <pre
                          className="font-mono"
                          style={{
                            margin: 0,
                            whiteSpace: 'pre-wrap',
                            wordBreak: 'break-word',
                            fontSize: 10.5,
                            lineHeight: 1.45,
                            color: 'var(--color-text-normal)',
                          }}
                        >
                          {buildOutput.output}
                        </pre>
                      </>
                    )}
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
