import { PackageDefinition } from '../types';
import pirMotionFlowJson from '../../../../flow-packages/pir_motion.flow.json';

const PIR_MOTION_SUBFLOW_GRAPH = {
  entry: (pirMotionFlowJson as any).entry || 'read_motion',
  exit: (pirMotionFlowJson as any).exit || 'return_motion',
  nodes: (pirMotionFlowJson as any).nodes || [],
  edges: (pirMotionFlowJson as any).edges || [],
};

export const PIRMotionPackage: PackageDefinition = {
  id: 'pir_motion',
  version: '1.0.0',

  metadata: {
    id: 'pir_motion',
    name: 'PIR Motion Sensor',
    description: 'Passive infrared motion sensor — detects nearby movement',
    category: 'sensor',
    icon: '🏃',
    tags: ['motion', 'pir', 'security'],
  },

  pins: [
    { id: 'vcc', label: 'VCC', signal: 'power',          required: true },
    { id: 'out', label: 'OUT', signal: 'digital_output', required: true },
    { id: 'gnd', label: 'GND', signal: 'ground',         required: true },
  ],

  outputs: [
    { id: 'motion', label: 'Motion Detected', type: 'bool', description: 'True when motion is detected' },
  ],

  properties: [],

  dependencies: {
    includes: [],
    globals:  [],
    setup: [
      'pinMode($out, INPUT);',
    ],
  },

  implementations: {
    arduino_uno: {
      strategy: 'graph',
      version: 1,
      entry: PIR_MOTION_SUBFLOW_GRAPH.entry,
      exit: PIR_MOTION_SUBFLOW_GRAPH.exit,
      graph: PIR_MOTION_SUBFLOW_GRAPH,
      subflow: PIR_MOTION_SUBFLOW_GRAPH,
    },
    esp32_arduino: {
      strategy: 'graph',
      version: 1,
      entry: PIR_MOTION_SUBFLOW_GRAPH.entry,
      exit: PIR_MOTION_SUBFLOW_GRAPH.exit,
      graph: PIR_MOTION_SUBFLOW_GRAPH,
      subflow: PIR_MOTION_SUBFLOW_GRAPH,
    },
    generic: {
      strategy: 'graph',
      version: 1,
      entry: PIR_MOTION_SUBFLOW_GRAPH.entry,
      exit: PIR_MOTION_SUBFLOW_GRAPH.exit,
      graph: PIR_MOTION_SUBFLOW_GRAPH,
      subflow: PIR_MOTION_SUBFLOW_GRAPH,
    },
  },

  implementation: {
    strategy: 'graph',
    version: 1,
    entry: PIR_MOTION_SUBFLOW_GRAPH.entry,
    exit: PIR_MOTION_SUBFLOW_GRAPH.exit,
    graph: PIR_MOTION_SUBFLOW_GRAPH,
    subflow: PIR_MOTION_SUBFLOW_GRAPH,
  },
};
