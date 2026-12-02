import { PackageDefinition } from '../types';
import pushButtonFlowJson from '../../../../flow-packages/push_button.flow.json';

const PUSH_BUTTON_SUBFLOW_GRAPH = {
  entry: (pushButtonFlowJson as any).entry || 'read_button',
  exit: (pushButtonFlowJson as any).exit || 'return_pressed',
  nodes: (pushButtonFlowJson as any).nodes || [],
  edges: (pushButtonFlowJson as any).edges || [],
};

export const PushButtonPackage: PackageDefinition = {
  id: 'push_button',
  version: '1.0.0',

  metadata: {
    id: 'push_button',
    name: 'Push Button',
    description: 'Tactile momentary push button switch',
    category: 'sensor',
    icon: '🔘',
    tags: ['button', 'input', 'switch', 'tactile'],
  },

  pins: [
    { id: 'pin1', label: 'Pin 1', signal: 'digital_output', required: true },
    { id: 'pin2', label: 'Pin 2', signal: 'ground',         required: true },
  ],

  outputs: [
    { id: 'pressed', label: 'Is Pressed', type: 'bool', description: 'True while the button is held down' },
  ],

  properties: [],

  dependencies: {
    includes: [],
    globals:  [],
    setup: [
      'pinMode($pin1, INPUT_PULLUP);',
    ],
  },

  implementations: {
    arduino_uno: {
      strategy: 'graph',
      version: 1,
      entry: PUSH_BUTTON_SUBFLOW_GRAPH.entry,
      exit: PUSH_BUTTON_SUBFLOW_GRAPH.exit,
      graph: PUSH_BUTTON_SUBFLOW_GRAPH,
      subflow: PUSH_BUTTON_SUBFLOW_GRAPH,
    },
    esp32_arduino: {
      strategy: 'graph',
      version: 1,
      entry: PUSH_BUTTON_SUBFLOW_GRAPH.entry,
      exit: PUSH_BUTTON_SUBFLOW_GRAPH.exit,
      graph: PUSH_BUTTON_SUBFLOW_GRAPH,
      subflow: PUSH_BUTTON_SUBFLOW_GRAPH,
    },
    generic: {
      strategy: 'graph',
      version: 1,
      entry: PUSH_BUTTON_SUBFLOW_GRAPH.entry,
      exit: PUSH_BUTTON_SUBFLOW_GRAPH.exit,
      graph: PUSH_BUTTON_SUBFLOW_GRAPH,
      subflow: PUSH_BUTTON_SUBFLOW_GRAPH,
    },
  },

  implementation: {
    strategy: 'graph',
    version: 1,
    entry: PUSH_BUTTON_SUBFLOW_GRAPH.entry,
    exit: PUSH_BUTTON_SUBFLOW_GRAPH.exit,
    graph: PUSH_BUTTON_SUBFLOW_GRAPH,
    subflow: PUSH_BUTTON_SUBFLOW_GRAPH,
  },
};
