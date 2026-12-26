export type DiagnosticSeverity = 'error' | 'warning' | 'info';

export type DiagnosticStage =
  | 'hardware'
  | 'normalization'
  | 'expansion'
  | 'flow'
  | 'ast'
  | 'semantic'
  | 'analysis'
  | 'ir'
  | 'lowering'
  | 'dependencies'
  | 'backend'
  | 'reverse';

export interface DiagnosticSource {
  nodeId?: string;
  subflowId?: string;
  componentId?: string;
  packageId?: string;
  pinId?: string;
}

export interface CompilerDiagnostic {
  code: string;
  severity: DiagnosticSeverity;
  stage: DiagnosticStage;
  message: string;
  source?: DiagnosticSource;
  hint?: string;
}
