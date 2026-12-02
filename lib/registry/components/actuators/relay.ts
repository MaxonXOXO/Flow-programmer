import { PackageDefinition } from '../types';
import relayFlowJson from '../../../../flow-packages/relay.flow.json';

const RELAY_SUBFLOW_GRAPH = {
  entry: (relayFlowJson as any).entry || 'write_relay',
  exit: (relayFlowJson as any).exit || 'write_relay',
  nodes: (relayFlowJson as any).nodes || [],
  edges: (relayFlowJson as any).edges || [],
};

export const RelayPackage: PackageDefinition = {
  id: 'relay',
  version: '1.0.0',

  metadata: {
    id: 'relay',
    name: 'Relay',
    description: 'Electromagnetic relay switch — controls high-voltage/high-current loads',
    category: 'actuator',
    icon: '⚡',
    tags: ['relay', 'switch', 'high-voltage', 'actuator'],
  },

  pins: [
    { id: 'vcc', label: 'VCC', signal: 'power',         required: true },
    { id: 'in',  label: 'IN',  signal: 'digital_input', required: true },
    { id: 'gnd', label: 'GND', signal: 'ground',        required: true },
  ],

  outputs: [],

  properties: [
    {
      id: 'state',
      label: 'State',
      type: 'select',
      defaultValue: 'HIGH',
      options: [
        { label: 'Energize (HIGH)', value: 'HIGH' },
        { label: 'De-energize (LOW)', value: 'LOW' },
      ],
      description: 'Digital control state applied to the relay input',
    },
  ],

  dependencies: {
    includes: [],
    globals:  [],
    setup:    ['pinMode($in, OUTPUT);'],
  },

  implementations: {
    arduino_uno: {
      strategy: 'graph',
      version: 1,
      entry: RELAY_SUBFLOW_GRAPH.entry,
      exit: RELAY_SUBFLOW_GRAPH.exit,
      graph: RELAY_SUBFLOW_GRAPH,
      subflow: RELAY_SUBFLOW_GRAPH,
    },
    esp32_arduino: {
      strategy: 'graph',
      version: 1,
      entry: RELAY_SUBFLOW_GRAPH.entry,
      exit: RELAY_SUBFLOW_GRAPH.exit,
      graph: RELAY_SUBFLOW_GRAPH,
      subflow: RELAY_SUBFLOW_GRAPH,
    },
    generic: {
      strategy: 'graph',
      version: 1,
      entry: RELAY_SUBFLOW_GRAPH.entry,
      exit: RELAY_SUBFLOW_GRAPH.exit,
      graph: RELAY_SUBFLOW_GRAPH,
      subflow: RELAY_SUBFLOW_GRAPH,
    },
  },

  implementation: {
    strategy: 'graph',
    version: 1,
    entry: RELAY_SUBFLOW_GRAPH.entry,
    exit: RELAY_SUBFLOW_GRAPH.exit,
    graph: RELAY_SUBFLOW_GRAPH,
    subflow: RELAY_SUBFLOW_GRAPH,
  },
};
