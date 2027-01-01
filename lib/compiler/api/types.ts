import type { ProgramNode } from '../ast/ast';
import type { CompilerDiagnostic } from '../diagnostics/types';
import type { IRProgram, LoweredIRProgram } from '../ir/types';
import type { ResolvedDependencies } from '../dependencies/types';
import type { ProjectBuildManifest } from '../build/types';
import type { SourceMapEntry } from '../backend/types';

export type { SourceMapEntry };

export interface GraphNodePayload {
  nodeType?: string;
  packageId?: string;
  componentInstanceId?: string;
  instanceName?: string; // compiler-safe canonical instance symbol (NOT display label)
  label?: string;        // UI display only; never used for compiler identity
  params?: Record<string, unknown>;
  [key: string]: unknown;
}

/**
 * Frontend-agnostic graph node contract.
 * Structurally compatible with React Flow `Node` (nested `node.data`) as well as
 * flattened node descriptors used in headless compiler tests and API callers.
 */
export interface GraphNodeData {
  id: string;
  type?: string;
  position?: { x: number; y: number };
  data?: GraphNodePayload;
  nodeType?: string;
  packageId?: string;
  componentInstanceId?: string;
  instanceName?: string; // compiler-safe canonical instance symbol (NOT display label)
  label?: string;        // UI display only; never used for compiler identity
  params?: Record<string, unknown>;
  [key: string]: unknown;
}

/**
 * Frontend-agnostic graph edge contract.
 * Structurally compatible with React Flow `Edge`.
 */
export interface GraphEdgeData {
  id: string;
  type?: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  data?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface ResolvedHardwareContract {
  boardId: string;
  targetId: string;
  mcuId: string;
  architecture: string;
  boardName: string;
  targetName: string;
}

export interface CompileProjectHardwareInput {
  boardId: string;
  targetId: string;
  customOptions?: Record<string, unknown>;
}

export interface CompileProjectInput {
  id?: string;
  name: string;
  version: number;
  hardware: CompileProjectHardwareInput;
}

export interface CompileGraphInput {
  flow: { nodes: GraphNodeData[]; edges: GraphEdgeData[] };
  schema: { nodes: GraphNodeData[]; edges: GraphEdgeData[] };
  subFlows?: Record<string, { nodes: GraphNodeData[]; edges: GraphEdgeData[] }>;
  subflowOverrides?: Record<string, unknown>;
}

export interface CompileOptions {
  emitBuildManifest?: boolean;
  includeIr?: boolean;
  includeAst?: boolean;
}

export interface CompileRequest {
  project: CompileProjectInput;
  graph: CompileGraphInput;
  options?: CompileOptions;
}

export interface CompileGeneratedCode {
  main: string;
  files: Record<string, string>;
  sourceMap?: SourceMapEntry[];
}

export interface CompileResult {
  success: boolean;
  hardware?: ResolvedHardwareContract;
  diagnostics: CompilerDiagnostic[];
  ast?: ProgramNode;
  ir?: IRProgram;
  loweredIr?: LoweredIRProgram;
  dependencies?: ResolvedDependencies;
  generatedCode?: CompileGeneratedCode;
  /** Compatibility alias for generatedCode */
  generated?: CompileGeneratedCode;
  buildManifest?: ProjectBuildManifest;
}
