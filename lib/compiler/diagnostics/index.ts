import {
  CompilerDiagnostic,
  DiagnosticSeverity,
  DiagnosticSource,
  DiagnosticStage,
} from './types';

export * from './types';

export function createDiagnostic(
  severity: DiagnosticSeverity,
  stage: DiagnosticStage,
  code: string,
  message: string,
  source?: DiagnosticSource,
  hint?: string
): CompilerDiagnostic {
  return {
    code,
    severity,
    stage,
    message,
    ...(source && Object.values(source).some(v => v !== undefined) ? { source } : {}),
    ...(hint ? { hint } : {}),
  };
}

export function errorDiagnostic(
  stage: DiagnosticStage,
  code: string,
  message: string,
  source?: DiagnosticSource,
  hint?: string
): CompilerDiagnostic {
  return createDiagnostic('error', stage, code, message, source, hint);
}

export function warningDiagnostic(
  stage: DiagnosticStage,
  code: string,
  message: string,
  source?: DiagnosticSource,
  hint?: string
): CompilerDiagnostic {
  return createDiagnostic('warning', stage, code, message, source, hint);
}

export function infoDiagnostic(
  stage: DiagnosticStage,
  code: string,
  message: string,
  source?: DiagnosticSource,
  hint?: string
): CompilerDiagnostic {
  return createDiagnostic('info', stage, code, message, source, hint);
}

export function hasErrors(diagnostics: readonly CompilerDiagnostic[]): boolean {
  return diagnostics.some(d => d.severity === 'error');
}

export function getErrors(diagnostics: readonly CompilerDiagnostic[]): CompilerDiagnostic[] {
  return diagnostics.filter(d => d.severity === 'error');
}

export function getWarnings(diagnostics: readonly CompilerDiagnostic[]): CompilerDiagnostic[] {
  return diagnostics.filter(d => d.severity === 'warning');
}

export function filterDiagnosticsByStage(
  diagnostics: readonly CompilerDiagnostic[],
  stage: DiagnosticStage
): CompilerDiagnostic[] {
  return diagnostics.filter(d => d.stage === stage);
}

export function formatDiagnostic(diagnostic: CompilerDiagnostic): string {
  const locationParts: string[] = [];
  if (diagnostic.source?.subflowId) locationParts.push(`subflow:${diagnostic.source.subflowId}`);
  if (diagnostic.source?.nodeId) locationParts.push(`node:${diagnostic.source.nodeId}`);
  if (diagnostic.source?.componentId) locationParts.push(`component:${diagnostic.source.componentId}`);
  if (diagnostic.source?.packageId) locationParts.push(`package:${diagnostic.source.packageId}`);
  if (diagnostic.source?.pinId) locationParts.push(`pin:${diagnostic.source.pinId}`);

  const location = locationParts.length > 0 ? ` (${locationParts.join(', ')})` : '';
  const hint = diagnostic.hint ? ` Hint: ${diagnostic.hint}` : '';
  return `[${diagnostic.stage.toUpperCase()}][${diagnostic.code}] ${diagnostic.severity.toUpperCase()}: ${diagnostic.message}${location}${hint}`;
}

export interface LegacyValidationErrorLike {
  severity: 'error' | 'warning';
  message: string;
  nodeId?: string;
}

export function fromValidationError(
  error: LegacyValidationErrorLike,
  stage: DiagnosticStage = 'semantic',
  code = 'SEMANTIC_VALIDATION_ERROR'
): CompilerDiagnostic {
  return createDiagnostic(
    error.severity,
    stage,
    code,
    error.message,
    error.nodeId ? { nodeId: error.nodeId } : undefined
  );
}

export interface LegacyFlowControlDiagnosticLike {
  code: string;
  message: string;
  severity: 'error' | 'warning';
  nodeId?: string;
}

export function fromFlowControlDiagnostic(
  diagnostic: LegacyFlowControlDiagnosticLike
): CompilerDiagnostic {
  return createDiagnostic(
    diagnostic.severity,
    'flow',
    diagnostic.code,
    diagnostic.message,
    diagnostic.nodeId ? { nodeId: diagnostic.nodeId } : undefined
  );
}

export interface LegacyBackendDiagnosticLike {
  severity: 'error' | 'warning' | 'info';
  message: string;
  nodeId?: string;
}

export function fromBackendDiagnostic(
  diagnostic: LegacyBackendDiagnosticLike,
  code = 'BACKEND_DIAGNOSTIC'
): CompilerDiagnostic {
  return createDiagnostic(
    diagnostic.severity,
    'backend',
    code,
    diagnostic.message,
    diagnostic.nodeId ? { nodeId: diagnostic.nodeId } : undefined
  );
}

export interface LegacyPackageDiagnosticLike {
  code: string;
  severity?: DiagnosticSeverity;
  message: string;
  nodeId?: string;
  packageId?: string;
  pinId?: string;
}

export function fromPackageDiagnostic(
  diagnostic: LegacyPackageDiagnosticLike,
  stage: DiagnosticStage = 'expansion'
): CompilerDiagnostic {
  return createDiagnostic(diagnostic.severity ?? 'error', stage, diagnostic.code, diagnostic.message, {
    nodeId: diagnostic.nodeId,
    packageId: diagnostic.packageId,
    pinId: diagnostic.pinId,
  });
}

export interface LegacyRelationshipDiagnosticLike {
  code: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  nodeId?: string;
  componentId?: string;
  packageId?: string;
  pinId?: string;
  subflowId?: string;
}

export function fromRelationshipDiagnostic(
  diagnostic: LegacyRelationshipDiagnosticLike
): CompilerDiagnostic {
  return createDiagnostic(
    diagnostic.severity,
    'analysis',
    diagnostic.code,
    diagnostic.message,
    {
      nodeId: diagnostic.nodeId,
      componentId: diagnostic.componentId,
      packageId: diagnostic.packageId,
      pinId: diagnostic.pinId,
      subflowId: diagnostic.subflowId,
    }
  );
}

export function fromUnknownError(
  err: unknown,
  stage: DiagnosticStage,
  fallbackCode = 'COMPILER_ERROR',
  source?: DiagnosticSource
): CompilerDiagnostic {
  if (err && typeof err === 'object') {
    const record = err as Record<string, unknown>;
    const message = typeof record.message === 'string' ? record.message : String(err);
    const code = typeof record.code === 'string' && record.code.trim() ? record.code : fallbackCode;
    const nodeId = typeof record.nodeId === 'string' ? record.nodeId : source?.nodeId;
    const componentId = typeof record.componentId === 'string' ? record.componentId : source?.componentId;
    const packageId = typeof record.packageId === 'string' ? record.packageId : source?.packageId;
    return errorDiagnostic(stage, code, message, {
      ...source,
      nodeId,
      componentId,
      packageId,
    });
  }

  return errorDiagnostic(stage, fallbackCode, String(err), source);
}
