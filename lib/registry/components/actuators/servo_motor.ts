import { PackageDefinition } from '../types';
import servoMotorFlowJson from '../../../../flow-packages/servo_motor.flow.json';

const SERVO_MOTOR_SUBFLOW_GRAPH = {
  entry: (servoMotorFlowJson as any).entry || 'servo_write',
  exit: (servoMotorFlowJson as any).exit || 'servo_write',
  nodes: (servoMotorFlowJson as any).nodes || [],
  edges: (servoMotorFlowJson as any).edges || [],
};

export const ServoMotorPackage: PackageDefinition = {
  id: 'servo_motor',
  version: '1.0.0',

  metadata: {
    id: 'servo_motor',
    name: 'Servo Motor',
    description: 'Angular position controlled motor (0°–180°)',
    category: 'actuator',
    icon: '🔧',
    tags: ['servo', 'motor', 'angular', 'position'],
  },

  pins: [
    { id: 'vcc',    label: 'VCC',    signal: 'power',     required: true },
    { id: 'signal', label: 'Signal', signal: 'pwm_input', required: true },
    { id: 'gnd',    label: 'GND',    signal: 'ground',    required: true },
  ],

  outputs: [],

  properties: [
    {
      id: 'signalPin',
      label: 'Signal Pin',
      type: 'pin',
      defaultValue: '',
      description: 'Arduino PWM-capable pin connected to the servo signal wire',
    },
    {
      id: 'angle',
      label: 'Angle (deg)',
      type: 'number',
      defaultValue: 90,
      min: 0,
      max: 180,
      description: 'Target servo shaft angle in degrees (0–180)',
    },
  ],

  dependencies: {
    includes: ['Servo.h'],
    globals:  ['Servo $instanceName;'],
    setup:    ['$instanceName.attach($signal);'],
  },

  implementations: {
    arduino_uno: {
      strategy: 'graph',
      version: 1,
      entry: SERVO_MOTOR_SUBFLOW_GRAPH.entry,
      exit: SERVO_MOTOR_SUBFLOW_GRAPH.exit,
      graph: SERVO_MOTOR_SUBFLOW_GRAPH,
      subflow: SERVO_MOTOR_SUBFLOW_GRAPH,
      dependencies: {
        includes: ['Servo.h'],
        globals:  ['Servo $instanceName;'],
        setup:    ['$instanceName.attach($signal);'],
      },
    },
    esp32_arduino: {
      strategy: 'graph',
      version: 1,
      entry: SERVO_MOTOR_SUBFLOW_GRAPH.entry,
      exit: SERVO_MOTOR_SUBFLOW_GRAPH.exit,
      graph: SERVO_MOTOR_SUBFLOW_GRAPH,
      subflow: SERVO_MOTOR_SUBFLOW_GRAPH,
      dependencies: {
        includes: ['ESP32Servo.h'],
        libraries: [{ name: 'madhephaestus/ESP32Servo' }],
        globals:  ['Servo $instanceName;'],
        setup:    ['$instanceName.attach($signal);'],
      },
    },
    generic: {
      strategy: 'graph',
      version: 1,
      entry: SERVO_MOTOR_SUBFLOW_GRAPH.entry,
      exit: SERVO_MOTOR_SUBFLOW_GRAPH.exit,
      graph: SERVO_MOTOR_SUBFLOW_GRAPH,
      subflow: SERVO_MOTOR_SUBFLOW_GRAPH,
      dependencies: {
        includes: ['Servo.h'],
        globals:  ['Servo $instanceName;'],
        setup:    ['$instanceName.attach($signal);'],
      },
    },
  },

  implementation: {
    strategy: 'graph',
    version: 1,
    entry: SERVO_MOTOR_SUBFLOW_GRAPH.entry,
    exit: SERVO_MOTOR_SUBFLOW_GRAPH.exit,
    graph: SERVO_MOTOR_SUBFLOW_GRAPH,
    subflow: SERVO_MOTOR_SUBFLOW_GRAPH,
  },
};
