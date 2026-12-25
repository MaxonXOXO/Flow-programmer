import { PackageDefinition } from '../types';
import nrf24FlowJson from '../../../../flow-packages/nrf24l01.flow.json';

const NRF24_SUBFLOW_GRAPH = {
  entry: (nrf24FlowJson as any).entry || 'rf_write',
  exit: (nrf24FlowJson as any).exit || 'return_rf',
  nodes: (nrf24FlowJson as any).nodes || [],
  edges: (nrf24FlowJson as any).edges || [],
};

export const NRF24L01Package: PackageDefinition = {
  id: 'nrf24l01',
  version: '1.0.0',

  metadata: {
    id: 'nrf24l01',
    name: 'NRF24L01',
    description: '2.4 GHz RF transceiver module — peer-to-peer wireless communication',
    category: 'communication',
    icon: '📡',
    tags: ['nrf24', 'comms', 'rf', 'wireless', 'spi', '2.4ghz'],
  },

  pins: [
    { id: 'vcc',  label: 'VCC',  signal: 'power',         required: true },
    { id: 'gnd',  label: 'GND',  signal: 'ground',        required: true },
    { id: 'ce',   label: 'CE',   signal: 'digital_input', required: true },
    { id: 'csn',  label: 'CSN',  signal: 'digital_input', required: true },
    { id: 'sck',  label: 'SCK',  signal: 'spi',           required: true },
    { id: 'mosi', label: 'MOSI', signal: 'spi',           required: true },
    { id: 'miso', label: 'MISO', signal: 'spi',           required: true },
  ],

  outputs: [
    {
      id: 'rxPayload',
      label: 'Received Payload',
      type: 'string',
      description: 'Payload data received from the NRF24L01 radio pipe',
    },
  ],

  properties: [
    {
      id: 'channel',
      label: 'RF Channel',
      type: 'number',
      defaultValue: 76,
      min: 0,
      max: 125,
      description: 'RF channel (0–125). Must be the same on both transmitter and receiver',
    },
    {
      id: 'address',
      label: 'Pipe Address',
      type: 'string',
      defaultValue: '00001',
      description: '5-character pipe address string — must match on both ends',
    },
    {
      id: 'payload',
      label: 'Transmit Payload',
      type: 'string',
      defaultValue: '',
      description: 'Payload data to transmit over RF24',
    },
  ],

  dependencies: {
    includes: ['SPI.h', 'nRF24L01.h', 'RF24.h'],
    libraries: [{ name: 'nrf24/RF24' }],
    globals:  ['RF24 $instanceName($ce, $csn);'],
    setup: [
      '$instanceName.begin();',
      '$instanceName.setChannel($channel);',
      '$instanceName.openWritingPipe((const byte*)"$address");',
      '$instanceName.setPALevel(RF24_PA_LOW);',
    ],
  },

  implementations: {
    arduino_uno: {
      strategy: 'graph',
      version: 1,
      entry: NRF24_SUBFLOW_GRAPH.entry,
      exit: NRF24_SUBFLOW_GRAPH.exit,
      graph: NRF24_SUBFLOW_GRAPH,
      subflow: NRF24_SUBFLOW_GRAPH,
      dependencies: {
        includes: ['SPI.h', 'nRF24L01.h', 'RF24.h'],
        libraries: [{ name: 'nrf24/RF24' }],
        globals:  ['RF24 $instanceName($ce, $csn);'],
        setup: [
          '$instanceName.begin();',
          '$instanceName.setChannel($channel);',
          '$instanceName.openWritingPipe((const byte*)"$address");',
          '$instanceName.setPALevel(RF24_PA_LOW);',
        ],
      },
    },
    esp32_arduino: {
      strategy: 'graph',
      version: 1,
      entry: NRF24_SUBFLOW_GRAPH.entry,
      exit: NRF24_SUBFLOW_GRAPH.exit,
      graph: NRF24_SUBFLOW_GRAPH,
      subflow: NRF24_SUBFLOW_GRAPH,
      dependencies: {
        includes: ['SPI.h', 'nRF24L01.h', 'RF24.h'],
        libraries: [{ name: 'nrf24/RF24' }],
        globals:  ['RF24 $instanceName($ce, $csn);'],
        setup: [
          '$instanceName.begin();',
          '$instanceName.setChannel($channel);',
          '$instanceName.openWritingPipe((const byte*)"$address");',
          '$instanceName.setPALevel(RF24_PA_LOW);',
        ],
      },
    },
    generic: {
      strategy: 'graph',
      version: 1,
      entry: NRF24_SUBFLOW_GRAPH.entry,
      exit: NRF24_SUBFLOW_GRAPH.exit,
      graph: NRF24_SUBFLOW_GRAPH,
      subflow: NRF24_SUBFLOW_GRAPH,
      dependencies: {
        includes: ['SPI.h', 'nRF24L01.h', 'RF24.h'],
        libraries: [{ name: 'nrf24/RF24' }],
        globals:  ['RF24 $instanceName($ce, $csn);'],
        setup: [
          '$instanceName.begin();',
          '$instanceName.setChannel($channel);',
          '$instanceName.openWritingPipe((const byte*)"$address");',
          '$instanceName.setPALevel(RF24_PA_LOW);',
        ],
      },
    },
  },

  implementation: {
    strategy: 'graph',
    version: 1,
    entry: NRF24_SUBFLOW_GRAPH.entry,
    exit: NRF24_SUBFLOW_GRAPH.exit,
    graph: NRF24_SUBFLOW_GRAPH,
    subflow: NRF24_SUBFLOW_GRAPH,
  },
};
