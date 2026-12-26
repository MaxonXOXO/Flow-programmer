import type { CompilerDiagnostic } from '../diagnostics/types';
import type { IRProgram } from '../ir/types';
import { irToGraphs, reverseCompileToIR, type SynthesizedGraphs } from '../reverse';
import type { ResolvedHardwareContract } from './types';

export interface DecompileRequest {
  source: string;
  hardware: {
    boardId: string;
    targetId: string;
  };
}

export interface DecompileResult {
  success: boolean;
  hardware?: ResolvedHardwareContract;
  ir?: IRProgram;
  graph?: SynthesizedGraphs;
  diagnostics: CompilerDiagnostic[];
}

/**
 * Stateless public Reverse Compiler API (mirroring `compile()`):
 *   C++ source → ParsedCppUnit → canonical IRProgram → Schema + Flow + SubFlow graphs.
 */
export function decompile(request: DecompileRequest): DecompileResult {
  const rev = reverseCompileToIR(request?.source, {
    boardId: request?.hardware?.boardId,
    targetId: request?.hardware?.targetId,
  });

  if (!rev.success || !rev.ir) {
    return {
      success: false,
      hardware: rev.hardware,
      ir: rev.ir,
      diagnostics: rev.diagnostics,
    };
  }

  const graph = irToGraphs(rev.ir);
  return {
    success: true,
    hardware: rev.hardware,
    ir: rev.ir,
    graph,
    diagnostics: rev.diagnostics,
  };
}
