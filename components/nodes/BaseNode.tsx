'use client'

import { Handle, Position, NodeProps } from '@xyflow/react'
import { useFlowStore } from '@/store/userFlowStore'
import { 
  PlayCircle, StopCircle, GitFork, RotateCw, Repeat, Timer, 
  Binary, Braces, Printer, Type, Activity, Zap, Link,
  Eye, Thermometer, Radio, Sun, Wrench, Tv, Monitor,
  Flame, Droplets, Waves, Wind, Cpu, Maximize2, Plus, Trash2,
  Lightbulb, Volume2, Square, Settings, Wifi, HelpCircle
} from 'lucide-react'
import {
  DhtSensorIcon,
  PirMotionIcon,
  IrObstacleIcon,
  PushButtonIcon,
  DcMotorIcon,
  L298NIcon,
  L293DIcon,
  OledDisplayIcon,
} from '@/components/Customkit/ModuleIcons'

interface BaseNodeData {
  label: string
  params?: Record<string, string>
  nodeType?: string
  icon?: string
}

// Category styles: colored top header bars using hardware-semantic tokens
const categoryStyles: Record<string, { headerBg: string, iconColor: string, textColor: string }> = {
  start:         { headerBg: 'color-mix(in srgb, var(--color-power) 14%, var(--color-bg-elevated))',  iconColor: 'var(--color-power)',       textColor: 'var(--color-power)' },
  end:           { headerBg: 'color-mix(in srgb, var(--color-ground) 14%, var(--color-bg-elevated))', iconColor: 'var(--color-ground)',      textColor: 'var(--color-ground)' },
  return:        { headerBg: 'color-mix(in srgb, var(--color-ground) 14%, var(--color-bg-elevated))', iconColor: 'var(--color-ground)',      textColor: 'var(--color-ground)' },
  condition:     { headerBg: 'color-mix(in srgb, var(--color-signal) 14%, var(--color-bg-elevated))', iconColor: 'var(--color-signal)',      textColor: 'var(--color-signal)' },
  loop:          { headerBg: 'color-mix(in srgb, var(--color-accent) 16%, var(--color-bg-elevated))', iconColor: 'var(--color-accent)',      textColor: 'var(--color-accent)' },
  simple_loop:   { headerBg: 'color-mix(in srgb, var(--color-accent) 16%, var(--color-bg-elevated))', iconColor: 'var(--color-accent)',      textColor: 'var(--color-accent)' },
  variable:      { headerBg: 'color-mix(in srgb, var(--color-analog) 14%, var(--color-bg-elevated))', iconColor: 'var(--color-analog)',      textColor: 'var(--color-analog)' },
  assignment:    { headerBg: 'color-mix(in srgb, var(--color-analog) 14%, var(--color-bg-elevated))', iconColor: 'var(--color-analog)',      textColor: 'var(--color-analog)' },
  function:      { headerBg: 'color-mix(in srgb, var(--color-accent) 16%, var(--color-bg-elevated))', iconColor: 'var(--color-accent)',      textColor: 'var(--color-accent)' },
  function_call: { headerBg: 'color-mix(in srgb, var(--color-accent) 16%, var(--color-bg-elevated))', iconColor: 'var(--color-accent)',      textColor: 'var(--color-accent)' },
  print:         { headerBg: 'color-mix(in srgb, var(--color-power) 12%, var(--color-bg-elevated))',  iconColor: 'var(--color-power)',       textColor: 'var(--color-power)' },
  sensor:        { headerBg: 'color-mix(in srgb, var(--color-signal) 14%, var(--color-bg-elevated))', iconColor: 'var(--color-signal)',      textColor: 'var(--color-signal)' },
  delay:         { headerBg: 'color-mix(in srgb, var(--color-text-normal) 10%, var(--color-bg-elevated))', iconColor: 'var(--color-text-normal)', textColor: 'var(--color-text-normal)' },
  gpio:          { headerBg: 'color-mix(in srgb, var(--color-signal) 14%, var(--color-bg-elevated))', iconColor: 'var(--color-signal)',      textColor: 'var(--color-signal)' },
  api:           { headerBg: 'color-mix(in srgb, var(--color-analog) 14%, var(--color-bg-elevated))', iconColor: 'var(--color-analog)',      textColor: 'var(--color-analog)' },
  input:         { headerBg: 'color-mix(in srgb, var(--color-analog) 12%, var(--color-bg-elevated))', iconColor: 'var(--color-analog)',      textColor: 'var(--color-analog)' },

  // Canonical hardware primitives
  digital_read:  { headerBg: 'color-mix(in srgb, var(--color-signal) 14%, var(--color-bg-elevated))', iconColor: 'var(--color-signal)',      textColor: 'var(--color-signal)' },
  digital_write: { headerBg: 'color-mix(in srgb, var(--color-signal) 14%, var(--color-bg-elevated))', iconColor: 'var(--color-signal)',      textColor: 'var(--color-signal)' },
  analog_read:   { headerBg: 'color-mix(in srgb, var(--color-analog) 14%, var(--color-bg-elevated))', iconColor: 'var(--color-analog)',      textColor: 'var(--color-analog)' },
  pwm_write:     { headerBg: 'color-mix(in srgb, var(--color-analog) 14%, var(--color-bg-elevated))', iconColor: 'var(--color-analog)',      textColor: 'var(--color-analog)' },
  pulse_in:      { headerBg: 'color-mix(in srgb, var(--color-signal) 14%, var(--color-bg-elevated))', iconColor: 'var(--color-signal)',      textColor: 'var(--color-signal)' },
  component:     { headerBg: 'color-mix(in srgb, var(--color-power) 14%, var(--color-bg-elevated))',  iconColor: 'var(--color-power)',       textColor: 'var(--color-power)' },

  // Specific sensor templates
  dht:           { headerBg: 'color-mix(in srgb, var(--color-signal) 14%, var(--color-bg-elevated))', iconColor: 'var(--color-signal)',      textColor: 'var(--color-signal)' },
  ultrasonic:    { headerBg: 'color-mix(in srgb, var(--color-signal) 14%, var(--color-bg-elevated))', iconColor: 'var(--color-signal)',      textColor: 'var(--color-signal)' },
  pir:           { headerBg: 'color-mix(in srgb, var(--color-signal) 14%, var(--color-bg-elevated))', iconColor: 'var(--color-signal)',      textColor: 'var(--color-signal)' },
  ldr:           { headerBg: 'color-mix(in srgb, var(--color-analog) 14%, var(--color-bg-elevated))', iconColor: 'var(--color-analog)',      textColor: 'var(--color-analog)' },
  ir:            { headerBg: 'color-mix(in srgb, var(--color-signal) 14%, var(--color-bg-elevated))', iconColor: 'var(--color-signal)',      textColor: 'var(--color-signal)' },
  flame:         { headerBg: 'color-mix(in srgb, var(--color-ground) 14%, var(--color-bg-elevated))', iconColor: 'var(--color-ground)',      textColor: 'var(--color-ground)' },
  soilMoisture:  { headerBg: 'color-mix(in srgb, var(--color-analog) 14%, var(--color-bg-elevated))', iconColor: 'var(--color-analog)',      textColor: 'var(--color-analog)' },
  waterLevel:    { headerBg: 'color-mix(in srgb, var(--color-analog) 14%, var(--color-bg-elevated))', iconColor: 'var(--color-analog)',      textColor: 'var(--color-analog)' },
  mqGas:         { headerBg: 'color-mix(in srgb, var(--color-signal) 14%, var(--color-bg-elevated))', iconColor: 'var(--color-signal)',      textColor: 'var(--color-signal)' },
  vibration:     { headerBg: 'color-mix(in srgb, var(--color-signal) 14%, var(--color-bg-elevated))', iconColor: 'var(--color-signal)',      textColor: 'var(--color-signal)' },

  // Specific control devices
  servo:         { headerBg: 'color-mix(in srgb, var(--color-power) 14%, var(--color-bg-elevated))',  iconColor: 'var(--color-power)',       textColor: 'var(--color-power)' },
  lcd:           { headerBg: 'color-mix(in srgb, var(--color-accent) 16%, var(--color-bg-elevated))', iconColor: 'var(--color-accent)',      textColor: 'var(--color-accent)' },
  oled:          { headerBg: 'color-mix(in srgb, var(--color-accent) 16%, var(--color-bg-elevated))', iconColor: 'var(--color-accent)',      textColor: 'var(--color-accent)' },
  l298n:         { headerBg: 'color-mix(in srgb, var(--color-power) 14%, var(--color-bg-elevated))',  iconColor: 'var(--color-power)',       textColor: 'var(--color-power)' },
  l293d:         { headerBg: 'color-mix(in srgb, var(--color-power) 14%, var(--color-bg-elevated))',  iconColor: 'var(--color-power)',       textColor: 'var(--color-power)' },
}

// Map package IDs to their canonical Lucide vector icons
function getComponentIconByPackageId(packageId: string, iconProps: any) {
  const norm = packageId.toLowerCase().trim()
  switch (norm) {
    case 'ldr_light':
    case 'ldr':
      return <Sun {...iconProps} />
    case 'ultrasonic_hcsr04':
    case 'ultrasonic':
      return <Radio {...iconProps} />
    case 'dht11':
    case 'dht22':
    case 'dht':
      return <DhtSensorIcon {...iconProps} />
    case 'pir_motion':
    case 'pir':
      return <PirMotionIcon {...iconProps} />
    case 'ir_obstacle':
    case 'ir':
      return <IrObstacleIcon {...iconProps} />
    case 'flame_sensor':
    case 'flame':
      return <Flame {...iconProps} />
    case 'soil_moisture':
    case 'soilmoisture':
      return <Droplets {...iconProps} />
    case 'water_level':
    case 'waterlevel':
      return <Waves {...iconProps} />
    case 'mq_gas':
    case 'mqgas':
      return <Wind {...iconProps} />
    case 'vibration_sensor':
    case 'vibration':
      return <Activity {...iconProps} />
    case 'servo_motor':
    case 'servo':
      return <Wrench {...iconProps} />
    case 'lcd_16x2':
    case 'lcd':
      return <Tv {...iconProps} />
    case 'oled_display':
    case 'oled':
      return <OledDisplayIcon {...iconProps} />
    case 'l298n':
      return <L298NIcon {...iconProps} />
    case 'l293d':
      return <L293DIcon {...iconProps} />
    case 'dc_motor':
      return <DcMotorIcon {...iconProps} />
    case 'led':
      return <Lightbulb {...iconProps} />
    case 'relay':
      return <Zap {...iconProps} />
    case 'buzzer':
      return <Volume2 {...iconProps} />
    case 'push_button':
    case 'button':
      return <PushButtonIcon {...iconProps} />
    default:
      return null
  }
}

// Convert emoji/symbol strings to Lucide vector icons (prevents raw text emojis on canvas)
function getVectorIconFromSymbol(symbol: string, iconProps: any) {
  switch (symbol) {
    case '💡': return <Lightbulb {...iconProps} />
    case '⬛': return <StopCircle {...iconProps} />
    case '🌡':
    case '🌡️': return <Thermometer {...iconProps} />
    case '📡': return <Radio {...iconProps} />
    case '👁':
    case '👁️': return <Eye {...iconProps} />
    case '☀':
    case '☀️': return <Sun {...iconProps} />
    case '⚙':
    case '⚙️': return <Settings {...iconProps} />
    case '🔧': return <Wrench {...iconProps} />
    case '🔔': return <Volume2 {...iconProps} />
    case '⚡': return <Zap {...iconProps} />
    case '📺': return <Tv {...iconProps} />
    case '🖥':
    case '🖥️': return <Monitor {...iconProps} />
    case '📶': return <Wifi {...iconProps} />
    case '🔥': return <Flame {...iconProps} />
    case '🌱': return <Droplets {...iconProps} />
    case '💧': return <Waves {...iconProps} />
    case '💨': return <Wind {...iconProps} />
    case '📳': return <Activity {...iconProps} />
    case '🔌': return <Cpu {...iconProps} />
    case '▶':
    case '▶️': return <PlayCircle {...iconProps} />
    case '↩': return <StopCircle {...iconProps} />
    case '◇': return <GitFork {...iconProps} />
    case '↻': return <RotateCw {...iconProps} />
    case '⏱':
    case '⏱️': return <Timer {...iconProps} />
    case 'x=': return <Binary {...iconProps} />
    case 'ƒ()':
    case '{}': return <Braces {...iconProps} />
    case 'call()': return <PlayCircle {...iconProps} />
    case '»': return <Printer {...iconProps} />
    case '←': return <Type {...iconProps} />
    case '≋':
    case '○': return <Activity {...iconProps} />
    case '⇌': return <Link {...iconProps} />
    default: return null
  }
}

// Get vector icons for node headers
function getNodeHeaderIcon(
  nodeType: string, 
  color: string, 
  className: string = 'w-4 h-4',
  packageId?: string,
  rawIcon?: string
) {
  const iconProps = { className, style: { color } }

  // 1. If component package ID is specified, use the package-specific Lucide vector icon
  if (packageId) {
    const pkgIcon = getComponentIconByPackageId(packageId, iconProps)
    if (pkgIcon) return pkgIcon
  }

  // 2. Specific sensor templates / legacy component aliases
  const compIcon = getComponentIconByPackageId(nodeType, iconProps)
  if (compIcon) return compIcon

  // 3. Known Flow-IDE canonical primitive node types
  switch (nodeType) {
    case 'start': return <PlayCircle {...iconProps} />
    case 'end': return <StopCircle {...iconProps} />
    case 'return': return <StopCircle {...iconProps} />
    case 'condition': return <GitFork {...iconProps} />
    case 'loop': return <RotateCw {...iconProps} />
    case 'simple_loop': return <Repeat {...iconProps} />
    case 'delay': return <Timer {...iconProps} />
    case 'variable': return <Binary {...iconProps} />
    case 'assignment': return <Binary {...iconProps} />
    case 'function': return <Braces {...iconProps} />
    case 'function_call': return <PlayCircle {...iconProps} />
    case 'print': return <Printer {...iconProps} />
    case 'input': return <Type {...iconProps} />
    case 'sensor': return <Activity {...iconProps} />
    case 'gpio': return <Zap {...iconProps} />
    case 'digital_read': return <Zap {...iconProps} />
    case 'digital_write': return <Zap {...iconProps} />
    case 'analog_read': return <Activity {...iconProps} />
    case 'pwm_write': return <Activity {...iconProps} />
    case 'pulse_in': return <Timer {...iconProps} />
    case 'component': return <Cpu {...iconProps} />
    case 'api': return <Link {...iconProps} />
  }

  if (rawIcon) {
    const symIcon = getVectorIconFromSymbol(rawIcon, iconProps)
    if (symIcon) return symIcon
  }

  // 5. Default fallback
  return <PlayCircle {...iconProps} />
}

const HIDDEN_INTERNAL_PARAMS = new Set([
  'packageId',
  'componentInstanceId',
  'subflowDocId',
  'componentId',
  'instanceId',
])

export function getVisibleNodeParams(params: Record<string, string>): [string, string][] {
  return Object.entries(params).filter(([key]) => {
    if (HIDDEN_INTERNAL_PARAMS.has(key)) return false
    // Hide redundant pin aliases: e.g. hide 'pin1Pin' if 'pin1' is present
    if (key.endsWith('Pin')) {
      const base = key.slice(0, -3)
      if (params[base] !== undefined) return false
    }
    // Hide generic 'pin' alias if 'pin1' or 'trig' or 'signal' is present
    if (key === 'pin') {
      if (params.pin1 !== undefined || params.trig !== undefined || params.signal !== undefined) {
        return false
      }
    }
    // Hide redundant 'out' alias when 'pin' is already shown (e.g. water_level sensor)
    if (key === 'out' && params.pin !== undefined) {
      return false
    }
    // Hide legacy 'var' if 'target' is present
    if (key === 'var' && params.target !== undefined) {
      return false
    }
    // Hide legacy 'ms' if 'duration' is present
    if (key === 'ms' && params.duration !== undefined) {
      return false
    }
    return true
  })
}

export default function BaseNode({ id, data, selected }: NodeProps) {
  const nodeData = data as unknown as BaseNodeData
  const type = nodeData.nodeType || 'start'
  const style = categoryStyles[type] || categoryStyles.start
  const {
    simState,
    subFlows,
    subFlowStack,
    flowNodes,
    documents,
    activeDocumentId,
    updateAnyFlowNodeData,
  } = useFlowStore()
  const params = nodeData.params || {}
  const hasSubFlow = type === 'function' && subFlows[id] && subFlows[id].nodes.length > 2

  // Display-only $param resolution when viewing a component subflow
  const activeDoc = documents.find(d => d.id === activeDocumentId)
  const resolvedBindings: Record<string, string> = {}
  if (activeDoc?.type === 'subflow') {
    const subDoc = activeDoc as any
    const boundNode = flowNodes.find((n: any) => {
      const d = n.data || {}
      return (
        (subDoc.componentInstanceId && d.componentInstanceId === subDoc.componentInstanceId) ||
        d.subflowDocId === subDoc.id ||
        d.params?.subflowDocId === subDoc.id
      )
    })
    const boundParams = (boundNode?.data as any)?.params || {}
    Object.entries(boundParams).forEach(([k, v]) => {
      if (v !== undefined && v !== null && typeof v !== 'object') {
        resolvedBindings[k] = String(v)
      }
    })
    if (boundParams.instanceName === undefined && (boundNode?.data as any)?.instanceName) {
      resolvedBindings.instanceName = String((boundNode!.data as any).instanceName)
    }
    // Map common pin alias fallbacks (e.g. $out -> params.pin)
    if (resolvedBindings.out === undefined && resolvedBindings.pin !== undefined) {
      resolvedBindings.out = resolvedBindings.pin
    }
    if (resolvedBindings.ao === undefined && resolvedBindings.pin !== undefined) {
      resolvedBindings.ao = resolvedBindings.pin
    }
  }

  const resolveDisplayToken = (raw: string): { value: string; token?: string } => {
    const trimmed = raw.trim()
    if (trimmed.startsWith('$')) {
      const key = trimmed.slice(1)
      if (resolvedBindings[key] !== undefined && resolvedBindings[key] !== '') {
        return { value: resolvedBindings[key], token: trimmed }
      }
    }
    return { value: raw }
  }

  const isSubFlowStart = type === 'start' && subFlowStack.length > 0
  const parentFnNode = isSubFlowStart ? (() => {
    const parentId = subFlowStack[subFlowStack.length - 1]
    let pNode = flowNodes.find(n => n.id === parentId)
    if (!pNode) {
      for (const sfId of Object.keys(subFlows)) {
        const found = subFlows[sfId].nodes.find(n => n.id === parentId)
        if (found) { pNode = found; break; }
      }
    }
    return pNode
  })() : null

  let rawParams = parentFnNode ? (parentFnNode.data as any)?.params || {} : params
  // Uniform normalization for delay primitive: ensure duration & unit are always present
  if (type === 'delay') {
    if (rawParams.ms && !rawParams.duration) {
      rawParams = {
        duration: String(rawParams.ms),
        unit: rawParams.unit || 'ms',
        ...rawParams,
      }
    } else if (!rawParams.unit && rawParams.duration) {
      rawParams = {
        unit: 'ms',
        ...rawParams,
      }
    }
  }
  const actualParams = rawParams

  const handleAddInputOnNode = (e: React.MouseEvent) => {
    e.stopPropagation()
    const targetId = parentFnNode ? parentFnNode.id : id
    const targetData = parentFnNode ? parentFnNode.data : data
    const rawInputs = actualParams.inputs || actualParams.parameters || []
    let currentInputs: { name: string; type: string }[] = []
    if (Array.isArray(rawInputs)) currentInputs = rawInputs
    else if (typeof rawInputs === 'string' && rawInputs.trim() !== '') {
      try { currentInputs = JSON.parse(rawInputs); } catch(err) {}
    }
    const newInputs = [
      ...currentInputs,
      { name: `input${currentInputs.length + 1}`, type: 'int' }
    ]
    updateAnyFlowNodeData(targetId, {
      ...targetData,
      params: {
        ...actualParams,
        inputs: newInputs,
        parameters: newInputs,
      }
    })
  }

  const handleRemoveInputOnNode = (e: React.MouseEvent, indexToRemove: number) => {
    e.stopPropagation()
    const targetId = parentFnNode ? parentFnNode.id : id
    const targetData = parentFnNode ? parentFnNode.data : data
    const rawInputs = actualParams.inputs || actualParams.parameters || []
    let currentInputs: { name: string; type: string }[] = []
    if (Array.isArray(rawInputs)) currentInputs = rawInputs
    else if (typeof rawInputs === 'string' && rawInputs.trim() !== '') {
      try { currentInputs = JSON.parse(rawInputs); } catch(err) {}
    }
    const newInputs = currentInputs.filter((_, i) => i !== indexToRemove)
    updateAnyFlowNodeData(targetId, {
      ...targetData,
      params: {
        ...actualParams,
        inputs: newInputs,
        parameters: newInputs,
      }
    })
  }

  // True if simulation runner is currently executing this specific node block
  const isActive = simState.running && simState.currentNodeId === id
  const isMuted = Boolean((nodeData as any)?.muted)
  const activeModifierCount = Array.isArray((nodeData as any)?.modifiers)
    ? (nodeData as any).modifiers.filter((m: any) => m?.enabled !== false).length
    : 0

  const isSimpleLoopSubFlowStart =
    isSubFlowStart && Boolean(parentFnNode && (parentFnNode.data as any)?.nodeType === 'simple_loop')
  const isFunctionSubFlowStart = isSubFlowStart && !isSimpleLoopSubFlowStart

  let nodeLabel = nodeData.label
  if (type === 'function' && actualParams.name) {
    nodeLabel = `${actualParams.name}()`
  } else if (type === 'simple_loop') {
    nodeLabel = actualParams.name || nodeData.label || 'Simple Loop'
  } else if (type === 'function_call') {
    nodeLabel = params.functionName ? `Call: ${params.functionName}()` : 'Call Function'
  } else if (isSubFlowStart) {
    if (isSimpleLoopSubFlowStart) {
      nodeLabel = `${actualParams.name || 'Simple Loop'} Start`
    } else {
      const fnName = actualParams.name || 'myFn'
      nodeLabel = `${fnName}() Start`
    }
  }

  return (
    <div 
      className="transition-shadow duration-200"
      style={{
        background: 'var(--color-bg-panel)',
        border: isMuted
          ? '1px dashed var(--color-border)'
          : `1px solid ${
              isActive
                ? '#2fd18b'
                : selected
                  ? 'var(--color-accent-blue)'
                  : 'var(--color-border)'
            }`,
        borderRadius: 8,
        minWidth: 180,
        fontFamily: 'var(--font-sans)',
        boxShadow: isActive
          ? '0 0 0 2px var(--color-power), 0 8px 20px var(--color-shadow)'
          : selected
            ? '0 0 0 1.5px var(--color-accent), 0 6px 18px var(--color-shadow)'
            : '0 4px 12px var(--color-shadow)',
        position: 'relative',
        opacity: isMuted ? 0.45 : simState.running && !isActive ? 0.55 : 1,
        transition: 'opacity 180ms ease, box-shadow 140ms ease',
        // Removed overflow: hidden so connection handle dots are not clipped!
      }}
    >
      
      {/* Node Header */}
      <div style={{
        background: style.headerBg,
        padding: '8px 12px',
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        borderBottom: `1px solid color-mix(in srgb, ${style.iconColor} 28%, var(--color-border))`,
        borderRadius: '7px 7px 0 0',
      }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
          {getNodeHeaderIcon(type, style.iconColor, 'w-4 h-4', params?.packageId, nodeData.icon)}
        </div>
        <span style={{ 
          flex: 1, 
          color: 'var(--color-text-bright)', 
          fontWeight: 600, 
          fontSize: 12,
          letterSpacing: '-0.005em',
        }}>
          {nodeLabel}
        </span>
        {isMuted && (
          <span
            className="font-mono"
            style={{
              fontSize: 9.5,
              color: 'var(--color-text-muted)',
              flexShrink: 0,
            }}
          >
            Muted
          </span>
        )}
        {activeModifierCount > 0 && (
          <span
            className="font-mono"
            title={`${activeModifierCount} active modifier${activeModifierCount === 1 ? '' : 's'}`}
            style={{
              fontSize: 9,
              color: 'var(--color-accent)',
              background: 'var(--color-accent-dim)',
              borderRadius: 3,
              padding: '0 4px',
              lineHeight: '14px',
              flexShrink: 0,
            }}
          >
            {activeModifierCount}m
          </span>
        )}
        {type === 'function' && (
          <Maximize2 className="w-3 h-3" style={{ color: hasSubFlow ? 'var(--color-power)' : 'var(--color-text-dim)', marginLeft: 2 }} />
        )}
      </div>

      {/* Target input handle (Left Side) - centered vertically on Header (19px) */}
      {type !== 'start' && (
        <Handle
          type="target"
          position={Position.Left}
          id="flow"
          style={{
            position: 'absolute',
            left: 0,
            top: '19px',
            transform: 'translate(-50%, -50%)',
            width: 10,
            height: 10,
            background: 'var(--color-bg-panel)',
            border: `2px solid ${style.iconColor}`,
            borderRadius: '50%',
            cursor: 'pointer',
            zIndex: 20,
          }}
        />
      )}

      {/* Node Parameters Body Drawer */}
      <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {type === 'function' || isFunctionSubFlowStart ? (
          (() => {
            const rawInputs = actualParams.inputs || actualParams.parameters || []
            let inputsList: { name: string; type: string }[] = []
            if (Array.isArray(rawInputs)) inputsList = rawInputs
            else if (typeof rawInputs === 'string' && rawInputs.trim() !== '') {
              try { inputsList = JSON.parse(rawInputs); } catch(e) {}
            }

            const returnType = actualParams.returnType || 'void'

            return (
              <div style={{ display: 'flex', flexDirection: 'column', margin: '-10px -12px' }}>
                {/* Return type row */}
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  height: 26,
                  padding: '0 12px',
                  borderBottom: '1px solid var(--color-border-subtle)',
                }}>
                  <span style={{ fontSize: 10.5, color: 'var(--color-text-dim)' }}>Returns</span>
                  <span className="font-mono" style={{ fontSize: 10.5, color: 'var(--color-text-bright)' }}>
                    {returnType}
                  </span>
                </div>

                {/* Input parameter rows */}
                {inputsList.map((input, idx) => (
                  <div
                    key={idx}
                    style={{
                      position: 'relative',
                      display: 'flex',
                      alignItems: 'center',
                      height: 26,
                      padding: '0 10px 0 12px',
                      borderBottom: '1px solid var(--color-border-subtle)',
                      gap: 6,
                    }}
                  >
                    <Handle
                      type="target"
                      position={Position.Left}
                      id={`input_${input.name}`}
                      style={{
                        position: 'absolute',
                        left: 0,
                        top: '50%',
                        transform: 'translate(-50%, -50%)',
                        width: 8,
                        height: 8,
                        background: 'var(--color-bg-panel)',
                        border: '2px solid var(--color-analog)',
                        borderRadius: '50%',
                        cursor: 'pointer',
                        zIndex: 20,
                      }}
                    />
                    <span className="font-mono" style={{ fontSize: 11, color: 'var(--color-text-bright)' }}>
                      {input.name}
                    </span>
                    <span className="font-mono" style={{ fontSize: 10, color: 'var(--color-text-dim)', marginLeft: 'auto' }}>
                      {input.type}
                    </span>
                    <button
                      type="button"
                      onClick={e => handleRemoveInputOnNode(e, idx)}
                      title={`Remove ${input.name}`}
                      className="ui-tab-close"
                      style={{ marginLeft: 2, padding: 2 }}
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  </div>
                ))}

                {/* Add input row */}
                <button
                  type="button"
                  onClick={handleAddInputOnNode}
                  className="ui-hover-surface"
                  style={{
                    width: '100%',
                    height: 26,
                    background: 'transparent',
                    border: 'none',
                    borderBottom: returnType !== 'void' ? '1px solid var(--color-border-subtle)' : 'none',
                    padding: '0 12px',
                    fontSize: 10.5,
                    color: 'var(--color-text-dim)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    textAlign: 'left',
                  }}
                >
                  <Plus className="w-3 h-3" />
                  <span>Add input</span>
                </button>

                {/* Output return handle row */}
                {returnType !== 'void' && (
                  <div
                    style={{
                      position: 'relative',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      height: 26,
                      padding: '0 12px',
                    }}
                  >
                    <span className="font-mono" style={{ fontSize: 11, color: 'var(--color-text-bright)' }}>
                      return
                    </span>
                    <span className="font-mono" style={{ fontSize: 10, color: 'var(--color-text-dim)' }}>
                      {returnType}
                    </span>
                    <Handle
                      type="source"
                      position={Position.Right}
                      id="return"
                      style={{
                        position: 'absolute',
                        right: 0,
                        top: '50%',
                        transform: 'translate(50%, -50%)',
                        width: 8,
                        height: 8,
                        background: 'var(--color-bg-panel)',
                        border: '2px solid var(--color-accent)',
                        borderRadius: '50%',
                        cursor: 'pointer',
                        zIndex: 20,
                      }}
                    />
                  </div>
                )}
              </div>
            )
          })()
        ) : type === 'function_call' ? (
          (() => {
            const targetFnName = params.functionName || ''
            let targetFnNode = flowNodes.find((n: any) => n.data?.nodeType === 'function' && n.data?.params?.name === targetFnName)
            if (!targetFnNode) {
              for (const sfId of Object.keys(subFlows)) {
                const found = subFlows[sfId].nodes.find((n: any) => n.data?.nodeType === 'function' && n.data?.params?.name === targetFnName)
                if (found) { targetFnNode = found; break }
              }
            }

            const fnParams = targetFnNode ? (targetFnNode.data as any)?.params || {} : {}
            const rawInputs = fnParams.inputs || fnParams.parameters || []
            let inputsList: { name: string; type: string }[] = []
            if (Array.isArray(rawInputs)) inputsList = rawInputs
            else if (typeof rawInputs === 'string' && rawInputs.trim() !== '') {
              try { inputsList = JSON.parse(rawInputs); } catch(e) {}
            }

            const returnType = fnParams.returnType || params.returnType || 'void'

            return (
              <div style={{ display: 'flex', flexDirection: 'column', margin: '-10px -12px' }}>
                {/* Target row */}
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  height: 28,
                  padding: '0 12px',
                  borderBottom: inputsList.length > 0 || returnType !== 'void' ? '1px solid var(--color-border-subtle)' : 'none',
                  gap: 8,
                }}>
                  <span style={{ fontSize: 10.5, color: 'var(--color-text-dim)' }}>Target</span>
                  <span
                    className="font-mono"
                    style={{
                      fontSize: 11,
                      color: targetFnName ? 'var(--color-text-bright)' : 'var(--color-text-muted)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {targetFnName ? `${targetFnName}()` : 'Unassigned'}
                  </span>
                </div>

                {/* Input handles */}
                {inputsList.map((input, idx) => (
                  <div
                    key={idx}
                    style={{
                      position: 'relative',
                      display: 'flex',
                      alignItems: 'center',
                      height: 26,
                      padding: '0 12px',
                      borderBottom: idx < inputsList.length - 1 || returnType !== 'void' ? '1px solid var(--color-border-subtle)' : 'none',
                    }}
                  >
                    <Handle
                      type="target"
                      position={Position.Left}
                      id={`input_${input.name}`}
                      style={{
                        position: 'absolute',
                        left: 0,
                        top: '50%',
                        transform: 'translate(-50%, -50%)',
                        width: 8,
                        height: 8,
                        background: 'var(--color-bg-panel)',
                        border: '2px solid var(--color-analog)',
                        borderRadius: '50%',
                        cursor: 'pointer',
                        zIndex: 20,
                      }}
                    />
                    <span className="font-mono" style={{ fontSize: 11, color: 'var(--color-text-bright)' }}>
                      {input.name}
                    </span>
                    <span className="font-mono" style={{ fontSize: 10, color: 'var(--color-text-dim)', marginLeft: 'auto' }}>
                      {input.type}
                    </span>
                  </div>
                ))}

                {/* Output handle */}
                {returnType !== 'void' && (
                  <div
                    style={{
                      position: 'relative',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      height: 26,
                      padding: '0 12px',
                    }}
                  >
                    <span className="font-mono" style={{ fontSize: 11, color: 'var(--color-text-bright)' }}>
                      {params.assignTo || 'return'}
                    </span>
                    <span className="font-mono" style={{ fontSize: 10, color: 'var(--color-text-dim)' }}>
                      {returnType}
                    </span>
                    <Handle
                      type="source"
                      position={Position.Right}
                      id="return"
                      style={{
                        position: 'absolute',
                        right: 0,
                        top: '50%',
                        transform: 'translate(50%, -50%)',
                        width: 8,
                        height: 8,
                        background: 'var(--color-bg-panel)',
                        border: '2px solid var(--color-accent)',
                        borderRadius: '50%',
                        cursor: 'pointer',
                        zIndex: 20,
                      }}
                    />
                  </div>
                )}
              </div>
            )
          })()
        ) : type === 'simple_loop' ? (
          (() => {
            const loopForever = actualParams.loopForever === true || actualParams.loopForever === 'true'
            const repeatCount = Math.max(1, parseInt(String(actualParams.repeatCount ?? '1'), 10) || 1)
            const sf = subFlows[id]
            const stepCount = sf
              ? sf.nodes.filter((n: any) => {
                  const nt = n.data?.nodeType
                  return nt !== 'start' && nt !== 'end'
                }).length
              : 0
            return (
              <div style={{ display: 'flex', flexDirection: 'column', margin: '-10px -12px' }}>
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  height: 26,
                  padding: '0 12px',
                  borderBottom: '1px solid var(--color-border-subtle)',
                }}>
                  <span style={{ fontSize: 10.5, color: 'var(--color-text-dim)' }}>Repeat</span>
                  <span className="font-mono tabular-nums" style={{ fontSize: 11, color: 'var(--color-text-bright)' }}>
                    {loopForever ? 'Forever' : `${repeatCount}×`}
                  </span>
                </div>
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  height: 26,
                  padding: '0 12px',
                  borderBottom: '1px solid var(--color-border-subtle)',
                }}>
                  <span style={{ fontSize: 10.5, color: 'var(--color-text-dim)' }}>Steps</span>
                  <span className="font-mono tabular-nums" style={{ fontSize: 11, color: 'var(--color-text-bright)' }}>
                    {stepCount}
                  </span>
                </div>
                <div style={{
                  height: 24,
                  padding: '0 12px',
                  display: 'flex',
                  alignItems: 'center',
                  fontSize: 10,
                  color: 'var(--color-text-muted)',
                }}>
                  Double-click to edit
                </div>
              </div>
            )
          })()
        ) : type === 'peripheral_op' ? (
          (() => {
            const opName = String(actualParams.op || 'operation')
            const rawArgs = (actualParams as any).args
            const argsList: string[] = Array.isArray(rawArgs)
              ? rawArgs.map((a) => String(a))
              : typeof rawArgs === 'string' && rawArgs.trim() !== ''
                ? rawArgs.split(',').map((s) => s.trim())
                : []
            return (
              <div style={{ display: 'flex', flexDirection: 'column', margin: '-10px -12px' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    height: 26,
                    padding: '0 12px',
                    borderBottom: argsList.length > 0 ? '1px solid var(--color-border-subtle)' : 'none',
                  }}
                >
                  <span style={{ fontSize: 10.5, color: 'var(--color-text-dim)' }}>Action</span>
                  <span className="font-mono" style={{ fontSize: 11, color: 'var(--color-text-bright)' }}>
                    {opName}()
                  </span>
                </div>
                {argsList.map((arg, idx) => {
                  const resolved = resolveDisplayToken(arg)
                  return (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        height: 25,
                        padding: '0 12px',
                        borderTop: idx === 0 ? 'none' : '1px solid var(--color-border-subtle)',
                      }}
                    >
                      <span style={{ fontSize: 10, color: 'var(--color-text-dim)' }}>
                        {resolved.token ? resolved.token.slice(1) : `arg ${idx + 1}`}
                      </span>
                      <span
                        className="font-mono"
                        title={resolved.token ? `${resolved.token} = ${resolved.value}` : undefined}
                        style={{
                          fontSize: 11,
                          color: 'var(--color-text-bright)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {resolved.value}
                      </span>
                    </div>
                  )
                })}
              </div>
            )
          })()
        ) : (
          getVisibleNodeParams(actualParams).map(([key, val]) => {
            const rawStr = Array.isArray(val) ? val.join(', ') : String(val ?? '')
            const resolved = resolveDisplayToken(rawStr)
            return (
              <div key={key}>
                <div style={{
                  fontSize: 9.5,
                  color: 'var(--color-text-dim)',
                  marginBottom: 3,
                  fontWeight: 500,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}>
                  <span>{key}</span>
                  {resolved.token && (
                    <span className="font-mono" style={{ fontSize: 9, color: 'var(--color-text-muted)' }}>
                      {resolved.token}
                    </span>
                  )}
                </div>
                <div
                  title={resolved.token ? `${resolved.token} = ${resolved.value}` : undefined}
                  style={{
                    background: 'var(--color-bg-input)',
                    border: '1px solid var(--color-border)',
                    borderRadius: 4,
                    padding: '4px 8px',
                    fontSize: 11,
                    color: 'var(--color-text-bright)',
                    fontFamily: 'var(--font-mono)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {resolved.value}
                </div>
              </div>
            )
          })
        )}

        {/* Function sub-flow indicator */}
        {type === 'function' && (
          <div style={{
            margin: '4px -12px -10px',
            padding: '0 12px',
            height: 24,
            borderTop: '1px solid var(--color-border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 10,
            color: 'var(--color-text-muted)',
          }}>
            <span>{hasSubFlow ? 'Defined' : 'Empty'}</span>
            <span>Double-click to edit</span>
          </div>
        )}

        {/* Condition Output Handles (TRUE/FALSE) */}
        {type === 'condition' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4, borderTop: '1px solid rgba(255,255,255,0.04)', paddingTop: 8 }}>
            
            {/* TRUE branch row */}
            <div style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              height: 20,
              marginRight: -12,
              paddingRight: 12,
            }}>
              <span style={{ fontSize: 9.5, color: '#2fd18b', fontWeight: 800, letterSpacing: '0.5px' }}>TRUE</span>
              <Handle
                type="source"
                position={Position.Right}
                id="true"
                style={{
                  position: 'absolute',
                  right: 0,
                  top: '50%',
                  transform: 'translate(50%, -50%)',
                  width: 9,
                  height: 9,
                  background: '#07090d',
                  border: '2.5px solid #2fd18b',
                  borderRadius: '50%',
                  cursor: 'pointer',
                  boxShadow: '0 0 6px rgba(47,209,139,0.5)',
                  zIndex: 20,
                }}
              />
            </div>

            {/* FALSE branch row */}
            <div style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              height: 20,
              marginRight: -12,
              paddingRight: 12,
            }}>
              <span style={{ fontSize: 9.5, color: '#ff5f9e', fontWeight: 800, letterSpacing: '0.5px' }}>FALSE</span>
              <Handle
                type="source"
                position={Position.Right}
                id="false"
                style={{
                  position: 'absolute',
                  right: 0,
                  top: '50%',
                  transform: 'translate(50%, -50%)',
                  width: 9,
                  height: 9,
                  background: '#07090d',
                  border: '2.5px solid #ff5f9e',
                  borderRadius: '50%',
                  cursor: 'pointer',
                  boxShadow: '0 0 6px rgba(255,95,158,0.5)',
                  zIndex: 20,
                }}
              />
            </div>

          </div>
        )}

        {/* Loop Output Handles (BODY/DONE) */}
        {type === 'loop' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4, borderTop: '1px solid rgba(255,255,255,0.04)', paddingTop: 8 }}>
            
            {/* BODY iteration row */}
            <div style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              height: 20,
              marginRight: -12,
              paddingRight: 12,
            }}>
              <span style={{ fontSize: 9.5, color: '#ffb13d', fontWeight: 800, letterSpacing: '0.5px' }}>BODY</span>
              <Handle
                type="source"
                position={Position.Right}
                id="body"
                style={{
                  position: 'absolute',
                  right: 0,
                  top: '50%',
                  transform: 'translate(50%, -50%)',
                  width: 9,
                  height: 9,
                  background: '#07090d',
                  border: '2.5px solid #ffb13d',
                  borderRadius: '50%',
                  cursor: 'pointer',
                  boxShadow: '0 0 6px rgba(255,177,61,0.5)',
                  zIndex: 20,
                }}
              />
            </div>

            {/* DONE iteration row */}
            <div style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              height: 20,
              marginRight: -12,
              paddingRight: 12,
            }}>
              <span style={{ fontSize: 9.5, color: '#5fa3ff', fontWeight: 800, letterSpacing: '0.5px' }}>DONE</span>
              <Handle
                type="source"
                position={Position.Right}
                id="done"
                style={{
                  position: 'absolute',
                  right: 0,
                  top: '50%',
                  transform: 'translate(50%, -50%)',
                  width: 9,
                  height: 9,
                  background: '#07090d',
                  border: '2.5px solid #5fa3ff',
                  borderRadius: '50%',
                  cursor: 'pointer',
                  boxShadow: '0 0 6px rgba(95,163,255,0.5)',
                  zIndex: 20,
                }}
              />
            </div>

          </div>
        )}
      </div>

      {/* Source output handle (Right Side) - centered vertically on Header (19px) */}
      {type !== 'end' && type !== 'return' && type !== 'condition' && type !== 'loop' && (
        <Handle
          type="source"
          position={Position.Right}
          id="flow"
          style={{
            position: 'absolute',
            right: 0,
            top: '19px',
            transform: 'translate(50%, -50%)',
            width: 10,
            height: 10,
            background: '#07090d',
            border: `2px solid ${style.iconColor}`,
            borderRadius: '50%',
            cursor: 'pointer',
            boxShadow: `0 0 6px ${style.iconColor}55`,
            zIndex: 20,
          }}
        />
      )}

    </div>
  )
}