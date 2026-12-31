'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Play,
  Pause,
  StepForward,
  RotateCcw,
  Repeat,
  AlertCircle,
  Crosshair,
  Trash2,
  Send,
  Plus,
  Cpu,
  SlidersHorizontal,
  Braces,
  Usb,
} from 'lucide-react'
import { useSimulationStore } from '@/store/useSimulationStore'
import { useFlowStore } from '@/store/userFlowStore'
import type { CompilerDiagnostic } from '@/lib/compiler/diagnostics/types'
import type { SimPinState } from '@/lib/compiler/runtime/simulationEngine'

type InspectorTab = 'pins' | 'peripherals' | 'variables'
type LogFilter = 'all' | 'serial' | 'hardware'

function sortPinsNaturally(pins: SimPinState[]): SimPinState[] {
  return [...pins].sort((a, b) => a.pin.localeCompare(b.pin, undefined, { numeric: true, sensitivity: 'base' }))
}

function getDiagnosticNodeId(diag: CompilerDiagnostic): string | undefined {
  return diag.source?.nodeId || diag.source?.componentId
}

const SPEED_OPTIONS = [0.25, 0.5, 1, 2, 4]

const SLIDER_SPECS: Record<string, { label: string; min: number; max: number; step: number; unit: string }> = {
  temperature: { label: 'Temperature', min: -10, max: 60, step: 0.5, unit: '°C' },
  humidity: { label: 'Humidity', min: 0, max: 100, step: 1, unit: '%' },
  distance: { label: 'Distance', min: 2, max: 400, step: 1, unit: 'cm' },
  val: { label: 'Analog Value', min: 0, max: 1023, step: 1, unit: '' },
  lightLevel: { label: 'Light Level', min: 0, max: 1023, step: 1, unit: '' },
  moisture: { label: 'Moisture', min: 0, max: 1023, step: 1, unit: '' },
  waterLevel: { label: 'Water Level', min: 0, max: 1023, step: 1, unit: '' },
  gasLevel: { label: 'Gas Level', min: 0, max: 1023, step: 1, unit: '' },
}

const TOGGLE_FIELDS = new Set(['motion', 'obstacle', 'vibration', 'flame', 'pressed'])

export default function SimulationPanel() {
  const containerRef = useRef<HTMLDivElement>(null)
  const logEndRef = useRef<HTMLDivElement>(null)

  const [isCompact, setIsCompact] = useState(false)
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('pins')
  const [logFilter, setLogFilter] = useState<LogFilter>('all')
  const [serialDraft, setSerialDraft] = useState('')
  const [newPinName, setNewPinName] = useState('')
  const [newPinKind, setNewPinKind] = useState<'digital' | 'analog'>('digital')
  const [usbConnected, setUsbConnected] = useState(false)
  const [usbLogs, setUsbLogs] = useState<Array<{ id: number; message: string }>>([])
  const usbPortRef = useRef<any>(null)
  const usbReaderRef = useRef<any>(null)
  const usbLogIdRef = useRef(1)

  const appendUsbLog = (message: string) => {
    setUsbLogs((prev) => [...prev.slice(-199), { id: usbLogIdRef.current++, message }])
  }

  const disconnectUsbSerial = async () => {
    try {
      await usbReaderRef.current?.cancel()
    } catch {}
    usbReaderRef.current = null
    try {
      await usbPortRef.current?.close()
    } catch {}
    usbPortRef.current = null
    setUsbConnected(false)
  }

  const toggleUsbSerial = async () => {
    if (usbConnected) {
      await disconnectUsbSerial()
      appendUsbLog('[USB] Disconnected')
      return
    }
    const nav = typeof navigator !== 'undefined' ? (navigator as any) : null
    if (!nav?.serial) {
      appendUsbLog('[USB] WebSerial requires Chrome or Edge over localhost or HTTPS.')
      return
    }
    try {
      const port = await nav.serial.requestPort()
      await port.open({ baudRate: 9600 })
      usbPortRef.current = port
      setUsbConnected(true)
      appendUsbLog('[USB] Connected at 9600 baud')

      const decoder = new TextDecoderStream()
      port.readable.pipeTo(decoder.writable).catch(() => {})
      const reader = decoder.readable.getReader()
      usbReaderRef.current = reader
      let buffer = ''
      ;(async () => {
        try {
          while (true) {
            const { value, done } = await reader.read()
            if (done) break
            buffer += value || ''
            const lines = buffer.split(/\r?\n/)
            buffer = lines.pop() || ''
            for (const line of lines) {
              if (line.length > 0) appendUsbLog(`[USB] ${line}`)
            }
          }
        } catch {
          // Port closed or unplugged
        } finally {
          setUsbConnected(false)
        }
      })()
    } catch (err: any) {
      if (err?.name !== 'NotFoundError') {
        appendUsbLog(`[USB] Connection failed: ${err?.message || String(err)}`)
      }
    }
  }

  useEffect(() => {
    return () => {
      disconnectUsbSerial()
    }
  }, [])

  const {
    status,
    phase,
    step,
    cycleCount,
    currentNodeId,
    speed,
    continuousLoop,
    variables,
    pinStates,
    hardwareStates,
    logs,
    compileDiagnostics,
    runtimeError,
    start,
    pause,
    stepOnce,
    reset,
    setSpeed,
    setContinuousLoop,
    setPinInput,
    setHardwareMockValue,
    sendSerialInput,
    clearLogs,
  } = useSimulationStore()

  const {
    schemaNodes,
    flowNodes,
    subFlows,
    subflowInstances,
    openDocument,
    setActiveDocument,
    focusNodeOnCanvas,
  } = useFlowStore()

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    setIsCompact(el.clientWidth < 460)
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setIsCompact(entry.contentRect.width < 460)
      }
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const filteredLogs = useMemo(() => {
    if (logFilter === 'serial') {
      return logs.filter((l) => l.source === 'serial' || (l.source === 'system' && l.message.startsWith('[TX]')))
    }
    if (logFilter === 'hardware') {
      return logs.filter((l) => l.source === 'pin' || l.source === 'peripheral')
    }
    return logs
  }, [logs, logFilter])

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ block: 'end' })
  }, [filteredLogs.length])

  const sortedPins = useMemo(() => sortPinsNaturally(Object.values(pinStates)), [pinStates])
  const hardwareEntries = useMemo(() => Object.entries(hardwareStates), [hardwareStates])
  const variableEntries = useMemo(() => Object.entries(variables), [variables])
  const errorDiagnostics = useMemo(
    () => compileDiagnostics.filter((d) => d.severity === 'error'),
    [compileDiagnostics]
  )

  const handleFocusNode = (nodeId: string) => {
    if (!nodeId) return
    if (schemaNodes.some((n) => n.id === nodeId)) {
      openDocument({ id: 'schema', title: 'Schema Designer', type: 'schema', closable: false }, true)
      focusNodeOnCanvas(nodeId)
      return
    }
    if (flowNodes.some((n) => n.id === nodeId)) {
      openDocument({ id: 'main_flow', title: 'Main Flow', type: 'flow', closable: false }, true)
      focusNodeOnCanvas(nodeId)
      return
    }
    for (const [sfId, sf] of Object.entries(subFlows)) {
      if (sf.nodes.some((n) => n.id === nodeId)) {
        openDocument({ id: `subflow_${sfId}`, title: `ƒ ${sfId}`, type: 'function', targetId: sfId }, true)
        focusNodeOnCanvas(nodeId)
        return
      }
    }
    for (const docId of Object.keys(subflowInstances)) {
      if (subflowInstances[docId]?.nodes?.some((n) => n.id === nodeId)) {
        setActiveDocument(docId)
        focusNodeOnCanvas(nodeId)
        return
      }
    }
    focusNodeOnCanvas(nodeId)
  }

  const handleAddPin = () => {
    const trimmed = newPinName.trim()
    if (!trimmed) return
    setPinInput(trimmed, newPinKind === 'analog' ? 512 : 0, newPinKind)
    setNewPinName('')
  }

  const handleSendSerial = async () => {
    const trimmed = serialDraft.trim()
    if (!trimmed) return
    if (usbConnected && usbPortRef.current?.writable) {
      try {
        const writer = usbPortRef.current.writable.getWriter()
        await writer.write(new TextEncoder().encode(`${trimmed}\n`))
        writer.releaseLock()
        appendUsbLog(`[USB TX] ${trimmed}`)
      } catch (err: any) {
        appendUsbLog(`[USB] Write failed: ${err?.message || String(err)}`)
      }
      setSerialDraft('')
      return
    }
    sendSerialInput(trimmed)
    setSerialDraft('')
  }

  const isRunning = status === 'running'
  const statusColor =
    status === 'running'
      ? '#22c55e'
      : status === 'paused'
        ? '#f59e0b'
        : status === 'error'
          ? '#ef4444'
          : '#64748b'

  return (
    <div
      ref={containerRef}
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--color-bg-panel)',
        overflow: 'hidden',
        color: 'var(--color-text-normal)',
      }}
    >
      {/* Toolbar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          padding: '8px 10px',
          background: 'var(--color-bg-header)',
          borderBottom: '1px solid var(--color-border)',
          gap: 6,
          flexShrink: 0,
          userSelect: 'none',
        }}
      >
        {/* Run / Pause */}
        <button
          type="button"
          onClick={() => (isRunning ? pause() : start())}
          title={isRunning ? 'Pause simulation' : 'Run simulation'}
          aria-label={isRunning ? 'Pause simulation' : 'Run simulation'}
          style={{
            background: isRunning ? 'var(--color-warning-bg)' : 'var(--color-accent)',
            border: isRunning ? '1px solid var(--color-warning-border)' : '1px solid var(--color-accent)',
            color: isRunning ? 'var(--color-warning)' : '#ffffff',
            fontSize: 11.5,
            fontWeight: 600,
            width: isCompact ? 26 : undefined,
            height: 26,
            padding: isCompact ? 0 : '0 10px',
            borderRadius: 5,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 5,
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          {isRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
          {!isCompact && (isRunning ? 'Pause' : status === 'paused' ? 'Resume' : 'Run')}
        </button>

        {/* Step */}
        <button
          type="button"
          onClick={stepOnce}
          disabled={isRunning}
          title="Step Forward"
          aria-label="Step Forward"
          style={{
            background: 'var(--color-bg-hover)',
            border: '1px solid var(--color-border)',
            color: isRunning ? 'var(--color-text-dim)' : 'var(--color-text-bright)',
            fontSize: 11,
            width: isCompact ? 26 : undefined,
            height: 26,
            padding: isCompact ? 0 : '0 8px',
            borderRadius: 4,
            cursor: isRunning ? 'not-allowed' : 'pointer',
            opacity: isRunning ? 0.45 : 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          <StepForward className="w-3.5 h-3.5" />
          {!isCompact && 'Step'}
        </button>

        {/* Reset / Stop */}
        <button
          type="button"
          onClick={reset}
          disabled={status === 'idle' && step === 0 && logs.length === 0}
          title="Stop & Reset Simulation"
          aria-label="Stop & Reset Simulation"
          style={{
            background: 'var(--color-danger-bg)',
            border: '1px solid var(--color-danger-border)',
            color: 'var(--color-danger)',
            fontSize: 11.5,
            width: isCompact ? 26 : undefined,
            height: 26,
            padding: isCompact ? 0 : '0 8px',
            borderRadius: 5,
            cursor: status === 'idle' && step === 0 && logs.length === 0 ? 'not-allowed' : 'pointer',
            opacity: status === 'idle' && step === 0 && logs.length === 0 ? 0.4 : 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          <RotateCcw className="w-3.5 h-3.5" />
          {!isCompact && 'Reset'}
        </button>

        <div style={{ flex: 1 }} />

        {/* Speed Selector */}
        <select
          value={speed}
          onChange={(e) => setSpeed(Number(e.target.value))}
          title="Simulation Speed"
          aria-label="Simulation Speed"
          className="font-mono tabular-nums"
          style={{
            height: 26,
            background: 'var(--color-bg-input)',
            border: '1px solid var(--color-border)',
            borderRadius: 4,
            color: 'var(--color-text-bright)',
            fontSize: 11,
            padding: '0 6px',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          {SPEED_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt}x
            </option>
          ))}
        </select>

        {/* Continuous Loop Toggle */}
        <button
          type="button"
          onClick={() => setContinuousLoop(!continuousLoop)}
          title={continuousLoop ? 'Mode: Continuous loop() (applies on next run/reset)' : 'Mode: Single pass (1x)'}
          aria-label="Toggle Loop Mode"
          className="font-mono tabular-nums"
          style={{
            height: 26,
            padding: '0 8px',
            borderRadius: 4,
            border: `1px solid ${continuousLoop ? 'var(--color-accent)' : 'var(--color-border)'}`,
            background: continuousLoop ? 'var(--color-accent-dim)' : 'transparent',
            color: continuousLoop ? 'var(--color-accent)' : 'var(--color-text-dim)',
            fontSize: 10.5,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            cursor: 'pointer',
            flexShrink: 0,
            whiteSpace: 'nowrap',
          }}
        >
          <Repeat className="w-3 h-3" />
          {!isCompact && (continuousLoop ? 'Loop' : '1×')}
        </button>

        {/* Status Pill */}
        <div
          className="font-mono tabular-nums"
          style={{
            height: 26,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '0 8px',
            borderRadius: 4,
            background: 'var(--color-bg-subtle)',
            border: '1px solid var(--color-border)',
            fontSize: 10.5,
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: '50%',
              background: statusColor,
            }}
          />
          <span style={{ color: 'var(--color-text-bright)', fontWeight: 600 }}>
            {status.charAt(0).toUpperCase() + status.slice(1)}
          </span>
          <span style={{ color: 'var(--color-text-dim)' }}>#{step}</span>
        </div>
      </div>

      {/* Compile / Runtime Error Banner */}
      {status === 'error' && (errorDiagnostics.length > 0 || runtimeError) && (
        <div
          style={{
            background: 'var(--color-danger-bg)',
            borderBottom: '1px solid var(--color-danger-border)',
            padding: '8px 12px',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            maxHeight: 130,
            overflowY: 'auto',
            flexShrink: 0,
          }}
        >
          {runtimeError && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--color-danger)', fontFamily: 'var(--font-mono)' }}>
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{runtimeError}</span>
            </div>
          )}
          {errorDiagnostics.map((diag, idx) => {
            const nodeId = getDiagnosticNodeId(diag)
            return (
              <div
                key={`${diag.code}-${idx}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  fontSize: 11,
                  color: 'var(--color-danger)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--color-danger)' }} />
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10 }}>
                    [{diag.stage}:{diag.code}]
                  </span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {diag.message}
                  </span>
                </div>
                {nodeId && (
                  <button
                    type="button"
                    onClick={() => handleFocusNode(nodeId)}
                    className="ui-topbar-btn"
                    style={{
                      height: 22,
                      padding: '0 7px',
                      borderColor: 'var(--color-border)',
                      color: 'var(--color-accent)',
                      fontSize: 10,
                      flexShrink: 0,
                    }}
                  >
                    <Crosshair className="w-3 h-3" /> Focus
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Inspector Tabs */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          height: 32,
          background: 'var(--color-bg-elevated)',
          borderBottom: '1px solid var(--color-border)',
          padding: '0 8px',
          gap: 2,
          flexShrink: 0,
          userSelect: 'none',
        }}
      >
        {(
          [
            { id: 'pins', label: `Pins (${sortedPins.length})`, icon: Cpu },
            { id: 'peripherals', label: `Peripherals (${hardwareEntries.length})`, icon: SlidersHorizontal },
            { id: 'variables', label: `Variables (${variableEntries.length})`, icon: Braces },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon
          const active = inspectorTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setInspectorTab(tab.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                height: '100%',
                padding: '0 10px',
                background: 'transparent',
                border: 'none',
                borderBottom: active ? '2px solid var(--color-accent)' : '2px solid transparent',
                color: active ? 'var(--color-text-bright)' : 'var(--color-text-dim)',
                fontSize: 11,
                fontWeight: active ? 600 : 500,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          )
        })}

        <div style={{ flex: 1 }} />

        <span style={{ fontSize: 10, fontFamily: 'var(--font-mono)', color: 'var(--color-text-dim)' }}>
          {phase.toUpperCase()}()
        </span>
      </div>

      {/* Inspector Content */}
      <div style={{ flex: 1, overflowY: 'auto', padding: 10, minHeight: 0 }}>
        {inspectorTab === 'pins' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {/* Quick-Add Pin Input */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="text"
                placeholder="Inject pin (e.g. D2, A0)"
                value={newPinName}
                onChange={(e) => setNewPinName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddPin()
                }}
                style={{
                  flex: 1,
                  height: 26,
                  padding: '0 8px',
                  background: 'var(--color-bg-input)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 4,
                  color: 'var(--color-text-bright)',
                  fontSize: 11,
                  fontFamily: 'var(--font-mono)',
                  outline: 'none',
                }}
              />
              <select
                value={newPinKind}
                onChange={(e) => setNewPinKind(e.target.value as 'digital' | 'analog')}
                style={{
                  height: 26,
                  background: 'var(--color-bg-input)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 4,
                  color: 'var(--color-text-normal)',
                  fontSize: 10.5,
                  padding: '0 6px',
                }}
              >
                <option value="digital">Digital</option>
                <option value="analog">Analog</option>
              </select>
              <button
                type="button"
                onClick={handleAddPin}
                style={{
                  height: 26,
                  padding: '0 8px',
                  borderRadius: 4,
                  border: '1px solid var(--color-border)',
                  background: 'rgba(255,255,255,0.06)',
                  color: 'var(--color-text-bright)',
                  fontSize: 11,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  cursor: 'pointer',
                }}
              >
                <Plus className="w-3 h-3" /> Pin
              </button>
            </div>

            {sortedPins.length === 0 ? (
              <div style={{ fontSize: 11, color: 'var(--color-text-dim)', padding: '16px 4px' }}>
                No active pins yet. Press Run or inject a pin above.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', border: '1px solid var(--color-border)', borderRadius: 5, overflow: 'hidden' }}>
                {sortedPins.map((p, idx) => {
                  const isInput = p.mode === 'INPUT' || p.mode === 'INPUT_PULLUP'
                  const isAnalog = p.kind === 'analog'
                  const maxVal = isInput ? 1023 : 255
                  const pct = Math.max(0, Math.min(100, (p.value / maxVal) * 100))

                  return (
                    <div
                      key={p.pin}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: '6px 10px',
                        background: 'var(--color-bg-subtle)',
                        borderTop: idx === 0 ? 'none' : '1px solid var(--color-border-subtle)',
                        fontFamily: 'var(--font-mono)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 96 }}>
                        <span
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: '50%',
                            background: p.value > 0 ? 'var(--color-power)' : 'var(--color-border)',
                            flexShrink: 0,
                          }}
                        />
                        <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--color-text-bright)' }}>
                          {p.pin}
                        </span>
                        <span
                          style={{
                            fontSize: 9.5,
                            padding: '1px 5px',
                            borderRadius: 3,
                            background: 'var(--color-bg-hover)',
                            color: 'var(--color-text-dim)',
                          }}
                        >
                          {p.mode === 'INPUT_PULLUP' ? 'PULLUP' : p.mode}
                        </span>
                      </div>

                      {isInput ? (
                        isAnalog ? (
                          <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8 }}>
                            <input
                              type="range"
                              min={0}
                              max={1023}
                              value={p.value}
                              onChange={(e) => setPinInput(p.pin, Number(e.target.value), 'analog')}
                              className="ui-range"
                              style={{ flex: 1 }}
                            />
                            <span className="tabular-nums" style={{ fontSize: 11, color: 'var(--color-text-bright)', minWidth: 34, textAlign: 'right' }}>
                              {p.value}
                            </span>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPinInput(p.pin, p.value ? 0 : 1, 'digital')}
                            style={{
                              padding: '2px 10px',
                              borderRadius: 4,
                              border: `1px solid ${p.value ? 'var(--color-accent)' : 'var(--color-border)'}`,
                              background: p.value ? 'var(--color-accent-dim)' : 'transparent',
                              color: p.value ? 'var(--color-accent)' : 'var(--color-text-dim)',
                              fontSize: 10.5,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            {p.value ? 'HIGH' : 'LOW'}
                          </button>
                        )
                      ) : isAnalog ? (
                        <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{ flex: 1, height: 3, borderRadius: 999, background: 'var(--color-border)', overflow: 'hidden' }}>
                            <div style={{ width: `${pct}%`, height: '100%', background: 'var(--color-accent)' }} />
                          </div>
                          <span className="tabular-nums" style={{ fontSize: 11, color: 'var(--color-text-bright)', minWidth: 34, textAlign: 'right' }}>
                            {p.value}
                          </span>
                        </div>
                      ) : (
                        <span
                          className="tabular-nums"
                          style={{
                            fontSize: 10.5,
                            fontWeight: 600,
                            color: p.value ? 'var(--color-power)' : 'var(--color-text-dim)',
                          }}
                        >
                          {p.value ? 'HIGH (1)' : 'LOW (0)'}
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {inspectorTab === 'peripherals' && (
          hardwareEntries.length === 0 ? (
            <div style={{ fontSize: 11, color: 'var(--color-text-dim)', padding: '16px 4px' }}>
              No peripherals loaded. Press Run to initialize components from your schema.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {hardwareEntries.map(([key, rawState]) => {
                const state = rawState || {}
                const pkgId = String(state._packageId || '')
                const fields = Object.entries(state).filter(([f]) => !f.startsWith('_'))

                return (
                  <div
                    key={key}
                    style={{
                      borderRadius: 5,
                      background: 'var(--color-bg-subtle)',
                      border: '1px solid var(--color-border)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                        padding: '5px 10px',
                        background: 'var(--color-bg-header)',
                        borderBottom: '1px solid var(--color-border-subtle)',
                      }}
                    >
                      <span style={{ fontSize: 11, fontWeight: 600, fontFamily: 'var(--font-mono)', color: 'var(--color-text-bright)' }}>
                        {key}
                      </span>
                      {pkgId && (
                        <span style={{ fontSize: 10, fontFamily: 'var(--font-mono)', color: 'var(--color-text-muted)' }}>
                          {pkgId}
                        </span>
                      )}
                    </div>

                    <div style={{ padding: '7px 10px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {fields.map(([field, value]) => {
                        const slider = SLIDER_SPECS[field]
                        if (slider && typeof value === 'number') {
                          return (
                            <div key={field} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11 }}>
                              <span style={{ width: 92, color: 'var(--color-text-dim)', flexShrink: 0 }}>{slider.label}</span>
                              <input
                                type="range"
                                min={slider.min}
                                max={slider.max}
                                step={slider.step}
                                value={value}
                                onChange={(e) => setHardwareMockValue(key, field, Number(e.target.value))}
                                className="ui-range"
                                style={{ flex: 1 }}
                              />
                              <span className="font-mono tabular-nums" style={{ width: 52, textAlign: 'right', color: 'var(--color-text-bright)' }}>
                                {value}{slider.unit}
                              </span>
                            </div>
                          )
                        }

                        if (TOGGLE_FIELDS.has(field)) {
                          const active = Boolean(Number(value))
                          return (
                            <div key={field} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11 }}>
                              <span style={{ color: 'var(--color-text-dim)' }}>{field}</span>
                              <button
                                type="button"
                                onClick={() => setHardwareMockValue(key, field, active ? 0 : 1)}
                                style={{
                                  padding: '2px 10px',
                                  borderRadius: 4,
                                  border: `1px solid ${active ? 'var(--color-accent)' : 'var(--color-border)'}`,
                                  background: active ? 'var(--color-accent-dim)' : 'transparent',
                                  color: active ? 'var(--color-accent)' : 'var(--color-text-dim)',
                                  fontSize: 10,
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                }}
                              >
                                {active ? 'Triggered' : 'Idle'}
                              </button>
                            </div>
                          )
                        }

                        if (field === 'lines' && Array.isArray(value)) {
                          return (
                            <div
                              key={field}
                              className="font-mono"
                              style={{
                                background: 'var(--color-bg-console)',
                                border: '1px solid var(--color-border)',
                                borderRadius: 4,
                                padding: '5px 8px',
                                fontSize: 11,
                                color: 'var(--color-power)',
                                lineHeight: 1.4,
                              }}
                            >
                              <div>{value[0] || '\u00a0'}</div>
                              <div>{value[1] || '\u00a0'}</div>
                            </div>
                          )
                        }

                        if (field === 'text' && pkgId === 'oled_display') {
                          return (
                            <div
                              key={field}
                              className="font-mono"
                              style={{
                                background: 'var(--color-bg-console)',
                                border: '1px solid var(--color-border)',
                                borderRadius: 4,
                                padding: '6px 8px',
                                fontSize: 11,
                                color: 'var(--color-analog)',
                                minHeight: 28,
                              }}
                            >
                              {String(value || '')}
                            </div>
                          )
                        }

                        return (
                          <div key={field} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, fontFamily: 'var(--font-mono)' }}>
                            <span style={{ color: 'var(--color-text-dim)' }}>{field}</span>
                            <span className="tabular-nums" style={{ color: 'var(--color-text-bright)' }}>
                              {field === 'angle' ? `${value}°` : String(value)}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          )
        )}

        {inspectorTab === 'variables' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {currentNodeId && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '6px 10px',
                  borderRadius: 5,
                  background: 'var(--color-bg-subtle)',
                  border: '1px solid var(--color-border)',
                  fontSize: 11,
                }}
              >
                <span style={{ color: 'var(--color-text-normal)', fontFamily: 'var(--font-mono)' }}>
                  Active: <span style={{ color: 'var(--color-text-bright)' }}>{currentNodeId}</span>
                </span>
                <button
                  type="button"
                  onClick={() => handleFocusNode(currentNodeId)}
                  className="ui-topbar-btn"
                  style={{
                    height: 22,
                    padding: '0 7px',
                    borderColor: 'var(--color-border)',
                    color: 'var(--color-accent)',
                    fontSize: 10,
                  }}
                >
                  <Crosshair className="w-3 h-3" /> Focus
                </button>
              </div>
            )}

            {variableEntries.length === 0 ? (
              <div style={{ fontSize: 11, color: 'var(--color-text-dim)', padding: '16px 4px' }}>
                No variables in scope.
              </div>
            ) : (
              <div style={{ border: '1px solid var(--color-border)', borderRadius: 5, overflow: 'hidden' }}>
                {variableEntries.map(([name, val], idx) => (
                  <div
                    key={name}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '6px 10px',
                      background: 'var(--color-bg-subtle)',
                      borderTop: idx === 0 ? 'none' : '1px solid var(--color-border-subtle)',
                      fontSize: 11,
                      fontFamily: 'var(--font-mono)',
                    }}
                  >
                    <span style={{ color: 'var(--color-text-dim)' }}>{name}</span>
                    <span className="tabular-nums" style={{ color: 'var(--color-text-bright)', fontWeight: 500 }}>{String(val)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Serial Monitor & Execution Log */}
      <div
        style={{
          height: 190,
          flexShrink: 0,
          display: 'flex',
          flexDirection: 'column',
          borderTop: '1px solid var(--color-border)',
          background: 'var(--color-bg-console)',
          fontFamily: 'var(--font-mono)',
        }}
      >
        {/* Log Header */}
        <div
          style={{
            height: 28,
            padding: '0 8px',
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            background: 'var(--color-bg-header)',
            borderBottom: '1px solid var(--color-border)',
            fontSize: 10.5,
            userSelect: 'none',
          }}
        >
          <span style={{ fontWeight: 600, color: 'var(--color-text-bright)', marginRight: 6, fontFamily: 'var(--font-sans)' }}>
            Console
          </span>
          {(['all', 'serial', 'hardware'] as LogFilter[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setLogFilter(f)}
              style={{
                padding: '2px 7px',
                borderRadius: 4,
                border: 'none',
                background: logFilter === f ? 'var(--color-accent-dim)' : 'transparent',
                color: logFilter === f ? 'var(--color-accent)' : 'var(--color-text-dim)',
                fontSize: 10,
                fontFamily: 'var(--font-sans)',
                fontWeight: logFilter === f ? 600 : 400,
                cursor: 'pointer',
              }}
            >
              {f.charAt(0).toUpperCase() + f.slice(1)}
            </button>
          ))}
          <div style={{ flex: 1 }} />
          <button
            type="button"
            onClick={toggleUsbSerial}
            title={usbConnected ? 'Disconnect USB serial port' : 'Connect USB serial port (WebSerial, 9600 baud)'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '2px 7px',
              borderRadius: 4,
              border: `1px solid ${usbConnected ? 'var(--color-success-border)' : 'var(--color-border)'}`,
              background: usbConnected ? 'var(--color-success-bg)' : 'transparent',
              color: usbConnected ? 'var(--color-success)' : 'var(--color-text-dim)',
              fontSize: 10,
              fontFamily: 'var(--font-sans)',
              fontWeight: 500,
              cursor: 'pointer',
              marginRight: 4,
            }}
          >
            <Usb className="w-3 h-3" />
            <span>{usbConnected ? 'USB on' : 'USB'}</span>
          </button>
          <span className="tabular-nums" style={{ color: 'var(--color-text-muted)', fontSize: 10 }}>
            Cycle {cycleCount}
          </span>
          <button
            type="button"
            onClick={() => {
              clearLogs()
              setUsbLogs([])
            }}
            title="Clear logs"
            aria-label="Clear logs"
            className="ui-icon-btn"
            style={{ padding: 3 }}
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>

        {/* Log Lines */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '6px 10px', fontSize: 11, lineHeight: 1.45 }}>
          {filteredLogs.length === 0 && usbLogs.length === 0 ? (
            <div style={{ color: 'var(--color-text-muted)' }}>
              No output yet.
            </div>
          ) : (
            <>
              {filteredLogs.map((entry) => {
                const color =
                  entry.source === 'serial'
                    ? 'var(--color-power)'
                    : entry.source === 'pin'
                      ? 'var(--color-analog)'
                      : entry.source === 'peripheral'
                        ? 'var(--color-accent)'
                        : entry.source === 'error'
                          ? 'var(--color-danger)'
                          : 'var(--color-text-normal)'
                return (
                  <div key={entry.id} style={{ display: 'flex', gap: 8, color }}>
                    <span className="tabular-nums" style={{ color: 'var(--color-text-muted)', minWidth: 32, flexShrink: 0 }}>#{entry.step}</span>
                    <span style={{ wordBreak: 'break-word' }}>{entry.message}</span>
                  </div>
                )
              })}
              {usbLogs.map((entry) => (
                <div key={`usb-${entry.id}`} style={{ display: 'flex', gap: 8, color: 'var(--color-accent)' }}>
                  <span style={{ color: 'var(--color-text-muted)', minWidth: 32, flexShrink: 0 }}>USB</span>
                  <span style={{ wordBreak: 'break-word' }}>{entry.message}</span>
                </div>
              ))}
            </>
          )}
          <div ref={logEndRef} />
        </div>

        {/* Serial Input Row */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 8px',
            borderTop: '1px solid var(--color-border)',
            background: 'var(--color-bg-header)',
          }}
        >
          <input
            type="text"
            placeholder="Send to Serial (readInt)..."
            value={serialDraft}
            onChange={(e) => setSerialDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSendSerial()
            }}
            style={{
              flex: 1,
              height: 24,
              padding: '0 8px',
              background: 'var(--color-bg-input)',
              border: '1px solid var(--color-border)',
              borderRadius: 4,
              color: 'var(--color-text-bright)',
              fontSize: 11,
              fontFamily: 'var(--font-mono)',
              outline: 'none',
            }}
          />
          <button
            type="button"
            onClick={handleSendSerial}
            style={{
              height: 24,
              padding: '0 9px',
              borderRadius: 4,
              border: 'none',
              background: 'var(--color-accent)',
              color: '#ffffff',
              fontSize: 10.5,
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <Send className="w-3 h-3" /> Send
          </button>
        </div>
      </div>
    </div>
  )
}
