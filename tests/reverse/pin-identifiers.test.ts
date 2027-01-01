import { describe, expect, test } from 'vitest';
import { compile } from '../../lib/compiler/api/compile';
import { decompile } from '../../lib/compiler/api/decompile';
import { reverseCompileToIR } from '../../lib/compiler/reverse';

const UNO = { boardId: 'arduino_uno', targetId: 'arduino_uno' };
const ESP32 = { boardId: 'esp32', targetId: 'esp32_arduino' };
const NODEMCU = { boardId: 'nodemcu_v2', targetId: 'esp8266_arduino' };
const STM32 = { boardId: 'stm32_bluepill', targetId: 'stm32_arduino' };
const PICO = { boardId: 'raspberry_pi_pico', targetId: 'pico_sdk' };

describe('reverse compiler pin identifier resolution', () => {
  test('1. resolves #define with comments, outer parens, chaining, and ignores function-like macros', () => {
    const src = `
#define RAW_BTN 2 // button pin comment
#define BTN_PIN RAW_BTN /* chained alias */
#define LED_PIN (13)
#define SENSOR_PIN ((A0))
#define TO_MS(s) ((s) * 1000)

void setup() {
  pinMode(LED_PIN, OUTPUT);
  pinMode(BTN_PIN, INPUT_PULLUP);
}

void loop() {
  int v = analogRead(SENSOR_PIN);
  if (digitalRead(BTN_PIN) == LOW) {
    digitalWrite(LED_PIN, HIGH);
  }
}
`;
    const res = reverseCompileToIR(src, UNO);
    expect(res.success).toBe(true);
    const ir = res.ir!;
    expect(res.parsed?.defines.some((d) => d.name === 'TO_MS')).toBe(false);
    expect(ir.setup).toContainEqual({ kind: 'PinMode', pin: 'D13', mode: 'OUTPUT' });
    expect(ir.setup).toContainEqual({ kind: 'PinMode', pin: 'D2', mode: 'INPUT_PULLUP' });
    expect(ir.loop[0]).toEqual({
      kind: 'VarDecl',
      name: 'v',
      dataType: 'int',
      init: { kind: 'AnalogRead', pin: 'A0' },
    });
    const ifStmt = ir.loop[1];
    expect(ifStmt.kind).toBe('If');
    if (ifStmt.kind === 'If') {
      expect(ifStmt.condition).toEqual({
        kind: 'Binary',
        op: '==',
        left: { kind: 'DigitalRead', pin: 'D2' },
        right: { kind: 'Var', name: 'LOW' },
      });
      expect(ifStmt.thenBody[0]).toEqual({
        kind: 'DigitalWrite',
        pin: 'D13',
        value: { kind: 'Var', name: 'HIGH' },
      });
    }
  });

  test('2. resolves const int, const uint8_t, static const byte, and constexpr int globals (numeric & analog)', () => {
    const src = `
const int LED_PIN = 13;
const uint8_t BTN_PIN = 2;
static const byte BUZZ_PIN = 9;
constexpr int POT_PIN = A0;

void setup() {
  pinMode(LED_PIN, OUTPUT);
  pinMode(BTN_PIN, INPUT);
  pinMode(BUZZ_PIN, OUTPUT);
}

void loop() {
  int pot = analogRead(POT_PIN);
  if (digitalRead(BTN_PIN) == HIGH) {
    digitalWrite(LED_PIN, HIGH);
    analogWrite(BUZZ_PIN, pot);
  }
}
`;
    const res = reverseCompileToIR(src, UNO);
    expect(res.success).toBe(true);
    const ir = res.ir!;
    expect(ir.setup).toContainEqual({ kind: 'PinMode', pin: 'D13', mode: 'OUTPUT' });
    expect(ir.setup).toContainEqual({ kind: 'PinMode', pin: 'D2', mode: 'INPUT' });
    expect(ir.setup).toContainEqual({ kind: 'PinMode', pin: 'D9', mode: 'OUTPUT' });
    expect(ir.loop[0]).toEqual({
      kind: 'VarDecl',
      name: 'pot',
      dataType: 'int',
      init: { kind: 'AnalogRead', pin: 'A0' },
    });
    const ifStmt = ir.loop[1];
    expect(ifStmt.kind).toBe('If');
    if (ifStmt.kind === 'If') {
      expect(ifStmt.condition).toEqual({
        kind: 'Binary',
        op: '==',
        left: { kind: 'DigitalRead', pin: 'D2' },
        right: { kind: 'Var', name: 'HIGH' },
      });
      expect(ifStmt.thenBody[0]).toEqual({
        kind: 'DigitalWrite',
        pin: 'D13',
        value: { kind: 'Var', name: 'HIGH' },
      });
      expect(ifStmt.thenBody[1]).toEqual({
        kind: 'AnalogWrite',
        pin: 'D9',
        value: { kind: 'Var', name: 'pot' },
      });
    }
  });

  test('3. resolves un-mutated global int pin but does NOT fold mutated global pin', () => {
    const src = `
int ledPin = 13;
int dynamicPin = 2;

void setup() {
  pinMode(ledPin, OUTPUT);
  pinMode(dynamicPin, OUTPUT);
}

void loop() {
  digitalWrite(ledPin, HIGH);
  dynamicPin = 3;
  digitalWrite(dynamicPin, HIGH);
}
`;
    const res = reverseCompileToIR(src, UNO);
    expect(res.success).toBe(true);
    const ir = res.ir!;
    expect(ir.setup).toContainEqual({ kind: 'PinMode', pin: 'D13', mode: 'OUTPUT' });
    expect(ir.setup).toContainEqual({ kind: 'PinMode', pin: 'dynamicPin', mode: 'OUTPUT' });
    expect(ir.loop).toContainEqual({
      kind: 'DigitalWrite',
      pin: 'D13',
      value: { kind: 'Var', name: 'HIGH' },
    });
    expect(ir.loop).toContainEqual({
      kind: 'DigitalWrite',
      pin: 'dynamicPin',
      value: { kind: 'Var', name: 'HIGH' },
    });
  });

  test('4. resolves comma-separated global pin declarations', () => {
    const src = `
const int trigPin = 2, echoPin = 3;

void setup() {
  pinMode(trigPin, OUTPUT);
  pinMode(echoPin, INPUT);
}

void loop() {
  digitalWrite(trigPin, HIGH);
  unsigned long d = pulseIn(echoPin, HIGH);
}
`;
    const res = reverseCompileToIR(src, UNO);
    expect(res.success).toBe(true);
    const ir = res.ir!;
    expect(ir.setup).toContainEqual({ kind: 'PinMode', pin: 'D2', mode: 'OUTPUT' });
    expect(ir.setup).toContainEqual({ kind: 'PinMode', pin: 'D3', mode: 'INPUT' });
    expect(ir.loop[0]).toEqual({
      kind: 'DigitalWrite',
      pin: 'D2',
      value: { kind: 'Var', name: 'HIGH' },
    });
    expect(ir.loop[1]).toEqual({
      kind: 'VarDecl',
      name: 'd',
      dataType: 'unsigned long',
      init: {
        kind: 'PulseIn',
        pin: 'D3',
        state: { kind: 'Var', name: 'HIGH' },
      },
    });
  });

  test('5. resolves enum pin constants including auto-incrementing values', () => {
    const src = `
enum { LED_PIN = 13, BTN_PIN = 2 };
enum Pins { P_A = 4, P_B };

void setup() {
  pinMode(LED_PIN, OUTPUT);
  pinMode(BTN_PIN, INPUT);
  pinMode(P_A, OUTPUT);
  pinMode(P_B, INPUT);
}

void loop() {
  if (digitalRead(P_B) == HIGH) {
    digitalWrite(P_A, HIGH);
  }
}
`;
    const res = reverseCompileToIR(src, UNO);
    expect(res.success).toBe(true);
    const ir = res.ir!;
    expect(ir.setup).toContainEqual({ kind: 'PinMode', pin: 'D13', mode: 'OUTPUT' });
    expect(ir.setup).toContainEqual({ kind: 'PinMode', pin: 'D2', mode: 'INPUT' });
    expect(ir.setup).toContainEqual({ kind: 'PinMode', pin: 'D4', mode: 'OUTPUT' });
    expect(ir.setup).toContainEqual({ kind: 'PinMode', pin: 'D5', mode: 'INPUT' });
    const ifStmt = ir.loop[0];
    expect(ifStmt.kind).toBe('If');
    if (ifStmt.kind === 'If') {
      expect(ifStmt.condition).toEqual({
        kind: 'Binary',
        op: '==',
        left: { kind: 'DigitalRead', pin: 'D5' },
        right: { kind: 'Var', name: 'HIGH' },
      });
    }
  });

  test('6. resolves LED_BUILTIN across Uno, ESP32, NodeMCU, STM32, and Pico', () => {
    const cases = [
      { hw: UNO, expected: 'D13' },
      { hw: ESP32, expected: 'GPIO2' },
      { hw: NODEMCU, expected: 'D4' },
      { hw: STM32, expected: 'PC13' },
      { hw: PICO, expected: 'GP25' },
    ];
    for (const { hw, expected } of cases) {
      const src = `
void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
}
void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  delay(100);
}
`;
      const res = reverseCompileToIR(src, hw);
      expect(res.success, `${hw.boardId} diagnostics: ${JSON.stringify(res.diagnostics)}`).toBe(true);
      expect(res.ir?.setup, hw.boardId).toContainEqual({
        kind: 'PinMode',
        pin: expected,
        mode: 'OUTPUT',
      });
      expect(res.ir?.loop, hw.boardId).toContainEqual({
        kind: 'DigitalWrite',
        pin: expected,
        value: { kind: 'Var', name: 'HIGH' },
      });
    }
  });

  test('7. resolves const int pin identifiers in component constructors and setup attach methods', () => {
    const src = `
#include <DHT.h>
#include <Servo.h>
#include <SoftwareSerial.h>
#include <RF24.h>

const int DHT_PIN = 2;
const int SERVO_PIN = 9;
const int BT_RX = 3;
const int BT_TX = 4;
const int RF_CE = 7;
const int RF_CSN = 8;

DHT dht1(DHT_PIN, DHT11);
Servo servo1;
SoftwareSerial bt1(BT_RX, BT_TX);
RF24 radio1(RF_CE, RF_CSN);

void setup() {
  dht1.begin();
  servo1.attach(SERVO_PIN);
  bt1.begin(9600);
  radio1.begin();
}

void loop() {
  servo1.write(90);
}
`;
    const res = reverseCompileToIR(src, UNO);
    expect(res.success).toBe(true);
    const byName = new Map(res.ir!.components.map((c) => [c.instanceName, c]));
    expect(byName.get('dht1')?.pins.data).toBe('D2');
    expect(byName.get('servo1')?.pins.signal).toBe('D9');
    expect(byName.get('bt1')?.pins.rx).toBe('D3');
    expect(byName.get('bt1')?.pins.tx).toBe('D4');
    expect(byName.get('radio1')?.pins.ce).toBe('D7');
    expect(byName.get('radio1')?.pins.csn).toBe('D8');
  });

  test('8. resolves ESP32 LEDC pin and channel identifiers', () => {
    const src = `
const int LED_PIN = 18;
const int PWM_CH = 0;

void setup() {
  ledcSetup(PWM_CH, 5000, 8);
  ledcAttachPin(LED_PIN, PWM_CH);
}

void loop() {
  ledcWrite(PWM_CH, 192);
}
`;
    const res = reverseCompileToIR(src, ESP32);
    expect(res.success).toBe(true);
    expect(res.ir!.loop).toContainEqual({
      kind: 'AnalogWrite',
      pin: 'GPIO18',
      value: { kind: 'Literal', value: 192, valueType: 'int' },
    });
  });

  test('9. resolves local const pin inside loop() and respects function parameter shadowing', () => {
    const src = `
const int ledPin = 13;

void blink(int ledPin) {
  digitalWrite(ledPin, HIGH);
}

void setup() {
  pinMode(ledPin, OUTPUT);
}

void loop() {
  const int pin = 12;
  digitalWrite(pin, LOW);
  digitalWrite(ledPin, HIGH);
}
`;
    const res = reverseCompileToIR(src, UNO);
    expect(res.success).toBe(true);
    const ir = res.ir!;
    expect(ir.setup).toContainEqual({ kind: 'PinMode', pin: 'D13', mode: 'OUTPUT' });
    expect(ir.loop).toContainEqual({
      kind: 'DigitalWrite',
      pin: 'D12',
      value: { kind: 'Var', name: 'LOW' },
    });
    expect(ir.loop).toContainEqual({
      kind: 'DigitalWrite',
      pin: 'D13',
      value: { kind: 'Var', name: 'HIGH' },
    });
    const blinkFn = ir.functions.find((f) => f.name === 'blink');
    expect(blinkFn?.body).toContainEqual({
      kind: 'DigitalWrite',
      pin: 'ledPin',
      value: { kind: 'Var', name: 'HIGH' },
    });
  });

  test('10. leaves non-pin globals like threshold as Var expressions', () => {
    const src = `
int threshold = 500;
const int SENSOR = A0;

void setup() {
  Serial.begin(9600);
}

void loop() {
  int v = analogRead(SENSOR);
  if (v > threshold) {
    Serial.println(v);
  }
}
`;
    const res = reverseCompileToIR(src, UNO);
    expect(res.success).toBe(true);
    expect(res.ir!.loop[0]).toEqual({
      kind: 'VarDecl',
      name: 'v',
      dataType: 'int',
      init: { kind: 'AnalogRead', pin: 'A0' },
    });
    const ifStmt = res.ir!.loop[1];
    expect(ifStmt.kind).toBe('If');
    if (ifStmt.kind === 'If') {
      expect(ifStmt.condition).toEqual({
        kind: 'Binary',
        op: '>',
        left: { kind: 'Var', name: 'v' },
        right: { kind: 'Var', name: 'threshold' },
      });
    }
  });

  test('11. full decompile() -> compile() succeeds with canonical pins for mixed identifier styles', () => {
    const src = `
#define STATUS_LED LED_BUILTIN
const int btnPin = 2;
constexpr int pwmPin = 9;

void setup() {
  Serial.begin(9600);
  pinMode(STATUS_LED, OUTPUT);
  pinMode(btnPin, INPUT_PULLUP);
  pinMode(pwmPin, OUTPUT);
}

void loop() {
  if (digitalRead(btnPin) == LOW) {
    digitalWrite(STATUS_LED, HIGH);
    analogWrite(pwmPin, 128);
  } else {
    digitalWrite(STATUS_LED, LOW);
  }
  delay(50);
}
`;
    const dec = decompile({ source: src, hardware: UNO });
    expect(dec.success, JSON.stringify(dec.diagnostics, null, 2)).toBe(true);
    expect(dec.graph).toBeTruthy();

    const recomp = compile({
      project: { id: 'pin_ident_check', name: 'pin_ident_check', version: 2, hardware: UNO },
      graph: {
        schema: dec.graph!.schema,
        flow: dec.graph!.flow,
        subFlows: dec.graph!.subFlows,
      },
    });
    expect(recomp.success, JSON.stringify(recomp.diagnostics, null, 2)).toBe(true);
    const code = recomp.generatedCode!.main;
    expect(code).toContain('digitalRead(2)');
    expect(code).toContain('digitalWrite(13, HIGH)');
    expect(code).toContain('digitalWrite(13, LOW)');
    expect(code).toContain('analogWrite(9, 128)');
  });
});
