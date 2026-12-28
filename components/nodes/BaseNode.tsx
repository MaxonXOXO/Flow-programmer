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
  const { simState, subFlows, subFlowStack, flowNodes, updateAnyFlowNodeData } = useFlowStore()
  const params = nodeData.params || {}
  const hasSubFlow = type === 'function' && subFlows[id] && subFlows[id].nodes.length > 2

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
        border: `1px solid ${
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
        opacity: simState.running && !isActive ? 0.55 : 1,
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
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {/* Returns Type (Previous Clean Style) */}
                <div>
                  <div style={{ fontSize: 8.5, color: 'var(--color-text-dim)', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', marginBottom: 2, fontWeight: 600 }}>
                    returns
                  </div>
                  <div style={{ background: 'var(--color-bg-input)', border: '1px solid var(--color-border)', borderRadius: 4, padding: '3px 8px', fontSize: 10.5, color: 'var(--color-text-bright)', fontFamily: 'var(--font-mono)' }}>
                    {returnType}
                  </div>
                </div>

                {/* Input Handles List (Clean - No Blue Background Box) */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 2 }}>
                  <div style={{ fontSize: 8.5, color: 'var(--color-text-dim)', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', fontWeight: 600 }}>
                    Inputs ({inputsList.length})
                  </div>

                  {inputsList.map((input, idx) => (
                    <div
                      key={idx}
                      style={{
                        position: 'relative',
                        display: 'flex',
                        alignItems: 'center',
                        height: 20,
                        marginLeft: -12,
                        paddingLeft: 12,
                        paddingRight: 4,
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
                          border: '2px solid #38bdf8',
                          borderRadius: '50%',
                          cursor: 'pointer',
                          boxShadow: '0 0 6px rgba(56, 189, 248, 0.6)',
                          zIndex: 20,
                        }}
                      />
                      <span style={{ fontSize: 10, fontFamily: 'var(--font-mono)', color: '#38bdf8', fontWeight: 600 }}>
                        {input.name}
                      </span>
                      <span style={{ fontSize: 9, fontFamily: 'var(--font-mono)', color: 'var(--color-text-dim)', marginLeft: 'auto' }}>
                        :{input.type}
                      </span>
                      <button
                        onClick={e => handleRemoveInputOnNode(e, idx)}
                        title={`Remove ${input.name}`}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: '#ef5f5f',
                          cursor: 'pointer',
                          padding: '0 2px',
                          marginLeft: 4,
                          display: 'flex',
                          alignItems: 'center',
                          opacity: 0.5,
                        }}
                        onMouseEnter={e => e.currentTarget.style.opacity = '1'}
                        onMouseLeave={e => e.currentTarget.style.opacity = '0.5'}
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}

                  {/* Add Input Option at Bottom Panel */}
                  <button
                    onClick={handleAddInputOnNode}
                    style={{
                      background: 'transparent',
                      border: '1px dashed rgba(56, 189, 248, 0.3)',
                      borderRadius: 4,
                      padding: '3px 6px',
                      fontSize: 9.5,
                      color: '#38bdf8',
                      fontFamily: 'var(--font-mono)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 4,
                      marginTop: 3,
                    }}
                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(56, 189, 248, 0.1)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Input</span>
                  </button>
                </div>

                {/* Output Handle for returnType */}
                {returnType !== 'void' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 2 }}>
                    <div style={{ fontSize: 8.5, color: 'var(--color-text-dim)', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', fontWeight: 600 }}>
                      Output
                    </div>
                    <div
                      style={{
                        position: 'relative',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        height: 20,
                        marginRight: -12,
                        paddingRight: 12,
                      }}
                    >
                      <span style={{ fontSize: 10, fontFamily: 'var(--font-mono)', color: '#a855f7', fontWeight: 600 }}>
                        return
                      </span>
                      <span style={{ fontSize: 9, fontFamily: 'var(--font-mono)', color: 'var(--color-text-dim)' }}>
                        :{returnType}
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
                          border: '2px solid #a855f7',
                          borderRadius: '50%',
                          cursor: 'pointer',
                          boxShadow: '0 0 6px rgba(168, 85, 247, 0.6)',
                          zIndex: 20,
                        }}
                      />
                    </div>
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
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 8.5, color: 'var(--color-text-dim)', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', marginBottom: 3, fontWeight: 600 }}>
                    Target Function
                  </div>
                  <div style={{ background: 'var(--color-bg-input)', border: '1px solid var(--color-border)', borderRadius: 4, padding: '4px 8px', fontSize: 11, color: '#3b82f6', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                    {targetFnName ? `${targetFnName}()` : '(Select Function)'}
                  </div>
                </div>

                {/* Input Handles for Function Call */}
                {inputsList.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 2 }}>
                    <div style={{ fontSize: 8.5, color: 'var(--color-text-dim)', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', fontWeight: 600 }}>
                      Inputs
                    </div>
                    {inputsList.map((input, idx) => (
                      <div
                        key={idx}
                        style={{
                          position: 'relative',
                          display: 'flex',
                          alignItems: 'center',
                          height: 22,
                          background: 'rgba(56, 189, 248, 0.08)',
                          border: '1px solid rgba(56, 189, 248, 0.2)',
                          borderRadius: 4,
                          paddingLeft: 8,
                          paddingRight: 6,
                          marginLeft: -12,
                          marginRight: 0,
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
                            border: '2px solid #38bdf8',
                            borderRadius: '50%',
                            cursor: 'pointer',
                            boxShadow: '0 0 6px rgba(56, 189, 248, 0.6)',
                            zIndex: 20,
                          }}
                        />
                        <span style={{ fontSize: 10, fontFamily: 'var(--font-mono)', color: '#38bdf8', fontWeight: 600 }}>
                          {input.name}
                        </span>
                        <span style={{ fontSize: 9, fontFamily: 'var(--font-mono)', color: 'var(--color-text-dim)', marginLeft: 'auto' }}>
                          :{input.type}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Output Handle for Function Call */}
                {returnType !== 'void' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 2 }}>
                    <div style={{ fontSize: 8.5, color: 'var(--color-text-dim)', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', fontWeight: 600 }}>
                      Outputs
                    </div>
                    <div
                      style={{
                        position: 'relative',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        height: 22,
                        background: 'rgba(168, 85, 247, 0.08)',
                        border: '1px solid rgba(168, 85, 247, 0.2)',
                        borderRadius: 4,
                        paddingLeft: 6,
                        paddingRight: 8,
                        marginLeft: 0,
                        marginRight: -12,
                      }}
                    >
                      <span style={{ fontSize: 10, fontFamily: 'var(--font-mono)', color: '#a855f7', fontWeight: 600 }}>
                        {params.assignTo || 'return'}
                      </span>
                      <span style={{ fontSize: 9, fontFamily: 'var(--font-mono)', color: 'var(--color-text-dim)' }}>
                        :{returnType}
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
                          border: '2px solid #a855f7',
                          borderRadius: '50%',
                          cursor: 'pointer',
                          boxShadow: '0 0 6px rgba(168, 85, 247, 0.6)',
                          zIndex: 20,
                        }}
                      />
                    </div>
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
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <span
                    style={{
                      fontSize: 9,
                      fontWeight: 700,
                      fontFamily: 'var(--font-mono)',
                      color: '#10b981',
                      background: 'rgba(16, 185, 129, 0.14)',
                      border: '1px solid rgba(16, 185, 129, 0.35)',
                      padding: '1px 6px',
                      borderRadius: 4,
                    }}
                  >
                    {loopForever ? '∞ Forever' : `${repeatCount}× per trigger`}
                  </span>
                  <span style={{ fontSize: 9, color: 'var(--color-text-dim)', fontFamily: 'var(--font-mono)' }}>
                    {stepCount} {stepCount === 1 ? 'step' : 'steps'}
                  </span>
                </div>
                <div style={{ fontSize: 9, color: 'var(--color-text-dim)', fontStyle: 'italic' }}>
                  Double-click to edit sequence
                </div>
              </div>
            )
          })()
        ) : (
          getVisibleNodeParams(actualParams).map(([key, val]) => (
            <div key={key}>
              <div style={{
                fontSize: 8.5,
                color: 'var(--color-text-dim)',
                fontFamily: 'var(--font-mono)',
                textTransform: 'uppercase',
                marginBottom: 3,
                fontWeight: 600,
              }}>
                {key}
              </div>
              <div style={{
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
              }}>
                {Array.isArray(val) ? val.join(', ') : String(val ?? '')}
              </div>
            </div>
          ))
        )}

        {/* Function sub-flow indicator */}
        {type === 'function' && (
          <div style={{
            marginTop: 4,
            padding: '5px 8px',
            borderTop: '1px solid rgba(255,255,255,0.04)',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}>
            <div style={{
              width: 5, height: 5, borderRadius: '50%',
              background: hasSubFlow ? '#2fd18b' : '#333',
              boxShadow: hasSubFlow ? '0 0 6px #2fd18b' : 'none',
            }} />
            <span style={{
              fontSize: 8.5,
              color: hasSubFlow ? '#a5b3cd' : '#546484',
              fontStyle: 'italic',
            }}>
              {hasSubFlow ? 'Sub-flow defined' : 'Double-click to edit sub-flow'}
            </span>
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