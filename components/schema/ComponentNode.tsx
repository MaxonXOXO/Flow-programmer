'use client'

import { useLayoutEffect, useEffect } from 'react'
import { Handle, Position, NodeProps, useUpdateNodeInternals } from '@xyflow/react'
import { useFlowStore } from '@/store/userFlowStore'
import { useSimulationStore } from '@/store/useSimulationStore'
import { useSettingsStore } from '@/store/useSettingsStore'
import { isBoardSchemaNode } from '@/store/nodeIdentity'
import { GripHorizontal } from 'lucide-react'
import { ComponentDefinition } from '@/lib/registry/components/types'
import { getComponentPackageIcon } from '@/lib/registry/components/componentIcon'

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

// Neon category style mappings
const categoryStyles: Record<string, { border: string, bg: string, accent: string }> = {
  sensor:   { border: '#2fd18b', bg: 'rgba(47, 209, 139, 0.06)', accent: '#2fd18b' },
  actuator: { border: '#5fa3ff', bg: 'rgba(95, 163, 255, 0.06)', accent: '#5fa3ff' },
  display:  { border: '#ff5f9e', bg: 'rgba(255, 95, 158, 0.06)', accent: '#ff5f9e' },
  power:    { border: '#ffb13d', bg: 'rgba(255, 177, 61, 0.06)', accent: '#ffb13d' },
  comms:    { border: '#5fa3ff', bg: 'rgba(95, 163, 255, 0.06)', accent: '#5fa3ff' },
  communication: { border: '#5fa3ff', bg: 'rgba(95, 163, 255, 0.06)', accent: '#5fa3ff' },
  motor_driver:  { border: '#ffb13d', bg: 'rgba(255, 177, 61, 0.06)', accent: '#ffb13d' },
}

export default function ComponentNode(props: NodeProps) {
  const { id, data, selected } = props
  const { schemaNodes, schemaEdges, updateSchemaNodeData } = useFlowStore()
  const simStatus = useSimulationStore((s) => s.status)
  const hardwareStates = useSimulationStore((s) => s.hardwareStates)
  const pinStates = useSimulationStore((s) => s.pinStates)
  const setHardwareMockValue = useSimulationStore((s) => s.setHardwareMockValue)
  const liveGpioPreview = useSettingsStore((s) => s.settings.simulation.liveGpioPreview)
  const updateNodeInternals = useUpdateNodeInternals()
  const isSimLive = liveGpioPreview && (simStatus === 'running' || simStatus === 'paused')
  
  // Accept ComponentDefinition from data.definition, fallback to legacy schema properties
  const definition = data.definition as ComponentDefinition | undefined

  const label = definition ? definition.name : (data.label as string)
  const componentType = definition ? definition.category : (data.componentType as string)
  const pins = definition ? definition.pins : (data.pins as { id: string, label: string }[] || [])
  const params = data.params as Record<string, string> | undefined

  const styles = categoryStyles[componentType] || categoryStyles.sensor

  // Resolve live simulation hardware state & connected board pin state
  const candidateKeys = [
    typeof data.instanceName === 'string' ? data.instanceName : '',
    typeof data.componentInstanceId === 'string' ? data.componentInstanceId : '',
    id,
  ].filter(Boolean)

  let hwKey: string | undefined = candidateKeys.find((k) => Boolean(hardwareStates[k]))
  if (!hwKey) {
    hwKey = Object.keys(hardwareStates).find((k) => hardwareStates[k]?._instanceId === id)
  }
  const hwState = hwKey ? hardwareStates[hwKey] : undefined
  const resolvedPkgId = String(
    hwState?._packageId ||
      (data.packageId as string) ||
      (definition as any)?.id ||
      (definition as any)?.metadata?.id ||
      ''
  ).toLowerCase()

  const connectedPinState = schemaEdges
    .filter((e) => e.source === id || e.target === id)
    .map((e) => {
      const otherHandle = (e.source === id ? e.targetHandle : e.sourceHandle) || ''
      return pinStates[otherHandle] || pinStates[otherHandle.replace(/^D/i, '')]
    })
    .find(Boolean)

  const isActuatorPkg = ['led', 'relay', 'buzzer'].includes(resolvedPkgId)
  const isActuatorOn = isActuatorPkg && ((Number(hwState?.state) || 0) > 0 || (Number(connectedPinState?.value) || 0) > 0)

  const digitalAliasMap: Record<string, string> = {
    pir_motion: 'motion',
    ir_obstacle: 'obstacle',
    vibration_sensor: 'vibration',
    flame_sensor: 'flame',
    push_button: 'pressed',
  }
  const digitalAliasField = digitalAliasMap[resolvedPkgId]
  const isDigitalSensor = Boolean(digitalAliasField)
  const isAnalogSensor = ['ldr_light', 'soil_moisture', 'water_level', 'mq_gas'].includes(resolvedPkgId)

  // Dynamic orientation calculation: Pins always face the central MCU board
  const thisNode = schemaNodes.find(n => n.id === id)
  const boardNode = schemaNodes.find(isBoardSchemaNode)
  
  // Use live drag coordinates when available to prevent lag during dragging
  const compX = typeof (props as any).positionAbsoluteX === 'number'
    ? (props as any).positionAbsoluteX
    : (thisNode?.position.x ?? 0)
  const boardX = typeof (boardNode as any)?.positionAbsoluteX === 'number'
    ? (boardNode as any).positionAbsoluteX
    : (boardNode?.position.x ?? 350)

  const boardWidth = (boardNode?.measured?.width || (boardNode as any)?.width || 310)
  const compWidth = ((props as any).width || (props as any).measured?.width || 160)

  const compCenterX = compX + compWidth / 2
  const boardCenterX = boardX + boardWidth / 2

  // If component center is to the LEFT of Board center, pins face RIGHT towards Board.
  // If component center is to the RIGHT of Board center, pins face LEFT towards Board.
  const pinsOnRight = compCenterX < boardCenterX

  // Globally sync React Flow's internal handle bounds whenever orientation or pin count changes
  useIsomorphicLayoutEffect(() => {
    updateNodeInternals(id)
  }, [id, pinsOnRight, pins.length, updateNodeInternals])

  return (
    <div style={{
      background: 'var(--color-bg-panel)',
      border: `1px solid ${
        isSimLive && isActuatorOn
          ? '#22c55e'
          : selected
            ? 'var(--color-accent-blue)'
            : styles.border + '55'
      }`,
      borderRadius: 6,
      minWidth: 155,
      fontFamily: 'var(--font-sans)',
      boxShadow:
        isSimLive && isActuatorOn
          ? '0 0 18px rgba(34, 197, 94, 0.45), 0 0 0 1px rgba(34, 197, 94, 0.6)'
          : selected
            ? '0 0 14px rgba(95, 163, 255, 0.3), 0 0 0 1px var(--color-accent-blue)'
            : '0 4px 16px rgba(0,0,0,0.5)',
    }}>
      
      {/* Header Bar */}
      <div style={{
        padding: '8px 10px',
        background: styles.bg,
        borderBottom: '1px solid var(--color-border)',
        display: 'flex',
        alignItems: 'center',
        gap: 8,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {getComponentPackageIcon(definition || data, {
            className: 'w-4 h-4',
            color: styles.accent,
            fallback: <GripHorizontal className="w-4 h-4" style={{ color: styles.accent }} />
          })}
        </div>
        <div>
          <div style={{ color: 'var(--color-text-bright)', fontSize: 11, fontWeight: 700 }}>
            {label}
          </div>
          <div style={{ color: styles.accent, fontSize: 8.5, fontWeight: 600, textTransform: 'uppercase', marginTop: 1, fontFamily: 'var(--font-mono)' }}>
            {componentType}
          </div>
        </div>
      </div>

      {/* Pins section - Dynamic orientation facing Arduino Uno */}
      <div style={{ padding: '6px 0', display: 'flex', flexDirection: 'column', gap: 2 }}>
        {pins.map(pin => (
          <div
            key={pin.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: pinsOnRight ? 'flex-end' : 'flex-start',
              padding: '3px 10px',
              gap: 6,
              position: 'relative',
              height: 20,
            }}
          >
            {pinsOnRight ? (
              <>
                <span style={{ fontSize: 8, color: 'var(--color-text-dim)', marginRight: 'auto', fontFamily: 'var(--font-mono)' }}>
                  [{pin.id}]
                </span>
                <span style={{ fontSize: 9.5, color: 'var(--color-text-normal)', fontWeight: 600 }}>
                  {pin.label}
                </span>
                <Handle
                  key={`${pin.id}-right`}
                  type="source"
                  position={Position.Right}
                  id={pin.id}
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: '50%',
                    transform: 'translate(50%, -50%)',
                    width: 9,
                    height: 9,
                    background: '#0f172a',
                    border: '2px solid #ffd043',
                    borderRadius: '50%',
                    cursor: 'pointer',
                    boxShadow: '0 0 6px rgba(255, 208, 67, 0.6)',
                    zIndex: 30,
                  }}
                />
              </>
            ) : (
              <>
                <Handle
                  key={`${pin.id}-left`}
                  type="source"
                  position={Position.Left}
                  id={pin.id}
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: '50%',
                    transform: 'translate(-50%, -50%)',
                    width: 9,
                    height: 9,
                    background: '#0f172a',
                    border: '2px solid #ffd043',
                    borderRadius: '50%',
                    cursor: 'pointer',
                    boxShadow: '0 0 6px rgba(255, 208, 67, 0.6)',
                    zIndex: 30,
                  }}
                />
                <span style={{ fontSize: 9.5, color: 'var(--color-text-normal)', fontWeight: 600 }}>
                  {pin.label}
                </span>
                <span style={{ fontSize: 8, color: 'var(--color-text-dim)', marginLeft: 'auto', fontFamily: 'var(--font-mono)' }}>
                  [{pin.id}]
                </span>
              </>
            )}
          </div>
        ))}
      </div>

      {/* Live Simulation Strip */}
      {isSimLive && (hwState || connectedPinState) && (
        <div
          className="nodrag nopan"
          onMouseDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          style={{
            padding: '6px 10px',
            borderTop: '1px solid var(--color-border)',
            background: 'var(--color-bg-elevated)',
            borderRadius: '0 0 5px 5px',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            fontFamily: 'var(--font-mono)',
            fontSize: 9.5,
          }}
        >
          {isActuatorPkg && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 5, color: 'var(--color-text-dim)' }}>
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    background: isActuatorOn ? '#22c55e' : '#475569',
                    boxShadow: isActuatorOn ? '0 0 8px #22c55e' : 'none',
                  }}
                />
                SIM
              </span>
              <span style={{ fontWeight: 700, color: isActuatorOn ? '#4ade80' : 'var(--color-text-dim)' }}>
                {connectedPinState?.kind === 'analog'
                  ? `PWM ${connectedPinState.value}`
                  : isActuatorOn
                    ? 'ON'
                    : 'OFF'}
              </span>
            </div>
          )}

          {resolvedPkgId === 'servo_motor' && hwState && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--color-text-dim)' }}>ANGLE</span>
                <span style={{ color: '#38bdf8', fontWeight: 700 }}>{Number(hwState.angle ?? 90)}°</span>
              </div>
              <div style={{ height: 4, borderRadius: 2, background: 'var(--color-bg-hover)', overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${Math.max(0, Math.min(100, (Number(hwState.angle ?? 90) / 180) * 100))}%`,
                    height: '100%',
                    background: '#38bdf8',
                  }}
                />
              </div>
            </div>
          )}

          {resolvedPkgId === 'lcd_16x2' && hwState && Array.isArray(hwState.lines) && (
            <div
              style={{
                background: '#0f291e',
                border: '1px solid #1f5c41',
                borderRadius: 3,
                padding: '3px 5px',
                color: '#6ee7b7',
                fontSize: 8.5,
                lineHeight: 1.35,
              }}
            >
              <div>{hwState.lines[0] || '\u00a0'}</div>
              <div>{hwState.lines[1] || '\u00a0'}</div>
            </div>
          )}

          {resolvedPkgId === 'oled_display' && hwState && (
            <div
              style={{
                background: '#060910',
                border: '1px solid #1e3a5f',
                borderRadius: 3,
                padding: '3px 5px',
                color: '#7dd3fc',
                fontSize: 8.5,
                minHeight: 18,
              }}
            >
              {String(hwState.text || '')}
            </div>
          )}

          {resolvedPkgId === 'ultrasonic_hcsr04' && hwKey && hwState && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--color-text-dim)' }}>DIST</span>
                <span style={{ color: '#4ade80', fontWeight: 700 }}>{Number(hwState.distance ?? 50)} cm</span>
              </div>
              <input
                type="range"
                min={2}
                max={400}
                value={Number(hwState.distance ?? 50)}
                onChange={(e) => setHardwareMockValue(hwKey!, 'distance', Number(e.target.value))}
                style={{ width: '100%', accentColor: '#22c55e', height: 12 }}
              />
            </div>
          )}

          {resolvedPkgId === 'dht11' && hwState && (
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#4ade80', fontWeight: 700 }}>
              <span>{Number(hwState.temperature ?? 24)}°C</span>
              <span style={{ color: '#38bdf8' }}>{Number(hwState.humidity ?? 45)}%</span>
            </div>
          )}

          {isDigitalSensor && hwKey && hwState && (
            <button
              type="button"
              onClick={() => {
                const next = Number(hwState.val ?? 0) > 0 ? 0 : 1
                setHardwareMockValue(hwKey!, 'val', next)
                if (digitalAliasField) {
                  setHardwareMockValue(hwKey!, digitalAliasField, next)
                }
              }}
              style={{
                width: '100%',
                padding: '2px 6px',
                borderRadius: 3,
                border: `1px solid ${Number(hwState.val ?? 0) > 0 ? 'rgba(34,197,94,0.5)' : 'var(--color-border)'}`,
                background: Number(hwState.val ?? 0) > 0 ? 'rgba(34,197,94,0.2)' : 'var(--color-bg-subtle)',
                color: Number(hwState.val ?? 0) > 0 ? '#4ade80' : 'var(--color-text-dim)',
                fontSize: 9,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {Number(hwState.val ?? 0) > 0 ? 'TRIGGERED (1)' : 'IDLE (0)'}
            </button>
          )}

          {isAnalogSensor && hwKey && hwState && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--color-text-dim)' }}>ANALOG</span>
                <span style={{ color: '#38bdf8', fontWeight: 700 }}>{Number(hwState.val ?? 512)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={1023}
                value={Number(hwState.val ?? 512)}
                onChange={(e) => setHardwareMockValue(hwKey!, 'val', Number(e.target.value))}
                style={{ width: '100%', accentColor: '#3b82f6', height: 12 }}
              />
            </div>
          )}

          {!isActuatorPkg &&
            !isDigitalSensor &&
            !isAnalogSensor &&
            resolvedPkgId !== 'servo_motor' &&
            resolvedPkgId !== 'lcd_16x2' &&
            resolvedPkgId !== 'oled_display' &&
            resolvedPkgId !== 'ultrasonic_hcsr04' &&
            resolvedPkgId !== 'dht11' &&
            connectedPinState && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--color-text-dim)' }}>{connectedPinState.pin}</span>
                <span
                  style={{
                    fontWeight: 700,
                    color:
                      connectedPinState.kind === 'analog'
                        ? '#38bdf8'
                        : connectedPinState.value > 0
                          ? '#4ade80'
                          : 'var(--color-text-dim)',
                  }}
                >
                  {connectedPinState.kind === 'analog'
                    ? connectedPinState.value
                    : connectedPinState.value > 0
                      ? 'HIGH'
                      : 'LOW'}
                </span>
              </div>
            )}
        </div>
      )}

      {/* Parameters / Variant section */}
      {params && params.variant !== undefined && (
        <div style={{
          padding: '4px 10px 8px',
          borderTop: '1px solid rgba(255,255,255,0.03)',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
        }}>
          <span style={{ fontSize: 8.5, color: 'var(--color-text-dim)', fontWeight: 600 }}>
            VARIANT / MODE
          </span>
          <select
            value={params.variant}
            onChange={(e) => {
              updateSchemaNodeData(id, {
                ...data,
                params: { ...params, variant: e.target.value }
              })
            }}
            style={{
              width: '100%',
              background: 'var(--color-bg-input)',
              border: '1px solid var(--color-border)',
              borderRadius: 3,
              padding: '2px 4px',
              fontSize: 10,
              color: 'var(--color-text-bright)',
              outline: 'none',
              cursor: 'pointer',
            }}
          >
            <option value="Active Low">Active Low</option>
            <option value="Active High">Active High</option>
          </select>
        </div>
      )}
      
    </div>
  )
}