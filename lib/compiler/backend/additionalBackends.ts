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

abstract class ProfiledCppBackend extends BaseCppGenerator implements CompilerBackend {
  public abstract readonly id: string;
  public abstract readonly name: string;
  public abstract readonly targetId: string;
  public abstract readonly capabilities: BackendCapabilities;

  protected abstract getTargetProfile(): TargetCodegenProfile;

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
      secondaryFileExtension: '.cpp',
    };
  }

  protected override emitEntrypoint(setups: string[], loopCode: string): string[] {
    return [
      '',
      `int main() {`,
      setups.join('\n'),
      `  while (true) {`,
      loopCode
        ? loopCode
            .split('\n')
            .map((l) => `  ${l}`)
            .join('\n')
        : '    // Empty loop',
      `  }`,
      `  return 0;`,
      `}`,
    ];
  }

  protected override emitPinModeStatement(
    pin: string,
    mode: 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP',
    pad: string
  ): string {
    const dir = mode === 'OUTPUT' ? 'GPIO_OUT' : 'GPIO_IN';
    const lines = [`${pad}gpio_init(${pin});`, `${pad}gpio_set_dir(${pin}, ${dir});`];
    if (mode === 'INPUT_PULLUP') {
      lines.push(`${pad}gpio_pull_up(${pin});`);
    }
    return lines.join('\n');
  }

  protected override emitDigitalWriteStatement(pin: string, val: string, pad: string): string {
    const picoVal = val === 'HIGH' ? '1' : val === 'LOW' ? '0' : val;
    return `${pad}gpio_put(${pin}, ${picoVal});`;
  }

  protected override emitAnalogWriteStatement(pin: string, val: string, pad: string): string {
    return `${pad}pwm_set_gpio_level(${pin}, ${val});`;
  }

  protected override emitDelayStatement(dur: string, unit: 'ms' | 'us', pad: string): string {
    return unit === 'us' ? `${pad}sleep_us(${dur});` : `${pad}sleep_ms(${dur});`;
  }

  protected override emitSerialPrintStatement(
    renderedArgs: string[],
    newline: boolean,
    pad: string
  ): string {
    if (renderedArgs.length === 0) {
      return newline ? `${pad}printf("\\n");` : '';
    }
    return renderedArgs
      .map((arg, idx) => {
        const isLast = idx === renderedArgs.length - 1;
        const nl = isLast && newline ? '\\n' : '';
        return `${pad}printf("%s${nl}", String(${arg}));`;
      })
      .join('\n');
  }

  protected override emitDigitalReadExpression(pin: string): string {
    return `gpio_get(${pin})`;
  }

  protected override emitAnalogReadExpression(_pin: string): string {
    return `adc_read()`;
  }

  protected override emitSerialReadIntExpression(): string {
    return `getchar()`;
  }

  protected override emitAstCallExpression(callee: string, argsCode: string): string {
    if (callee === 'delay') return `sleep_ms(${argsCode})`;
    if (callee === 'delayMicroseconds') return `sleep_us(${argsCode})`;
    if (callee === 'digitalRead') return `gpio_get(${argsCode})`;
    if (callee === 'digitalWrite') return `gpio_put(${argsCode})`;
    return `${callee}(${argsCode})`;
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
      serialInitLine: '',
      useEsp32PinNames: true,
      secondaryFileExtension: '.cpp',
    };
  }
}
