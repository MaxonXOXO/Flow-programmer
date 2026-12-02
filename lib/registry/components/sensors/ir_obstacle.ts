import { PackageDefinition } from '../types';
import irObstacleFlowJson from '../../../../flow-packages/ir_obstacle.flow.json';

const IR_OBSTACLE_SUBFLOW_GRAPH = {
  entry: (irObstacleFlowJson as any).entry || 'read_obstacle',
  exit: (irObstacleFlowJson as any).exit || 'return_obstacle',
  nodes: (irObstacleFlowJson as any).nodes || [],
  edges: (irObstacleFlowJson as any).edges || [],
};

export const IRObstaclePackage: PackageDefinition = {
  id: 'ir_obstacle',
  version: '1.0.0',

  metadata: {
    id: 'ir_obstacle',
    name: 'IR Obstacle Sensor',
    description: 'Infrared obstacle avoidance sensor — detects objects in front',
    category: 'sensor',
    icon: '👁️',
    tags: ['obstacle', 'infrared', 'avoidance', 'ir'],
  },

  pins: [
    { id: 'vcc', label: 'VCC', signal: 'power',          required: true },
    { id: 'out', label: 'OUT', signal: 'digital_output', required: true },
    { id: 'gnd', label: 'GND', signal: 'ground',         required: true },
  ],

  outputs: [
    { id: 'obstacle', label: 'Obstacle Detected', type: 'bool', description: 'True when an obstacle is detected' },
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
      entry: IR_OBSTACLE_SUBFLOW_GRAPH.entry,
      exit: IR_OBSTACLE_SUBFLOW_GRAPH.exit,
      graph: IR_OBSTACLE_SUBFLOW_GRAPH,
      subflow: IR_OBSTACLE_SUBFLOW_GRAPH,
    },
    esp32_arduino: {
      strategy: 'graph',
      version: 1,
      entry: IR_OBSTACLE_SUBFLOW_GRAPH.entry,
      exit: IR_OBSTACLE_SUBFLOW_GRAPH.exit,
      graph: IR_OBSTACLE_SUBFLOW_GRAPH,
      subflow: IR_OBSTACLE_SUBFLOW_GRAPH,
    },
    generic: {
      strategy: 'graph',
      version: 1,
      entry: IR_OBSTACLE_SUBFLOW_GRAPH.entry,
      exit: IR_OBSTACLE_SUBFLOW_GRAPH.exit,
      graph: IR_OBSTACLE_SUBFLOW_GRAPH,
      subflow: IR_OBSTACLE_SUBFLOW_GRAPH,
    },
  },

  implementation: {
    strategy: 'graph',
    version: 1,
    entry: IR_OBSTACLE_SUBFLOW_GRAPH.entry,
    exit: IR_OBSTACLE_SUBFLOW_GRAPH.exit,
    graph: IR_OBSTACLE_SUBFLOW_GRAPH,
    subflow: IR_OBSTACLE_SUBFLOW_GRAPH,
  },
};
