'use client'

import { useFlowStore } from '@/store/userFlowStore'
import { useState, type ReactNode } from 'react'
import CustomSelect from '@/components/ui/CustomSelect'
import { deduplicatePinsById, getVisibleNodeParams } from '@/lib/registry/nodeParamUtils'
import { exportFunctionAsFlowPkg } from '@/lib/packages/flowpkgIO'
import {
  ChevronDown,
  ChevronRight,
  Plus,
  Trash2,
  ArrowUpRight,
  Download,
} from 'lucide-react'

const NODE_DESCRIPTIONS: Record<string, { title: string; category: string; description: string }> = {
  start: {
    title: 'Start',
    category: 'Control flow',
    description: 'Entry point for execution when the board boots or the loop restarts.',
  },
  end: {
    title: 'End',
    category: 'Control flow',
    description: 'Ends the current subflow path or returns a value to the caller.',
  },
  return: {
    title: 'Return',
    category: 'Control flow',
    description: 'Returns an expression result from a function or subflow.',
  },
  delay: {
    title: 'Delay',
    category: 'Timing',
    description: 'Pauses execution for the configured duration in milliseconds or microseconds.',
  },
  digital_read: {
    title: 'Digital Read',
    category: 'Digital I/O',
    description: 'Reads a HIGH or LOW value from a digital pin into a variable.',
  },
  digital_write: {
    title: 'Digital Write',
    category: 'Digital I/O',
    description: 'Drives a digital output pin HIGH or LOW.',
  },
  analog_read: {
    title: 'Analog Read',
    category: 'Analog I/O',
    description: 'Samples an analog voltage (0–1023 AVR, 0–4095 ESP32) into a variable.',
  },
  pwm_write: {
    title: 'PWM Write',
    category: 'Analog I/O',
    description: 'Outputs a PWM duty cycle (0–255) on a PWM-capable pin.',
  },
  component: {
    title: 'Component',
    category: 'Component',
    description: 'Instance of a hardware component package.',
  },
  gpio: {
    title: 'GPIO',
    category: 'Digital I/O',
    description: 'Configures and reads or writes a microcontroller GPIO pin.',
  },
  pulse_in: {
    title: 'Pulse In',
    category: 'Timing',
    description: 'Measures a HIGH or LOW pulse width in microseconds.',
  },
  assignment: {
    title: 'Assignment',
    category: 'Data',
    description: 'Evaluates an expression and assigns the result to a variable.',
  },
  variable: {
    title: 'Variable',
    category: 'Data',
    description: 'Declares a variable with an initial value.',
  },
  if: {
    title: 'If Condition',
    category: 'Control flow',
    description: 'Routes execution to the true or false branch based on a boolean expression.',
  },
  condition: {
    title: 'If Condition',
    category: 'Control flow',
    description: 'Routes execution to the true or false branch based on a boolean expression.',
  },
  loop: {
    title: 'For Loop',
    category: 'Control flow',
    description: 'Repeats connected child nodes over a configured iteration range.',
  },
  simple_loop: {
    title: 'Simple Loop',
    category: 'Control flow',
    description: 'Reusable linear sequence. Double-click the node to edit its steps.',
  },
  while: {
    title: 'While Loop',
    category: 'Control flow',
    description: 'Repeats nested nodes while the condition evaluates to true.',
  },
  function: {
    title: 'Function',
    category: 'Function',
    description: 'Defines a reusable subflow with typed inputs and an optional return type.',
  },
  function_call: {
    title: 'Function Call',
    category: 'Function',
    description: 'Invokes a defined subflow function with arguments.',
  },
  print: {
    title: 'Serial Print',
    category: 'I/O',
    description: 'Writes text or variable values to the Serial Monitor.',
  },
  input: {
    title: 'User Input',
    category: 'I/O',
    description: 'Reads input into a target variable.',
  },
  api: {
    title: 'HTTP API',
    category: 'Network',
    description: 'Sends an HTTP request to a configured endpoint.',
  },
  ultrasonic: {
    title: 'Ultrasonic HC-SR04',
    category: 'Sensor',
    description: 'Measures distance in centimeters via trigger/echo pulse timing.',
  },
  ultrasonic_hcsr04: {
    title: 'Ultrasonic HC-SR04',
    category: 'Sensor',
    description: 'Measures distance in centimeters via trigger/echo pulse timing.',
  },
  dht: {
    title: 'DHT Sensor',
    category: 'Sensor',
    description: 'Reads temperature and relative humidity from a DHT11/DHT22 sensor.',
  },
  servo: {
    title: 'Servo Motor',
    category: 'Actuator',
    description: 'Sets servo shaft position between 0 and 180 degrees.',
  },
  led: {
    title: 'LED',
    category: 'Actuator',
    description: 'Drives an LED connected to a digital or PWM pin.',
  },
  button: {
    title: 'Push Button',
    category: 'Sensor',
    description: 'Reads digital press events from a tactile switch.',
  },
  motor_driver: {
    title: 'Motor Driver',
    category: 'Motor driver',
    description: 'Controls DC motor direction and PWM speed.',
  },
  lcd: {
    title: 'LCD 16x2',
    category: 'Display',
    description: 'Displays text lines on an I2C character LCD.',
  },
  oled: {
    title: 'OLED Display',
    category: 'Display',
    description: 'Renders text and graphics on an I2C SSD1306 OLED.',
  },
  unoNode: {
    title: 'Arduino Uno',
    category: 'Board',
    description: 'ATmega328P mainboard pin allocation and target configuration.',
  },
  boardNode: {
    title: 'MCU Board',
    category: 'Board',
    description: 'Microcontroller mainboard pin allocation.',
  },
  componentNode: {
    title: 'Hardware Component',
    category: 'Schematic',
    description: 'Physical component package connected to board pins.',
  },
}

function getPinColor(pin: { id: string; label?: string; signal?: string }): string {
  const sig = String(pin.signal || '').toLowerCase()
  const key = `${pin.id} ${pin.label || ''}`.toLowerCase()
  if (sig === 'power' || /\b(vcc|5v|3\.?3v|vin|pwr|vdd)\b/.test(key)) return 'var(--color-power)'
  if (sig === 'ground' || /\b(gnd|ground|vss)\b/.test(key)) return 'var(--color-ground)'
  if (sig === 'analog' || /\b(a\d+|ao|adc|analog)\b/.test(key)) return 'var(--color-analog)'
  return 'var(--color-signal)'
}

function formatParamLabel(key: string): string {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/^./, (c) => c.toUpperCase())
}

const DATA_TYPE_OPTIONS = [
  { value: 'int', label: 'int' },
  { value: 'float', label: 'float' },
  { value: 'bool', label: 'bool' },
  { value: 'char', label: 'char' },
  { value: 'String', label: 'String' },
  { value: 'long', label: 'long' },
]

function InspectorSection({
  title,
  count,
  open,
  onToggle,
  action,
  children,
}: {
  title: string
  count?: number
  open: boolean
  onToggle: () => void
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section style={{ borderBottom: '1px solid var(--color-border)' }}>
      <div
        style={{
          height: 28,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingRight: 8,
          background: 'var(--color-bg-header)',
        }}
      >
        <button
          type="button"
          onClick={onToggle}
          className="ui-hover-surface"
          style={{
            flex: 1,
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            padding: '0 10px',
            background: 'transparent',
            border: 'none',
            cursor: 'pointer',
            color: 'var(--color-text-bright)',
            fontSize: 11,
            fontWeight: 600,
            textAlign: 'left',
          }}
        >
          {open ? (
            <ChevronDown className="w-3.5 h-3.5" style={{ color: 'var(--color-text-dim)' }} />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" style={{ color: 'var(--color-text-dim)' }} />
          )}
          <span>{title}</span>
          {typeof count === 'number' && (
            <span
              className="font-mono tabular-nums"
              style={{
                fontSize: 10,
                fontWeight: 500,
                color: 'var(--color-text-muted)',
                marginLeft: 2,
              }}
            >
              {count}
            </span>
          )}
        </button>
        {action}
      </div>
      {open && <div>{children}</div>}
    </section>
  )
}

function PropertyRow({
  label,
  mono,
  children,
  borderTop = true,
}: {
  label: string
  mono?: boolean
  children: ReactNode
  borderTop?: boolean
}) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(88px, 38%) 1fr',
        alignItems: 'center',
        minHeight: 30,
        padding: '3px 10px',
        gap: 8,
        borderTop: borderTop ? '1px solid var(--color-border-subtle)' : 'none',
      }}
    >
      <div
        title={label}
        className={mono ? 'font-mono' : undefined}
        style={{
          fontSize: 11,
          color: 'var(--color-text-dim)',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {label}
      </div>
      <div style={{ minWidth: 0 }}>{children}</div>
    </div>
  )
}

const cellInputStyle: React.CSSProperties = {
  width: '100%',
  height: 24,
  padding: '0 7px',
  fontSize: 11.5,
  fontFamily: 'var(--font-mono)',
  borderRadius: 4,
  background: 'var(--color-bg-input)',
  border: '1px solid var(--color-border)',
  color: 'var(--color-text-bright)',
}

const selectCompactStyle: React.CSSProperties = {
  width: '100%',
  fontSize: 11.5,
}

export default function PropertiesPanel() {
  const {
    flowNodes,
    schemaNodes,
    subFlows,
    subFlowStack,
    activeCanvas,
    selectedNodeId,
    updateFlowNodeData,
    updateSchemaNodeData,
  } = useFlowStore()

  const activeNodes = activeCanvas === 'schema' ? schemaNodes : flowNodes
  let node = activeNodes.find((n) => n.id === selectedNodeId)
  if (!node && activeCanvas === 'flow') {
    for (const sfId of Object.keys(subFlows)) {
      const found = subFlows[sfId].nodes.find((n) => n.id === selectedNodeId)
      if (found) {
        node = found
        break
      }
    }
  }

  const allFlowNodes = [
    ...flowNodes,
    ...Object.values(subFlows).flatMap((sf) => sf.nodes),
  ]

  const [openSections, setOpenSections] = useState({
    general: true,
    params: true,
    inputs: true,
    outputs: true,
    connectors: true,
    about: false,
  })

  const toggleSection = (sec: keyof typeof openSections) => {
    setOpenSections((prev) => ({ ...prev, [sec]: !prev[sec] }))
  }

  if (!node) {
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          background: 'var(--color-bg-panel)',
          display: 'flex',
          flexDirection: 'column',
          userSelect: 'none',
        }}
      >
        <div
          style={{
            height: 34,
            padding: '0 12px',
            borderBottom: '1px solid var(--color-border)',
            background: 'var(--color-bg-header)',
            display: 'flex',
            alignItems: 'center',
            fontSize: 11.5,
            fontWeight: 600,
            color: 'var(--color-text-dim)',
          }}
        >
          Inspector
        </div>
        <div
          style={{
            padding: '20px 14px',
            color: 'var(--color-text-dim)',
            fontSize: 11.5,
            lineHeight: 1.5,
          }}
        >
          <div style={{ color: 'var(--color-text-normal)', fontWeight: 500, marginBottom: 4 }}>
            No selection
          </div>
          <div>Select a node or hardware component to inspect its properties.</div>
        </div>
      </div>
    )
  }

  const data = node.data as Record<string, any>
  const rawPins = (data.pins as { id: string; label: string; signal?: string }[]) || []
  const pins = deduplicatePinsById(rawPins)
  const rawNodeType = data.nodeType || data.componentType || node.type || 'node'

  const meta = NODE_DESCRIPTIONS[rawNodeType] || {
    title: data.label || 'Node',
    category: activeCanvas === 'schema' ? 'Component' : 'Flow',
    description: `Executes ${data.label || rawNodeType} in the graph.`,
  }

  const isEndNodeInSubflow = data.nodeType === 'end' && activeCanvas === 'flow' && subFlowStack.length > 0
  let parentFnReturnType = 'void'
  if (isEndNodeInSubflow) {
    const parentId = subFlowStack[subFlowStack.length - 1]
    const parentFnNode = allFlowNodes.find((n) => n.id === parentId)
    parentFnReturnType = (parentFnNode?.data as any)?.params?.returnType || 'void'
  }

  let params = (data.params as Record<string, any>) || {}
  if (isEndNodeInSubflow && parentFnReturnType !== 'void' && params.value === undefined) {
    params = { ...params, value: '' }
  }

  if (rawNodeType === 'delay') {
    if (params.ms && !params.duration) {
      params = { duration: String(params.ms), unit: params.unit || 'ms', ...params }
    } else if (!params.unit && params.duration) {
      params = { unit: 'ms', ...params }
    }
  }

  const updateData = (nextData: Record<string, any>) => {
    const updater = activeCanvas === 'schema' ? updateSchemaNodeData : updateFlowNodeData
    updater(node!.id, nextData)
  }

  const updateParam = (key: string, value: any) => {
    const nextParams: Record<string, any> = { ...params, [key]: value }
    if (rawNodeType === 'delay' && key === 'duration') {
      nextParams.ms = value
    }
    const lowerKey = key.toLowerCase()
    if (lowerKey.endsWith('pin') && lowerKey.length > 3) {
      const baseLower = lowerKey.slice(0, -3)
      const baseKey = Object.keys(params).find((k) => k.toLowerCase() === baseLower)
      if (baseKey) nextParams[baseKey] = value
    } else {
      const aliasKey = Object.keys(params).find((k) => k.toLowerCase() === `${lowerKey}pin`)
      if (aliasKey) nextParams[aliasKey] = value
    }
    if (lowerKey === 'pin') {
      const singleAliasKeys = ['data', 'signal', 'out'].filter((k) =>
        Object.keys(params).some((pk) => pk.toLowerCase() === k)
      )
      if (singleAliasKeys.length === 1) {
        const matchKey = Object.keys(params).find((pk) => pk.toLowerCase() === singleAliasKeys[0])
        if (matchKey) nextParams[matchKey] = value
      }
    }
    updateData({ ...data, params: nextParams })
  }

  const handleLabelChange = (val: string) => {
    updateData({ ...data, label: val })
  }

  const schemaPinKeys =
    activeCanvas === 'schema' && pins.length > 0
      ? (() => {
          const keys = new Set<string>()
          const signalPins = pins.filter((p) => {
            const sig = String(p.signal || '').toLowerCase()
            return sig !== 'power' && sig !== 'ground'
          })
          for (const p of pins) {
            const idLower = String(p.id || '').toLowerCase()
            keys.add(idLower)
            keys.add(`${idLower}pin`)
          }
          if (signalPins.length === 1) {
            keys.add('pin')
          }
          return keys
        })()
      : null

  const visibleParamEntries =
    rawNodeType === 'function' || rawNodeType === 'function_call' || rawNodeType === 'simple_loop'
      ? [['_custom', ''] as [string, string]]
      : getVisibleNodeParams(params).filter(([k]) =>
          schemaPinKeys ? !schemaPinKeys.has(k.toLowerCase()) : true
        )

  const renderFunctionSections = () => {
    const fnName = params.name || 'myFn'
    const returnType = params.returnType || 'void'

    const rawInputs = params.inputs || params.parameters || []
    let currentInputs: { name: string; type: string }[] = []
    if (Array.isArray(rawInputs)) currentInputs = rawInputs
    else if (typeof rawInputs === 'string' && rawInputs.trim() !== '') {
      try {
        currentInputs = JSON.parse(rawInputs)
      } catch {}
    }

    const signatureStr = `${returnType} ${fnName}(${currentInputs
      .map((p) => `${p.type} ${p.name || 'arg'}`)
      .join(', ')})`

    const updateInputs = (newInputs: { name: string; type: string }[]) => {
      updateData({
        ...data,
        params: { ...params, inputs: newInputs, parameters: newInputs },
      })
    }

    return (
      <>
        <InspectorSection
          title="Function"
          open={openSections.params}
          onToggle={() => toggleSection('params')}
        >
          <PropertyRow label="Name" borderTop={false}>
            <input
              value={params.name || ''}
              onChange={(e) => updateParam('name', e.target.value)}
              placeholder="functionName"
              className="ui-field"
              style={cellInputStyle}
            />
          </PropertyRow>
          <PropertyRow label="Return type">
            <CustomSelect
              value={returnType}
              options={[{ value: 'void', label: 'void' }, ...DATA_TYPE_OPTIONS]}
              style={selectCompactStyle}
              onChange={(val) =>
                updateData({
                  ...data,
                  params: {
                    ...params,
                    returnType: val,
                    outputs: val === 'void' ? [] : [{ name: 'return', type: val }],
                  },
                })
              }
            />
          </PropertyRow>
          <PropertyRow label="Signature">
            <div
              className="font-mono"
              style={{
                fontSize: 10.5,
                color: 'var(--color-text-normal)',
                padding: '3px 6px',
                borderRadius: 4,
                background: 'var(--color-bg-input)',
                border: '1px solid var(--color-border-subtle)',
                wordBreak: 'break-word',
                lineHeight: 1.4,
              }}
            >
              {signatureStr}
            </div>
          </PropertyRow>
          <div style={{ padding: '8px 10px', borderTop: '1px solid var(--color-border-subtle)' }}>
            <button
              type="button"
              onClick={() => {
                const sf = subFlows[node!.id]
                const { filename, content } = exportFunctionAsFlowPkg({
                  fnNode: node!,
                  subflowNodes: sf?.nodes || [],
                  subflowEdges: sf?.edges || [],
                })
                const blob = new Blob([content], { type: 'application/json' })
                const url = URL.createObjectURL(blob)
                const a = document.createElement('a')
                a.href = url
                a.download = filename
                document.body.appendChild(a)
                a.click()
                a.remove()
                URL.revokeObjectURL(url)
              }}
              className="ui-topbar-btn"
              style={{ width: '100%', justifyContent: 'center', height: 26, borderColor: 'var(--color-border)' }}
            >
              <Download className="w-3 h-3" style={{ color: 'var(--color-accent)' }} />
              <span>Export .flowpkg</span>
            </button>
          </div>
        </InspectorSection>

        <InspectorSection
          title="Inputs"
          count={currentInputs.length}
          open={openSections.inputs}
          onToggle={() => toggleSection('inputs')}
          action={
            <button
              type="button"
              onClick={() =>
                updateInputs([
                  ...currentInputs,
                  { name: `arg${currentInputs.length + 1}`, type: 'int' },
                ])
              }
              title="Add input parameter"
              aria-label="Add input parameter"
              className="ui-icon-btn"
              style={{ padding: 3 }}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          }
        >
          {currentInputs.length === 0 ? (
            <div style={{ padding: '8px 12px', fontSize: 11, color: 'var(--color-text-muted)' }}>
              None
            </div>
          ) : (
            currentInputs.map((input, idx) => (
              <div
                key={idx}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 82px 24px',
                  alignItems: 'center',
                  gap: 6,
                  padding: '5px 10px',
                  borderTop: idx === 0 ? 'none' : '1px solid var(--color-border-subtle)',
                }}
              >
                <input
                  value={input.name}
                  placeholder="name"
                  onChange={(e) => {
                    const next = [...currentInputs]
                    next[idx] = { ...next[idx], name: e.target.value }
                    updateInputs(next)
                  }}
                  className="ui-field"
                  style={cellInputStyle}
                />
                <CustomSelect
                  value={input.type || 'int'}
                  options={DATA_TYPE_OPTIONS}
                  style={selectCompactStyle}
                  onChange={(val) => {
                    const next = [...currentInputs]
                    next[idx] = { ...next[idx], type: val }
                    updateInputs(next)
                  }}
                />
                <button
                  type="button"
                  onClick={() => updateInputs(currentInputs.filter((_, i) => i !== idx))}
                  title="Remove input"
                  aria-label={`Remove ${input.name}`}
                  className="ui-tab-close"
                  style={{ marginLeft: 0, width: 22, height: 22 }}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))
          )}
        </InspectorSection>

        <InspectorSection
          title="Output"
          open={openSections.outputs}
          onToggle={() => toggleSection('outputs')}
        >
          {returnType === 'void' ? (
            <div style={{ padding: '8px 12px', fontSize: 11, color: 'var(--color-text-muted)' }}>
              None (void)
            </div>
          ) : (
            <PropertyRow label="return" mono borderTop={false}>
              <span
                className="font-mono"
                style={{ fontSize: 11, color: 'var(--color-text-bright)' }}
              >
                {returnType}
              </span>
            </PropertyRow>
          )}
        </InspectorSection>
      </>
    )
  }

  const renderSimpleLoopSection = () => {
    const loopForever = String(params.loopForever) === 'true'
    return (
      <InspectorSection
        title="Sequence"
        open={openSections.params}
        onToggle={() => toggleSection('params')}
      >
        <PropertyRow label="Name" borderTop={false}>
          <input
            type="text"
            value={params.name ?? 'myLoop'}
            onChange={(e) => updateParam('name', e.target.value)}
            className="ui-field"
            style={cellInputStyle}
          />
        </PropertyRow>
        <PropertyRow label="Loop forever">
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              cursor: 'pointer',
              fontSize: 11.5,
              color: 'var(--color-text-normal)',
            }}
          >
            <input
              type="checkbox"
              checked={loopForever}
              onChange={(e) => updateParam('loopForever', e.target.checked)}
              style={{ accentColor: 'var(--color-accent)', cursor: 'pointer' }}
            />
            <span>{loopForever ? 'Enabled' : 'Disabled'}</span>
          </label>
        </PropertyRow>
        <PropertyRow label="Repeat count">
          <input
            type="number"
            min={1}
            max={1000}
            disabled={loopForever}
            value={params.repeatCount ?? '1'}
            onChange={(e) => updateParam('repeatCount', e.target.value)}
            className="ui-field tabular-nums"
            style={{
              ...cellInputStyle,
              opacity: loopForever ? 0.45 : 1,
              cursor: loopForever ? 'not-allowed' : 'text',
            }}
          />
        </PropertyRow>
        <div style={{ padding: '8px 10px', borderTop: '1px solid var(--color-border-subtle)' }}>
          <button
            type="button"
            onClick={() => useFlowStore.getState().enterSubFlow(node!.id)}
            className="ui-topbar-btn"
            style={{ width: '100%', justifyContent: 'center', height: 26 }}
          >
            <span>Open sequence</span>
            <ArrowUpRight className="w-3.5 h-3.5" style={{ color: 'var(--color-accent)' }} />
          </button>
        </div>
      </InspectorSection>
    )
  }

  const renderFunctionCallSection = () => {
    const definedFunctions: {
      id: string
      name: string
      returnType: string
      parameters: { name: string; type: string }[]
    }[] = []

    allFlowNodes.forEach((n: any) => {
      if (n.data?.nodeType === 'function') {
        const fnName = n.data?.params?.name || 'myFn'
        const returnType = n.data?.params?.returnType || 'void'
        const pVal = n.data?.params?.parameters
        let paramsList: any[] = []
        if (Array.isArray(pVal)) paramsList = pVal
        else if (typeof pVal === 'string' && pVal.trim() !== '') {
          try {
            paramsList = JSON.parse(pVal)
          } catch {}
        }
        definedFunctions.push({ id: n.id, name: fnName, returnType, parameters: paramsList })
      }
    })

    const currentFnName = params.functionName || ''
    const selectedFn = definedFunctions.find((f) => f.name === currentFnName)

    return (
      <InspectorSection
        title="Invocation"
        open={openSections.params}
        onToggle={() => toggleSection('params')}
      >
        <PropertyRow label="Function" borderTop={false}>
          <CustomSelect
            value={currentFnName}
            style={selectCompactStyle}
            options={[
              { value: '', label: 'Select function...' },
              ...definedFunctions.map((f) => ({
                value: f.name,
                label: f.returnType !== 'void' ? `${f.name}() : ${f.returnType}` : `${f.name}()`,
              })),
            ]}
            onChange={(newFnName) => {
              const targetFn = definedFunctions.find((f) => f.name === newFnName)
              const newArgs = targetFn ? new Array(targetFn.parameters.length).fill('') : []
              updateData({
                ...data,
                params: {
                  ...params,
                  functionName: newFnName,
                  arguments: newArgs,
                  assignTo:
                    targetFn && targetFn.returnType === 'void' ? '' : params.assignTo || '',
                },
              })
            }}
          />
        </PropertyRow>

        {selectedFn &&
          selectedFn.parameters.map((param, idx) => {
            let currentArgs: any[] = []
            const argsVal = params.arguments
            if (Array.isArray(argsVal)) currentArgs = argsVal
            else if (typeof argsVal === 'string' && argsVal.trim() !== '') {
              try {
                const parsed = JSON.parse(argsVal)
                if (Array.isArray(parsed)) currentArgs = parsed
              } catch {}
            }
            const currentVal = currentArgs[idx] || ''

            return (
              <PropertyRow key={idx} label={`${param.name}`} mono>
                <input
                  value={currentVal}
                  placeholder={param.type}
                  onChange={(e) => {
                    const nextArgs = [...currentArgs]
                    while (nextArgs.length <= idx) nextArgs.push('')
                    nextArgs[idx] = e.target.value
                    updateParam('arguments', nextArgs)
                  }}
                  className="ui-field"
                  style={cellInputStyle}
                />
              </PropertyRow>
            )
          })}
      </InspectorSection>
    )
  }

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        background: 'var(--color-bg-panel)',
        display: 'flex',
        flexDirection: 'column',
        userSelect: 'none',
        overflowY: 'auto',
      }}
    >
      {/* Compact Inspector Header */}
      <div
        style={{
          height: 34,
          padding: '0 12px',
          background: 'var(--color-bg-header)',
          borderBottom: '1px solid var(--color-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexShrink: 0,
        }}
      >
        <div
          style={{
            fontSize: 12.5,
            fontWeight: 600,
            color: 'var(--color-text-bright)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {meta.title}
        </div>
      </div>

      {/* General / Identity */}
      <InspectorSection
        title="General"
        open={openSections.general}
        onToggle={() => toggleSection('general')}
      >
        <PropertyRow label="Label" borderTop={false}>
          <input
            value={data.label || ''}
            onChange={(e) => handleLabelChange(e.target.value)}
            placeholder="Label"
            className="ui-field"
            style={{ ...cellInputStyle, fontFamily: 'var(--font-sans)' }}
          />
        </PropertyRow>
        <PropertyRow label="ID">
          <div
            className="font-mono"
            style={{
              fontSize: 10.5,
              color: 'var(--color-text-dim)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              padding: '0 2px',
            }}
            title={node.id}
          >
            {node.id}
          </div>
        </PropertyRow>
      </InspectorSection>

      {/* Parameters */}
      {rawNodeType === 'function'
        ? renderFunctionSections()
        : rawNodeType === 'simple_loop'
          ? renderSimpleLoopSection()
          : rawNodeType === 'function_call'
            ? renderFunctionCallSection()
            : visibleParamEntries.length > 0 && (
                <InspectorSection
                  title="Parameters"
                  count={visibleParamEntries.length}
                  open={openSections.params}
                  onToggle={() => toggleSection('params')}
                >
                  {visibleParamEntries.map(([key, val], idx) => (
                    <PropertyRow
                      key={key}
                      label={formatParamLabel(key)}
                      borderTop={idx > 0}
                    >
                      {key === 'unit' ? (
                        <CustomSelect
                          value={String(val ?? '')}
                          style={selectCompactStyle}
                          options={[
                            { value: 'ms', label: 'ms (milliseconds)' },
                            { value: 'us', label: 'us (microseconds)' },
                          ]}
                          onChange={(newVal) => updateParam(key, newVal)}
                        />
                      ) : key === 'state' ||
                        (key === 'value' &&
                          (rawNodeType === 'gpio' ||
                            rawNodeType === 'digital_write' ||
                            rawNodeType === 'pulse_in')) ? (
                        <CustomSelect
                          value={String(val ?? '')}
                          style={selectCompactStyle}
                          options={[
                            { value: 'HIGH', label: 'HIGH' },
                            { value: 'LOW', label: 'LOW' },
                          ]}
                          onChange={(newVal) => updateParam(key, newVal)}
                        />
                      ) : key === 'mode' ? (
                        <CustomSelect
                          value={String(val ?? '')}
                          style={selectCompactStyle}
                          options={[
                            { value: 'OUTPUT', label: 'OUTPUT' },
                            { value: 'INPUT', label: 'INPUT' },
                            { value: 'INPUT_PULLUP', label: 'INPUT_PULLUP' },
                          ]}
                          onChange={(newVal) => updateParam(key, newVal)}
                        />
                      ) : (
                        <input
                          value={Array.isArray(val) ? val.join(', ') : String(val ?? '')}
                          placeholder={key}
                          onChange={(e) => updateParam(key, e.target.value)}
                          className="ui-field"
                          style={cellInputStyle}
                        />
                      )}
                    </PropertyRow>
                  ))}
                </InspectorSection>
              )}

      {/* Hardware Pins */}
      {pins.length > 0 && (
        <InspectorSection
          title="Pins"
          count={pins.length}
          open={openSections.connectors}
          onToggle={() => toggleSection('connectors')}
        >
          {pins.map((pin, idx) => (
            <PropertyRow key={pin.id} label={pin.label} borderTop={idx > 0}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  gap: 6,
                }}
              >
                <span
                  className="font-mono"
                  style={{ fontSize: 11, color: 'var(--color-text-bright)' }}
                >
                  {pin.id}
                </span>
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background: getPinColor(pin),
                    flexShrink: 0,
                  }}
                />
              </div>
            </PropertyRow>
          ))}
        </InspectorSection>
      )}

      {/* Collapsed About / Reference */}
      <InspectorSection
        title="About"
        open={openSections.about}
        onToggle={() => toggleSection('about')}
      >
        <div
          style={{
            padding: '10px 12px',
            fontSize: 11.5,
            lineHeight: 1.5,
            color: 'var(--color-text-dim)',
          }}
        >
          {meta.description}
        </div>
      </InspectorSection>
    </div>
  )
}
