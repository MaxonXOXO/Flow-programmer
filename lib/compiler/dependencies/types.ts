import type { CompilerDiagnostic } from '../diagnostics/types';

export interface ResolvedLibraryDependency {
  name: string;
  version?: string;
  source?: string;
}

export interface ResolvedDependencies {
  includes: string[];
  libraries: ResolvedLibraryDependency[];
  runtimeRequirements: string[];
  diagnostics: CompilerDiagnostic[];
}
