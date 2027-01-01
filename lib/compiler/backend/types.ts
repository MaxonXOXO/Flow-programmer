import type { GraphEdgeData, GraphNodeData } from '../api/types';
import type { ProgramNode } from '../ast/ast';
import type { ResolvedDependencies } from '../dependencies/types';
import type { LoweredIRProgram } from '../ir/types';

export interface SourceMapEntry {
  nodeId: string;
  startLine: number; // 1-based inclusive
  endLine: number;   // 1-based inclusive
  section?: 'setup' | 'loop' | 'function' | 'global';
}

export interface GeneratedCode {
  main: string;
  files: Record<string, string>;
  sourceMap?: SourceMapEntry[];
}

export interface BackendContext {
  targetId: string;
  boardId?: string;
  schemaNodes?: GraphNodeData[];
  schemaEdges?: GraphEdgeData[];
  options?: Record<string, unknown>;
}

export interface BackendCapabilities {
  digitalRead?: boolean;
  digitalWrite?: boolean;
  analogRead?: boolean;
  analogWrite?: boolean;
  pwm?: boolean;
  tone?: boolean;
  pulseIn?: boolean;
  delay?: boolean;
  delayMicroseconds?: boolean;
  uart?: boolean;
  i2c?: boolean;
  spi?: boolean;
  customFeatures?: string[];
}

export interface BackendDiagnostic {
  severity: 'error' | 'warning' | 'info';
  message: string;
  nodeId?: string;
}

export interface CompilerBackend {
  readonly id: string;
  readonly name: string;
  readonly targetId: string;
  readonly capabilities: BackendCapabilities;

  generate(
    program: ProgramNode,
    context: BackendContext
  ): GeneratedCode;

  generateFromIR(
    loweredIr: LoweredIRProgram,
    deps: ResolvedDependencies,
    context?: BackendContext
  ): GeneratedCode;

  validate?(
    program: ProgramNode,
    context: BackendContext
  ): BackendDiagnostic[];

  validateIR?(
    loweredIr: LoweredIRProgram,
    context: BackendContext
  ): BackendDiagnostic[];
}
