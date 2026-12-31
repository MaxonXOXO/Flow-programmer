'use client'

import React, { useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import {
  ArrowRight,
  FolderOpen,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  PlusSquare,
  Play,
} from 'lucide-react'
import { decompile, type DecompileResult } from '@/lib/compiler/api'
import { useFlowStore } from '@/store/userFlowStore'
import { useSettingsStore } from '@/store/useSettingsStore'

const MonacoEditor = dynamic(() => import('@monaco-editor/react'), { ssr: false })

const SAMPLE_SKETCH = `// Paste Arduino / C++ code or drop a .ino / .cpp file
void setup() {
  pinMode(13, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  digitalWrite(13, HIGH);
  delay(500);
  digitalWrite(13, LOW);
  delay(500);
}`

export default function ReverseParsePanel() {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [source, setSource] = useState('')
  const [fileName, setFileName] = useState<string>('sketch.ino')
  const [isDragging, setIsDragging] = useState(false)
  const [result, setResult] = useState<DecompileResult | null>(null)
  const [statusMessage, setStatusMessage] = useState<{ text: string; isError: boolean } | null>(null)

  const project = useFlowStore((s) => s.project)
  const setFlowNodes = useFlowStore((s) => s.setFlowNodes)
  const setFlowEdges = useFlowStore((s) => s.setFlowEdges)
  const setSchemaNodes = useFlowStore((s) => s.setSchemaNodes)
  const setSchemaEdges = useFlowStore((s) => s.setSchemaEdges)
  const openDocument = useFlowStore((s) => s.openDocument)
  const theme = useSettingsStore((s) => s.settings.appearance.theme)
  const monacoTheme = theme === 'light' ? 'light' : 'vs-dark'

  const boardId = project?.hardware?.boardId || project?.platform || 'arduino_uno'
  const targetId = project?.hardware?.targetId || boardId

  const summary = useMemo(() => {
    if (!result?.graph) return null
    const flowNodes = result.graph.flow?.nodes || []
    const flowEdges = result.graph.flow?.edges || []
    const schemaNodes = result.graph.schema?.nodes || []
    const subFlowEntries = Object.entries(result.graph.subFlows || {})
    const componentNames = schemaNodes
      .filter((n: any) => n.type !== 'boardNode' && n.id !== 'board')
      .map((n: any) => n.data?.label || n.data?.name || n.data?.componentType || n.id)
    return {
      flowNodeCount: flowNodes.length,
      flowEdgeCount: flowEdges.length,
      componentNames,
      functionCount: subFlowEntries.length,
    }
  }, [result])

  const runAnalyze = (codeOverride?: string) => {
    const code = (codeOverride ?? source).trim()
    if (!code) {
      setStatusMessage({ text: 'Paste C++ code or open a sketch file first.', isError: true })
      return
    }
    const res = decompile({
      source: code,
      hardware: { boardId, targetId },
    })
    setResult(res)
    if (!res.success || !res.graph) {
      setStatusMessage({ text: 'Reverse parse failed — see diagnostics.', isError: true })
    } else {
      setStatusMessage({
        text: `Parsed ${res.graph.flow.nodes.length} nodes · ${res.graph.flow.edges.length} edges`,
        isError: false,
      })
    }
  }

  const handleFile = (file: File) => {
    const reader = new FileReader()
    reader.onload = (ev) => {
      const text = String(ev.target?.result || '')
      setFileName(file.name)
      setSource(text)
      runAnalyze(text)
    }
    reader.readAsText(file)
  }

  const handleApplyReplace = () => {
    if (!result?.success || !result.graph) return
    const store = useFlowStore.getState()
    store.pushHistory()
    setFlowNodes(result.graph.flow.nodes as any)
    setFlowEdges(result.graph.flow.edges as any)
    if (result.graph.schema.nodes.length > 1) {
      setSchemaNodes(result.graph.schema.nodes as any)
      setSchemaEdges(result.graph.schema.edges as any)
    }
    if (result.graph.subFlows && Object.keys(result.graph.subFlows).length > 0) {
      useFlowStore.setState((s) => ({
        subFlows: { ...s.subFlows, ...(result.graph!.subFlows as any) },
      }))
    }
    setStatusMessage({ text: 'Replaced current flow.', isError: false })
  }

  const handleApplyAsNewTab = () => {
    if (!result?.success || !result.graph) return
    const fnId = `rev-${Date.now()}`
    const tabTitle = fileName && fileName !== 'sketch.ino'
      ? fileName.replace(/\.(ino|cpp|c|h)$/i, '')
      : `Imported ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
    useFlowStore.setState((s) => ({
      subFlows: {
        ...s.subFlows,
        ...(result.graph!.subFlows as any),
        [fnId]: {
          nodes: result.graph!.flow.nodes as any,
          edges: result.graph!.flow.edges as any,
        },
      },
    }))
    if (result.graph.schema.nodes.length > 1) {
      setSchemaNodes(result.graph.schema.nodes as any)
      setSchemaEdges(result.graph.schema.edges as any)
    }
    openDocument({
      id: `subflow_${fnId}`,
      title: tabTitle,
      type: 'function',
      targetId: fnId,
    })
    setStatusMessage({ text: `Opened "${tabTitle}" in new tab.`, isError: false })
  }

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--color-bg-panel)',
        color: 'var(--color-text-normal)',
        overflow: 'hidden',
      }}
      onDragOver={(e) => {
        e.preventDefault()
        setIsDragging(true)
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setIsDragging(false)
        const file = e.dataTransfer.files?.[0]
        if (file) handleFile(file)
      }}
    >
      {/* Compact IDE Toolbar */}
      <div
        style={{
          height: 32,
          padding: '0 8px',
          borderBottom: '1px solid var(--color-border)',
          background: 'var(--color-bg-header)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
          flexShrink: 0,
        }}
      >
        <span
          className="font-mono"
          style={{
            fontSize: 11,
            color: 'var(--color-text-dim)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {fileName}
        </span>

        <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => {
              setSource(SAMPLE_SKETCH)
              setFileName('blink_example.ino')
            }}
            style={{
              height: 22,
              padding: '0 6px',
              borderRadius: 3,
              border: 'none',
              background: 'transparent',
              color: 'var(--color-text-dim)',
              fontSize: 10.5,
              cursor: 'pointer',
            }}
            className="ui-hover-surface"
          >
            Example
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Open .ino / .cpp sketch"
            className="ui-icon-btn"
            style={{ width: 22, height: 22 }}
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setSource('')
              setFileName('sketch.ino')
              setResult(null)
              setStatusMessage(null)
            }}
            title="Clear editor"
            className="ui-icon-btn"
            style={{ width: 22, height: 22 }}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <div style={{ width: 1, height: 14, background: 'var(--color-border)', margin: '0 3px' }} />
          <button
            type="button"
            onClick={() => runAnalyze()}
            title="Analyze sketch and lift to flow"
            style={{
              height: 22,
              padding: '0 8px',
              borderRadius: 4,
              border: '1px solid var(--color-border)',
              background: 'var(--color-bg-subtle)',
              color: 'var(--color-text-bright)',
              fontSize: 11,
              fontWeight: 500,
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              cursor: 'pointer',
            }}
          >
            <Play className="w-3 h-3 fill-current" style={{ color: 'var(--color-accent)' }} />
            Analyze
          </button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".ino,.cpp,.c,.h,.txt"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) handleFile(file)
          e.target.value = ''
        }}
      />

      {/* Full Monaco Editor */}
      <div
        style={{
          flex: 1,
          minHeight: 160,
          position: 'relative',
          outline: isDragging ? '1px dashed var(--color-accent)' : 'none',
          outlineOffset: -2,
        }}
      >
        <MonacoEditor
          height="100%"
          language="cpp"
          theme={monacoTheme}
          value={source}
          onChange={(val) => setSource(val ?? '')}
          options={{
            minimap: { enabled: false },
            fontSize: 12,
            lineNumbers: 'on',
            scrollBeyondLastLine: false,
            wordWrap: 'off',
            automaticLayout: true,
            tabSize: 2,
            padding: { top: 8, bottom: 8 },
            renderLineHighlight: 'line',
            fontFamily: 'var(--font-mono), "JetBrains Mono", monospace',
          }}
        />
      </div>

      {/* Bottom Results & Apply Bar */}
      {(statusMessage || result) && (
        <div
          style={{
            borderTop: '1px solid var(--color-border)',
            background: 'var(--color-bg-header)',
            display: 'flex',
            flexDirection: 'column',
            flexShrink: 0,
          }}
        >
          {/* Status / Flat Summary Line */}
          <div
            style={{
              padding: '6px 10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              borderBottom: result?.diagnostics.length || result?.success ? '1px solid var(--color-border-subtle)' : 'none',
              fontSize: 11,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
              {statusMessage?.isError ? (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--color-danger)' }} />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--color-success)' }} />
              )}
              <span
                style={{
                  color: statusMessage?.isError ? 'var(--color-danger)' : 'var(--color-text-bright)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {statusMessage?.text}
              </span>
            </div>

            {summary && (
              <span className="font-mono" style={{ fontSize: 10, color: 'var(--color-text-dim)', flexShrink: 0 }}>
                {summary.functionCount} fn
                {summary.componentNames.length > 0 ? ` · ${summary.componentNames.length} comp` : ''}
              </span>
            )}
          </div>

          {/* Diagnostics (flat list) */}
          {result && result.diagnostics.length > 0 && (
            <div
              style={{
                maxHeight: 110,
                overflowY: 'auto',
                padding: '4px 10px',
                borderBottom: result.success ? '1px solid var(--color-border-subtle)' : 'none',
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
              }}
            >
              {result.diagnostics.map((d, i) => (
                <div
                  key={`${d.code}-${i}`}
                  className="font-mono"
                  style={{
                    fontSize: 10.5,
                    color: d.severity === 'error' ? 'var(--color-danger)' : 'var(--color-warning)',
                  }}
                >
                  {d.message}
                </div>
              ))}
            </div>
          )}

          {/* Apply Actions — both crisp and clearly legible */}
          {result?.success && (
            <div
              style={{
                padding: '8px 10px',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <button
                type="button"
                onClick={handleApplyAsNewTab}
                style={{
                  flex: 1,
                  height: 28,
                  padding: '0 8px',
                  borderRadius: 4,
                  border: '1px solid var(--color-accent)',
                  background: 'var(--color-accent-dim)',
                  color: 'var(--color-text-bright)',
                  fontSize: 11,
                  fontWeight: 500,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                <PlusSquare className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--color-accent)' }} />
                New flow tab
              </button>
              <button
                type="button"
                onClick={handleApplyReplace}
                style={{
                  flex: 1,
                  height: 28,
                  padding: '0 8px',
                  borderRadius: 4,
                  border: '1px solid var(--color-border)',
                  background: 'var(--color-bg-panel)',
                  color: 'var(--color-text-bright)',
                  fontSize: 11,
                  fontWeight: 500,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                Replace flow
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
