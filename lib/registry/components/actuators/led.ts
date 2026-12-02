import { PackageDefinition } from '../types';
import ledFlowJson from '../../../../flow-packages/led.flow.json';

const LED_SUBFLOW_GRAPH = {
  entry: (ledFlowJson as any).entry || 'write_led',
  exit: (ledFlowJson as any).exit || 'write_led',
  nodes: (ledFlowJson as any).nodes || [],
  edges: (ledFlowJson as any).edges || [],
};

export const LEDPackage: PackageDefinition = {
  id: 'led',
  version: '1.0.0',

  metadata: {
    id: 'led',
    name: 'LED',
    description: 'Light Emitting Diode — simple digital output indicator',
    category: 'actuator',
    icon: '💡',
    tags: ['led', 'light', 'indicator', 'output'],
  },

  pins: [
    { id: 'anode',   label: 'Anode (+)',   signal: 'digital_input', required: true },
    { id: 'cathode', label: 'Cathode (-)', signal: 'ground',        required: true },
  ],

  outputs: [],

  properties: [
    {
      id: 'state',
      label: 'State',
      type: 'select',
      defaultValue: 'HIGH',
      options: [
        { label: 'ON (HIGH)', value: 'HIGH' },
        { label: 'OFF (LOW)', value: 'LOW' },
      ],
      description: 'Digital output state applied to the LED anode',
    },
  ],

  dependencies: {
    includes: [],
    globals:  [],
    setup:    ['pinMode($anode, OUTPUT);'],
  },

  implementations: {
    arduino_uno: {
      strategy: 'graph',
      version: 1,
      entry: LED_SUBFLOW_GRAPH.entry,
      exit: LED_SUBFLOW_GRAPH.exit,
      graph: LED_SUBFLOW_GRAPH,
      subflow: LED_SUBFLOW_GRAPH,
    },
    esp32_arduino: {
      strategy: 'graph',
      version: 1,
      entry: LED_SUBFLOW_GRAPH.entry,
      exit: LED_SUBFLOW_GRAPH.exit,
      graph: LED_SUBFLOW_GRAPH,
      subflow: LED_SUBFLOW_GRAPH,
    },
    generic: {
      strategy: 'graph',
      version: 1,
      entry: LED_SUBFLOW_GRAPH.entry,
      exit: LED_SUBFLOW_GRAPH.exit,
      graph: LED_SUBFLOW_GRAPH,
      subflow: LED_SUBFLOW_GRAPH,
    },
  },

  implementation: {
    strategy: 'graph',
    version: 1,
    entry: LED_SUBFLOW_GRAPH.entry,
    exit: LED_SUBFLOW_GRAPH.exit,
    graph: LED_SUBFLOW_GRAPH,
    subflow: LED_SUBFLOW_GRAPH,
  },
};
