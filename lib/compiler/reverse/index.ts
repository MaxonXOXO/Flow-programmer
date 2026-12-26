import { resolveHardwareContractDetailed } from '../../registry/boards';
import { errorDiagnostic, hasErrors } from '../diagnostics';
import { liftParsedUnitToIR } from './componentLifter';
import { parseCppSource } from './cppFrontend';
import type { ReverseCompileOptions, ReverseCompileResult } from './types';

export * from './types';
export { parseCppSource } from './cppFrontend';
export { liftPinToCanonical, liftExpression, liftTargetStatement } from './targetLifter';
export { liftParsedUnitToIR } from './componentLifter';
export { irToGraphs, exprToCodeString, type SynthesizedGraphs } from './irToGraph';

/**
 * Stateless canonical Reverse Compiler entrypoint:
 *   C++ source → ParsedCppUnit → Target Lifter → Component Lifter → canonical IRProgram
 *
 * Requires an explicit hardware contract (`boardId` / `targetId`); never silently falls back to Arduino Uno.
 */
export function reverseCompileToIR(
  source: string,
  options: ReverseCompileOptions
): ReverseCompileResult {
  if (typeof source !== 'string') {
    return {
      success: false,
      diagnostics: [
        errorDiagnostic('reverse', 'REVERSE_SOURCE_INVALID', 'C++ source must be a string.'),
      ],
    };
  }

  const hw = resolveHardwareContractDetailed(options?.boardId, options?.targetId);
  if (!hw.success || !hw.hardware) {
    return {
      success: false,
      diagnostics: [...hw.diagnostics],
    };
  }

  const parsed = parseCppSource(source);
  const { ir, diagnostics: liftDiags } = liftParsedUnitToIR(parsed, hw.hardware);
  const allDiagnostics = [...hw.diagnostics, ...liftDiags];

  return {
    success: !hasErrors(allDiagnostics),
    hardware: hw.hardware,
    parsed,
    ir,
    diagnostics: allDiagnostics,
  };
}
