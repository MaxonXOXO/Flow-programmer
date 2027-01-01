import type { CompileRequest, GraphEdgeData, GraphNodeData } from '../../lib/compiler/api/types';

export interface BoardFixtureConfig {
  boardId: string;
  targetId: string;
  pins: {
    gpioIn: string;
    gpioOut: string;
    us1Trig: string;
    us1Echo: string;
    us2Trig: string;
    us2Echo: string;
    dhtData: string;
    servoSignal: string;
  };
}

export const BOARD_CONFIGS: BoardFixtureConfig[] = [
  {
    boardId: 'arduino_uno',
    targetId: 'arduino_uno',
    pins: {
      gpioIn: '2',
      gpioOut: '13',
      us1Trig: 'D2',
      us1Echo: 'D3',
      us2Trig: 'D4',
      us2Echo: 'D5',
      dhtData: 'D2',
      servoSignal: 'D9',
    },
  },
  {
    boardId: 'arduino_mega_2560',
    targetId: 'arduino_mega',
    pins: {
      gpioIn: '2',
      gpioOut: '13',
      us1Trig: 'D2',
      us1Echo: 'D3',
      us2Trig: 'D4',
      us2Echo: 'D5',
      dhtData: 'D2',
      servoSignal: 'D9',
    },
  },
  {
    boardId: 'esp32',
    targetId: 'esp32_arduino',
    pins: {
      gpioIn: '4',
      gpioOut: '2',
      us1Trig: 'GPIO4',
      us1Echo: 'GPIO12',
      us2Trig: 'GPIO13',
      us2Echo: 'GPIO14',
      dhtData: 'GPIO4',
      servoSignal: 'GPIO18',
    },
  },
  {
    boardId: 'nodemcu_v2',
    targetId: 'esp8266_arduino',
    pins: {
      gpioIn: 'D1',
      gpioOut: 'D4',
      us1Trig: 'D1',
      us1Echo: 'D2',
      us2Trig: 'D5',
      us2Echo: 'D6',
      dhtData: 'D2',
      servoSignal: 'D5',
    },
  },
  {
    boardId: 'stm32_bluepill',
    targetId: 'stm32_arduino',
    pins: {
      gpioIn: 'PA0',
      gpioOut: 'PC13',
      us1Trig: 'PA0',
      us1Echo: 'PA1',
      us2Trig: 'PA2',
      us2Echo: 'PA3',
      dhtData: 'PA0',
      servoSignal: 'PA8',
    },
  },
  {
    boardId: 'raspberry_pi_pico',
    targetId: 'pico_sdk',
    pins: {
      gpioIn: 'GP2',
      gpioOut: 'GP25',
      us1Trig: 'GP2',
      us1Echo: 'GP3',
      us2Trig: 'GP4',
      us2Echo: 'GP5',
      dhtData: 'GP2',
      servoSignal: 'GP3',
    },
  },
];

export const UNO_CONFIG = BOARD_CONFIGS[0];

export interface ComponentInstanceSpec {
  id: string;
  packageId: string;
  pins: Record<string, string>;
}

export function makeCaseRequest(
  name: string,
  board: BoardFixtureConfig,
  componentPackages: ComponentInstanceSpec[],
  flowNodes: GraphNodeData[],
  flowEdges: GraphEdgeData[]
): CompileRequest {
  const schemaNodes: GraphNodeData[] = [
    { id: 'board', type: 'boardNode', data: { boardId: board.boardId }, position: { x: 0, y: 0 } },
    ...componentPackages.map((c, idx) => ({
      id: c.id,
      type: 'componentNode',
      data: { packageId: c.packageId, componentInstanceId: c.id, instanceName: c.id },
      position: { x: 240, y: idx * 140 },
    })),
  ];

  const schemaEdges: GraphEdgeData[] = [];
  let eIdx = 1;
  for (const c of componentPackages) {
    for (const [compPin, boardPin] of Object.entries(c.pins)) {
      schemaEdges.push({
        id: `se_${eIdx++}`,
        source: 'board',
        target: c.id,
        sourceHandle: boardPin,
        targetHandle: compPin,
      });
    }
  }

  return {
    project: {
      id: name.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
      name,
      version: 2,
      hardware: { boardId: board.boardId, targetId: board.targetId },
    },
    graph: {
      schema: { nodes: schemaNodes, edges: schemaEdges },
      flow: { nodes: flowNodes, edges: flowEdges },
    },
  };
}

export type FixtureName = 'gpio_if_delay' | 'dual_hcsr04' | 'dht11_read' | 'servo_sweep';

export interface FixtureSpec {
  name: FixtureName;
  requiresComponents: boolean;
  build: (board: BoardFixtureConfig) => CompileRequest;
}

export const FIXTURES: FixtureSpec[] = [
  {
    name: 'gpio_if_delay',
    requiresComponents: false,
    build: (board) =>
      makeCaseRequest(
        'verify_gpio_if',
        board,
        [],
        [
          { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
          {
            id: 'rd_1',
            type: 'baseNode',
            data: { nodeType: 'digital_read', params: { pin: board.pins.gpioIn, target: 'btn' } },
            position: { x: 160, y: 0 },
          },
          {
            id: 'if_1',
            type: 'baseNode',
            data: { nodeType: 'condition', params: { condition: 'btn == HIGH' } },
            position: { x: 320, y: 0 },
          },
          {
            id: 'wr_hi',
            type: 'baseNode',
            data: { nodeType: 'digital_write', params: { pin: board.pins.gpioOut, value: 'HIGH' } },
            position: { x: 480, y: -60 },
          },
          {
            id: 'wr_lo',
            type: 'baseNode',
            data: { nodeType: 'digital_write', params: { pin: board.pins.gpioOut, value: 'LOW' } },
            position: { x: 480, y: 60 },
          },
          {
            id: 'dl_1',
            type: 'baseNode',
            data: { nodeType: 'delay', params: { duration: '250', unit: 'ms' } },
            position: { x: 640, y: -60 },
          },
        ],
        [
          { id: 'e1', source: 'start_1', target: 'rd_1', sourceHandle: 'flow', targetHandle: 'flow' },
          { id: 'e2', source: 'rd_1', target: 'if_1', sourceHandle: 'flow', targetHandle: 'flow' },
          { id: 'e3', source: 'if_1', target: 'wr_hi', sourceHandle: 'true', targetHandle: 'flow' },
          { id: 'e4', source: 'if_1', target: 'wr_lo', sourceHandle: 'false', targetHandle: 'flow' },
          { id: 'e5', source: 'wr_hi', target: 'dl_1', sourceHandle: 'flow', targetHandle: 'flow' },
        ]
      ),
  },
  {
    name: 'dual_hcsr04',
    requiresComponents: true,
    build: (board) =>
      makeCaseRequest(
        'verify_dual_hcsr04',
        board,
        [
          { id: 'us_left', packageId: 'ultrasonic_hcsr04', pins: { trig: board.pins.us1Trig, echo: board.pins.us1Echo } },
          { id: 'us_right', packageId: 'ultrasonic_hcsr04', pins: { trig: board.pins.us2Trig, echo: board.pins.us2Echo } },
        ],
        [
          { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
          {
            id: 'c1',
            type: 'componentNode',
            data: {
              nodeType: 'component',
              packageId: 'ultrasonic_hcsr04',
              componentInstanceId: 'us_left',
              params: { packageId: 'ultrasonic_hcsr04', componentInstanceId: 'us_left', target: 'distL' },
            },
            position: { x: 180, y: 0 },
          },
          {
            id: 'c2',
            type: 'componentNode',
            data: {
              nodeType: 'component',
              packageId: 'ultrasonic_hcsr04',
              componentInstanceId: 'us_right',
              params: { packageId: 'ultrasonic_hcsr04', componentInstanceId: 'us_right', target: 'distR' },
            },
            position: { x: 360, y: 0 },
          },
        ],
        [
          { id: 'e1', source: 'start_1', target: 'c1', sourceHandle: 'flow', targetHandle: 'flow' },
          { id: 'e2', source: 'c1', target: 'c2', sourceHandle: 'flow', targetHandle: 'flow' },
        ]
      ),
  },
  {
    name: 'dht11_read',
    requiresComponents: true,
    build: (board) =>
      makeCaseRequest(
        'verify_dht11',
        board,
        [{ id: 'dht_1', packageId: 'dht11', pins: { data: board.pins.dhtData } }],
        [
          { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
          {
            id: 'c1',
            type: 'componentNode',
            data: {
              nodeType: 'component',
              packageId: 'dht11',
              componentInstanceId: 'dht_1',
              params: { packageId: 'dht11', componentInstanceId: 'dht_1' },
            },
            position: { x: 180, y: 0 },
          },
        ],
        [{ id: 'e1', source: 'start_1', target: 'c1', sourceHandle: 'flow', targetHandle: 'flow' }]
      ),
  },
  {
    name: 'servo_sweep',
    requiresComponents: true,
    build: (board) =>
      makeCaseRequest(
        'verify_servo',
        board,
        [{ id: 'srv_1', packageId: 'servo_motor', pins: { signal: board.pins.servoSignal } }],
        [
          { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
          {
            id: 'c1',
            type: 'componentNode',
            data: {
              nodeType: 'component',
              packageId: 'servo_motor',
              componentInstanceId: 'srv_1',
              params: { packageId: 'servo_motor', componentInstanceId: 'srv_1', angle: 90 },
            },
            position: { x: 180, y: 0 },
          },
        ],
        [{ id: 'e1', source: 'start_1', target: 'c1', sourceHandle: 'flow', targetHandle: 'flow' }]
      ),
  },
];
