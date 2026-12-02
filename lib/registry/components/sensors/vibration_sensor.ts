import { PackageDefinition } from '../types';
import vibrationFlowJson from '../../../../flow-packages/vibration_sensor.flow.json';

const VIBRATION_SUBFLOW_GRAPH = {
  entry: (vibrationFlowJson as any).entry || 'read_vibration',
  exit: (vibrationFlowJson as any).exit || 'return_vibration',
  nodes: (vibrationFlowJson as any).nodes || [],
  edges: (vibrationFlowJson as any).edges || [],
};

export const VibrationSensorPackage: PackageDefinition = {
  id: 'vibration_sensor',
  version: '1.0.0',

  metadata: {
    id: 'vibration_sensor',
    name: 'Vibration Sensor',
    description: 'Vibration and tilt detection sensor (SW-420 or similar)',
    category: 'sensor',
    icon: '📳',
    tags: ['vibration', 'tilt', 'motion', 'sw420'],
  },

  pins: [
    { id: 'vcc', label: 'VCC', signal: 'power',          required: true },
    { id: 'do',  label: 'D0',  signal: 'digital_output', required: true },
    { id: 'gnd', label: 'GND', signal: 'ground',         required: true },
  ],

  outputs: [
    { id: 'vibration', label: 'Vibration Detected', type: 'bool', description: 'True when vibration or tilt is detected' },
  ],

  properties: [],

  dependencies: {
    includes: [],
    globals:  [],
    setup: [
      'pinMode($do, INPUT);',
    ],
  },

  implementations: {
    arduino_uno: {
      strategy: 'graph',
      version: 1,
      entry: VIBRATION_SUBFLOW_GRAPH.entry,
      exit: VIBRATION_SUBFLOW_GRAPH.exit,
      graph: VIBRATION_SUBFLOW_GRAPH,
      subflow: VIBRATION_SUBFLOW_GRAPH,
    },
    esp32_arduino: {
      strategy: 'graph',
      version: 1,
      entry: VIBRATION_SUBFLOW_GRAPH.entry,
      exit: VIBRATION_SUBFLOW_GRAPH.exit,
      graph: VIBRATION_SUBFLOW_GRAPH,
      subflow: VIBRATION_SUBFLOW_GRAPH,
    },
    generic: {
      strategy: 'graph',
      version: 1,
      entry: VIBRATION_SUBFLOW_GRAPH.entry,
      exit: VIBRATION_SUBFLOW_GRAPH.exit,
      graph: VIBRATION_SUBFLOW_GRAPH,
      subflow: VIBRATION_SUBFLOW_GRAPH,
    },
  },

  implementation: {
    strategy: 'graph',
    version: 1,
    entry: VIBRATION_SUBFLOW_GRAPH.entry,
    exit: VIBRATION_SUBFLOW_GRAPH.exit,
    graph: VIBRATION_SUBFLOW_GRAPH,
    subflow: VIBRATION_SUBFLOW_GRAPH,
  },
};
