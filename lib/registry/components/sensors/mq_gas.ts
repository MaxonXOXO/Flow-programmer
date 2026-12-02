import { PackageDefinition } from '../types';
import mqGasFlowJson from '../../../../flow-packages/mq_gas.flow.json';

const MQ_GAS_SUBFLOW_GRAPH = {
  entry: (mqGasFlowJson as any).entry || 'read_gas_level',
  exit: (mqGasFlowJson as any).exit || 'return_gas_level',
  nodes: (mqGasFlowJson as any).nodes || [],
  edges: (mqGasFlowJson as any).edges || [],
};

export const MQGasPackage: PackageDefinition = {
  id: 'mq_gas',
  version: '1.0.0',

  metadata: {
    id: 'mq_gas',
    name: 'MQ Gas Sensor',
    description: 'Gas concentration and air quality sensor (MQ-2, MQ-135, etc.)',
    category: 'sensor',
    icon: '💨',
    tags: ['gas', 'air', 'safety', 'mq2', 'mq135'],
  },

  pins: [
    { id: 'vcc', label: 'VCC', signal: 'power',          required: true },
    { id: 'do',  label: 'D0',  signal: 'digital_output', required: false },
    { id: 'ao',  label: 'A0',  signal: 'analog_output',  required: true },
    { id: 'gnd', label: 'GND', signal: 'ground',         required: true },
  ],

  outputs: [
    { id: 'gasLevel', label: 'Gas Level', type: 'int', description: 'Raw analog gas concentration value (0–1023)' },
  ],

  properties: [],

  dependencies: {
    includes: [],
    globals:  [],
    setup: [
      'pinMode($ao, INPUT);',
    ],
  },

  implementations: {
    arduino_uno: {
      strategy: 'graph',
      version: 1,
      entry: MQ_GAS_SUBFLOW_GRAPH.entry,
      exit: MQ_GAS_SUBFLOW_GRAPH.exit,
      graph: MQ_GAS_SUBFLOW_GRAPH,
      subflow: MQ_GAS_SUBFLOW_GRAPH,
    },
    esp32_arduino: {
      strategy: 'graph',
      version: 1,
      entry: MQ_GAS_SUBFLOW_GRAPH.entry,
      exit: MQ_GAS_SUBFLOW_GRAPH.exit,
      graph: MQ_GAS_SUBFLOW_GRAPH,
      subflow: MQ_GAS_SUBFLOW_GRAPH,
    },
    generic: {
      strategy: 'graph',
      version: 1,
      entry: MQ_GAS_SUBFLOW_GRAPH.entry,
      exit: MQ_GAS_SUBFLOW_GRAPH.exit,
      graph: MQ_GAS_SUBFLOW_GRAPH,
      subflow: MQ_GAS_SUBFLOW_GRAPH,
    },
  },

  implementation: {
    strategy: 'graph',
    version: 1,
    entry: MQ_GAS_SUBFLOW_GRAPH.entry,
    exit: MQ_GAS_SUBFLOW_GRAPH.exit,
    graph: MQ_GAS_SUBFLOW_GRAPH,
    subflow: MQ_GAS_SUBFLOW_GRAPH,
  },
};
