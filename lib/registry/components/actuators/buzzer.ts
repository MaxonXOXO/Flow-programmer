import { PackageDefinition } from '../types';
import buzzerFlowJson from '../../../../flow-packages/buzzer.flow.json';

const BUZZER_SUBFLOW_GRAPH = {
  entry: (buzzerFlowJson as any).entry || 'play_tone',
  exit: (buzzerFlowJson as any).exit || 'stop_tone',
  nodes: (buzzerFlowJson as any).nodes || [],
  edges: (buzzerFlowJson as any).edges || [],
};

export const BuzzerPackage: PackageDefinition = {
  id: 'buzzer',
  version: '1.0.0',

  metadata: {
    id: 'buzzer',
    name: 'Buzzer',
    description: 'Piezoelectric buzzer — emits tone on digital HIGH',
    category: 'actuator',
    icon: '🔔',
    tags: ['buzzer', 'sound', 'beeper', 'tone', 'alarm'],
  },

  pins: [
    { id: 'pos', label: '+', signal: 'digital_input', required: true },
    { id: 'neg', label: '-', signal: 'ground',        required: true },
  ],

  outputs: [],

  properties: [
    {
      id: 'frequency',
      label: 'Frequency (Hz)',
      type: 'number',
      defaultValue: 1000,
      min: 31,
      max: 65535,
      description: 'Tone frequency in Hertz',
    },
    {
      id: 'duration',
      label: 'Duration (ms)',
      type: 'number',
      defaultValue: 500,
      min: 0,
      max: 60000,
      description: 'Tone duration in milliseconds',
    },
  ],

  dependencies: {
    includes: [],
    globals:  [],
    setup:    ['pinMode($pos, OUTPUT);'],
  },

  implementations: {
    arduino_uno: {
      strategy: 'graph',
      version: 1,
      entry: BUZZER_SUBFLOW_GRAPH.entry,
      exit: BUZZER_SUBFLOW_GRAPH.exit,
      graph: BUZZER_SUBFLOW_GRAPH,
      subflow: BUZZER_SUBFLOW_GRAPH,
    },
    esp32_arduino: {
      strategy: 'graph',
      version: 1,
      entry: BUZZER_SUBFLOW_GRAPH.entry,
      exit: BUZZER_SUBFLOW_GRAPH.exit,
      graph: BUZZER_SUBFLOW_GRAPH,
      subflow: BUZZER_SUBFLOW_GRAPH,
    },
    generic: {
      strategy: 'graph',
      version: 1,
      entry: BUZZER_SUBFLOW_GRAPH.entry,
      exit: BUZZER_SUBFLOW_GRAPH.exit,
      graph: BUZZER_SUBFLOW_GRAPH,
      subflow: BUZZER_SUBFLOW_GRAPH,
    },
  },

  implementation: {
    strategy: 'graph',
    version: 1,
    entry: BUZZER_SUBFLOW_GRAPH.entry,
    exit: BUZZER_SUBFLOW_GRAPH.exit,
    graph: BUZZER_SUBFLOW_GRAPH,
    subflow: BUZZER_SUBFLOW_GRAPH,
  },
};
