import { PackageDefinition } from '../types';
import lcd16x2FlowJson from '../../../../flow-packages/lcd_16x2.flow.json';

const LCD_16X2_SUBFLOW_GRAPH = {
  entry: (lcd16x2FlowJson as any).entry || 'lcd_set_cursor',
  exit: (lcd16x2FlowJson as any).exit || 'lcd_print',
  nodes: (lcd16x2FlowJson as any).nodes || [],
  edges: (lcd16x2FlowJson as any).edges || [],
};

export const LCD16x2Package: PackageDefinition = {
  id: 'lcd_16x2',
  version: '1.0.0',

  metadata: {
    id: 'lcd_16x2',
    name: 'LCD 16x2',
    description: '16-column × 2-row liquid crystal display via I2C backpack',
    category: 'display',
    icon: '📺',
    tags: ['lcd', 'display', 'text', 'i2c', '16x2'],
  },

  pins: [
    { id: 'vcc', label: 'VCC', signal: 'power',  required: true },
    { id: 'sda', label: 'SDA', signal: 'i2c',    required: true },
    { id: 'scl', label: 'SCL', signal: 'i2c',    required: true },
    { id: 'gnd', label: 'GND', signal: 'ground', required: true },
  ],

  outputs: [],

  properties: [
    {
      id: 'address',
      label: 'I2C Address',
      type: 'string',
      defaultValue: '0x27',
      description: 'I2C address of the LCD backpack (commonly 0x27 or 0x3F)',
    },
    {
      id: 'cols',
      label: 'Columns',
      type: 'number',
      defaultValue: 16,
      min: 8,
      max: 40,
      description: 'Number of character columns on the display',
    },
    {
      id: 'rows',
      label: 'Rows',
      type: 'number',
      defaultValue: 2,
      min: 1,
      max: 4,
      description: 'Number of character rows on the display',
    },
    {
      id: 'text',
      label: 'Text',
      type: 'string',
      defaultValue: '"Hello"',
      description: 'Text string or variable to display on the LCD',
    },
    {
      id: 'col',
      label: 'Column',
      type: 'number',
      defaultValue: 0,
      min: 0,
      max: 39,
      description: 'Cursor column position (0-based)',
    },
    {
      id: 'row',
      label: 'Row',
      type: 'number',
      defaultValue: 0,
      min: 0,
      max: 3,
      description: 'Cursor row position (0-based)',
    },
  ],

  dependencies: {
    includes: ['Wire.h', 'LiquidCrystal_I2C.h'],
    libraries: [{ name: 'marcoschwartz/LiquidCrystal_I2C' }],
    globals:  ['LiquidCrystal_I2C $instanceName($address, $cols, $rows);'],
    setup:    ['$instanceName.init();', '$instanceName.backlight();'],
  },

  implementations: {
    arduino_uno: {
      strategy: 'graph',
      version: 1,
      entry: LCD_16X2_SUBFLOW_GRAPH.entry,
      exit: LCD_16X2_SUBFLOW_GRAPH.exit,
      graph: LCD_16X2_SUBFLOW_GRAPH,
      subflow: LCD_16X2_SUBFLOW_GRAPH,
      dependencies: {
        includes: ['Wire.h', 'LiquidCrystal_I2C.h'],
        libraries: [{ name: 'marcoschwartz/LiquidCrystal_I2C' }],
        globals:  ['LiquidCrystal_I2C $instanceName($address, $cols, $rows);'],
        setup:    ['$instanceName.init();', '$instanceName.backlight();'],
      },
    },
    esp32_arduino: {
      strategy: 'graph',
      version: 1,
      entry: LCD_16X2_SUBFLOW_GRAPH.entry,
      exit: LCD_16X2_SUBFLOW_GRAPH.exit,
      graph: LCD_16X2_SUBFLOW_GRAPH,
      subflow: LCD_16X2_SUBFLOW_GRAPH,
      dependencies: {
        includes: ['Wire.h', 'LiquidCrystal_I2C.h'],
        libraries: [{ name: 'marcoschwartz/LiquidCrystal_I2C' }],
        globals:  ['LiquidCrystal_I2C $instanceName($address, $cols, $rows);'],
        setup:    ['$instanceName.init();', '$instanceName.backlight();'],
      },
    },
    generic: {
      strategy: 'graph',
      version: 1,
      entry: LCD_16X2_SUBFLOW_GRAPH.entry,
      exit: LCD_16X2_SUBFLOW_GRAPH.exit,
      graph: LCD_16X2_SUBFLOW_GRAPH,
      subflow: LCD_16X2_SUBFLOW_GRAPH,
      dependencies: {
        includes: ['Wire.h', 'LiquidCrystal_I2C.h'],
        libraries: [{ name: 'marcoschwartz/LiquidCrystal_I2C' }],
        globals:  ['LiquidCrystal_I2C $instanceName($address, $cols, $rows);'],
        setup:    ['$instanceName.init();', '$instanceName.backlight();'],
      },
    },
  },

  implementation: {
    strategy: 'graph',
    version: 1,
    entry: LCD_16X2_SUBFLOW_GRAPH.entry,
    exit: LCD_16X2_SUBFLOW_GRAPH.exit,
    graph: LCD_16X2_SUBFLOW_GRAPH,
    subflow: LCD_16X2_SUBFLOW_GRAPH,
  },
};
