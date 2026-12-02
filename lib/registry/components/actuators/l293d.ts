import { PackageDefinition } from '../types';
import l293dFlowJson from '../../../../flow-packages/l293d.flow.json';

const L293D_SUBFLOW_GRAPH = {
  entry: (l293dFlowJson as any).entry || 'write_in1',
  exit: (l293dFlowJson as any).exit || 'write_en2',
  nodes: (l293dFlowJson as any).nodes || [],
  edges: (l293dFlowJson as any).edges || [],
};

export const L293DPackage: PackageDefinition = {
  id: 'l293d',
  version: '1.0.0',

  metadata: {
    id: 'l293d',
    name: 'L293D Motor Driver',
    description: 'Quadruple half-H driver IC — controls two DC motors or one stepper',
    category: 'motor_driver',
    icon: '⚙️',
    tags: ['motor', 'driver', 'l293d', 'h-bridge', 'stepper'],
  },

  pins: [
    { id: 'vcc1', label: 'VCC1 (5V)',    signal: 'power',         required: true },
    { id: 'gnd',  label: 'GND',          signal: 'ground',        required: true },
    { id: 'vcc2', label: 'VCC2 (Motor)', signal: 'power',         required: true },
    { id: 'en1',  label: 'EN1',          signal: 'pwm_input',     required: true },
    { id: 'in1',  label: 'IN1',          signal: 'digital_input', required: true },
    { id: 'in2',  label: 'IN2',          signal: 'digital_input', required: true },
    { id: 'in3',  label: 'IN3',          signal: 'digital_input', required: true },
    { id: 'in4',  label: 'IN4',          signal: 'digital_input', required: true },
    { id: 'en2',  label: 'EN2',          signal: 'pwm_input',     required: true },
    { id: 'out1', label: 'OUT1',         signal: 'power',         required: false },
    { id: 'out2', label: 'OUT2',         signal: 'power',         required: false },
    { id: 'out3', label: 'OUT3',         signal: 'power',         required: false },
    { id: 'out4', label: 'OUT4',         signal: 'power',         required: false },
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
      'pinMode($en1, OUTPUT);',
      'pinMode($in1, OUTPUT);',
      'pinMode($in2, OUTPUT);',
      'pinMode($in3, OUTPUT);',
      'pinMode($in4, OUTPUT);',
      'pinMode($en2, OUTPUT);',
    ],
  },

  implementations: {
    arduino_uno: {
      strategy: 'graph',
      version: 1,
      entry: L293D_SUBFLOW_GRAPH.entry,
      exit: L293D_SUBFLOW_GRAPH.exit,
      graph: L293D_SUBFLOW_GRAPH,
      subflow: L293D_SUBFLOW_GRAPH,
    },
    esp32_arduino: {
      strategy: 'graph',
      version: 1,
      entry: L293D_SUBFLOW_GRAPH.entry,
      exit: L293D_SUBFLOW_GRAPH.exit,
      graph: L293D_SUBFLOW_GRAPH,
      subflow: L293D_SUBFLOW_GRAPH,
    },
    generic: {
      strategy: 'graph',
      version: 1,
      entry: L293D_SUBFLOW_GRAPH.entry,
      exit: L293D_SUBFLOW_GRAPH.exit,
      graph: L293D_SUBFLOW_GRAPH,
      subflow: L293D_SUBFLOW_GRAPH,
    },
  },

  implementation: {
    strategy: 'graph',
    version: 1,
    entry: L293D_SUBFLOW_GRAPH.entry,
    exit: L293D_SUBFLOW_GRAPH.exit,
    graph: L293D_SUBFLOW_GRAPH,
    subflow: L293D_SUBFLOW_GRAPH,
  },
};
