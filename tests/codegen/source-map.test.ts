import { describe, expect, test } from 'vitest';
import { compile } from '../../lib/compiler/api/compile';
import { BOARD_CONFIGS, FIXTURES } from './fixtures';

const TARGET_BOARDS = BOARD_CONFIGS.filter(
  (b) => b.boardId === 'arduino_uno' || b.boardId === 'esp32'
);

function sliceLines(main: string, startLine: number, endLine: number): string {
  const lines = main.split('\n');
  return lines.slice(startLine - 1, endLine).join('\n');
}

describe('compiler source map generation', () => {
  for (const board of TARGET_BOARDS) {
    for (const fixture of FIXTURES) {
      test(`${board.boardId}/${fixture.name} emits valid in-bounds source map`, () => {
        const res = compile(fixture.build(board));
        expect(res.success, JSON.stringify(res.diagnostics, null, 2)).toBe(true);
        const main = res.generatedCode!.main;
        const lines = main.split('\n');
        const sourceMap = res.generatedCode!.sourceMap;

        expect(Array.isArray(sourceMap)).toBe(true);
        expect(sourceMap!.length).toBeGreaterThan(0);

        for (const entry of sourceMap!) {
          expect(entry.nodeId).toBeTruthy();
          expect(entry.startLine).toBeGreaterThanOrEqual(1);
          expect(entry.endLine).toBeGreaterThanOrEqual(entry.startLine);
          expect(entry.endLine).toBeLessThanOrEqual(lines.length);
        }
      });
    }
  }

  test('gpio_if_delay source map entries point to the exact C++ lines on arduino_uno', () => {
    const uno = BOARD_CONFIGS.find((b) => b.boardId === 'arduino_uno')!;
    const gpio = FIXTURES.find((f) => f.name === 'gpio_if_delay')!;
    const res = compile(gpio.build(uno));
    expect(res.success).toBe(true);

    const main = res.generatedCode!.main;
    const sm = res.generatedCode!.sourceMap!;

    const byId = (id: string) => sm.filter((e) => e.nodeId === id);

    const rdEntries = byId('rd_1');
    expect(rdEntries.length).toBeGreaterThan(0);
    expect(sliceLines(main, rdEntries[0].startLine, rdEntries[0].endLine)).toContain('digitalRead');

    const ifEntries = byId('if_1');
    expect(ifEntries.length).toBeGreaterThan(0);
    const ifSlice = sliceLines(main, ifEntries[0].startLine, ifEntries[0].endLine);
    expect(ifSlice).toContain('if (');
    expect(ifSlice).toContain('} else {');

    const wrHiEntries = byId('wr_hi');
    expect(wrHiEntries.length).toBeGreaterThan(0);
    expect(sliceLines(main, wrHiEntries[0].startLine, wrHiEntries[0].endLine)).toContain(
      'digitalWrite(13, HIGH)'
    );

    const wrLoEntries = byId('wr_lo');
    expect(wrLoEntries.length).toBeGreaterThan(0);
    expect(sliceLines(main, wrLoEntries[0].startLine, wrLoEntries[0].endLine)).toContain(
      'digitalWrite(13, LOW)'
    );

    const dlEntries = byId('dl_1');
    expect(dlEntries.length).toBeGreaterThan(0);
    expect(sliceLines(main, dlEntries[0].startLine, dlEntries[0].endLine)).toContain('delay(250)');
  });

  test('expanded component statements preserve prefix nodeId in source map', () => {
    const uno = BOARD_CONFIGS.find((b) => b.boardId === 'arduino_uno')!;
    const dual = FIXTURES.find((f) => f.name === 'dual_hcsr04')!;
    const res = compile(dual.build(uno));
    expect(res.success).toBe(true);

    const main = res.generatedCode!.main;
    const sm = res.generatedCode!.sourceMap!;

    const c1Entries = sm.filter((e) => e.nodeId === 'c1' || e.nodeId.startsWith('c1_'));
    const c2Entries = sm.filter((e) => e.nodeId === 'c2' || e.nodeId.startsWith('c2_'));

    expect(c1Entries.length).toBeGreaterThan(0);
    expect(c2Entries.length).toBeGreaterThan(0);
    expect(
      c1Entries.some((e) => sliceLines(main, e.startLine, e.endLine).includes('pulseIn(3, HIGH)'))
    ).toBe(true);
    expect(
      c2Entries.some((e) => sliceLines(main, e.startLine, e.endLine).includes('pulseIn(5, HIGH)'))
    ).toBe(true);
  });
});
