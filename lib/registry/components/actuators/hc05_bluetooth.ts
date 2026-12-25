import { PackageDefinition } from '../types';
import hc05FlowJson from '../../../../flow-packages/hc05_bluetooth.flow.json';

const HC05_SUBFLOW_GRAPH = {
  entry: (hc05FlowJson as any).entry || 'bt_write',
  exit: (hc05FlowJson as any).exit || 'return_bt',
  nodes: (hc05FlowJson as any).nodes || [],
  edges: (hc05FlowJson as any).edges || [],
};

export const HC05BluetoothPackage: PackageDefinition = {
  id: 'hc05_bluetooth',
  version: '1.0.0',

  metadata: {
    id: 'hc05_bluetooth',
    name: 'HC-05 Bluetooth',
    description: 'Bluetooth serial communication module (SPP profile)',
    category: 'communication',
    icon: '📶',
    tags: ['bluetooth', 'comms', 'serial', 'wireless', 'hc05'],
  },

  pins: [
    { id: 'vcc', label: 'VCC', signal: 'power',  required: true },
    { id: 'gnd', label: 'GND', signal: 'ground', required: true },
    { id: 'tx',  label: 'TX',  signal: 'uart',   required: true },
    { id: 'rx',  label: 'RX',  signal: 'uart',   required: true },
  ],

  outputs: [
    {
      id: 'receivedData',
      label: 'Received Data',
      type: 'string',
      description: 'Incoming serial data received from the HC-05 module',
    },
  ],

  properties: [
    {
      id: 'baudRate',
      label: 'Baud Rate',
      type: 'select',
      defaultValue: 9600,
      options: [
        { label: '9600',   value: 9600   },
        { label: '38400',  value: 38400  },
        { label: '57600',  value: 57600  },
        { label: '115200', value: 115200 },
      ],
      description: "Serial communication speed — must match the module's configured baud rate",
    },
    {
      id: 'message',
      label: 'Transmit Message',
      type: 'string',
      defaultValue: '',
      description: 'Message payload to send over Bluetooth UART',
    },
  ],

  dependencies: {
    includes: ['SoftwareSerial.h'],
    globals:  ['SoftwareSerial $instanceName($rx, $tx);'],
    setup:    ['$instanceName.begin($baudRate);'],
  },

  implementations: {
    arduino_uno: {
      strategy: 'graph',
      version: 1,
      entry: HC05_SUBFLOW_GRAPH.entry,
      exit: HC05_SUBFLOW_GRAPH.exit,
      graph: HC05_SUBFLOW_GRAPH,
      subflow: HC05_SUBFLOW_GRAPH,
      dependencies: {
        includes: ['SoftwareSerial.h'],
        globals:  ['SoftwareSerial $instanceName($rx, $tx);'],
        setup:    ['$instanceName.begin($baudRate);'],
      },
    },
    esp32_arduino: {
      strategy: 'graph',
      version: 1,
      entry: HC05_SUBFLOW_GRAPH.entry,
      exit: HC05_SUBFLOW_GRAPH.exit,
      graph: HC05_SUBFLOW_GRAPH,
      subflow: HC05_SUBFLOW_GRAPH,
      dependencies: {
        includes: [],
        globals:  ['HardwareSerial& $instanceName = Serial2;'],
        setup:    ['$instanceName.begin($baudRate, SERIAL_8N1, $rx, $tx);'],
      },
    },
    generic: {
      strategy: 'graph',
      version: 1,
      entry: HC05_SUBFLOW_GRAPH.entry,
      exit: HC05_SUBFLOW_GRAPH.exit,
      graph: HC05_SUBFLOW_GRAPH,
      subflow: HC05_SUBFLOW_GRAPH,
      dependencies: {
        includes: ['SoftwareSerial.h'],
        globals:  ['SoftwareSerial $instanceName($rx, $tx);'],
        setup:    ['$instanceName.begin($baudRate);'],
      },
    },
  },

  implementation: {
    strategy: 'graph',
    version: 1,
    entry: HC05_SUBFLOW_GRAPH.entry,
    exit: HC05_SUBFLOW_GRAPH.exit,
    graph: HC05_SUBFLOW_GRAPH,
    subflow: HC05_SUBFLOW_GRAPH,
  },
};
