import type { ResolvedHardwareContract } from '../api/types';
import type { CompilerDiagnostic } from '../diagnostics/types';

export interface IRPinBinding {
  componentInstanceId: string;
  packageId: string;
  instanceName: string; // deterministic: sanitize(`${packageId}_${componentInstanceId}`)
  componentPin: string;
  boardPin: string;
  signal: string;
}

export interface IRComponentInstance {
  instanceId: string;
  packageId: string;
  instanceName: string;
  pins: Record<string, string>;
  params: Record<string, string | number | boolean>;
  requiredHeaders: string[];
  requiredLibraries: string[];
  globals: string[];
  setupStatements: string[];
}

export type IRStatement =
  | { kind: 'VarDecl'; name: string; dataType: string; init: IRExpression; nodeId?: string }
  | { kind: 'Assign'; target: string; value: IRExpression; nodeId?: string }
  | { kind: 'PinMode'; pin: string; mode: 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP'; nodeId?: string }
  | { kind: 'DigitalWrite'; pin: string; value: IRExpression; nodeId?: string }
  | { kind: 'AnalogWrite'; pin: string; value: IRExpression; nodeId?: string }
  | { kind: 'Delay'; duration: IRExpression; unit: 'ms' | 'us'; nodeId?: string }
  | { kind: 'SerialPrint'; args: IRExpression[]; newline: boolean; nodeId?: string }
  | {
      kind: 'PeripheralOp';
      instanceName: string;
      packageId: string;
      op: string;
      args: IRExpression[];
      assignTo?: string;
      nodeId?: string;
    }
  | { kind: 'If'; condition: IRExpression; thenBody: IRStatement[]; elseBody?: IRStatement[]; nodeId?: string }
  | {
      kind: 'For';
      init: IRStatement;
      condition: IRExpression;
      update: IRStatement | IRExpression;
      body: IRStatement[];
      nodeId?: string;
    }
  | { kind: 'Return'; value?: IRExpression; nodeId?: string }
  | { kind: 'Expr'; expression: IRExpression; nodeId?: string };

export type IRExpression =
  | { kind: 'Literal'; value: string | number | boolean; valueType: 'int' | 'float' | 'string' | 'boolean' }
  | { kind: 'Var'; name: string }
  | { kind: 'DigitalRead'; pin: string }
  | { kind: 'AnalogRead'; pin: string }
  | { kind: 'PulseIn'; pin: string; state: IRExpression }
  | { kind: 'SerialReadInt' }
  | { kind: 'Binary'; op: string; left: IRExpression; right: IRExpression }
  | { kind: 'Unary'; op: string; operand: IRExpression }
  | { kind: 'Call'; callee: string; args: IRExpression[] };

export interface IRFunction {
  name: string;
  returnType: string;
  params: Array<{ name: string; dataType: string }>;
  body: IRStatement[];
  nodeId?: string;
}

export interface IRProgram {
  hardware: ResolvedHardwareContract;
  components: IRComponentInstance[];
  pinBindings: IRPinBinding[];
  functions: IRFunction[];
  setup: IRStatement[];
  loop: IRStatement[];
  diagnostics?: CompilerDiagnostic[];
}

export interface LoweredIRComponent {
  instanceId: string;
  packageId: string;
  instanceName: string;
  targetPins: Record<string, string>;
  params: Record<string, string | number | boolean>;
  requiredHeaders: string[];
  requiredLibraries: string[];
  globals: string[];
  setupStatements: string[];
}

export interface LoweredIRProgram {
  ir: IRProgram;
  targetId: string;
  targetCapabilities: string[];
  loweredComponents?: LoweredIRComponent[];
  loweredSetup: IRStatement[];
  loweredLoop: IRStatement[];
  loweredFunctions: IRFunction[];
  diagnostics: CompilerDiagnostic[];
}
