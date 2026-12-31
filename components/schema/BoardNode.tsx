'use client'

import React, { useMemo } from 'react'
import { Handle, Position, NodeProps } from '@xyflow/react'
import { useFlowStore } from '@/store/userFlowStore'
import { useSimulationStore } from '@/store/useSimulationStore'
import { useSettingsStore } from '@/store/useSettingsStore'
import { getBoard, getMCU, pinSupports, CanonicalBoardDefinition, BoardPinDefinition } from '@/lib/registry/boards'
import ArduinoIcon from '@/components/Customkit/ArduinoIcon'
import { Cpu, Zap, Activity, AlertTriangle } from 'lucide-react'

// Helper to determine pin theme colors (color reserved for handles; neutral silkscreen chips for protocol tags)
function getPinVisuals(boardId: string, pinId: string, _pinDef?: BoardPinDefinition) {
  const isGround = pinSupports(boardId, pinId, 'ground')
  const isPower5V = pinSupports(boardId, pinId, 'power_5v') || pinSupports(boardId, pinId, 'power_vin')
  const isPower3V3 = pinSupports(boardId, pinId, 'power_3v3')
  const isPower = isPower5V || isPower3V3 || pinSupports(boardId, pinId, 'power')
  const isPWM = pinSupports(boardId, pinId, 'pwm')
  const isAnalog = pinSupports(boardId, pinId, 'analog')
  const isDAC = pinSupports(boardId, pinId, 'dac')
  const isI2C = pinSupports(boardId, pinId, 'i2c_sda') || pinSupports(boardId, pinId, 'i2c_scl')
  const isSPI = pinSupports(boardId, pinId, 'spi_sck') || pinSupports(boardId, pinId, 'spi_mosi') || pinSupports(boardId, pinId, 'spi_miso')
  const isUART = pinSupports(boardId, pinId, 'uart_tx') || pinSupports(boardId, pinId, 'uart_rx')
  const isTouch = pinSupports(boardId, pinId, 'touch')

  if (isGround) {
    return {
      textColor: 'var(--color-ground)',
      handleColor: 'var(--color-ground)',
      badge: null,
    }
  }

  if (isPower5V) {
    return {
      textColor: 'var(--color-power)',
      handleColor: 'var(--color-power)',
      badge: '5V',
    }
  }

  if (isPower3V3) {
    return {
      textColor: 'var(--color-signal)',
      handleColor: 'var(--color-signal)',
      badge: '3.3V',
    }
  }

  if (isPower) {
    return {
      textColor: 'var(--color-power)',
      handleColor: 'var(--color-power)',
      badge: 'PWR',
    }
  }

  let badge: string | null = null
  if (isDAC) badge = 'DAC'
  else if (isPWM) badge = 'PWM'
  else if (isAnalog) badge = 'ADC'
  else if (isI2C) badge = 'I2C'
  else if (isSPI) badge = 'SPI'
  else if (isUART) badge = 'UART'
  else if (isTouch) badge = 'TOUCH'

  return {
    textColor: isAnalog ? 'var(--color-text-bright)' : 'var(--color-text-normal)',
    handleColor: isPWM ? 'var(--color-signal)' : isAnalog ? 'var(--color-analog)' : 'var(--color-accent)',
    badge,
  }
}

export default function BoardNode({ id, data, selected }: NodeProps) {
  const project = useFlowStore((s) => s.project)
  const simStatus = useSimulationStore((s) => s.status)
  const pinStates = useSimulationStore((s) => s.pinStates)
  const liveGpioPreview = useSettingsStore((s) => s.settings.simulation.liveGpioPreview)
  const isSimLive = liveGpioPreview && (simStatus === 'running' || simStatus === 'paused')

  const getLivePinState = (pinId: string) =>
    pinStates[pinId] || pinStates[pinId.replace(/^D/i, '')]

  // 1. Authoritative Board Resolution from Project Hardware Contract or Node Data (no silent fallback)
  const boardId = useMemo(() => {
    return (
      project?.hardware?.boardId ||
      (data?.boardId as string) ||
      (data?.platform as string) ||
      project?.platform ||
      ''
    )
  }, [data, project])

  const board: CanonicalBoardDefinition | undefined = useMemo(() => {
    return boardId ? getBoard(boardId) : undefined
  }, [boardId])

  const mcu = useMemo(() => {
    return board ? getMCU(board.mcuId) : undefined
  }, [board])

  // 2. Compute Layout Groups (Left / Right)
  const { leftGroups, rightGroups } = useMemo(() => {
    if (!board) {
      return { leftGroups: [], rightGroups: [] }
    }
    if (board.defaultLayout?.pinGroups && board.defaultLayout.pinGroups.length > 0) {
      const left: Array<{ name: string; pinIds: string[] }> = []
      const right: Array<{ name: string; pinIds: string[] }> = []

      board.defaultLayout.pinGroups.forEach((group) => {
        if (group.side === 'left') {
          left.push({ name: group.name, pinIds: group.pinIds })
        } else {
          right.push({ name: group.name, pinIds: group.pinIds })
        }
      })

      return { leftGroups: left, rightGroups: right }
    }

    // Default heuristic partitioning if no layout is defined
    const allPinIds = Object.keys(board.pins)
    const leftPins: string[] = []
    const rightPins: string[] = []

    allPinIds.forEach((pinId) => {
      const isPowerOrAnalog =
        pinSupports(board.id, pinId, 'analog') ||
        pinSupports(board.id, pinId, 'power') ||
        pinSupports(board.id, pinId, 'ground')

      if (isPowerOrAnalog) {
        rightPins.push(pinId)
      } else {
        leftPins.push(pinId)
      }
    })

    return {
      leftGroups: [{ name: 'Digital I/O', pinIds: leftPins }],
      rightGroups: [{ name: 'Analog / Power', pinIds: rightPins }],
    }
  }, [board])

  if (!board) {
    return (
      <div
        style={{
          background: 'rgba(30, 12, 16, 0.94)',
          border: `1.5px solid ${selected ? '#f43f5e' : 'rgba(244, 63, 94, 0.45)'}`,
          borderRadius: 10,
          width: 280,
          padding: 16,
          fontFamily: 'var(--font-mono)',
          color: '#fecdd3',
          boxShadow: '0 8px 32px rgba(0,0,0,0.65)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <AlertTriangle className="w-4 h-4 text-[#f43f5e]" />
          <span style={{ fontSize: 12, fontWeight: 700, color: '#fff' }}>
            Hardware Contract Error
          </span>
        </div>
        <div style={{ fontSize: 11, lineHeight: 1.5, color: '#fda4af' }}>
          {boardId
            ? `Unrecognized board "${boardId}". Select a registered board in project hardware settings.`
            : 'No target board configured in project.hardware.boardId.'}
        </div>
      </div>
    )
  }

  const cardWidth = board.defaultLayout?.width || 310
  const isArduino = board.id.toLowerCase().includes('arduino')
  const mcuName = mcu?.name || (typeof board.mcu === 'string' ? board.mcu : (board.mcu?.name || 'Microcontroller'))
  const frequency = board.frequency || (mcu ? `${Math.round(mcu.clockFrequencyHz / 1_000_000)}MHz` : '16MHz')

  return (
    <div
      style={{
        background: 'var(--color-bg-panel)',
        border: `1.5px solid ${selected ? 'var(--color-accent)' : 'color-mix(in srgb, var(--color-accent) 32%, var(--color-border))'}`,
        borderRadius: 10,
        width: cardWidth,
        fontFamily: 'var(--font-mono)',
        boxShadow: selected
          ? '0 0 0 1px var(--color-accent), 0 12px 28px var(--color-shadow)'
          : '0 8px 24px var(--color-shadow)',
        position: 'relative',
      }}
    >
      {/* Silkscreen Grid Texture */}
      <div
        style={{
          position: 'absolute',
          inset: 4,
          border: '1px solid var(--color-border-subtle)',
          borderRadius: 7,
          pointerEvents: 'none',
          backgroundImage: 'radial-gradient(var(--color-canvas-grid) 1px, transparent 1px)',
          backgroundSize: '12px 12px',
        }}
      />

      {/* PCB Header */}
      <div
        style={{
          background: 'color-mix(in srgb, var(--color-accent) 12%, var(--color-bg-elevated))',
          borderRadius: '8px 8px 0 0',
          padding: '10px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid var(--color-border)',
          position: 'relative',
          zIndex: 1,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {isArduino ? (
            <ArduinoIcon size={20} color="var(--color-accent)" />
          ) : (
            <Cpu className="w-5 h-5" style={{ color: 'var(--color-accent)' }} />
          )}
          <div>
            <div
              style={{
                color: 'var(--color-text-bright)',
                fontWeight: 700,
                fontSize: 12.5,
                letterSpacing: '0.02em',
              }}
            >
              {board.name}
            </div>
            <div style={{ color: 'var(--color-text-dim)', fontSize: 9, marginTop: 1, fontWeight: 500 }}>
              {mcuName} / {frequency}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          {isSimLive && simStatus === 'running' && (
            <div
              style={{
                background: 'var(--color-success-bg)',
                border: '1px solid var(--color-success-border)',
                borderRadius: 4,
                padding: '2px 5px',
                fontSize: 8,
                fontWeight: 700,
                color: 'var(--color-success)',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <span
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: '50%',
                  background: 'var(--color-success)',
                }}
              />
              Live
            </div>
          )}
          <div
            style={{
              background: 'var(--color-bg-elevated)',
              border: '1px solid var(--color-border)',
              borderRadius: 4,
              padding: '2px 6px',
              fontSize: 8.5,
              fontWeight: 600,
              color: 'var(--color-text-dim)',
              textTransform: 'uppercase',
            }}
          >
            {board.architecture || mcu?.architecture || 'BOARD'}
          </div>
        </div>
      </div>

      {/* Dual Column Pin Layout */}
      <div style={{ display: 'flex', padding: '10px 0', position: 'relative', zIndex: 1 }}>
        {/* Left Side Header Pins */}
        <div style={{ flex: 1, borderRight: '1px dashed var(--color-border)' }}>
          {leftGroups.map((group, gIdx) => (
            <div key={gIdx} style={{ marginBottom: gIdx < leftGroups.length - 1 ? 8 : 0 }}>
              <div
                style={{
                  fontSize: 8.5,
                  color: 'var(--color-text-muted)',
                  textAlign: 'left',
                  paddingLeft: 12,
                  marginBottom: 6,
                  letterSpacing: '0.06em',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                }}
              >
                {group.name}
              </div>

              {group.pinIds.map((pinId) => {
                const pinDef = board.pins[pinId]
                if (!pinDef && !board.pins[pinId]) return null
                const visuals = getPinVisuals(board.id, pinId, pinDef)
                const pinLabel = pinDef?.label || pinId
                const livePin = isSimLive ? getLivePinState(pinId) : undefined
                const isLiveAnalog = livePin?.kind === 'analog'
                const isLiveHigh = Boolean(livePin && !isLiveAnalog && livePin.value > 0)

                return (
                  <div
                    key={pinId}
                    style={{
                      position: 'relative',
                      display: 'flex',
                      alignItems: 'center',
                      padding: '2.5px 0 2.5px 12px',
                      justifyContent: 'flex-start',
                      height: 20,
                    }}
                  >
                    <span style={{ fontSize: 10, color: visuals.textColor, fontWeight: 600 }}>{pinLabel}</span>
                    {visuals.badge && (
                      <span
                        style={{
                          fontSize: 7,
                          color: 'var(--color-text-dim)',
                          fontWeight: 600,
                          marginLeft: 4,
                          background: 'var(--color-bg-elevated)',
                          padding: '1px 3.5px',
                          borderRadius: 3,
                          border: '1px solid var(--color-border)',
                        }}
                      >
                        {visuals.badge}
                      </span>
                    )}
                    {livePin && (
                      <span
                        className="tabular-nums"
                        style={{
                          fontSize: 7,
                          fontWeight: 600,
                          marginLeft: 4,
                          padding: '1px 3.5px',
                          borderRadius: 3,
                          color: isLiveAnalog ? 'var(--color-analog)' : isLiveHigh ? 'var(--color-power)' : 'var(--color-text-muted)',
                          background: isLiveAnalog
                            ? 'color-mix(in srgb, var(--color-analog) 14%, transparent)'
                            : isLiveHigh
                              ? 'var(--color-success-bg)'
                              : 'var(--color-bg-subtle)',
                          border: `1px solid ${
                            isLiveAnalog
                              ? 'color-mix(in srgb, var(--color-analog) 35%, transparent)'
                              : isLiveHigh
                                ? 'var(--color-success-border)'
                                : 'var(--color-border)'
                          }`,
                        }}
                      >
                        {isLiveAnalog ? livePin.value : isLiveHigh ? 'HIGH' : 'LOW'}
                      </span>
                    )}

                    {/* Left Handle */}
                    <Handle
                      type="source"
                      position={Position.Left}
                      id={pinId}
                      style={{
                        position: 'absolute',
                        left: 0,
                        top: '50%',
                        transform: 'translate(-50%, -50%)',
                        width: 9,
                        height: 9,
                        background: isLiveAnalog ? 'var(--color-analog)' : isLiveHigh ? 'var(--color-power)' : 'var(--color-bg-panel)',
                        border: `2px solid ${
                          isLiveAnalog ? 'var(--color-analog)' : isLiveHigh ? 'var(--color-power)' : visuals.handleColor
                        }`,
                        borderRadius: '50%',
                        flexShrink: 0,
                        zIndex: 20,
                      }}
                    />
                  </div>
                )
              })}
            </div>
          ))}
        </div>

        {/* Right Side Header Pins */}
        <div style={{ flex: 1 }}>
          {rightGroups.map((group, gIdx) => (
            <div key={gIdx} style={{ marginBottom: gIdx < rightGroups.length - 1 ? 8 : 0 }}>
              <div
                style={{
                  fontSize: 8.5,
                  color: 'var(--color-text-muted)',
                  textAlign: 'right',
                  paddingRight: 12,
                  marginBottom: 6,
                  letterSpacing: '0.06em',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                }}
              >
                {group.name}
              </div>

              {group.pinIds.map((pinId) => {
                const pinDef = board.pins[pinId]
                if (!pinDef && !board.pins[pinId]) return null
                const visuals = getPinVisuals(board.id, pinId, pinDef)
                const pinLabel = pinDef?.label || pinId
                const livePin = isSimLive ? getLivePinState(pinId) : undefined
                const isLiveAnalog = livePin?.kind === 'analog'
                const isLiveHigh = Boolean(livePin && !isLiveAnalog && livePin.value > 0)

                return (
                  <div
                    key={pinId}
                    style={{
                      position: 'relative',
                      display: 'flex',
                      alignItems: 'center',
                      padding: '2.5px 12px 2.5px 0',
                      justifyContent: 'flex-end',
                      height: 20,
                    }}
                  >
                    {livePin && (
                      <span
                        className="tabular-nums"
                        style={{
                          fontSize: 7,
                          fontWeight: 600,
                          marginRight: 4,
                          padding: '1px 3.5px',
                          borderRadius: 3,
                          color: isLiveAnalog ? 'var(--color-analog)' : isLiveHigh ? 'var(--color-power)' : 'var(--color-text-muted)',
                          background: isLiveAnalog
                            ? 'color-mix(in srgb, var(--color-analog) 14%, transparent)'
                            : isLiveHigh
                              ? 'var(--color-success-bg)'
                              : 'var(--color-bg-subtle)',
                          border: `1px solid ${
                            isLiveAnalog
                              ? 'color-mix(in srgb, var(--color-analog) 35%, transparent)'
                              : isLiveHigh
                                ? 'var(--color-success-border)'
                                : 'var(--color-border)'
                          }`,
                        }}
                      >
                        {isLiveAnalog ? livePin.value : isLiveHigh ? 'HIGH' : 'LOW'}
                      </span>
                    )}
                    {visuals.badge && (
                      <span
                        style={{
                          fontSize: 7,
                          color: 'var(--color-text-dim)',
                          fontWeight: 600,
                          marginRight: 4,
                          background: 'var(--color-bg-elevated)',
                          padding: '1px 3.5px',
                          borderRadius: 3,
                          border: '1px solid var(--color-border)',
                        }}
                      >
                        {visuals.badge}
                      </span>
                    )}
                    <span style={{ fontSize: 10, color: visuals.textColor, fontWeight: 600 }}>{pinLabel}</span>

                    {/* Right Handle */}
                    <Handle
                      type="source"
                      position={Position.Right}
                      id={pinId}
                      style={{
                        position: 'absolute',
                        right: 0,
                        top: '50%',
                        transform: 'translate(50%, -50%)',
                        width: 9,
                        height: 9,
                        background: isLiveAnalog ? 'var(--color-analog)' : isLiveHigh ? 'var(--color-power)' : 'var(--color-bg-panel)',
                        border: `2px solid ${
                          isLiveAnalog ? 'var(--color-analog)' : isLiveHigh ? 'var(--color-power)' : visuals.handleColor
                        }`,
                        borderRadius: '50%',
                        flexShrink: 0,
                        zIndex: 20,
                      }}
                    />
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
