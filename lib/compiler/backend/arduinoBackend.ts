import type { ProgramNode } from '../ast/ast';
import type { ResolvedDependencies } from '../dependencies/types';
import type { LoweredIRProgram } from '../ir/types';
import { BaseCppGenerator, TargetCodegenProfile } from './baseCppGenerator';
import { validateLoweredIRCapabilities } from './capabilities';
import type {
  BackendCapabilities,
  BackendContext,
  BackendDiagnostic,
  CompilerBackend,
  GeneratedCode,
} from './types';

export class ArduinoCppBackend extends BaseCppGenerator implements CompilerBackend {
  public readonly id: string;
  public readonly name: string;
  public readonly targetId: string;
  public readonly capabilities: BackendCapabilities = {
    digitalRead: true,
    digitalWrite: true,
    analogRead: true,
    analogWrite: true,
    pwm: true,
    tone: true,
    pulseIn: true,
    delay: true,
    delayMicroseconds: true,
    uart: true,
    i2c: true,
    spi: true,
  };

  constructor(
    targetId: string = 'arduino_uno',
    name: string = 'Arduino C++ Backend',
    id: string = 'arduino_cpp_backend'
  ) {
    super();
    this.targetId = targetId;
    this.name = name;
    this.id = id;
  }

  protected getTargetProfile(): TargetCodegenProfile {
    return {
      targetId: this.targetId,
      platformLabel: this.targetId === 'arduino_mega' ? 'Arduino Mega 2560' : 'Arduino Uno',
      defaultIncludes: [],
      serialInitLine: '  Serial.begin(9600);',
      useEsp32PinNames: false,
      secondaryFileExtension: '.ino',
    };
  }

  public validate(_program: ProgramNode, _context: BackendContext): BackendDiagnostic[] {
    return [];
  }

  public validateIR(loweredIr: LoweredIRProgram, _context: BackendContext): BackendDiagnostic[] {
    return validateLoweredIRCapabilities(loweredIr, this);
  }

  public generate(program: ProgramNode, context: BackendContext): GeneratedCode {
    return this.generateCppFromAST(program, context, this.getTargetProfile());
  }

  public generateFromIR(
    loweredIr: LoweredIRProgram,
    deps: ResolvedDependencies,
    _context?: BackendContext
  ): GeneratedCode {
    return this.generateCppFromIR(loweredIr, deps, this.getTargetProfile());
  }
}
