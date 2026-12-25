import { PackageDefinition } from '../types';
import dht11FlowJson from '../../../../flow-packages/dht11.flow.json';

const DHT11_SUBFLOW_GRAPH = {
  entry: (dht11FlowJson as any).entry || 'read_temperature',
  exit: (dht11FlowJson as any).exit || 'return_dht',
  nodes: (dht11FlowJson as any).nodes || [],
  edges: (dht11FlowJson as any).edges || [],
};

export const DHT11Package: PackageDefinition = {
  id: 'dht11',
  version: '1.0.0',

  metadata: {
    id: 'dht11',
    name: 'DHT Sensor',
    description: 'Temperature and humidity sensor (DHT11 / DHT22)',
    category: 'sensor',
    icon: '🌡️',
    tags: ['temperature', 'humidity', 'dht11', 'dht22'],
  },

  pins: [
    { id: 'vcc',  label: 'VCC',  signal: 'power',          required: true },
    { id: 'data', label: 'DATA', signal: 'digital_output', required: true },
    { id: 'gnd',  label: 'GND',  signal: 'ground',         required: true },
  ],

  outputs: [
    { id: 'temperature', label: 'Temperature', type: 'float', description: 'Temperature in °C' },
    { id: 'humidity',    label: 'Humidity',    type: 'float', description: 'Relative humidity in %' },
  ],

  properties: [
    {
      id: 'sensorType',
      label: 'Sensor Model',
      type: 'select',
      defaultValue: 'DHT11',
      options: [
        { label: 'DHT11', value: 'DHT11' },
        { label: 'DHT22', value: 'DHT22' },
      ],
      description: 'DHT sensor variant connected to DATA pin',
    },
  ],

  dependencies: {
    includes: ['DHT.h'],
    libraries: [{ name: 'adafruit/DHT sensor library' }],
    globals:  ['DHT $instanceName($data, $sensorType);'],
    setup:    ['$instanceName.begin();'],
  },

  implementations: {
    arduino_uno: {
      strategy: 'graph',
      version: 1,
      entry: DHT11_SUBFLOW_GRAPH.entry,
      exit: DHT11_SUBFLOW_GRAPH.exit,
      graph: DHT11_SUBFLOW_GRAPH,
      subflow: DHT11_SUBFLOW_GRAPH,
      dependencies: {
        includes: ['DHT.h'],
        libraries: [{ name: 'adafruit/DHT sensor library' }],
        globals:  ['DHT $instanceName($data, $sensorType);'],
        setup:    ['$instanceName.begin();'],
      },
    },
    esp32_arduino: {
      strategy: 'graph',
      version: 1,
      entry: DHT11_SUBFLOW_GRAPH.entry,
      exit: DHT11_SUBFLOW_GRAPH.exit,
      graph: DHT11_SUBFLOW_GRAPH,
      subflow: DHT11_SUBFLOW_GRAPH,
      dependencies: {
        includes: ['DHT.h'],
        libraries: [{ name: 'adafruit/DHT sensor library' }],
        globals:  ['DHT $instanceName($data, $sensorType);'],
        setup:    ['$instanceName.begin();'],
      },
    },
    generic: {
      strategy: 'graph',
      version: 1,
      entry: DHT11_SUBFLOW_GRAPH.entry,
      exit: DHT11_SUBFLOW_GRAPH.exit,
      graph: DHT11_SUBFLOW_GRAPH,
      subflow: DHT11_SUBFLOW_GRAPH,
      dependencies: {
        includes: ['DHT.h'],
        libraries: [{ name: 'adafruit/DHT sensor library' }],
        globals:  ['DHT $instanceName($data, $sensorType);'],
        setup:    ['$instanceName.begin();'],
      },
    },
  },

  implementation: {
    strategy: 'graph',
    version: 1,
    entry: DHT11_SUBFLOW_GRAPH.entry,
    exit: DHT11_SUBFLOW_GRAPH.exit,
    graph: DHT11_SUBFLOW_GRAPH,
    subflow: DHT11_SUBFLOW_GRAPH,
  },
};
