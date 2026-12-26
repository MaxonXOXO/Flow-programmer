import { compile } from '../lib/compiler/api/compile';
import { decompile } from '../lib/compiler/api/decompile';
import { reverseCompileToIR } from '../lib/compiler/reverse';

let passed = 0;
let failed = 0;

function assert(cond: boolean, label: string, detail?: string) {
  if (cond) {
    console.log(`✅ [PASS] ${label}`);
    passed++;
  } else {
    console.error(`❌ [FAIL] ${label}${detail ? ` — ${detail}` : ''}`);
    failed++;
  }
}

console.log('=== MILESTONE 2: CANONICAL REVERSE COMPILER TEST SUITE ===\n');

// ── T1: Arduino Uno GPIO + #define + if + for + delay + Serial.println ──
console.log('--- T1: Arduino Uno GPIO & Control Flow ---');
{
  const unoSource = `
#define BTN_PIN 10
#define LED_PIN 13
#define POT_PIN A0

void setup() {
  Serial.begin(9600);
  pinMode(BTN_PIN, INPUT);
  pinMode(LED_PIN, OUTPUT);
}

void loop() {
  int val = digitalRead(BTN_PIN);
  int pot = analogRead(POT_PIN);
  if (val == HIGH) {
    for (int i = 0; i < 3; i++) {
      digitalWrite(LED_PIN, HIGH);
      delay(100);
    }
    Serial.println(pot);
  } else {
    digitalWrite(LED_PIN, LOW);
  }
}
`;
  const res = reverseCompileToIR(unoSource, { boardId: 'arduino_uno', targetId: 'arduino_uno' });
  const ir = res.ir!;
  assert(res.success === true, 'T1.1: Arduino Uno sketch lifts cleanly');
  assert(
    ir.setup.some((s) => s.kind === 'PinMode' && s.pin === 'D10' && s.mode === 'INPUT') &&
      ir.setup.some((s) => s.kind === 'PinMode' && s.pin === 'D13' && s.mode === 'OUTPUT'),
    'T1.2: #define macros expand and lift to canonical board pins D10/D13'
  );
  assert(
    ir.loop.some(
      (s) => s.kind === 'VarDecl' && s.name === 'val' && s.init.kind === 'DigitalRead' && s.init.pin === 'D10'
    ) &&
      ir.loop.some(
        (s) => s.kind === 'VarDecl' && s.name === 'pot' && s.init.kind === 'AnalogRead' && s.init.pin === 'A0'
      ),
    'T1.3: digitalRead/analogRead lift to canonical IR expressions on D10/A0'
  );
  const ifStmt = ir.loop.find((s) => s.kind === 'If');
  assert(
    Boolean(ifStmt && ifStmt.kind === 'If' && ifStmt.thenBody.some((s) => s.kind === 'For') && ifStmt.thenBody.some((s) => s.kind === 'SerialPrint' && s.newline === true)),
    'T1.4: if/for/Serial.println structure lifted accurately'
  );
}

// ── T2: ESP32 LEDC PWM lifting ──
console.log('\n--- T2: ESP32 LEDC PWM Lifting ---');
{
  const espSource = `
#include <Arduino.h>

void setup() {
  Serial.begin(115200);
  ledcSetup(0, 5000, 8);
  ledcAttachPin(18, 0);
}

void loop() {
  ledcWrite(0, 128);
  delay(200);
}
`;
  const res = reverseCompileToIR(espSource, { boardId: 'esp32', targetId: 'esp32_arduino' });
  const ir = res.ir!;
  assert(res.success === true, 'T2.1: ESP32 LEDC sketch lifts cleanly');
  assert(
    ir.loop.some(
      (s) =>
        s.kind === 'AnalogWrite' &&
        s.pin === 'GPIO18' &&
        s.value.kind === 'Literal' &&
        s.value.value === 128
    ),
    'T2.2: ledcSetup/ledcAttachPin/ledcWrite lifts to canonical AnalogWrite(GPIO18, 128)'
  );
}

// ── T3: Pico SDK int main() lifting ──
console.log('\n--- T3: Raspberry Pi Pico SDK Lifting ---');
{
  const picoSource = `
#include "pico/stdlib.h"

int main() {
  stdio_init_all();
  gpio_init(25);
  gpio_set_dir(25, GPIO_OUT);
  while (true) {
    gpio_put(25, 1);
    sleep_ms(500);
    gpio_put(25, 0);
    sleep_ms(500);
  }
  return 0;
}
`;
  const res = reverseCompileToIR(picoSource, { boardId: 'raspberry_pi_pico', targetId: 'pico_sdk' });
  const ir = res.ir!;
  assert(res.success === true, 'T3.1: Pico SDK int main() lifts cleanly');
  assert(
    ir.setup.some((s) => s.kind === 'PinMode' && s.pin === 'GP25' && s.mode === 'OUTPUT'),
    'T3.2: gpio_init/gpio_set_dir lift to canonical PinMode(GP25, OUTPUT)'
  );
  assert(
    ir.loop.some((s) => s.kind === 'DigitalWrite' && s.pin === 'GP25') &&
      ir.loop.some((s) => s.kind === 'Delay' && s.unit === 'ms'),
    'T3.3: gpio_put/sleep_ms lift to canonical DigitalWrite/Delay'
  );
}

// ── T4: All 6 Library-Managed Component Lifting ──
console.log('\n--- T4: Component Reconstruction & PeripheralOp Lifting ---');
{
  const compSource = `
#include <DHT.h>
#include <Servo.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <Adafruit_SSD1306.h>
#include <RF24.h>
#include <SoftwareSerial.h>

DHT dht1(2, DHT11);
Servo srv1;
LiquidCrystal_I2C lcd1(0x27, 16, 2);
Adafruit_SSD1306 oled1(128, 64, &Wire, -1);
RF24 radio1(7, 8);
SoftwareSerial bt1(4, 5);

void setup() {
  Serial.begin(9600);
  dht1.begin();
  srv1.attach(9);
  lcd1.init();
  lcd1.backlight();
  oled1.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  radio1.begin();
  bt1.begin(9600);
}

void loop() {
  float temp = dht1.readTemperature();
  srv1.write(90);
  lcd1.setCursor(0, 0);
  lcd1.print("Hi");
  oled1.println("OLED");
  radio1.write("msg", 3);
  bt1.println("BT");
}
`;
  const res = reverseCompileToIR(compSource, { boardId: 'arduino_uno', targetId: 'arduino_uno' });
  const ir = res.ir!;
  const pkgIds = ir.components.map((c) => c.packageId);
  assert(res.success === true, 'T4.1: Multi-component sketch lifts cleanly');
  for (const expectedPkg of ['dht11', 'servo_motor', 'lcd_16x2', 'oled_display', 'nrf24l01', 'hc05_bluetooth']) {
    assert(pkgIds.includes(expectedPkg), `T4.2: reconstructed component "${expectedPkg}"`);
  }
  assert(
    ir.pinBindings.some((b) => b.instanceName === 'dht1' && b.componentPin === 'data' && b.boardPin === 'D2') &&
      ir.pinBindings.some((b) => b.instanceName === 'srv1' && b.componentPin === 'signal' && b.boardPin === 'D9') &&
      ir.pinBindings.some((b) => b.instanceName === 'lcd1' && b.componentPin === 'sda' && b.boardPin === 'A4') &&
      ir.pinBindings.some((b) => b.instanceName === 'radio1' && b.componentPin === 'ce' && b.boardPin === 'D7') &&
      ir.pinBindings.some((b) => b.instanceName === 'bt1' && b.componentPin === 'rx' && b.boardPin === 'D4'),
    'T4.3: pinBindings reconstructed accurately from constructors, setup, and board buses'
  );
  assert(
    ir.loop.some((s) => s.kind === 'PeripheralOp' && s.instanceName === 'dht1' && s.op === 'readTemperature' && s.assignTo === 'temp') &&
      ir.loop.some((s) => s.kind === 'PeripheralOp' && s.instanceName === 'srv1' && s.op === 'write') &&
      ir.loop.some((s) => s.kind === 'PeripheralOp' && s.instanceName === 'lcd1' && s.op === 'setCursor') &&
      ir.loop.some((s) => s.kind === 'PeripheralOp' && s.instanceName === 'lcd1' && s.op === 'print'),
    'T4.4: component method calls lifted to canonical PeripheralOp statements'
  );
}

// ── T5: Forward → Reverse Round-Trip ──
console.log('\n--- T5: Forward → Reverse Round-Trip ---');
{
  const fwd = compile({
    project: { id: 'rt_test', name: 'RT Test', version: 2, hardware: { boardId: 'arduino_uno', targetId: 'arduino_uno' } },
    graph: {
      schema: {
        nodes: [
          { id: 'board', type: 'boardNode', data: { boardId: 'arduino_uno' }, position: { x: 0, y: 0 } },
          { id: 'srv_rt', type: 'componentNode', data: { packageId: 'servo_motor', componentInstanceId: 'srv_rt', instanceName: 'srv_rt' }, position: { x: 200, y: 0 } },
        ],
        edges: [
          { id: 'e1', source: 'board', target: 'srv_rt', sourceHandle: 'D9', targetHandle: 'signal' },
        ],
      },
      flow: {
        nodes: [
          { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
          { id: 'c1', type: 'componentNode', data: { nodeType: 'component', packageId: 'servo_motor', componentInstanceId: 'srv_rt', params: { packageId: 'servo_motor', componentInstanceId: 'srv_rt', angle: 90 } }, position: { x: 180, y: 0 } },
          { id: 'dl_1', type: 'baseNode', data: { nodeType: 'delay', params: { duration: '500', unit: 'ms' } }, position: { x: 360, y: 0 } },
        ],
        edges: [
          { id: 'fe1', source: 'start_1', target: 'c1', sourceHandle: 'flow', targetHandle: 'flow' },
          { id: 'fe2', source: 'c1', target: 'dl_1', sourceHandle: 'flow', targetHandle: 'flow' },
        ],
      },
    },
  });
  const rev = reverseCompileToIR(fwd.generatedCode!.main, {
    boardId: 'arduino_uno',
    targetId: 'arduino_uno',
  });
  assert(
    fwd.success === true &&
      rev.success === true &&
      rev.ir!.components.some((c) => c.packageId === 'servo_motor' && c.instanceName === 'srv_rt') &&
      rev.ir!.pinBindings.some((b) => b.instanceName === 'srv_rt' && b.boardPin === 'D9') &&
      rev.ir!.loop.some((s) => s.kind === 'PeripheralOp' && s.instanceName === 'srv_rt' && s.op === 'write') &&
      rev.ir!.loop.some((s) => s.kind === 'Delay' && s.unit === 'ms'),
    'T5.1: compile() → reverseCompileToIR() round-trips servo_motor, pin D9, PeripheralOp, and Delay'
  );
}

// ── T6: Unrecognized Call Warning & Strict Hardware Validation ──
console.log('\n--- T6: Unknown Call Preservation & Strict Hardware Contract ---');
{
  const unknownRes = reverseCompileToIR(
    `void setup() {} void loop() { customHelper(42); mystery.doThing(); }`,
    { boardId: 'arduino_uno', targetId: 'arduino_uno' }
  );
  assert(
    unknownRes.success === true &&
      unknownRes.diagnostics.filter((d) => d.code === 'REVERSE_UNRECOGNIZED_CALL').length >= 2 &&
      unknownRes.ir!.loop.some((s) => s.kind === 'Expr' && s.expression.kind === 'Call' && s.expression.callee === 'customHelper'),
    'T6.1: unrecognized calls emit REVERSE_UNRECOGNIZED_CALL warnings and remain preserved as Call nodes'
  );

  const missingHwRes = reverseCompileToIR(`void setup() {} void loop() {}`, {
    boardId: '',
    targetId: '',
  });
  assert(
    missingHwRes.success === false &&
      missingHwRes.diagnostics.some((d) => d.code === 'HARDWARE_BOARD_MISSING'),
    'T6.2: missing hardware contract fails strictly with zero silent Uno fallback'
  );
}

// ── T7 & T8: Public decompile() → Schema+Flow Graphs → Full Round-Trip compile() ──
console.log('\n--- T7 & T8: Full decompile() → compile() Round-Trip ---');
{
  const sample1 = `
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <Servo.h>

#define SENSOR_PIN 11
#define RELAY_PIN 10

LiquidCrystal_I2C lcd1(0x27, 16, 2);
Servo gate_servo;

void setup() {
  Serial.begin(9600);
  pinMode(SENSOR_PIN, INPUT);
  pinMode(RELAY_PIN, OUTPUT);
  lcd1.init();
  lcd1.backlight();
  gate_servo.attach(9);
}

void loop() {
  int fire = digitalRead(SENSOR_PIN);
  if (fire > 0) {
    lcd1.setCursor(0, 0);
    lcd1.print("Flame detected!");
    digitalWrite(RELAY_PIN, HIGH);
    gate_servo.write(90);
    delay(500);
  } else {
    lcd1.setCursor(0, 0);
    lcd1.print("Safe");
    digitalWrite(RELAY_PIN, LOW);
    gate_servo.write(0);
  }
}
`;
  const dec = decompile({
    source: sample1,
    hardware: { boardId: 'arduino_uno', targetId: 'arduino_uno' },
  });
  assert(
    dec.success === true &&
      Boolean(dec.graph) &&
      dec.graph!.schema.nodes.some((n) => n.id === 'board') &&
      dec.graph!.schema.nodes.some((n) => n.id === 'lcd1' && n.data.packageId === 'lcd_16x2') &&
      dec.graph!.schema.nodes.some((n) => n.id === 'gate_servo' && n.data.packageId === 'servo_motor') &&
      dec.graph!.flow.nodes.some((n) => n.data.nodeType === 'start') &&
      dec.graph!.flow.nodes.some((n) => n.data.nodeType === 'condition') &&
      dec.graph!.flow.nodes.some((n) => n.data.nodeType === 'component' && n.data.packageId === 'lcd_16x2') &&
      dec.graph!.flow.nodes.some((n) => n.data.nodeType === 'component' && n.data.packageId === 'servo_motor') &&
      !dec.graph!.flow.nodes.some((n) => n.data.nodeType === 'peripheral_op') &&
      !dec.graph!.flow.nodes.some((n) => n.data.nodeType === 'flow_converge') &&
      dec.graph!.flow.nodes.some((n) => n.data.nodeType === 'end'),
    'T7.1: decompile() uses native component nodes (lcd_16x2, servo_motor), zero peripheral_op, and zero unnecessary flow_converge'
  );

  const recompiled = compile({
    project: {
      id: 'roundtrip_sample1',
      name: 'Roundtrip Sample 1',
      version: 2,
      hardware: { boardId: 'arduino_uno', targetId: 'arduino_uno' },
    },
    graph: {
      schema: dec.graph!.schema,
      flow: dec.graph!.flow,
      subFlows: dec.graph!.subFlows,
    },
  });
  const cpp = recompiled.generatedCode?.main || '';
  assert(
    recompiled.success === true &&
      cpp.includes('LiquidCrystal_I2C') &&
      cpp.includes('Servo') &&
      cpp.includes('digitalRead(11)') &&
      cpp.includes('digitalWrite(10, HIGH)') &&
      cpp.includes('gate_servo.write(90)'),
    'T8.1: decompile() → compile() round-trips LiquidCrystal_I2C, Servo, digitalRead(11), digitalWrite(10, HIGH), gate_servo.write(90)',
    recompiled.diagnostics.map((d) => `${d.code}: ${d.message}`).join('; ')
  );
}

// ── T9: Function Definition + SubFlow + Function Call Round-Trip ──
console.log('\n--- T9: Native Function Definition & SubFlow Round-Trip ---');
{
  const fnSource = `
int computeDouble(int x) {
  return x * 2;
}

void setup() {
  Serial.begin(9600);
}

void loop() {
  int res = computeDouble(5);
  Serial.println(res);
}
`;
  const dec = decompile({
    source: fnSource,
    hardware: { boardId: 'arduino_uno', targetId: 'arduino_uno' },
  });
  const fnNode = dec.graph?.flow.nodes.find((n) => n.id === 'rev_fn_computeDouble');
  const callNode = dec.graph?.flow.nodes.find((n) => n.data.nodeType === 'function_call');
  const sf = dec.graph?.subFlows['rev_fn_computeDouble'];
  assert(
    dec.success === true &&
      Boolean(fnNode && fnNode.data.nodeType === 'function') &&
      Boolean(callNode && callNode.data.params?.assignTo === 'res') &&
      Boolean(sf && sf.nodes.some((n) => n.data.nodeType === 'return')),
    'T9.1: decompile() emits native function definition node, subFlow keyed by fnNodeId, and function_call with assignTo'
  );

  const recompiled = compile({
    project: {
      id: 'roundtrip_fn',
      name: 'Roundtrip Fn',
      version: 2,
      hardware: { boardId: 'arduino_uno', targetId: 'arduino_uno' },
    },
    graph: {
      schema: dec.graph!.schema,
      flow: dec.graph!.flow,
      subFlows: dec.graph!.subFlows,
    },
  });
  const fnCpp = recompiled.generatedCode?.main || '';
  const allCode = [fnCpp, ...Object.values(recompiled.generatedCode?.files || {})].join('\n');
  assert(
    recompiled.success === true &&
      allCode.includes('int computeDouble(int x)') &&
      fnCpp.includes('computeDouble(5)'),
    'T9.2: function + subFlow round-trips cleanly through compile()',
    recompiled.diagnostics.map((d) => `${d.code}: ${d.message}`).join('; ')
  );
}

// ── T10: DHT11 + LCD 16x2 + Servo + Helper Function Full Round-Trip ──
console.log('\n--- T10: Multi-Component + Helper Function Round-Trip ---');
{
  const fullSource = `
#include <Wire.h>
#include <DHT.h>
#include <LiquidCrystal_I2C.h>
#include <Servo.h>

#define RELAY_PIN 10

DHT dht1(2, DHT11);
LiquidCrystal_I2C lcd1(0x27, 16, 2);
Servo gate_servo;

int calcAngle(int tempVal) {
  return tempVal * 3;
}

void setup() {
  Serial.begin(9600);
  pinMode(RELAY_PIN, OUTPUT);
  dht1.begin();
  lcd1.init();
  lcd1.backlight();
  gate_servo.attach(9);
}

void loop() {
  float temp = dht1.readTemperature();
  float hum = dht1.readHumidity();
  int angle = calcAngle(temp);
  if (temp > 30) {
    lcd1.setCursor(0, 0);
    lcd1.print("High Temp!");
    digitalWrite(RELAY_PIN, HIGH);
    gate_servo.write(angle);
    delay(500);
  } else {
    lcd1.setCursor(0, 0);
    lcd1.print("Normal");
    digitalWrite(RELAY_PIN, LOW);
    gate_servo.write(0);
  }
}
`;
  const dec = decompile({
    source: fullSource,
    hardware: { boardId: 'arduino_uno', targetId: 'arduino_uno' },
  });
  const recompiled = compile({
    project: {
      id: 'roundtrip_t10',
      name: 'Roundtrip T10',
      version: 2,
      hardware: { boardId: 'arduino_uno', targetId: 'arduino_uno' },
    },
    graph: {
      schema: dec.graph!.schema,
      flow: dec.graph!.flow,
      subFlows: dec.graph!.subFlows,
    },
  });
  const mainCpp = recompiled.generatedCode?.main || '';
  const allCode = [mainCpp, ...Object.values(recompiled.generatedCode?.files || {})].join('\n');
  assert(
    recompiled.success === true &&
      allCode.includes('int calcAngle(int tempVal)') &&
      mainCpp.includes('dht1.readTemperature') &&
      mainCpp.includes('temp') &&
      mainCpp.includes('gate_servo.write(angle)') &&
      mainCpp.includes('lcd1.print("High Temp!")'),
    'T10.1: DHT11 + LCD + Servo + calcAngle() round-trips with zero errors',
    recompiled.diagnostics.map((d) => `${d.code}: ${d.message}`).join('; ')
  );
}

console.log('\n==================================================');
console.log(`SUMMARY: ${passed} passed, ${failed} failed`);
console.log('==================================================\n');

if (failed > 0) process.exit(1);
