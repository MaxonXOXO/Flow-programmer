import { PackageDefinition } from '../types';
import flameSensorFlowJson from '../../../../flow-packages/flame_sensor.flow.json';

const FLAME_SENSOR_SUBFLOW_GRAPH = {
  entry: (flameSensorFlowJson as any).entry || 'read_flame_digital',
  exit: (flameSensorFlowJson as any).exit || 'return_flame',
  nodes: (flameSensorFlowJson as any).nodes || [],
  edges: (flameSensorFlowJson as any).edges || [],
};

export const FlameSensorPackage: PackageDefinition = {
  id: 'flame_sensor',
  version: '1.0.0',

  metadata: {
    id: 'flame_sensor',
    name: 'Flame Sensor',
    description: 'Flame detection sensor — outputs both digital and analog signals',
    category: 'sensor',
    icon: '🔥',
    tags: ['flame', 'fire', 'safety'],
  },

  pins: [
    { id: 'vcc', label: 'VCC', signal: 'power',          required: true },
    { id: 'do',  label: 'D0',  signal: 'digital_output', required: true },
    { id: 'ao',  label: 'A0',  signal: 'analog_output',  required: false },
    { id: 'gnd', label: 'GND', signal: 'ground',         required: true },
  ],

  outputs: [
    { id: 'flameDigital', label: 'Flame Detected (Digital)', type: 'bool', description: 'True when flame is detected (digital threshold)' },
    { id: 'flameAnalog',  label: 'Flame Level (Analog)',     type: 'int',  description: 'Raw analog flame intensity (0–1023)' },
  ],

  properties: [],

  dependencies: {
    includes: [],
    globals:  [],
    setup: [
      'pinMode($do, INPUT);',
      'pinMode($ao, INPUT);',
    ],
  },

  implementations: {
    arduino_uno: {
      strategy: 'graph',
      version: 1,
      entry: FLAME_SENSOR_SUBFLOW_GRAPH.entry,
      exit: FLAME_SENSOR_SUBFLOW_GRAPH.exit,
      graph: FLAME_SENSOR_SUBFLOW_GRAPH,
      subflow: FLAME_SENSOR_SUBFLOW_GRAPH,
    },
    esp32_arduino: {
      strategy: 'graph',
      version: 1,
      entry: FLAME_SENSOR_SUBFLOW_GRAPH.entry,
      exit: FLAME_SENSOR_SUBFLOW_GRAPH.exit,
      graph: FLAME_SENSOR_SUBFLOW_GRAPH,
      subflow: FLAME_SENSOR_SUBFLOW_GRAPH,
    },
    generic: {
      strategy: 'graph',
      version: 1,
      entry: FLAME_SENSOR_SUBFLOW_GRAPH.entry,
      exit: FLAME_SENSOR_SUBFLOW_GRAPH.exit,
      graph: FLAME_SENSOR_SUBFLOW_GRAPH,
      subflow: FLAME_SENSOR_SUBFLOW_GRAPH,
    },
  },

  implementation: {
    strategy: 'graph',
    version: 1,
    entry: FLAME_SENSOR_SUBFLOW_GRAPH.entry,
    exit: FLAME_SENSOR_SUBFLOW_GRAPH.exit,
    graph: FLAME_SENSOR_SUBFLOW_GRAPH,
    subflow: FLAME_SENSOR_SUBFLOW_GRAPH,
  },
};
