import { PackageDefinition } from '../types';
import soilMoistureFlowJson from '../../../../flow-packages/soil_moisture.flow.json';

const SOIL_MOISTURE_SUBFLOW_GRAPH = {
  entry: (soilMoistureFlowJson as any).entry || 'read_moisture',
  exit: (soilMoistureFlowJson as any).exit || 'return_moisture',
  nodes: (soilMoistureFlowJson as any).nodes || [],
  edges: (soilMoistureFlowJson as any).edges || [],
};

export const SoilMoisturePackage: PackageDefinition = {
  id: 'soil_moisture',
  version: '1.0.0',

  metadata: {
    id: 'soil_moisture',
    name: 'Soil Moisture Sensor',
    description: 'Capacitive or resistive soil moisture detection sensor',
    category: 'sensor',
    icon: '🌱',
    tags: ['moisture', 'soil', 'agriculture', 'plant'],
  },

  pins: [
    { id: 'vcc', label: 'VCC', signal: 'power',          required: true },
    { id: 'do',  label: 'D0',  signal: 'digital_output', required: false },
    { id: 'ao',  label: 'A0',  signal: 'analog_output',  required: true },
    { id: 'gnd', label: 'GND', signal: 'ground',         required: true },
  ],

  outputs: [
    { id: 'moisture', label: 'Moisture Level', type: 'int', description: 'Raw analog moisture value (0–1023; lower = wetter on resistive sensors)' },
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
      entry: SOIL_MOISTURE_SUBFLOW_GRAPH.entry,
      exit: SOIL_MOISTURE_SUBFLOW_GRAPH.exit,
      graph: SOIL_MOISTURE_SUBFLOW_GRAPH,
      subflow: SOIL_MOISTURE_SUBFLOW_GRAPH,
    },
    esp32_arduino: {
      strategy: 'graph',
      version: 1,
      entry: SOIL_MOISTURE_SUBFLOW_GRAPH.entry,
      exit: SOIL_MOISTURE_SUBFLOW_GRAPH.exit,
      graph: SOIL_MOISTURE_SUBFLOW_GRAPH,
      subflow: SOIL_MOISTURE_SUBFLOW_GRAPH,
    },
    generic: {
      strategy: 'graph',
      version: 1,
      entry: SOIL_MOISTURE_SUBFLOW_GRAPH.entry,
      exit: SOIL_MOISTURE_SUBFLOW_GRAPH.exit,
      graph: SOIL_MOISTURE_SUBFLOW_GRAPH,
      subflow: SOIL_MOISTURE_SUBFLOW_GRAPH,
    },
  },

  implementation: {
    strategy: 'graph',
    version: 1,
    entry: SOIL_MOISTURE_SUBFLOW_GRAPH.entry,
    exit: SOIL_MOISTURE_SUBFLOW_GRAPH.exit,
    graph: SOIL_MOISTURE_SUBFLOW_GRAPH,
    subflow: SOIL_MOISTURE_SUBFLOW_GRAPH,
  },
};
