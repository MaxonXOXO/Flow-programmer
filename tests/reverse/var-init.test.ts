import { describe, expect, test } from 'vitest';
import { decompile } from '../../lib/compiler/api/decompile';
import { reverseCompileToIR } from '../../lib/compiler/reverse';

const UNO = { boardId: 'arduino_uno', targetId: 'arduino_uno' };

function getFlowVarNodes(res: ReturnType<typeof decompile>) {
  return (res.graph?.flow.nodes || []).filter(
    (n) => (n.data as any)?.nodeType === 'variable'
  );
}

describe('reverse parser variable initialization preservation', () => {
  test('preserves global scalar initializations in IR and synthesized flow graph', () => {
    const src = `
int count = 0;
float threshold = 25.5;
bool ready = true;
String label = "Flow";
int total;

void setup() {
  Serial.begin(9600);
}

void loop() {
  if (ready) {
    count += 1;
    total = count;
    Serial.println(label);
  }
  delay(100);
}
`;
    const res = decompile({ source: src, hardware: UNO });
    expect(res.success, JSON.stringify(res.diagnostics, null, 2)).toBe(true);

    const varNames = getFlowVarNodes(res).map((n) => (n.data as any)?.params?.name);
    expect(varNames).toContain('count');
    expect(varNames).toContain('threshold');
    expect(varNames).toContain('ready');
    expect(varNames).toContain('label');
    expect(varNames).toContain('total');

    const byName = new Map(
      getFlowVarNodes(res).map((n) => [(n.data as any)?.params?.name, (n.data as any)?.params])
    );
    expect(byName.get('count')?.value).toBe('0');
    expect(byName.get('threshold')?.value).toBe('25.5');
    expect(byName.get('ready')?.value).toBe('true');
    expect(byName.get('label')?.value).toBe('"Flow"');
    expect(byName.get('total')?.value).toBe('0');
  });

  test('skips pure const pin aliases but preserves const data variables used at runtime', () => {
    const src = `
const int LED_PIN = 13;
const int THRESHOLD = 500;

void setup() {
  pinMode(LED_PIN, OUTPUT);
}

void loop() {
  int v = analogRead(A0);
  if (v > THRESHOLD) {
    digitalWrite(LED_PIN, HIGH);
  }
}
`;
    const res = decompile({ source: src, hardware: UNO });
    expect(res.success, JSON.stringify(res.diagnostics, null, 2)).toBe(true);

    const varNames = getFlowVarNodes(res).map((n) => (n.data as any)?.params?.name);
    expect(varNames).not.toContain('LED_PIN');
    expect(varNames).toContain('THRESHOLD');
  });

  test('preserves local variable initializations declared inside setup()', () => {
    const src = `
void setup() {
  Serial.begin(9600);
  int startVal = 42;
  Serial.println(startVal);
}

void loop() {
  delay(100);
}
`;
    const res = decompile({ source: src, hardware: UNO });
    expect(res.success, JSON.stringify(res.diagnostics, null, 2)).toBe(true);

    const varNodes = getFlowVarNodes(res);
    expect(
      varNodes.some(
        (n) =>
          (n.data as any)?.params?.name === 'startVal' &&
          (n.data as any)?.params?.value === '42'
      )
    ).toBe(true);
  });

  test('parses comma-separated local variable declarations without skipping trailing variables', () => {
    const src = `
void setup() {
  Serial.begin(9600);
}

void loop() {
  int a = 1, b = 2;
  float x = 0.5, y = 1.5;
  Serial.println(a);
  Serial.println(b);
  Serial.println(x);
  Serial.println(y);
}
`;
    const irRes = reverseCompileToIR(src, UNO);
    expect(irRes.success, JSON.stringify(irRes.diagnostics, null, 2)).toBe(true);

    const decls = irRes.ir!.loop.filter((s) => s.kind === 'VarDecl');
    expect(decls.map((d) => (d.kind === 'VarDecl' ? d.name : ''))).toEqual(['a', 'b', 'x', 'y']);

    const dec = decompile({ source: src, hardware: UNO });
    expect(dec.success).toBe(true);
    const varNames = getFlowVarNodes(dec).map((n) => (n.data as any)?.params?.name);
    expect(varNames).toEqual(expect.arrayContaining(['a', 'b', 'x', 'y']));
  });
});
