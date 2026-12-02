import { getBoard, getTarget, pinSupports } from '../../registry/boards';
import type { CanonicalBoardDefinition, TargetDefinition } from '../../registry/boards/types';
import { createDiagnostic, errorDiagnostic, infoDiagnostic, warningDiagnostic } from '../diagnostics';
import type { CompilerDiagnostic } from '../diagnostics/types';
import type {
  IRExpression,
  IRFunction,
  IRProgram,
  IRStatement,
  LoweredIRProgram,
} from './types';

function resolveBoardPinId(board: CanonicalBoardDefinition, rawPin: string): string | undefined {
  const trimmed = rawPin.trim();
  if (!trimmed) return undefined;
  if (board.pins[trimmed]) return trimmed;

  if (/^\d+$/.test(trimmed)) {
    const candidates = [`D${trimmed}`, `GPIO${trimmed}`, `GP${trimmed}`, `IO${trimmed}`];
    for (const c of candidates) {
      if (board.pins[c]) return c;
    }
  }

  const upper = trimmed.toUpperCase();
  for (const key of Object.keys(board.pins)) {
    if (key.toUpperCase() === upper) return key;
  }
  return undefined;
}

function formatNumericPinForTarget(rawPin: string, architecture: string): string {
  const trimmed = rawPin.trim();
  if (/^D\d+$/i.test(trimmed)) return trimmed.slice(1);
  if (architecture.startsWith('xtensa') && /^GPIO\d+$/i.test(trimmed)) return trimmed.slice(4);
  return trimmed;
}

function createPinExpr(pinStr: string): IRExpression {
  if (/^\d+$/.test(pinStr)) {
    return { kind: 'Literal', value: Number(pinStr), valueType: 'int' };
  }
  return { kind: 'Var', name: pinStr };
}

/**
 * Lowers a target-independent IRProgram for a concrete TargetDefinition.
 * Performs target-specific lowering (such as ESP32 LEDC PWM lowering) and
 * emits structured lowering diagnostics for unsupported target capabilities or pins.
 */
export function lowerIRForTarget(
  ir: IRProgram,
  targetDef?: TargetDefinition
): LoweredIRProgram {
  const diagnostics: CompilerDiagnostic[] = [];
  const resolvedTarget = targetDef ?? getTarget(ir.hardware.targetId);

  if (!resolvedTarget) {
    diagnostics.push(
      errorDiagnostic(
        'lowering',
        'LOWERING_TARGET_UNKNOWN',
        `Unrecognized target "${ir.hardware.targetId}". Cannot lower IR without a registered TargetDefinition.`
      )
    );
    return {
      ir,
      targetId: ir.hardware.targetId,
      targetCapabilities: [],
      loweredSetup: [...ir.setup],
      loweredLoop: [...ir.loop],
      loweredFunctions: [...ir.functions],
      diagnostics,
    };
  }

  const targetId = resolvedTarget.id;
  const targetCapabilities = [...resolvedTarget.capabilities];
  const board = getBoard(ir.hardware.boardId);

  const usesLedcPwm = targetCapabilities.includes('ledc_pwm') || targetId === 'esp32_arduino';
  const hasAdc =
    targetCapabilities.includes('adc') ||
    targetCapabilities.includes('adc_10bit') ||
    targetCapabilities.includes('adc_12bit');
  const hasGpio = targetCapabilities.includes('gpio');
  const isArduinoCore = resolvedTarget.defaultCompiler === 'arduino_cpp' || resolvedTarget.supportedCompilers.includes('arduino_cpp');
  const isNativeNonArduino = resolvedTarget.defaultCompiler !== 'arduino_cpp';

  // Validate component header / bus requirements against target capabilities
  for (const comp of ir.components) {
    for (const rawInc of comp.requiredHeaders) {
      const inc = rawInc.replace(/^#include\s*[<"]?|[>"]?$/g, '').trim();
      if (inc === 'Wire.h' && !targetCapabilities.includes('hardware_i2c') && !targetCapabilities.includes('i2c')) {
        diagnostics.push(
          errorDiagnostic(
            'lowering',
            'LOWERING_CAPABILITY_UNSUPPORTED',
            `Component "${comp.instanceName}" requires I2C ("${inc}"), which is not advertised by target "${resolvedTarget.name}".`,
            { componentId: comp.instanceId, packageId: comp.packageId }
          )
        );
      } else if (inc === 'SPI.h' && !targetCapabilities.includes('hardware_spi') && !targetCapabilities.includes('spi')) {
        diagnostics.push(
          errorDiagnostic(
            'lowering',
            'LOWERING_CAPABILITY_UNSUPPORTED',
            `Component "${comp.instanceName}" requires SPI ("${inc}"), which is not advertised by target "${resolvedTarget.name}".`,
            { componentId: comp.instanceId, packageId: comp.packageId }
          )
        );
      } else if (inc === 'EEPROM.h' && !targetCapabilities.includes('eeprom')) {
        diagnostics.push(
          warningDiagnostic(
            'lowering',
            'LOWERING_EEPROM_UNSUPPORTED',
            `Component "${comp.instanceName}" includes "${inc}", which is not natively supported on target "${resolvedTarget.name}".`,
            { componentId: comp.instanceId, packageId: comp.packageId }
          )
        );
      } else if (inc === 'WiFi.h' && !targetCapabilities.includes('wifi')) {
        diagnostics.push(
          errorDiagnostic(
            'lowering',
            'LOWERING_CAPABILITY_UNSUPPORTED',
            `Component "${comp.instanceName}" requires WiFi ("${inc}"), which is not supported by target "${resolvedTarget.name}".`,
            { componentId: comp.instanceId, packageId: comp.packageId }
          )
        );
      } else if (inc === 'BLEDevice.h' && !targetCapabilities.includes('ble')) {
        diagnostics.push(
          errorDiagnostic(
            'lowering',
            'LOWERING_CAPABILITY_UNSUPPORTED',
            `Component "${comp.instanceName}" requires BLE ("${inc}"), which is not supported by target "${resolvedTarget.name}".`,
            { componentId: comp.instanceId, packageId: comp.packageId }
          )
        );
      }
    }
  }

  // Track deterministic LEDC channel allocation for ESP32 targets
  const ledcPinToChannel = new Map<string, number>();
  const ledcSetupStatements: IRStatement[] = [];
  const ledcAttachedPins = new Set<string>();
  const MAX_LEDC_CHANNELS = 16;

  const checkExpressionCapabilities = (expr: IRExpression, nodeId?: string) => {
    switch (expr.kind) {
      case 'AnalogRead': {
        if (!hasAdc) {
          diagnostics.push(
            errorDiagnostic(
              'lowering',
              'LOWERING_ADC_UNSUPPORTED',
              `Target "${resolvedTarget.name}" does not advertise ADC capability for analogRead(${expr.pin}).`,
              nodeId ? { nodeId, pinId: expr.pin } : { pinId: expr.pin }
            )
          );
        } else if (board && expr.pin) {
          const resolvedPin = resolveBoardPinId(board, expr.pin);
          if (!resolvedPin || (!pinSupports(board.id, resolvedPin, 'analog') && !pinSupports(board.id, resolvedPin, 'analog_in'))) {
            diagnostics.push(
              errorDiagnostic(
                'lowering',
                'LOWERING_PIN_NO_ANALOG',
                `Pin "${expr.pin}" does not support analog input on board "${board.name}".`,
                nodeId ? { nodeId, pinId: expr.pin } : { pinId: expr.pin }
              )
            );
          }
        }
        break;
      }
      case 'DigitalRead': {
        if (!hasGpio) {
          diagnostics.push(
            errorDiagnostic(
              'lowering',
              'LOWERING_GPIO_UNSUPPORTED',
              `Target "${resolvedTarget.name}" does not advertise GPIO capability.`,
              nodeId ? { nodeId, pinId: expr.pin } : { pinId: expr.pin }
            )
          );
        } else if (board && expr.pin) {
          const resolvedPin = resolveBoardPinId(board, expr.pin);
          if (!resolvedPin || !pinSupports(board.id, resolvedPin, 'digital_in')) {
            diagnostics.push(
              errorDiagnostic(
                'lowering',
                'LOWERING_PIN_NO_DIGITAL',
                `Pin "${expr.pin}" does not support digital input on board "${board.name}".`,
                nodeId ? { nodeId, pinId: expr.pin } : { pinId: expr.pin }
              )
            );
          }
        }
        break;
      }
      case 'PulseIn': {
        if (isNativeNonArduino) {
          diagnostics.push(
            errorDiagnostic(
              'lowering',
              'LOWERING_PULSEIN_UNSUPPORTED',
              `Arduino pulseIn() is not supported by native target "${resolvedTarget.name}".`,
              nodeId ? { nodeId, pinId: expr.pin } : { pinId: expr.pin }
            )
          );
        }
        checkExpressionCapabilities(expr.state, nodeId);
        break;
      }
      case 'Binary':
        checkExpressionCapabilities(expr.left, nodeId);
        checkExpressionCapabilities(expr.right, nodeId);
        break;
      case 'Unary':
        checkExpressionCapabilities(expr.operand, nodeId);
        break;
      case 'Call':
        if ((expr.callee === 'tone' || expr.callee === 'noTone') && isNativeNonArduino) {
          diagnostics.push(
            errorDiagnostic(
              'lowering',
              'LOWERING_TONE_UNSUPPORTED',
              `Arduino ${expr.callee}() is not supported on native target "${resolvedTarget.name}".`,
              nodeId ? { nodeId } : undefined
            )
          );
        }
        expr.args.forEach(arg => checkExpressionCapabilities(arg, nodeId));
        break;
      case 'Literal':
      case 'Var':
      case 'SerialReadInt':
        break;
    }
  };

  const lowerStatement = (stmt: IRStatement): IRStatement => {
    switch (stmt.kind) {
      case 'VarDecl':
        checkExpressionCapabilities(stmt.init, stmt.nodeId);
        return stmt;

      case 'Assign':
        checkExpressionCapabilities(stmt.value, stmt.nodeId);
        return stmt;

      case 'PinMode': {
        if (board && stmt.pin) {
          const resolvedPin = resolveBoardPinId(board, stmt.pin);
          if (resolvedPin) {
            const reqCap = stmt.mode === 'OUTPUT' ? 'digital_out' : 'digital_in';
            if (!pinSupports(board.id, resolvedPin, reqCap)) {
              diagnostics.push(
                errorDiagnostic(
                  'lowering',
                  'LOWERING_PIN_NO_DIGITAL',
                  `Pin "${stmt.pin}" does not support ${stmt.mode} mode on board "${board.name}".`,
                  stmt.nodeId ? { nodeId: stmt.nodeId, pinId: stmt.pin } : { pinId: stmt.pin }
                )
              );
            }
          }
        }
        return stmt;
      }

      case 'DigitalWrite': {
        checkExpressionCapabilities(stmt.value, stmt.nodeId);
        if (board && stmt.pin) {
          const resolvedPin = resolveBoardPinId(board, stmt.pin);
          if (!resolvedPin || !pinSupports(board.id, resolvedPin, 'digital_out')) {
            diagnostics.push(
              errorDiagnostic(
                'lowering',
                'LOWERING_PIN_NO_DIGITAL',
                `Pin "${stmt.pin}" does not support digital output on board "${board.name}".`,
                stmt.nodeId ? { nodeId: stmt.nodeId, pinId: stmt.pin } : { pinId: stmt.pin }
              )
            );
          }
        }
        return stmt;
      }

      case 'AnalogWrite': {
        checkExpressionCapabilities(stmt.value, stmt.nodeId);
        if (board && stmt.pin) {
          const resolvedPin = resolveBoardPinId(board, stmt.pin);
          if (!resolvedPin || (!pinSupports(board.id, resolvedPin, 'pwm') && !pinSupports(board.id, resolvedPin, 'dac'))) {
            diagnostics.push(
              errorDiagnostic(
                'lowering',
                'LOWERING_PIN_NO_PWM',
                `Pin "${stmt.pin}" does not support PWM output on board "${board.name}".`,
                stmt.nodeId ? { nodeId: stmt.nodeId, pinId: stmt.pin } : { pinId: stmt.pin }
              )
            );
          }
        }

        if (usesLedcPwm) {
          const normalizedPin = formatNumericPinForTarget(stmt.pin, ir.hardware.architecture);
          let channel = ledcPinToChannel.get(normalizedPin);
          if (channel === undefined) {
            channel = ledcPinToChannel.size;
            if (channel >= MAX_LEDC_CHANNELS) {
              diagnostics.push(
                errorDiagnostic(
                  'lowering',
                  'LOWERING_LEDC_CHANNELS_EXHAUSTED',
                  `ESP32 LEDC PWM channel limit (${MAX_LEDC_CHANNELS}) exceeded when lowering AnalogWrite on pin "${stmt.pin}".`,
                  stmt.nodeId ? { nodeId: stmt.nodeId, pinId: stmt.pin } : { pinId: stmt.pin }
                )
              );
              return stmt;
            }
            ledcPinToChannel.set(normalizedPin, channel);
            ledcAttachedPins.add(normalizedPin);

            ledcSetupStatements.push({
              kind: 'Expr',
              expression: {
                kind: 'Call',
                callee: 'ledcSetup',
                args: [
                  { kind: 'Literal', value: channel, valueType: 'int' },
                  { kind: 'Literal', value: 5000, valueType: 'int' },
                  { kind: 'Literal', value: 8, valueType: 'int' },
                ],
              },
              ...(stmt.nodeId ? { nodeId: stmt.nodeId } : {}),
            });
            ledcSetupStatements.push({
              kind: 'Expr',
              expression: {
                kind: 'Call',
                callee: 'ledcAttachPin',
                args: [
                  createPinExpr(normalizedPin),
                  { kind: 'Literal', value: channel, valueType: 'int' },
                ],
              },
              ...(stmt.nodeId ? { nodeId: stmt.nodeId } : {}),
            });

            diagnostics.push(
              infoDiagnostic(
                'lowering',
                'LOWERING_ESP32_LEDC_PWM',
                `Lowered AnalogWrite on pin "${stmt.pin}" to ESP32 LEDC channel ${channel}.`,
                stmt.nodeId ? { nodeId: stmt.nodeId, pinId: stmt.pin } : { pinId: stmt.pin }
              )
            );
          }

          return {
            kind: 'Expr',
            expression: {
              kind: 'Call',
              callee: 'ledcWrite',
              args: [
                { kind: 'Literal', value: channel, valueType: 'int' },
                stmt.value,
              ],
            },
            ...(stmt.nodeId ? { nodeId: stmt.nodeId } : {}),
          };
        }

        if (!isArduinoCore && !targetCapabilities.includes('pwm')) {
          diagnostics.push(
            createDiagnostic(
              'error',
              'lowering',
              'LOWERING_PWM_UNSUPPORTED',
              `Target "${resolvedTarget.name}" does not support Arduino analogWrite() PWM lowering.`,
              stmt.nodeId ? { nodeId: stmt.nodeId, pinId: stmt.pin } : { pinId: stmt.pin }
            )
          );
        }

        return stmt;
      }

      case 'Delay':
        checkExpressionCapabilities(stmt.duration, stmt.nodeId);
        return stmt;

      case 'SerialPrint':
        stmt.args.forEach(arg => checkExpressionCapabilities(arg, stmt.nodeId));
        return stmt;

      case 'PeripheralOp':
        stmt.args.forEach(arg => checkExpressionCapabilities(arg, stmt.nodeId));
        return stmt;

      case 'If':
        checkExpressionCapabilities(stmt.condition, stmt.nodeId);
        return {
          ...stmt,
          thenBody: stmt.thenBody.map(lowerStatement),
          ...(stmt.elseBody ? { elseBody: stmt.elseBody.map(lowerStatement) } : {}),
        };

      case 'For': {
        const loweredInit = lowerStatement(stmt.init);
        checkExpressionCapabilities(stmt.condition, stmt.nodeId);
        let loweredUpdate = stmt.update;
        if ('kind' in stmt.update && stmt.update.kind === 'Assign') {
          loweredUpdate = lowerStatement(stmt.update);
        } else {
          checkExpressionCapabilities(stmt.update as IRExpression, stmt.nodeId);
        }
        return {
          ...stmt,
          init: loweredInit,
          update: loweredUpdate,
          body: stmt.body.map(lowerStatement),
        };
      }

      case 'Return':
        if (stmt.value) checkExpressionCapabilities(stmt.value, stmt.nodeId);
        return stmt;

      case 'Expr':
        checkExpressionCapabilities(stmt.expression, stmt.nodeId);
        return stmt;
    }
  };

  const initialLoweredSetup = ir.setup.map(lowerStatement);
  const loweredLoop = ir.loop.map(lowerStatement);
  const loweredFunctions: IRFunction[] = ir.functions.map(fn => ({
    ...fn,
    body: fn.body.map(lowerStatement),
  }));

  // Remove redundant PinMode(pin, 'OUTPUT') when ESP32 LEDC attached the pin
  const filteredSetup = initialLoweredSetup.filter(s => {
    if (s.kind === 'PinMode' && s.mode === 'OUTPUT') {
      const norm = formatNumericPinForTarget(s.pin, ir.hardware.architecture);
      if (ledcAttachedPins.has(norm)) {
        return false;
      }
    }
    return true;
  });

  const loweredSetup = [...filteredSetup, ...ledcSetupStatements];

  return {
    ir,
    targetId,
    targetCapabilities,
    loweredSetup,
    loweredLoop,
    loweredFunctions,
    diagnostics,
  };
}
