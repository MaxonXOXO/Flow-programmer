import type { ProgramNode } from '../ast/ast';
import type { ResolvedDependencies } from '../dependencies/types';
import type { LoweredIRProgram } from '../ir/types';
import { BaseCppGenerator, TargetCodegenProfile } from './baseCppGenerator';
import type {
  BackendCapabilities,
  BackendContext,
  BackendDiagnostic,
  CompilerBackend,
  GeneratedCode,
} from './types';

abstract class ProfiledCppBackend extends BaseCppGenerator implements CompilerBackend {
  public abstract readonly id: string;
  public abstract readonly name: string;
  public abstract readonly targetId: string;
  public abstract readonly capabilities: BackendCapabilities;

  protected abstract getTargetProfile(): TargetCodegenProfile;

  public validate(_program: ProgramNode, _context: BackendContext): BackendDiagnostic[] {
    return [];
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

export class ESP8266ArduinoBackend extends ProfiledCppBackend {
  public readonly id = 'esp8266_arduino_backend';
  public readonly name = 'ESP8266 Arduino Backend';
  public readonly targetId = 'esp8266_arduino';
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

  protected getTargetProfile(): TargetCodegenProfile {
    return {
      targetId: this.targetId,
      platformLabel: 'ESP8266 (Arduino Framework)',
      defaultIncludes: ['#include <Arduino.h>'],
      serialInitLine: '  Serial.begin(115200);',
      useEsp32PinNames: true,
      secondaryFileExtension: '.ino',
    };
  }
}

export class STM32ArduinoBackend extends ProfiledCppBackend {
  public readonly id = 'stm32_arduino_backend';
  public readonly name = 'STM32 Arduino Backend';
  public readonly targetId = 'stm32_arduino';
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

  protected getTargetProfile(): TargetCodegenProfile {
    return {
      targetId: this.targetId,
      platformLabel: 'STM32 (Arduino Framework)',
      defaultIncludes: ['#include <Arduino.h>'],
      serialInitLine: '  Serial.begin(115200);',
      useEsp32PinNames: true,
      secondaryFileExtension: '.ino',
    };
  }
}

export class PicoSdkBackend extends ProfiledCppBackend {
  public readonly id = 'pico_sdk_backend';
  public readonly name = 'Raspberry Pi Pico C/C++ SDK Backend';
  public readonly targetId = 'pico_sdk';
  public readonly capabilities: BackendCapabilities = {
    digitalRead: true,
    digitalWrite: true,
    analogRead: true,
    analogWrite: false, // RP2040 SDK uses hardware_pwm rather than Arduino analogWrite
    pwm: true,
    tone: false,
    pulseIn: false,
    delay: true,
    delayMicroseconds: true,
    uart: true,
    i2c: true,
    spi: true,
  };

  protected getTargetProfile(): TargetCodegenProfile {
    return {
      targetId: this.targetId,
      platformLabel: 'Raspberry Pi Pico (C/C++ SDK)',
      defaultIncludes: ['#include "pico/stdlib.h"'],
      serialInitLine: '  stdio_init_all();',
      useEsp32PinNames: true,
      isPicoSdk: true,
      secondaryFileExtension: '.cpp',
    };
  }
}

export class GenericCppBackend extends ProfiledCppBackend {
  public readonly id = 'generic_cpp_backend';
  public readonly name = 'Generic C++ Backend';
  public readonly targetId = 'generic';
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

  protected getTargetProfile(): TargetCodegenProfile {
    return {
      targetId: this.targetId,
      platformLabel: 'Generic Universal Target',
      defaultIncludes: [],
      serialInitLine: '  Serial.begin(9600);',
      useEsp32PinNames: true,
      secondaryFileExtension: '.ino',
    };
  }
}
