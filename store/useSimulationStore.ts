'use client'

import { create } from 'zustand'
import { compile } from '@/lib/compiler/api'
import type { CompilerDiagnostic } from '@/lib/compiler/diagnostics/types'
import {
  SimulationEngine,
  type SimLogEntry,
  type SimPinState,
} from '@/lib/compiler/runtime/simulationEngine'
import { buildCompileRequestFromState } from '@/store/compileRequest'
import { useFlowStore } from '@/store/userFlowStore'
import { useSettingsStore } from '@/store/useSettingsStore'
import { usePanelStore } from '@/store/usePanelStore'

export type SimulationStatus = 'idle' | 'running' | 'paused' | 'error'

let engine: SimulationEngine | null = null
let timerId: ReturnType<typeof setTimeout> | null = null
let startedAt: number | null = null
let suppressAutoOpenPanel = false
let localLogCounter = 100000

function clearSimTimer() {
  if (timerId !== null) {
    clearTimeout(timerId)
    timerId = null
  }
}

function getInitialSpeed(): number {
  const configured = useSettingsStore.getState().settings.simulation?.simulationSpeed
  return typeof configured === 'number' && configured > 0 ? configured : 1
}

interface SimulationStoreState {
  status: SimulationStatus
  phase: 'setup' | 'loop'
  step: number
  cycleCount: number
  currentNodeId: string | null
  speed: number
  continuousLoop: boolean
  variables: Record<string, any>
  pinStates: Record<string, SimPinState>
  hardwareStates: Record<string, Record<string, any>>
  logs: SimLogEntry[]
  compileDiagnostics: CompilerDiagnostic[]
  runtimeError: string | null

  compileAndLoad: () => boolean
  start: (options?: { suppressAutoOpen?: boolean }) => void
  pause: () => void
  stepOnce: () => void
  stop: () => void
  reset: () => void
  setSpeed: (speed: number) => void
  setContinuousLoop: (val: boolean) => void
  setPinInput: (pin: string, value: number, kind?: 'digital' | 'analog') => void
  setHardwareMockValue: (key: string, field: string, value: any) => void
  sendSerialInput: (text: string) => void
  clearLogs: () => void
}

function syncSnapshotToState(
  set: (partial: Partial<SimulationStoreState>) => void,
  overrideStatus?: SimulationStatus
) {
  if (!engine) return
  const snap = engine.getSnapshot()
  const running = (overrideStatus ?? (snap.running ? 'running' : 'idle')) === 'running'
  set({
    ...(overrideStatus ? { status: overrideStatus } : {}),
    phase: snap.phase,
    step: snap.stepCount,
    cycleCount: snap.cycleCount,
    currentNodeId: snap.currentNodeId,
    variables: snap.variables,
    pinStates: snap.pinStates,
    hardwareStates: snap.hardwareStates,
    logs: snap.logs,
  })
  useFlowStore.getState().setSimState({
    running,
    currentNodeId: snap.currentNodeId,
    step: snap.stepCount,
    variables: snap.variables,
  })
}

export const useSimulationStore = create<SimulationStoreState>((set, get) => ({
  status: 'idle',
  phase: 'setup',
  step: 0,
  cycleCount: 0,
  currentNodeId: null,
  speed: getInitialSpeed(),
  continuousLoop: true,
  variables: {},
  pinStates: {},
  hardwareStates: {},
  logs: [],
  compileDiagnostics: [],
  runtimeError: null,

  compileAndLoad: () => {
    clearSimTimer()
    const flowState = useFlowStore.getState()
    const result = compile(
      buildCompileRequestFromState({
        project: flowState.project,
        flowNodes: flowState.flowNodes as any,
        flowEdges: flowState.flowEdges as any,
        schemaNodes: flowState.schemaNodes as any,
        schemaEdges: flowState.schemaEdges as any,
        subFlows: flowState.subFlows as any,
        subflowInstances: flowState.subflowInstances,
      })
    )

    if (!result.success) {
      engine = null
      set({
        status: 'error',
        compileDiagnostics: result.diagnostics,
        runtimeError: null,
        currentNodeId: null,
      })
      useFlowStore.getState().setSimState({ running: false, currentNodeId: null })
      return false
    }

    const simProgram = result.loweredIr || result.ir || result.ast
    if (!simProgram) {
      engine = null
      set({
        status: 'error',
        compileDiagnostics: [],
        runtimeError: 'Compiler returned no IR or AST to simulate.',
        currentNodeId: null,
      })
      useFlowStore.getState().setSimState({ running: false, currentNodeId: null })
      return false
    }

    engine = new SimulationEngine()
    engine.loadProgram(simProgram, flowState.schemaNodes as any, {
      continuousLoop: get().continuousLoop,
    })
    startedAt = null
    set({
      compileDiagnostics: result.diagnostics.filter((d) => d.severity !== 'error'),
      runtimeError: null,
    })
    syncSnapshotToState(set, 'paused')
    return true
  },

  start: (options) => {
    const currentStatus = get().status
    if (currentStatus === 'running') return

    suppressAutoOpenPanel = Boolean(options?.suppressAutoOpen)

    if (!engine || currentStatus === 'idle' || currentStatus === 'error') {
      const ok = get().compileAndLoad()
      if (!ok) return
    }

    clearSimTimer()
    startedAt = Date.now()
    set({ status: 'running', runtimeError: null })
    useFlowStore.getState().setSimState({ running: true })

    const tick = () => {
      if (get().status !== 'running' || !engine) {
        clearSimTimer()
        return
      }

      const timeoutSec = useSettingsStore.getState().settings.simulation?.simulationTimeout || 0
      if (timeoutSec > 0 && startedAt !== null && Date.now() - startedAt > timeoutSec * 1000) {
        clearSimTimer()
        const snap = engine.getSnapshot()
        set({
          status: 'paused',
          logs: [
            ...snap.logs,
            {
              id: localLogCounter++,
              step: snap.stepCount,
              source: 'system',
              message: `[System] Simulation auto-paused after ${timeoutSec}s timeout.`,
              timestamp: Date.now(),
            },
          ],
        })
        useFlowStore.getState().setSimState({ running: false })
        return
      }

      const res = engine.step()
      if (res.error) {
        clearSimTimer()
        set({ runtimeError: res.error })
        syncSnapshotToState(set, 'error')
        return
      }

      if (res.done) {
        clearSimTimer()
        syncSnapshotToState(set, 'idle')
        return
      }

      if (
        !suppressAutoOpenPanel &&
        res.log &&
        res.log.startsWith('[Serial Monitor]') &&
        useSettingsStore.getState().settings.simulation?.serialMonitorAutoOpen
      ) {
        usePanelStore.getState().openSimulationPanel()
      }

      syncSnapshotToState(set, 'running')
      const baseDelay = res.delayMs !== undefined ? Math.max(0, res.delayMs) : 450
      const speed = Math.max(0.1, get().speed)
      const waitMs = Math.max(15, Math.round(baseDelay / speed))
      timerId = setTimeout(tick, waitMs)
    }

    timerId = setTimeout(tick, 15)
  },

  pause: () => {
    clearSimTimer()
    set({ status: 'paused' })
    useFlowStore.getState().setSimState({ running: false })
  },

  stepOnce: () => {
    clearSimTimer()
    if (!engine || get().status === 'idle' || get().status === 'error') {
      const ok = get().compileAndLoad()
      if (!ok) return
    }
    if (!engine) return

    const res = engine.step()
    if (res.error) {
      set({ runtimeError: res.error })
      syncSnapshotToState(set, 'error')
      return
    }

    if (
      res.log &&
      res.log.startsWith('[Serial Monitor]') &&
      useSettingsStore.getState().settings.simulation?.serialMonitorAutoOpen
    ) {
      usePanelStore.getState().openSimulationPanel()
    }

    syncSnapshotToState(set, res.done ? 'idle' : 'paused')
  },

  stop: () => {
    get().reset()
  },

  reset: () => {
    clearSimTimer()
    engine = null
    startedAt = null
    suppressAutoOpenPanel = false
    set({
      status: 'idle',
      phase: 'setup',
      step: 0,
      cycleCount: 0,
      currentNodeId: null,
      variables: {},
      pinStates: {},
      hardwareStates: {},
      logs: [],
      compileDiagnostics: [],
      runtimeError: null,
    })
    useFlowStore.getState().resetSim()
  },

  setSpeed: (speed) => {
    const safeSpeed = Math.max(0.25, Math.min(4, speed))
    set({ speed: safeSpeed })
  },

  setContinuousLoop: (val) => {
    set({ continuousLoop: val })
  },

  setPinInput: (pin, value, kind = 'digital') => {
    const trimmed = pin.trim()
    if (!trimmed) return
    if (engine) {
      engine.setPinInput(trimmed, value, kind)
      set({ pinStates: engine.getPinStates() })
      return
    }
    set((s) => ({
      pinStates: {
        ...s.pinStates,
        [trimmed]: {
          pin: trimmed,
          mode: 'INPUT',
          value: kind === 'digital' ? (value ? 1 : 0) : Math.max(0, Math.min(1023, Math.round(value))),
          kind,
          lastUpdatedStep: s.step,
        },
      },
    }))
  },

  setHardwareMockValue: (key, field, value) => {
    if (engine) {
      engine.setHardwareMockValue(key, field, value)
      set({ hardwareStates: engine.getAllHardwareStates() })
      return
    }
    set((s) => ({
      hardwareStates: {
        ...s.hardwareStates,
        [key]: {
          ...(s.hardwareStates[key] || {}),
          [field]: value,
        },
      },
    }))
  },

  sendSerialInput: (text) => {
    const trimmed = text.trim()
    if (!trimmed) return
    if (engine) {
      engine.pushSerialInput(trimmed)
      set({ logs: engine.getStructuredLogs() })
      return
    }
    set((s) => ({
      logs: [
        ...s.logs,
        {
          id: localLogCounter++,
          step: s.step,
          source: 'system',
          message: `[TX] ${trimmed}`,
          timestamp: Date.now(),
        },
      ],
    }))
  },

  clearLogs: () => {
    if (engine) {
      engine.clearLogs()
    }
    set({ logs: [] })
  },
}))
