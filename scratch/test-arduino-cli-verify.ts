import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compile } from '../lib/compiler/api/compile';
import type { CompileRequest } from '../lib/compiler/api/types';

function runCmd(cmd: string, args: string[], timeoutMs = 60_000) {
  return spawnSync(cmd, args, {
    encoding: 'utf8',
    timeout: timeoutMs,
    windowsHide: true,
  });
}

function makeCaseRequest(
  name: string,
  componentPackages: Array<{ id: string; packageId: string; pins: Record<string, string> }>,
  flowNodes: any[],
  flowEdges: any[]
): CompileRequest {
  const schemaNodes: any[] = [
    { id: 'board', type: 'boardNode', data: { boardId: 'arduino_uno' }, position: { x: 0, y: 0 } },
    ...componentPackages.map((c, idx) => ({
      id: c.id,
      type: 'componentNode',
      data: { packageId: c.packageId, componentInstanceId: c.id, instanceName: c.id },
      position: { x: 240, y: idx * 140 },
    })),
  ];
  const schemaEdges: any[] = [];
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
      hardware: { boardId: 'arduino_uno', targetId: 'arduino_uno' },
    },
    graph: {
      schema: { nodes: schemaNodes, edges: schemaEdges },
      flow: { nodes: flowNodes, edges: flowEdges },
    },
  };
}

function main() {
  console.log('=== FLOW-IDE ARDUINO-CLI REAL COMPILER VERIFICATION ===\n');

  const versionCheck = runCmd('arduino-cli', ['version'], 10_000);
  if (versionCheck.error || versionCheck.status !== 0) {
    console.log('[SKIPPED] arduino-cli is not installed or not on PATH.');
    console.log('\nTo enable real C++ compilation verification:');
    console.log('  1. Install arduino-cli: https://arduino.github.io/arduino-cli/latest/installation/');
    console.log('     (Windows winget: winget install ArduinoSA.CLI)');
    console.log('  2. Install AVR core:   arduino-cli core update-index && arduino-cli core install arduino:avr');
    console.log('  3. Install libraries:  arduino-cli lib install "DHT sensor library" "Servo" "LiquidCrystal I2C" "Adafruit SSD1306" "Adafruit GFX Library" "RF24"');
    console.log('  4. Re-run:             npm run test:arduino-cli\n');
    process.exit(0);
  }

  console.log(`Toolchain: ${(versionCheck.stdout || '').trim()}`);

  const coreList = runCmd('arduino-cli', ['core', 'list'], 15_000);
  const hasAvr = (coreList.stdout || '').includes('arduino:avr');
  if (!hasAvr) {
    console.log('[SKIPPED] arduino:avr core is not installed.');
    console.log('Run: arduino-cli core update-index && arduino-cli core install arduino:avr');
    process.exit(0);
  }

  const cases: Array<{
    name: string;
    fqbn: string;
    request: CompileRequest;
    requiredLibs?: string[];
  }> = [
    {
      name: 'Pure GPIO + If + Delay',
      fqbn: 'arduino:avr:uno',
      request: makeCaseRequest(
        'verify_gpio_if',
        [],
        [
          { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
          { id: 'rd_1', type: 'baseNode', data: { nodeType: 'digital_read', params: { pin: '2', target: 'btn' } }, position: { x: 160, y: 0 } },
          { id: 'if_1', type: 'baseNode', data: { nodeType: 'condition', params: { condition: 'btn == HIGH' } }, position: { x: 320, y: 0 } },
          { id: 'wr_hi', type: 'baseNode', data: { nodeType: 'digital_write', params: { pin: '13', value: 'HIGH' } }, position: { x: 480, y: -60 } },
          { id: 'wr_lo', type: 'baseNode', data: { nodeType: 'digital_write', params: { pin: '13', value: 'LOW' } }, position: { x: 480, y: 60 } },
          { id: 'dl_1', type: 'baseNode', data: { nodeType: 'delay', params: { duration: '250', unit: 'ms' } }, position: { x: 640, y: -60 } },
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
      name: 'Multi-Instance Ultrasonic HC-SR04 x2',
      fqbn: 'arduino:avr:uno',
      request: makeCaseRequest(
        'verify_dual_hcsr04',
        [
          { id: 'us_left', packageId: 'ultrasonic_hcsr04', pins: { trig: 'D2', echo: 'D3' } },
          { id: 'us_right', packageId: 'ultrasonic_hcsr04', pins: { trig: 'D4', echo: 'D5' } },
        ],
        [
          { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
          { id: 'c1', type: 'componentNode', data: { nodeType: 'component', packageId: 'ultrasonic_hcsr04', componentInstanceId: 'us_left', params: { packageId: 'ultrasonic_hcsr04', componentInstanceId: 'us_left', target: 'distL' } }, position: { x: 180, y: 0 } },
          { id: 'c2', type: 'componentNode', data: { nodeType: 'component', packageId: 'ultrasonic_hcsr04', componentInstanceId: 'us_right', params: { packageId: 'ultrasonic_hcsr04', componentInstanceId: 'us_right', target: 'distR' } }, position: { x: 360, y: 0 } },
        ],
        [
          { id: 'e1', source: 'start_1', target: 'c1', sourceHandle: 'flow', targetHandle: 'flow' },
          { id: 'e2', source: 'c1', target: 'c2', sourceHandle: 'flow', targetHandle: 'flow' },
        ]
      ),
    },
    {
      name: 'DHT11 Sensor',
      fqbn: 'arduino:avr:uno',
      requiredLibs: ['DHT sensor library'],
      request: makeCaseRequest(
        'verify_dht11',
        [{ id: 'dht_1', packageId: 'dht11', pins: { data: 'D2' } }],
        [
          { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
          { id: 'c1', type: 'componentNode', data: { nodeType: 'component', packageId: 'dht11', componentInstanceId: 'dht_1', params: { packageId: 'dht11', componentInstanceId: 'dht_1' } }, position: { x: 180, y: 0 } },
        ],
        [{ id: 'e1', source: 'start_1', target: 'c1', sourceHandle: 'flow', targetHandle: 'flow' }]
      ),
    },
    {
      name: 'Servo Motor',
      fqbn: 'arduino:avr:uno',
      requiredLibs: ['Servo'],
      request: makeCaseRequest(
        'verify_servo',
        [{ id: 'srv_1', packageId: 'servo_motor', pins: { signal: 'D9' } }],
        [
          { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
          { id: 'c1', type: 'componentNode', data: { nodeType: 'component', packageId: 'servo_motor', componentInstanceId: 'srv_1', params: { packageId: 'servo_motor', componentInstanceId: 'srv_1', angle: 90 } }, position: { x: 180, y: 0 } },
        ],
        [{ id: 'e1', source: 'start_1', target: 'c1', sourceHandle: 'flow', targetHandle: 'flow' }]
      ),
    },
    {
      name: 'LCD 16x2 I2C',
      fqbn: 'arduino:avr:uno',
      requiredLibs: ['LiquidCrystal I2C'],
      request: makeCaseRequest(
        'verify_lcd',
        [{ id: 'lcd_1', packageId: 'lcd_16x2', pins: { sda: 'A4', scl: 'A5' } }],
        [
          { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
          { id: 'c1', type: 'componentNode', data: { nodeType: 'component', packageId: 'lcd_16x2', componentInstanceId: 'lcd_1', params: { packageId: 'lcd_16x2', componentInstanceId: 'lcd_1', text: '"Hello"', col: 0, row: 0 } }, position: { x: 180, y: 0 } },
        ],
        [{ id: 'e1', source: 'start_1', target: 'c1', sourceHandle: 'flow', targetHandle: 'flow' }]
      ),
    },
    {
      name: 'OLED SSD1306 I2C',
      fqbn: 'arduino:avr:uno',
      requiredLibs: ['Adafruit SSD1306', 'Adafruit GFX Library'],
      request: makeCaseRequest(
        'verify_oled',
        [{ id: 'oled_1', packageId: 'oled_display', pins: { sda: 'A4', scl: 'A5' } }],
        [
          { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
          { id: 'c1', type: 'componentNode', data: { nodeType: 'component', packageId: 'oled_display', componentInstanceId: 'oled_1', params: { packageId: 'oled_display', componentInstanceId: 'oled_1', text: '"Flow"', col: 0, row: 0 } }, position: { x: 180, y: 0 } },
        ],
        [{ id: 'e1', source: 'start_1', target: 'c1', sourceHandle: 'flow', targetHandle: 'flow' }]
      ),
    },
    {
      name: 'NRF24L01 Radio',
      fqbn: 'arduino:avr:uno',
      requiredLibs: ['RF24'],
      request: makeCaseRequest(
        'verify_nrf24',
        [{ id: 'rf_1', packageId: 'nrf24l01', pins: { ce: 'D7', csn: 'D8', sck: 'D13', mosi: 'D11', miso: 'D12' } }],
        [
          { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
          { id: 'c1', type: 'componentNode', data: { nodeType: 'component', packageId: 'nrf24l01', componentInstanceId: 'rf_1', params: { packageId: 'nrf24l01', componentInstanceId: 'rf_1' } }, position: { x: 180, y: 0 } },
        ],
        [{ id: 'e1', source: 'start_1', target: 'c1', sourceHandle: 'flow', targetHandle: 'flow' }]
      ),
    },
    {
      name: 'HC-05 Bluetooth',
      fqbn: 'arduino:avr:uno',
      request: makeCaseRequest(
        'verify_hc05',
        [{ id: 'bt_1', packageId: 'hc05_bluetooth', pins: { rx: 'D2', tx: 'D3' } }],
        [
          { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
          { id: 'c1', type: 'componentNode', data: { nodeType: 'component', packageId: 'hc05_bluetooth', componentInstanceId: 'bt_1', params: { packageId: 'hc05_bluetooth', componentInstanceId: 'bt_1' } }, position: { x: 180, y: 0 } },
        ],
        [{ id: 'e1', source: 'start_1', target: 'c1', sourceHandle: 'flow', targetHandle: 'flow' }]
      ),
    },
  ];

  const libListRes = runCmd('arduino-cli', ['lib', 'list'], 15_000);
  const installedLibs = (libListRes.stdout || '').toLowerCase();

  let passed = 0;
  let failed = 0;
  let skipped = 0;

  for (const tc of cases) {
    const missingLibs = (tc.requiredLibs || []).filter(
      (lib) => !installedLibs.includes(lib.toLowerCase())
    );
    if (missingLibs.length > 0) {
      console.log(`⏭️  [SKIP] ${tc.name} — missing libs: ${missingLibs.join(', ')}`);
      skipped++;
      continue;
    }

    const res = compile(tc.request);
    if (!res.success || !res.generatedCode?.main) {
      console.log(`❌ [FAIL] ${tc.name} — Flow-IDE compile() failed: ${res.diagnostics.map((d) => `${d.code}: ${d.message}`).join('; ')}`);
      failed++;
      continue;
    }

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-ide-verify-'));
    const sketchDir = path.join(tmpRoot, 'sketch');
    try {
      fs.mkdirSync(sketchDir, { recursive: true });
      fs.writeFileSync(path.join(sketchDir, 'sketch.ino'), res.generatedCode.main, 'utf8');
      for (const [rel, content] of Object.entries(res.generatedCode.files || {})) {
        const dest = path.join(sketchDir, path.basename(rel));
        fs.writeFileSync(dest, content, 'utf8');
      }

      const cliRes = runCmd('arduino-cli', ['compile', '--fqbn', tc.fqbn, sketchDir], 60_000);
      if (cliRes.status === 0) {
        console.log(`✅ [PASS] ${tc.name} (${tc.fqbn})`);
        passed++;
      } else {
        console.log(`❌ [FAIL] ${tc.name} (${tc.fqbn}):\n${(cliRes.stderr || cliRes.stdout || '').trim()}`);
        failed++;
      }
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  }

  console.log('\n==================================================');
  console.log(`SUMMARY: ${passed} passed, ${failed} failed, ${skipped} skipped`);
  console.log('==================================================\n');
  if (failed > 0) process.exit(1);
}

main();
