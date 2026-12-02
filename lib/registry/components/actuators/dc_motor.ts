import { PackageDefinition } from '../types';
import dcMotorFlowJson from '../../../../flow-packages/dc_motor.flow.json';

const DC_MOTOR_SUBFLOW_GRAPH = {
  entry: (dcMotorFlowJson as any).entry || 'motor_drive',
  exit: (dcMotorFlowJson as any).exit || 'motor_drive',
  nodes: (dcMotorFlowJson as any).nodes || [],
  edges: (dcMotorFlowJson as any).edges || [],
};

export const DCMotorPackage: PackageDefinition = {
  id: 'dc_motor',
  version: '1.0.0',

  metadata: {
    id: 'dc_motor',
    name: 'DC Motor',
    description: 'Standard brushed DC motor — requires a motor driver to operate',
    category: 'actuator',
    icon: '⚙️',
    tags: ['motor', 'dc', 'actuator', 'brushed'],
  },

  pins: [
    { id: 'pos', label: '+', signal: 'power',  required: true },
    { id: 'neg', label: '-', signal: 'ground', required: true },
  ],

  outputs: [],

  properties: [
    {
      id: 'direction',
      label: 'Direction',
      type: 'select',
      defaultValue: 'Forward',
      options: [
        { label: 'Forward', value: 'Forward' },
        { label: 'Backward', value: 'Backward' },
        { label: 'Stop', value: 'Stop' },
      ],
      description: 'Logical drive direction',
    },
    {
      id: 'speed',
      label: 'Speed (0-255)',
      type: 'number',
      defaultValue: 255,
      min: 0,
      max: 255,
      description: 'Motor speed duty cycle (0–255)',
    },
  ],

  dependencies: {
    includes: [],
    globals:  [],
    setup:    [],
  },

  implementations: {
    arduino_uno: {
      strategy: 'graph',
      version: 1,
      entry: DC_MOTOR_SUBFLOW_GRAPH.entry,
      exit: DC_MOTOR_SUBFLOW_GRAPH.exit,
      graph: DC_MOTOR_SUBFLOW_GRAPH,
      subflow: DC_MOTOR_SUBFLOW_GRAPH,
    },
    esp32_arduino: {
      strategy: 'graph',
      version: 1,
      entry: DC_MOTOR_SUBFLOW_GRAPH.entry,
      exit: DC_MOTOR_SUBFLOW_GRAPH.exit,
      graph: DC_MOTOR_SUBFLOW_GRAPH,
      subflow: DC_MOTOR_SUBFLOW_GRAPH,
    },
    generic: {
      strategy: 'graph',
      version: 1,
      entry: DC_MOTOR_SUBFLOW_GRAPH.entry,
      exit: DC_MOTOR_SUBFLOW_GRAPH.exit,
      graph: DC_MOTOR_SUBFLOW_GRAPH,
      subflow: DC_MOTOR_SUBFLOW_GRAPH,
    },
  },

  implementation: {
    strategy: 'graph',
    version: 1,
    entry: DC_MOTOR_SUBFLOW_GRAPH.entry,
    exit: DC_MOTOR_SUBFLOW_GRAPH.exit,
    graph: DC_MOTOR_SUBFLOW_GRAPH,
    subflow: DC_MOTOR_SUBFLOW_GRAPH,
  },
};
