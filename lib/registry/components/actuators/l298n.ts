import { PackageDefinition } from '../types';
import l298nFlowJson from '../../../../flow-packages/l298n.flow.json';

const L298N_SUBFLOW_GRAPH = {
  entry: (l298nFlowJson as any).entry || 'write_in1',
  exit: (l298nFlowJson as any).exit || 'write_enb',
  nodes: (l298nFlowJson as any).nodes || [],
  edges: (l298nFlowJson as any).edges || [],
};

export const L298NPackage: PackageDefinition = {
  id: 'l298n',
  version: '1.0.0',

  metadata: {
    id: 'l298n',
    name: 'L298N Motor Driver',
    description: 'Dual H-Bridge motor driver — controls two DC motors independently',
    category: 'motor_driver',
    icon: '⚙️',
    tags: ['motor', 'driver', 'l298n', 'h-bridge', 'dc'],
  },

  pins: [
    { id: 'vcc',  label: 'VCC (12V)', signal: 'power',         required: true },
    { id: 'gnd',  label: 'GND',       signal: 'ground',        required: true },
    { id: '5v',   label: '5V Out',    signal: 'power',         required: false },
    { id: 'ena',  label: 'ENA',       signal: 'pwm_input',     required: true },
    { id: 'in1',  label: 'IN1',       signal: 'digital_input', required: true },
    { id: 'in2',  label: 'IN2',       signal: 'digital_input', required: true },
    { id: 'in3',  label: 'IN3',       signal: 'digital_input', required: true },
    { id: 'in4',  label: 'IN4',       signal: 'digital_input', required: true },
    { id: 'enb',  label: 'ENB',       signal: 'pwm_input',     required: true },
    { id: 'out1', label: 'OUT1',      signal: 'power',         required: false },
    { id: 'out2', label: 'OUT2',      signal: 'power',         required: false },
    { id: 'out3', label: 'OUT3',      signal: 'power',         required: false },
    { id: 'out4', label: 'OUT4',      signal: 'power',         required: false },
  ],

  outputs: [],

  properties: [
    {
      id: 'in1State',
      label: 'IN1 State',
      type: 'select',
      defaultValue: 'HIGH',
      options: [
        { label: 'HIGH', value: 'HIGH' },
        { label: 'LOW', value: 'LOW' },
      ],
    },
    {
      id: 'in2State',
      label: 'IN2 State',
      type: 'select',
      defaultValue: 'LOW',
      options: [
        { label: 'HIGH', value: 'HIGH' },
        { label: 'LOW', value: 'LOW' },
      ],
    },
    {
      id: 'speedA',
      label: 'Motor A Speed (PWM)',
      type: 'number',
      defaultValue: 255,
      min: 0,
      max: 255,
    },
    {
      id: 'in3State',
      label: 'IN3 State',
      type: 'select',
      defaultValue: 'HIGH',
      options: [
        { label: 'HIGH', value: 'HIGH' },
        { label: 'LOW', value: 'LOW' },
      ],
    },
    {
      id: 'in4State',
      label: 'IN4 State',
      type: 'select',
      defaultValue: 'LOW',
      options: [
        { label: 'HIGH', value: 'HIGH' },
        { label: 'LOW', value: 'LOW' },
      ],
    },
    {
      id: 'speedB',
      label: 'Motor B Speed (PWM)',
      type: 'number',
      defaultValue: 255,
      min: 0,
      max: 255,
    },
  ],

  dependencies: {
    includes: [],
    globals:  [],
    setup: [
      'pinMode($ena, OUTPUT);',
      'pinMode($in1, OUTPUT);',
      'pinMode($in2, OUTPUT);',
      'pinMode($in3, OUTPUT);',
      'pinMode($in4, OUTPUT);',
      'pinMode($enb, OUTPUT);',
    ],
  },

  implementations: {
    arduino_uno: {
      strategy: 'graph',
      version: 1,
      entry: L298N_SUBFLOW_GRAPH.entry,
      exit: L298N_SUBFLOW_GRAPH.exit,
      graph: L298N_SUBFLOW_GRAPH,
      subflow: L298N_SUBFLOW_GRAPH,
    },
    esp32_arduino: {
      strategy: 'graph',
      version: 1,
      entry: L298N_SUBFLOW_GRAPH.entry,
      exit: L298N_SUBFLOW_GRAPH.exit,
      graph: L298N_SUBFLOW_GRAPH,
      subflow: L298N_SUBFLOW_GRAPH,
    },
    generic: {
      strategy: 'graph',
      version: 1,
      entry: L298N_SUBFLOW_GRAPH.entry,
      exit: L298N_SUBFLOW_GRAPH.exit,
      graph: L298N_SUBFLOW_GRAPH,
      subflow: L298N_SUBFLOW_GRAPH,
    },
  },

  implementation: {
    strategy: 'graph',
    version: 1,
    entry: L298N_SUBFLOW_GRAPH.entry,
    exit: L298N_SUBFLOW_GRAPH.exit,
    graph: L298N_SUBFLOW_GRAPH,
    subflow: L298N_SUBFLOW_GRAPH,
  },
};
