export interface FlowCatalogNode {
  type: string
  label: string
  icon: string
  nodeType: string
  packageId?: string
  params: Record<string, any>
}

export interface FlowCatalogSection {
  section: string
  nodes: FlowCatalogNode[]
}

export const FLOW_NODE_CATALOG: FlowCatalogSection[] = [
  {
    section: 'Control Flow',
    nodes: [
      { type: 'start',       label: 'Start',        icon: '▶',   nodeType: 'start',       params: {} },
      { type: 'end',         label: 'End',          icon: '⬛',  nodeType: 'end',         params: {} },
      { type: 'return',      label: 'Return',       icon: '↩',   nodeType: 'return',      params: { value: '' } },
      { type: 'condition',   label: 'If Condition', icon: '◇',   nodeType: 'condition',   params: { condition: 'x > 0' } },
      { type: 'loop',        label: 'For Loop',     icon: '↻',   nodeType: 'loop',        params: { from: '0', to: '10', step: '1', var: 'i' } },
      { type: 'simple_loop', label: 'Simple Loop',  icon: '∞',   nodeType: 'simple_loop', params: { name: 'myLoop', repeatCount: '1', loopForever: false } },
      { type: 'delay',       label: 'Delay',        icon: '⏱',   nodeType: 'delay',       params: { duration: '500', unit: 'ms' } },
    ],
  },
  {
    section: 'Data',
    nodes: [
      { type: 'variable',      label: 'Variable',            icon: 'x=',     nodeType: 'variable',      params: { name: 'x', value: '0' } },
      { type: 'assignment',    label: 'Assignment',          icon: 'x=',     nodeType: 'assignment',    params: { target: 'x', expression: '0' } },
      { type: 'function',      label: 'Function Definition', icon: 'ƒ()',    nodeType: 'function',      params: { name: 'myFn', returnType: 'void', parameters: [] } },
      { type: 'function_call', label: 'Function Call',       icon: 'call()', nodeType: 'function_call', params: { functionName: '', arguments: [], assignTo: '' } },
    ],
  },
  {
    section: 'I/O',
    nodes: [
      { type: 'print', label: 'Print',      icon: '»', nodeType: 'print', params: { message: '"Hello"' } },
      { type: 'input', label: 'User Input', icon: '←', nodeType: 'input', params: { prompt: '"Enter:"', var: 'val' } },
    ],
  },
  {
    section: 'Hardware',
    nodes: [
      { type: 'digital_read',  label: 'Digital Read',  icon: '⚡', nodeType: 'digital_read',  params: { pin: '2', target: 'val' } },
      { type: 'digital_write', label: 'Digital Write', icon: '⚡', nodeType: 'digital_write', params: { pin: '13', value: 'HIGH' } },
      { type: 'analog_read',   label: 'Analog Read',   icon: '≋', nodeType: 'analog_read',   params: { pin: 'A0', target: 'sensorVal' } },
      { type: 'pwm_write',     label: 'PWM Write',     icon: '⚡', nodeType: 'pwm_write',     params: { pin: '9', value: '255' } },
      { type: 'pulse_in',      label: 'Pulse In',      icon: '⏱', nodeType: 'pulse_in',      params: { pin: '10', value: 'HIGH', target: 'duration' } },
      { type: 'api',           label: 'HTTP API',      icon: '⇌', nodeType: 'api',           params: { url: 'https://api.example.com', method: 'GET' } },
    ],
  },
  {
    section: 'Sensor Templates',
    nodes: [
      { type: 'dht',          packageId: 'dht11',             label: 'DHT Sensor',       icon: '🌡', nodeType: 'component', params: { packageId: 'dht11', varTemp: 'temp', varHum: 'hum', pin: '2' } },
      { type: 'ultrasonic',   packageId: 'ultrasonic_hcsr04', label: 'Ultrasonic Read',  icon: '📡', nodeType: 'component', params: { packageId: 'ultrasonic_hcsr04', target: 'distance', trigPin: '9', echoPin: '10' } },
      { type: 'pir',          packageId: 'pir_motion',        label: 'PIR Motion',       icon: '👁', nodeType: 'component', params: { packageId: 'pir_motion', target: 'motion', pin: '3' } },
      { type: 'ldr',          packageId: 'ldr_light',         label: 'LDR Light',        icon: '☀',  nodeType: 'component', params: { packageId: 'ldr_light', target: 'lightVal', pin: 'A0' } },
      { type: 'ir',           packageId: 'ir_obstacle',       label: 'IR Obstacle',      icon: '👁', nodeType: 'component', params: { packageId: 'ir_obstacle', target: 'obstacle', pin: '3', variant: 'Active Low' } },
      { type: 'flame',        packageId: 'flame_sensor',      label: 'Flame Sensor',     icon: '🔥', nodeType: 'component', params: { packageId: 'flame_sensor', target: 'flameVal', pin: '4', variant: 'Active Low' } },
      { type: 'soilMoisture', packageId: 'soil_moisture',     label: 'Soil Moisture',    icon: '🌱', nodeType: 'component', params: { packageId: 'soil_moisture', target: 'moisture', pin: 'A1', variant: 'Active Low' } },
      { type: 'waterLevel',   packageId: 'water_level',       label: 'Water Level',      icon: '💧', nodeType: 'component', params: { packageId: 'water_level', target: 'waterLevel', pin: 'A2', variant: 'Active High' } },
      { type: 'mqGas',        packageId: 'mq_gas',            label: 'MQ Gas Sensor',    icon: '💨', nodeType: 'component', params: { packageId: 'mq_gas', target: 'gasVal', pin: 'A3', variant: 'Active Low' } },
      { type: 'vibration',    packageId: 'vibration_sensor',  label: 'Vibration Sensor', icon: '📳', nodeType: 'component', params: { packageId: 'vibration_sensor', target: 'vibration', pin: '5', variant: 'Active Low' } },
    ],
  },
  {
    section: 'Control Devices',
    nodes: [
      { type: 'servo', packageId: 'servo_motor',  label: 'Servo Motor',         icon: '🔧', nodeType: 'component', params: { packageId: 'servo_motor', pin: '9', angle: '90' } },
      { type: 'lcd',   packageId: 'lcd_16x2',     label: 'LCD 16x2 Text',       icon: '📺', nodeType: 'component', params: { packageId: 'lcd_16x2', text: '"Temp: " + String(temp)', row: '0', col: '0', sda: 'A4', scl: 'A5' } },
      { type: 'oled',  packageId: 'oled_display', label: 'OLED Text',           icon: '🖥', nodeType: 'component', params: { packageId: 'oled_display', text: '"Distance: " + String(distance)', col: '0', row: '0', size: '1', sda: 'A4', scl: 'A5' } },
      { type: 'l298n', packageId: 'l298n',        label: 'L298N Motor Control', icon: '🔌', nodeType: 'component', params: { packageId: 'l298n', motor: 'Motor A', direction: 'Forward', speed: '255' } },
      { type: 'l293d', packageId: 'l293d',        label: 'L293D Motor Control', icon: '🔌', nodeType: 'component', params: { packageId: 'l293d', motor: 'Motor A', direction: 'Forward', speed: '255' } },
    ],
  },
]
