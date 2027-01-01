import { describe, expect, test } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(testsDir, '..');
const require = createRequire(import.meta.url);

function resolveTsxCli(): string {
  try {
    return require.resolve('tsx/cli');
  } catch {
    return path.join(repoRoot, 'node_modules', '.bin', 'tsx');
  }
}

const SKIPPED_FILES = new Set([
  'test-arduino-cli-verify.ts', // Requires external arduino-cli toolchain; run via `npm run test:arduino-cli`
]);

const legacyFiles = fs
  .readdirSync(testsDir)
  .filter((name) => name.startsWith('test-') && name.endsWith('.ts') && !SKIPPED_FILES.has(name))
  .sort();

const tsxCli = resolveTsxCli();

function tailLines(text: string, maxLines = 60): string {
  const lines = text.split(/\r?\n/);
  if (lines.length <= maxLines) return text.trim();
  return lines.slice(-maxLines).join('\n').trim();
}

describe.concurrent('legacy regression suites (tests/test-*.ts)', () => {
  for (const file of legacyFiles) {
    const filePath = path.join(testsDir, file);
    test.concurrent(file, () => {
      const result = spawnSync(process.execPath, [tsxCli, filePath], {
        cwd: repoRoot,
        encoding: 'utf8',
        timeout: 120_000,
      });

      const stdout = result.stdout ?? '';
      const stderr = result.stderr ?? '';
      const errorMsg = result.error ? `\nSPAWN ERROR: ${result.error.message}` : '';

      expect(
        result.status,
        [
          `${file} exited with status ${String(result.status)} (signal: ${String(result.signal)})${errorMsg}`,
          stdout ? `--- stdout (tail) ---\n${tailLines(stdout)}` : '',
          stderr ? `--- stderr (tail) ---\n${tailLines(stderr)}` : '',
        ]
          .filter(Boolean)
          .join('\n\n')
      ).toBe(0);
    });
  }
});
