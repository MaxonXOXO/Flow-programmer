import type { ResolvedHardwareContract } from '../api/types';
import type { CompilerDiagnostic } from '../diagnostics/types';
import type { IRProgram } from '../ir/types';

export interface ParsedInclude {
  header: string;
  isSystem: boolean;
  line: number;
}

export interface ParsedDefine {
  name: string;
  value: string;
  line: number;
}

export type ParsedExpr =
  | {
      kind: 'Literal';
      value: string | number | boolean;
      valueType: 'int' | 'float' | 'string' | 'boolean';
      raw?: string;
      line: number;
    }
  | { kind: 'Identifier'; name: string; line: number }
  | { kind: 'MemberAccess'; object: ParsedExpr; member: string; line: number }
  | { kind: 'Binary'; op: string; left: ParsedExpr; right: ParsedExpr; line: number }
  | { kind: 'Unary'; op: string; operand: ParsedExpr; line: number }
  | { kind: 'Call'; callee: string; args: ParsedExpr[]; line: number }
  | {
      kind: 'MethodCall';
      object: ParsedExpr;
      method: string;
      args: ParsedExpr[];
      line: number;
    };

export type ParsedStmt =
  | {
      kind: 'VarDecl';
      typeName: string;
      name: string;
      isConst?: boolean;
      init?: ParsedExpr;
      constructorArgs?: ParsedExpr[];
      line: number;
    }
  | {
      kind: 'Assign';
      target: string;
      op: string;
      value: ParsedExpr;
      line: number;
    }
  | {
      kind: 'If';
      condition: ParsedExpr;
      thenBody: ParsedStmt[];
      elseBody?: ParsedStmt[];
      line: number;
    }
  | {
      kind: 'For';
      init?: ParsedStmt;
      condition?: ParsedExpr;
      update?: ParsedStmt | ParsedExpr;
      body: ParsedStmt[];
      line: number;
    }
  | {
      kind: 'While';
      condition: ParsedExpr;
      body: ParsedStmt[];
      line: number;
    }
  | { kind: 'Return'; value?: ParsedExpr; line: number }
  | { kind: 'ExprStmt'; expr: ParsedExpr; line: number };

export interface ParsedGlobalDecl {
  typeName: string;
  name: string;
  isReference?: boolean;
  isConst?: boolean;
  constructorArgs?: ParsedExpr[];
  initializer?: ParsedExpr;
  line: number;
}

export interface ParsedFunction {
  name: string;
  returnType: string;
  params: Array<{ name: string; dataType: string }>;
  body: ParsedStmt[];
  line: number;
}

export interface ParsedCppUnit {
  includes: ParsedInclude[];
  defines: ParsedDefine[];
  globals: ParsedGlobalDecl[];
  setup: ParsedStmt[];
  loop: ParsedStmt[];
  functions: ParsedFunction[];
  diagnostics: CompilerDiagnostic[];
}

export interface ReverseCompileOptions {
  boardId: string;
  targetId: string;
}

export interface ReverseCompileResult {
  success: boolean;
  hardware?: ResolvedHardwareContract;
  parsed?: ParsedCppUnit;
  ir?: IRProgram;
  diagnostics: CompilerDiagnostic[];
}
