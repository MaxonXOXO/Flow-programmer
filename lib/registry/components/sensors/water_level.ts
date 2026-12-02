import { PackageDefinition } from '../types';
import waterLevelFlowJson from '../../../../flow-packages/water_level.flow.json';

const WATER_LEVEL_SUBFLOW_GRAPH = {
  entry: (waterLevelFlowJson as any).entry || 'read_water_level',
  exit: (waterLevelFlowJson as any).exit || 'return_water_level',
  nodes: (waterLevelFlowJson as any).nodes || [],
  edges: (waterLevelFlowJson as any).edges || [],
};

export const WaterLevelPackage: PackageDefinition = {
  id: 'water_level',
  version: '1.0.0',

  metadata: {
    id: 'water_level',
    name: 'Water Level Sensor',
    description: 'Resistive water level / water presence detection sensor',
    category: 'sensor',
    icon: '💧',
    tags: ['water', 'level', 'liquid', 'flood'],
  },

  pins: [
    { id: 'vcc', label: 'VCC', signal: 'power',         required: true },
    { id: 'out', label: 'OUT', signal: 'analog_output', required: true },
    { id: 'gnd', label: 'GND', signal: 'ground',        required: true },
  ],

  outputs: [
    { id: 'waterLevel', label: 'Water Level', type: 'int', description: 'Raw analog water level value (0–1023)' },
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
      entry: WATER_LEVEL_SUBFLOW_GRAPH.entry,
      exit: WATER_LEVEL_SUBFLOW_GRAPH.exit,
      graph: WATER_LEVEL_SUBFLOW_GRAPH,
      subflow: WATER_LEVEL_SUBFLOW_GRAPH,
    },
    esp32_arduino: {
      strategy: 'graph',
      version: 1,
      entry: WATER_LEVEL_SUBFLOW_GRAPH.entry,
      exit: WATER_LEVEL_SUBFLOW_GRAPH.exit,
      graph: WATER_LEVEL_SUBFLOW_GRAPH,
      subflow: WATER_LEVEL_SUBFLOW_GRAPH,
    },
    generic: {
      strategy: 'graph',
      version: 1,
      entry: WATER_LEVEL_SUBFLOW_GRAPH.entry,
      exit: WATER_LEVEL_SUBFLOW_GRAPH.exit,
      graph: WATER_LEVEL_SUBFLOW_GRAPH,
      subflow: WATER_LEVEL_SUBFLOW_GRAPH,
    },
  },

  implementation: {
    strategy: 'graph',
    version: 1,
    entry: WATER_LEVEL_SUBFLOW_GRAPH.entry,
    exit: WATER_LEVEL_SUBFLOW_GRAPH.exit,
    graph: WATER_LEVEL_SUBFLOW_GRAPH,
    subflow: WATER_LEVEL_SUBFLOW_GRAPH,
  },
};
