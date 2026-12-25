import { PackageDefinition } from '../types';
import oledDisplayFlowJson from '../../../../flow-packages/oled_display.flow.json';

const OLED_DISPLAY_SUBFLOW_GRAPH = {
  entry: (oledDisplayFlowJson as any).entry || 'oled_set_cursor',
  exit: (oledDisplayFlowJson as any).exit || 'oled_display',
  nodes: (oledDisplayFlowJson as any).nodes || [],
  edges: (oledDisplayFlowJson as any).edges || [],
};

export const OLEDDisplayPackage: PackageDefinition = {
  id: 'oled_display',
  version: '1.0.0',

  metadata: {
    id: 'oled_display',
    name: 'OLED Display',
    description: '128×64 monochrome OLED graphic display via I2C (SSD1306)',
    category: 'display',
    icon: '🖥️',
    tags: ['oled', 'display', 'graphics', 'i2c', 'ssd1306'],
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
      defaultValue: '0x3C',
      description: 'I2C address of the OLED controller (commonly 0x3C or 0x3D)',
    },
    {
      id: 'width',
      label: 'Width (px)',
      type: 'number',
      defaultValue: 128,
      min: 64,
      max: 256,
      description: 'Horizontal pixel resolution of the display',
    },
    {
      id: 'height',
      label: 'Height (px)',
      type: 'number',
      defaultValue: 64,
      min: 32,
      max: 128,
      description: 'Vertical pixel resolution of the display',
    },
    {
      id: 'text',
      label: 'Text',
      type: 'string',
      defaultValue: '"Hello"',
      description: 'Text string or variable to render on the OLED display',
    },
    {
      id: 'col',
      label: 'X (px)',
      type: 'number',
      defaultValue: 0,
      min: 0,
      max: 255,
      description: 'Cursor X coordinate in pixels',
    },
    {
      id: 'row',
      label: 'Y (px)',
      type: 'number',
      defaultValue: 0,
      min: 0,
      max: 127,
      description: 'Cursor Y coordinate in pixels',
    },
    {
      id: 'size',
      label: 'Text Size',
      type: 'number',
      defaultValue: 1,
      min: 1,
      max: 4,
      description: 'Font scale multiplier (1–4)',
    },
  ],

  dependencies: {
    includes: ['Wire.h', 'Adafruit_GFX.h', 'Adafruit_SSD1306.h'],
    libraries: [{ name: 'adafruit/Adafruit GFX Library' }, { name: 'adafruit/Adafruit SSD1306' }],
    globals:  ['Adafruit_SSD1306 $instanceName($width, $height, &Wire, -1);'],
    setup:    ['$instanceName.begin(SSD1306_SWITCHCAPVCC, $address);', '$instanceName.clearDisplay();', '$instanceName.setTextColor(SSD1306_WHITE);'],
  },

  implementations: {
    arduino_uno: {
      strategy: 'graph',
      version: 1,
      entry: OLED_DISPLAY_SUBFLOW_GRAPH.entry,
      exit: OLED_DISPLAY_SUBFLOW_GRAPH.exit,
      graph: OLED_DISPLAY_SUBFLOW_GRAPH,
      subflow: OLED_DISPLAY_SUBFLOW_GRAPH,
      dependencies: {
        includes: ['Wire.h', 'Adafruit_GFX.h', 'Adafruit_SSD1306.h'],
        libraries: [{ name: 'adafruit/Adafruit GFX Library' }, { name: 'adafruit/Adafruit SSD1306' }],
        globals:  ['Adafruit_SSD1306 $instanceName($width, $height, &Wire, -1);'],
        setup:    ['$instanceName.begin(SSD1306_SWITCHCAPVCC, $address);', '$instanceName.clearDisplay();', '$instanceName.setTextColor(SSD1306_WHITE);'],
      },
    },
    esp32_arduino: {
      strategy: 'graph',
      version: 1,
      entry: OLED_DISPLAY_SUBFLOW_GRAPH.entry,
      exit: OLED_DISPLAY_SUBFLOW_GRAPH.exit,
      graph: OLED_DISPLAY_SUBFLOW_GRAPH,
      subflow: OLED_DISPLAY_SUBFLOW_GRAPH,
      dependencies: {
        includes: ['Wire.h', 'Adafruit_GFX.h', 'Adafruit_SSD1306.h'],
        libraries: [{ name: 'adafruit/Adafruit GFX Library' }, { name: 'adafruit/Adafruit SSD1306' }],
        globals:  ['Adafruit_SSD1306 $instanceName($width, $height, &Wire, -1);'],
        setup:    ['$instanceName.begin(SSD1306_SWITCHCAPVCC, $address);', '$instanceName.clearDisplay();', '$instanceName.setTextColor(SSD1306_WHITE);'],
      },
    },
    generic: {
      strategy: 'graph',
      version: 1,
      entry: OLED_DISPLAY_SUBFLOW_GRAPH.entry,
      exit: OLED_DISPLAY_SUBFLOW_GRAPH.exit,
      graph: OLED_DISPLAY_SUBFLOW_GRAPH,
      subflow: OLED_DISPLAY_SUBFLOW_GRAPH,
      dependencies: {
        includes: ['Wire.h', 'Adafruit_GFX.h', 'Adafruit_SSD1306.h'],
        libraries: [{ name: 'adafruit/Adafruit GFX Library' }, { name: 'adafruit/Adafruit SSD1306' }],
        globals:  ['Adafruit_SSD1306 $instanceName($width, $height, &Wire, -1);'],
        setup:    ['$instanceName.begin(SSD1306_SWITCHCAPVCC, $address);', '$instanceName.clearDisplay();', '$instanceName.setTextColor(SSD1306_WHITE);'],
      },
    },
  },

  implementation: {
    strategy: 'graph',
    version: 1,
    entry: OLED_DISPLAY_SUBFLOW_GRAPH.entry,
    exit: OLED_DISPLAY_SUBFLOW_GRAPH.exit,
    graph: OLED_DISPLAY_SUBFLOW_GRAPH,
    subflow: OLED_DISPLAY_SUBFLOW_GRAPH,
  },
};
