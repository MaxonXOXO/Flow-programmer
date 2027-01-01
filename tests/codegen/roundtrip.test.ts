import { describe, expect, test } from 'vitest';
import { compile } from '../../lib/compiler/api/compile';
import { decompile } from '../../lib/compiler/api/decompile';
import type { CompileRequest } from '../../lib/compiler/api/types';
import { FIXTURES, UNO_CONFIG } from './fixtures';

function normalizeCode(code: string): string {
  return code
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function roundTripFixture(req: CompileRequest) {
  const first = compile(req);
  expect(first.success, JSON.stringify(first.diagnostics, null, 2)).toBe(true);
  const code1 = first.generatedCode!.main;

  const decompiled = decompile({
    source: code1,
    hardware: req.project.hardware,
  });
  expect(decompiled.success, JSON.stringify(decompiled.diagnostics, null, 2)).toBe(true);
  expect(decompiled.graph).toBeTruthy();

  const secondReq: CompileRequest = {
    project: req.project,
    graph: {
      schema: decompiled.graph!.schema,
      flow: decompiled.graph!.flow,
      subFlows: decompiled.graph!.subFlows,
    },
  };
  const second = compile(secondReq);
  expect(second.success, JSON.stringify(second.diagnostics, null, 2)).toBe(true);
  const code2 = second.generatedCode!.main;

  expect(normalizeCode(code2)).toBe(normalizeCode(code1));
}

// Known gaps where compile -> decompile -> compile does not yet produce identical C++:
// - dual_hcsr04: reverse compiler does not reconstruct ultrasonic_hcsr04 component
//   instances, #define pin aliases, or pinMode(..., INPUT) setup calls.
const KNOWN_ROUNDTRIP_GAPS = new Set(['dual_hcsr04']);

describe('compile → decompile → compile round-trip (arduino_uno)', () => {
  for (const fixture of FIXTURES) {
    if (KNOWN_ROUNDTRIP_GAPS.has(fixture.name)) {
      test.fails(`${fixture.name} (round-trip does not hold yet)`, () => {
        roundTripFixture(fixture.build(UNO_CONFIG));
      });
    } else {
      test(fixture.name, () => {
        roundTripFixture(fixture.build(UNO_CONFIG));
      });
    }
  }
});
