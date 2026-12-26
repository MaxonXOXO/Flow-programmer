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

export class ESP32ArduinoBackend extends BaseCppGenerator implements CompilerBackend {
  public readonly id: string = 'esp32_arduino_backend';
  public readonly name: string = 'ESP32 Arduino Backend';
  public readonly targetId: string = 'esp32_arduino';
  public readonly capabilities: BackendCapabilities = {
    digitalRead: true,
    digitalWrite: true,
    analogRead: true,
    analogWrite: false, // ESP32 uses ledc / dacWrite rather than standard analogWrite
    pwm: true,
    tone: true,
    pulseIn: true,
    delay: true,
    delayMicroseconds: true,
    uart: true,
    i2c: true,
    spi: true,
  };

  protected getTargetProfile(): TargetCodegenProfile {
    return {
      targetId: this.targetId,
      platformLabel: 'ESP32 (Arduino Framework)',
      defaultIncludes: ['#include <Arduino.h>'],
      serialInitLine: '  Serial.begin(115200);',
      useEsp32PinNames: true,
      secondaryFileExtension: '.ino',
    };
  }

  protected override emitAnalogWriteStatement(pin: string, val: string, pad: string): string {
    return `${pad}ledcWrite(${pin}, ${val});`;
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
