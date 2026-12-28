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

  const handleSendSerial = () => {
    const trimmed = serialDraft.trim()
    if (!trimmed) return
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
          onClick={isRunning ? pause : start}
          title={isRunning ? 'Pause Simulation' : 'Run Simulation'}
          aria-label={isRunning ? 'Pause Simulation' : 'Run Simulation'}
          style={{
            background: isRunning ? '#d97706' : '#16a34a',
            border: 'none',
            color: '#ffffff',
            fontSize: 11,
            fontWeight: 600,
            width: isCompact ? 26 : undefined,
            height: isCompact ? 26 : 26,
            padding: isCompact ? 0 : '0 10px',
            borderRadius: 4,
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
            background: 'rgba(239,68,68,0.1)',
            border: '1px solid rgba(239,68,68,0.28)',
            color: '#f87171',
            fontSize: 11,
            width: isCompact ? 26 : undefined,
            height: 26,
            padding: isCompact ? 0 : '0 8px',
            borderRadius: 4,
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
          style={{
            height: 26,
            background: 'var(--color-bg-input)',
            border: '1px solid var(--color-border)',
            borderRadius: 4,
            color: 'var(--color-text-bright)',
            fontSize: 10.5,
            fontFamily: 'var(--font-mono)',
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
          style={{
            height: 26,
            padding: '0 7px',
            borderRadius: 4,
            border: `1px solid ${continuousLoop ? 'rgba(59,130,246,0.45)' : 'var(--color-border)'}`,
            background: continuousLoop ? 'rgba(59,130,246,0.16)' : 'transparent',
            color: continuousLoop ? '#60a5fa' : 'var(--color-text-dim)',
            fontSize: 10,
            fontFamily: 'var(--font-mono)',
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
          style={{
            height: 26,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '0 8px',
            borderRadius: 4,
            background: 'rgba(255,255,255,0.03)',
            border: '1px solid var(--color-border)',
            fontSize: 10,
            fontFamily: 'var(--font-mono)',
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
              boxShadow: isRunning ? '0 0 6px #22c55e' : 'none',
            }}
          />
          <span style={{ color: 'var(--color-text-bright)', fontWeight: 700, textTransform: 'uppercase' }}>
            {status}
          </span>
          <span style={{ color: 'var(--color-text-dim)' }}>· #{step}</span>
        </div>
      </div>

      {/* Compile / Runtime Error Banner */}
      {status === 'error' && (errorDiagnostics.length > 0 || runtimeError) && (
        <div
          style={{
            background: 'rgba(239, 68, 68, 0.08)',
            borderBottom: '1px solid rgba(239, 68, 68, 0.25)',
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
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#f87171', fontFamily: 'var(--font-mono)' }}>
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
                  color: '#fca5a5',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#ef4444]" />
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: '#f87171' }}>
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
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '2px 7px',
                      borderRadius: 4,
                      border: '1px solid rgba(59,130,246,0.4)',
                      background: 'rgba(59,130,246,0.14)',
                      color: '#60a5fa',
                      fontSize: 10,
                      cursor: 'pointer',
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
              <div style={{ fontSize: 11, color: 'var(--color-text-dim)', padding: '16px 4px', textAlign: 'center', fontStyle: 'italic' }}>
                No active pins yet. Press Run or inject a pin above.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {sortedPins.map((p) => {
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
                        padding: '7px 10px',
                        borderRadius: 5,
                        background: 'var(--color-bg-subtle)',
                        border: '1px solid var(--color-border)',
                        fontFamily: 'var(--font-mono)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 96 }}>
                        <span
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            background: p.value > 0 ? '#22c55e' : '#334155',
                            boxShadow: p.value > 0 ? '0 0 8px rgba(34,197,94,0.65)' : 'none',
                            flexShrink: 0,
                          }}
                        />
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--color-text-bright)' }}>
                          {p.pin}
                        </span>
                        <span
                          style={{
                            fontSize: 9,
                            padding: '1px 5px',
                            borderRadius: 3,
                            background: isInput ? 'rgba(59,130,246,0.14)' : 'rgba(168,85,247,0.14)',
                            color: isInput ? '#60a5fa' : '#c084fc',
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
                              style={{ flex: 1, accentColor: '#3b82f6' }}
                            />
                            <span style={{ fontSize: 11, color: '#60a5fa', minWidth: 34, textAlign: 'right' }}>
                              {p.value}
                            </span>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPinInput(p.pin, p.value ? 0 : 1, 'digital')}
                            style={{
                              padding: '3px 10px',
                              borderRadius: 4,
                              border: `1px solid ${p.value ? 'rgba(34,197,94,0.5)' : 'var(--color-border)'}`,
                              background: p.value ? 'rgba(34,197,94,0.2)' : 'rgba(255,255,255,0.04)',
                              color: p.value ? '#4ade80' : 'var(--color-text-dim)',
                              fontSize: 10.5,
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            {p.value ? 'HIGH' : 'LOW'}
                          </button>
                        )
                      ) : isAnalog ? (
                        <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{ flex: 1, height: 6, borderRadius: 3, background: 'rgba(255,255,255,0.07)', overflow: 'hidden' }}>
                            <div style={{ width: `${pct}%`, height: '100%', background: '#38bdf8' }} />
                          </div>
                          <span style={{ fontSize: 11, color: '#38bdf8', minWidth: 34, textAlign: 'right' }}>
                            {p.value}
                          </span>
                        </div>
                      ) : (
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            color: p.value ? '#4ade80' : 'var(--color-text-dim)',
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
            <div style={{ fontSize: 11, color: 'var(--color-text-dim)', padding: '16px 4px', textAlign: 'center', fontStyle: 'italic' }}>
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
                      padding: '8px 10px',
                      borderRadius: 6,
                      background: 'var(--color-bg-subtle)',
                      border: '1px solid var(--color-border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 7,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--color-text-bright)' }}>
                        {key}
                      </span>
                      {pkgId && (
                        <span style={{ fontSize: 9.5, fontFamily: 'var(--font-mono)', color: '#c084fc', background: 'rgba(168,85,247,0.14)', padding: '1px 6px', borderRadius: 3 }}>
                          {pkgId}
                        </span>
                      )}
                    </div>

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
                              style={{ flex: 1, accentColor: '#22c55e' }}
                            />
                            <span style={{ width: 52, textAlign: 'right', fontFamily: 'var(--font-mono)', color: '#4ade80' }}>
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
                                border: `1px solid ${active ? 'rgba(34,197,94,0.5)' : 'var(--color-border)'}`,
                                background: active ? 'rgba(34,197,94,0.2)' : 'rgba(255,255,255,0.04)',
                                color: active ? '#4ade80' : 'var(--color-text-dim)',
                                fontSize: 10,
                                fontFamily: 'var(--font-mono)',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              {active ? 'ACTIVE (1)' : 'IDLE (0)'}
                            </button>
                          </div>
                        )
                      }

                      if (field === 'lines' && Array.isArray(value)) {
                        return (
                          <div
                            key={field}
                            style={{
                              background: '#0f291e',
                              border: '1px solid #1f5c41',
                              borderRadius: 4,
                              padding: '5px 8px',
                              fontFamily: 'var(--font-mono)',
                              fontSize: 11,
                              color: '#6ee7b7',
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
                            style={{
                              background: '#060910',
                              border: '1px solid #1e3a5f',
                              borderRadius: 4,
                              padding: '6px 8px',
                              fontFamily: 'var(--font-mono)',
                              fontSize: 11,
                              color: '#7dd3fc',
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
                          <span style={{ color: 'var(--color-text-bright)' }}>
                            {field === 'angle' ? `${value}°` : String(value)}
                          </span>
                        </div>
                      )
                    })}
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
                  background: 'rgba(59,130,246,0.1)',
                  border: '1px solid rgba(59,130,246,0.28)',
                  fontSize: 11,
                }}
              >
                <span style={{ color: '#93c5fd', fontFamily: 'var(--font-mono)' }}>Active Node: {currentNodeId}</span>
                <button
                  type="button"
                  onClick={() => handleFocusNode(currentNodeId)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '2px 7px',
                    borderRadius: 4,
                    border: '1px solid rgba(59,130,246,0.4)',
                    background: 'rgba(59,130,246,0.18)',
                    color: '#60a5fa',
                    fontSize: 10,
                    cursor: 'pointer',
                  }}
                >
                  <Crosshair className="w-3 h-3" /> Focus
                </button>
              </div>
            )}

            {variableEntries.length === 0 ? (
              <div style={{ fontSize: 11, color: 'var(--color-text-dim)', padding: '16px 4px', textAlign: 'center', fontStyle: 'italic' }}>
                No variables in scope.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {variableEntries.map(([name, val]) => (
                  <div
                    key={name}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '6px 10px',
                      borderRadius: 4,
                      background: 'var(--color-bg-subtle)',
                      border: '1px solid var(--color-border)',
                      fontSize: 11,
                      fontFamily: 'var(--font-mono)',
                    }}
                  >
                    <span style={{ color: '#60a5fa' }}>{name}</span>
                    <span style={{ color: '#4ade80', fontWeight: 600 }}>{String(val)}</span>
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
            gap: 6,
            background: 'var(--color-bg-header)',
            borderBottom: '1px solid var(--color-border)',
            fontSize: 10,
            userSelect: 'none',
          }}
        >
          <span style={{ fontWeight: 700, color: 'var(--color-text-bright)', marginRight: 4 }}>SERIAL & LOG</span>
          {(['all', 'serial', 'hardware'] as LogFilter[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setLogFilter(f)}
              style={{
                padding: '2px 6px',
                borderRadius: 3,
                border: 'none',
                background: logFilter === f ? 'rgba(59,130,246,0.2)' : 'transparent',
                color: logFilter === f ? '#60a5fa' : 'var(--color-text-dim)',
                fontSize: 9.5,
                textTransform: 'uppercase',
                cursor: 'pointer',
              }}
            >
              {f}
            </button>
          ))}
          <div style={{ flex: 1 }} />
          <span style={{ color: 'var(--color-text-dim)' }}>Cycle {cycleCount}</span>
          <button
            type="button"
            onClick={clearLogs}
            title="Clear logs"
            aria-label="Clear logs"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--color-text-dim)',
              cursor: 'pointer',
              padding: 2,
              display: 'flex',
              alignItems: 'center',
            }}
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>

        {/* Log Lines */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '6px 10px', fontSize: 11, lineHeight: 1.45 }}>
          {filteredLogs.length === 0 ? (
            <div style={{ color: 'var(--color-text-dim)', fontStyle: 'italic' }}>
              No output yet.
            </div>
          ) : (
            filteredLogs.map((entry) => {
              const color =
                entry.source === 'serial'
                  ? '#4ade80'
                  : entry.source === 'pin'
                    ? '#60a5fa'
                    : entry.source === 'peripheral'
                      ? '#c084fc'
                      : entry.source === 'error'
                        ? '#f87171'
                        : '#94a3b8'
              return (
                <div key={entry.id} style={{ display: 'flex', gap: 8, color }}>
                  <span style={{ color: '#475569', minWidth: 32, flexShrink: 0 }}>#{entry.step}</span>
                  <span style={{ wordBreak: 'break-word' }}>{entry.message}</span>
                </div>
              )
            })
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
