import { describe, expect, test } from 'vitest';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '../../lib/compiler/api/compile';
import { BOARD_CONFIGS, FIXTURES } from './fixtures';

const codegenDir = path.dirname(fileURLToPath(import.meta.url));
const goldenRoot = path.join(codegenDir, '__golden__');

describe('golden codegen snapshots', () => {
  for (const board of BOARD_CONFIGS) {
    describe(board.boardId, () => {
      for (const fixture of FIXTURES) {
        // pico_sdk is a non-Arduino native target: ultrasonic_hcsr04 fails lowering
        // (no pulseIn()), and dht11/servo_motor have no non-Arduino implementation.
        if (board.targetId === 'pico_sdk' && fixture.requiresComponents) {
          continue;
        }
        test(`${board.boardId}/${fixture.name}`, async () => {
          const req = fixture.build(board);
          const result = compile(req);

          expect(result.success, JSON.stringify(result.diagnostics, null, 2)).toBe(true);
          expect(result.generatedCode?.main).toBeTruthy();

          await expect(result.generatedCode!.main).toMatchFileSnapshot(
            path.join(goldenRoot, board.boardId, `${fixture.name}.ino`)
          );

          const extraFiles = result.generatedCode?.files ?? {};
          if (Object.keys(extraFiles).length > 0) {
            await expect(JSON.stringify(extraFiles, null, 2) + '\n').toMatchFileSnapshot(
              path.join(goldenRoot, board.boardId, `${fixture.name}.files.json`)
            );
          }

          const libs = result.dependencies?.libraries ?? [];
          if (libs.length > 0) {
            await expect(JSON.stringify(libs, null, 2) + '\n').toMatchFileSnapshot(
              path.join(goldenRoot, board.boardId, `${fixture.name}.libs.json`)
            );
          }
        });
      }
    });
  }
});
