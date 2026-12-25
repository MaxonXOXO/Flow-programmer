import {
  CompilerDiagnostic,
  errorDiagnostic,
  warningDiagnostic,
} from '../diagnostics';
import type {
  IRExpression,
  IRFunction,
  IRPinBinding,
  IRStatement,
  LoweredIRProgram,
} from '../ir/types';
import { getBoard, getTarget } from '../../registry/boards';
import type { TargetDefinition } from '../../registry/boards/types';
import { getComponentPackage } from '../../registry/components';
import { resolvePackageImplementation } from '../packages';
import type { ResolvedDependencies, ResolvedLibraryDependency } from './types';

const POWER_SIGNALS = new Set([
  'power',
  'power_5v',
  'power_3v3',
  'power_vin',
  'ground',
  'gnd',
  'vcc',
  'vdd',
  'vss',
  'vin',
]);

const I2C_SIGNALS = new Set(['i2c', 'i2c_sda', 'i2c_scl', 'sda', 'scl']);
const SPI_SHARED_SIGNALS = new Set(['spi', 'spi_mosi', 'spi_miso', 'spi_sck', 'mosi', 'miso', 'sck']);
const SPI_CS_PIN_NAMES = new Set(['cs', 'csn', 'ss', 'spi_cs']);

const ARDUINO_SPECIFIC_HEADERS = new Set([
  'Arduino.h',
  'SoftwareSerial.h',
  'Servo.h',
  'Wire.h',
  'SPI.h',
  'LiquidCrystal_I2C.h',
  'Adafruit_GFX.h',
  'Adafruit_SSD1306.h',
  'DHT.h',
  'RF24.h',
  'nRF24L01.h',
]);

/**
 * Normalizes a header or include string into a canonical `#include <...>` or `#include "..."` directive.
 */
export function normalizeIncludeDirective(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  if (/^#include\s+/.test(trimmed)) {
    const rest = trimmed.replace(/^#include\s+/, '').trim();
    if (rest.startsWith('"') && rest.endsWith('"')) {
      return `#include "${rest.slice(1, -1).trim()}"`;
    }
    if (rest.startsWith('<') && rest.endsWith('>')) {
      return `#include <${rest.slice(1, -1).trim()}>`;
    }
    return `#include <${rest}>`;
  }

  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return `#include "${trimmed.slice(1, -1).trim()}"`;
  }
  if (trimmed.startsWith('<') && trimmed.endsWith('>')) {
    return `#include <${trimmed.slice(1, -1).trim()}>`;
  }
  return `#include <${trimmed}>`;
}

/**
 * Extracts the bare header path from an `#include` directive.
 */
export function extractHeaderName(directiveOrHeader: string): string {
  return directiveOrHeader
    .trim()
    .replace(/^#include\s+/, '')
    .replace(/^["<]|["'>]$/g, '')
    .trim();
}

/**
 * Parses a library specification (`"LibName"` or `"LibName@1.2.3"`) into a structured dependency.
 */
export function parseLibraryDependency(
  raw: string,
  source?: string
): ResolvedLibraryDependency | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  const atIndex = trimmed.lastIndexOf('@');
  if (atIndex > 0) {
    const name = trimmed.slice(0, atIndex).trim();
    const version = trimmed.slice(atIndex + 1).trim();
    if (!name) return undefined;
    return {
      name,
      ...(version ? { version } : {}),
      ...(source ? { source } : {}),
    };
  }

  return {
    name: trimmed,
    ...(source ? { source } : {}),
  };
}

function isPowerPinBinding(binding: IRPinBinding): boolean {
  const sig = (binding.signal || '').toLowerCase();
  const compPin = (binding.componentPin || '').toLowerCase();
  const boardPin = (binding.boardPin || '').toLowerCase();
  return (
    POWER_SIGNALS.has(sig) ||
    POWER_SIGNALS.has(compPin) ||
    ['gnd', 'vcc', '5v', '3.3v', '3v3', 'vin'].includes(boardPin)
  );
}

function normalizeBoardPinKey(pin: string): string {
  const trimmed = pin.trim().toUpperCase();
  if (/^D\d+$/.test(trimmed)) {
    return trimmed.slice(1);
  }
  return trimmed;
}

function getBindingBusKind(binding: IRPinBinding): 'i2c' | 'spi_bus' | 'spi_cs' | 'uart' | 'gpio' {
  const sig = (binding.signal || '').toLowerCase();
  const compPin = (binding.componentPin || '').toLowerCase();

  if (I2C_SIGNALS.has(sig) || compPin === 'sda' || compPin === 'scl') {
    return 'i2c';
  }
  if (SPI_CS_PIN_NAMES.has(sig) || SPI_CS_PIN_NAMES.has(compPin) || compPin === 'ce') {
    return 'spi_cs';
  }
  if (SPI_SHARED_SIGNALS.has(sig) || ['mosi', 'miso', 'sck'].includes(compPin)) {
    return 'spi_bus';
  }
  if (sig.includes('uart') || compPin === 'tx' || compPin === 'rx') {
    return 'uart';
  }
  return 'gpio';
}

function scanExpressionRequirements(expr: IRExpression | undefined, reqs: Set<string>): void {
  if (!expr) return;
  switch (expr.kind) {
    case 'DigitalRead':
      reqs.add('gpio');
      break;
    case 'AnalogRead':
      reqs.add('adc');
      break;
    case 'PulseIn':
      reqs.add('gpio');
      reqs.add('pulse_timing');
      scanExpressionRequirements(expr.state, reqs);
      break;
    case 'SerialReadInt':
      reqs.add('uart');
      break;
    case 'Binary':
      scanExpressionRequirements(expr.left, reqs);
      scanExpressionRequirements(expr.right, reqs);
      break;
    case 'Unary':
      scanExpressionRequirements(expr.operand, reqs);
      break;
    case 'Call': {
      const callee = expr.callee.toLowerCase();
      if (callee === 'analogread') reqs.add('adc');
      if (callee === 'analogwrite' || callee.startsWith('ledc')) reqs.add('pwm');
      if (callee === 'digitalread' || callee === 'digitalwrite' || callee === 'pinmode') reqs.add('gpio');
      if (callee === 'pulsein') reqs.add('pulse_timing');
      if (callee.startsWith('serial')) reqs.add('uart');
      if (callee.startsWith('wire')) reqs.add('i2c');
      if (callee.startsWith('spi')) reqs.add('spi');
      if (callee === 'tone' || callee === 'notone') reqs.add('tone');
      expr.args.forEach((arg) => scanExpressionRequirements(arg, reqs));
      break;
    }
    case 'Literal':
    case 'Var':
      break;
  }
}

function scanStatementRequirements(stmt: IRStatement | undefined, reqs: Set<string>): void {
  if (!stmt) return;
  switch (stmt.kind) {
    case 'VarDecl':
      scanExpressionRequirements(stmt.init, reqs);
      break;
    case 'Assign':
      scanExpressionRequirements(stmt.value, reqs);
      break;
    case 'PinMode':
    case 'DigitalWrite':
      reqs.add('gpio');
      if (stmt.kind === 'DigitalWrite') {
        scanExpressionRequirements(stmt.value, reqs);
      }
      break;
    case 'AnalogWrite':
      reqs.add('pwm');
      scanExpressionRequirements(stmt.value, reqs);
      break;
    case 'Delay':
      reqs.add('timing');
      scanExpressionRequirements(stmt.duration, reqs);
      break;
    case 'SerialPrint':
      reqs.add('uart');
      stmt.args.forEach((a) => scanExpressionRequirements(a, reqs));
      break;
    case 'PeripheralOp': {
      const op = stmt.op.toLowerCase();
      if (op.includes('ledc')) reqs.add('ledc');
      if (op.includes('pwm') || op.includes('servo')) reqs.add('pwm');
      if (op.includes('i2c') || op.includes('wire')) reqs.add('i2c');
      if (op.includes('spi')) reqs.add('spi');
      if (op.includes('uart') || op.includes('serial')) reqs.add('uart');
      if (op.includes('tone')) reqs.add('tone');
      stmt.args.forEach((a) => scanExpressionRequirements(a, reqs));
      break;
    }
    case 'If':
      scanExpressionRequirements(stmt.condition, reqs);
      stmt.thenBody.forEach((s) => scanStatementRequirements(s, reqs));
      stmt.elseBody?.forEach((s) => scanStatementRequirements(s, reqs));
      break;
    case 'For':
      scanStatementRequirements(stmt.init, reqs);
      scanExpressionRequirements(stmt.condition, reqs);
      if ('kind' in stmt.update && (stmt.update as IRStatement).kind !== undefined) {
        const u = stmt.update as IRStatement | IRExpression;
        if (
          u.kind === 'Assign' ||
          u.kind === 'VarDecl' ||
          u.kind === 'Expr'
        ) {
          scanStatementRequirements(u as IRStatement, reqs);
        } else {
          scanExpressionRequirements(u as IRExpression, reqs);
        }
      }
      stmt.body.forEach((s) => scanStatementRequirements(s, reqs));
      break;
    case 'Return':
      scanExpressionRequirements(stmt.value, reqs);
      break;
    case 'Expr':
      scanExpressionRequirements(stmt.expression, reqs);
      break;
  }
}

function scanFunctionsRequirements(fns: IRFunction[], reqs: Set<string>): void {
  fns.forEach((fn) => fn.body.forEach((s) => scanStatementRequirements(s, reqs)));
}

/**
 * Central deterministic dependency resolver.
 * - Deduplicates includes, libraries, and runtime requirements from lowered IR and canonical component definitions.
 * - Detects library version conflicts, target header incompatibilities, and GPIO/bus/address conflicts.
 * - Never inserts ad-hoc third-party library strings.
 */
export function resolveDependencies(
  loweredIr: LoweredIRProgram,
  targetDef?: TargetDefinition
): ResolvedDependencies {
  const diagnostics: CompilerDiagnostic[] = [];
  const targetId = loweredIr.targetId || loweredIr.ir.hardware.targetId;
  const resolvedTarget = targetDef || getTarget(targetId);
  const board = getBoard(loweredIr.ir.hardware.boardId);

  const includeSet = new Set<string>();
  const runtimeRequirements = new Set<string>();
  const libraryMap = new Map<string, ResolvedLibraryDependency>();

  // 1. Target framework core headers (strictly from resolved target contract)
  const effectiveCompiler = resolvedTarget?.defaultCompiler || '';
  if (
    targetId === 'esp32_arduino' ||
    targetId === 'esp8266_arduino' ||
    targetId === 'stm32_arduino'
  ) {
    includeSet.add('#include <Arduino.h>');
  } else if (targetId === 'pico_sdk' || effectiveCompiler === 'pico_sdk') {
    includeSet.add('#include "pico/stdlib.h"');
  } else if (targetId === 'esp32_idf' || effectiveCompiler === 'esp_idf') {
    includeSet.add('#include "freertos/FreeRTOS.h"');
    includeSet.add('#include "freertos/task.h"');
  }

  // 2. Collect component headers & libraries deterministically (sorted by instanceName)
  const activeComponents = loweredIr.loweredComponents ?? loweredIr.ir.components ?? [];
  const sortedComponents = [...activeComponents].sort((a, b) =>
    a.instanceName.localeCompare(b.instanceName)
  );

  for (const comp of sortedComponents) {
    const headerCandidates: string[] = [...(comp.requiredHeaders || [])];

    // If IR component omitted requiredHeaders, consult canonical package definition declaratively
    if (headerCandidates.length === 0 && comp.packageId && getComponentPackage(comp.packageId)) {
      try {
        const impl = resolvePackageImplementation(comp.packageId, targetId);
        if (impl.dependencies?.includes) {
          headerCandidates.push(...impl.dependencies.includes);
        }
      } catch {
        // Unregistered/unsupported target handled at package/lowering stages
      }
    }

    for (const rawInc of headerCandidates) {
      const normalized = normalizeIncludeDirective(rawInc);
      if (!normalized) continue;
      includeSet.add(normalized);

      const headerName = extractHeaderName(normalized);
      if (headerName === 'Wire.h') runtimeRequirements.add('i2c');
      if (headerName === 'SPI.h') runtimeRequirements.add('spi');
      if (headerName === 'SoftwareSerial.h') runtimeRequirements.add('uart');
      if (headerName === 'Servo.h') runtimeRequirements.add('pwm');

      // Check target/framework header compatibility
      if (
        (targetId === 'pico_sdk' || targetId === 'esp32_idf' || targetId === 'stm32_hal') &&
        ARDUINO_SPECIFIC_HEADERS.has(headerName)
      ) {
        diagnostics.push(
          errorDiagnostic(
            'dependencies',
            'DEPENDENCY_TARGET_INCOMPATIBLE',
            `Header "${headerName}" required by component "${comp.instanceName}" (${comp.packageId}) is incompatible with non-Arduino target "${targetId}".`,
            { componentId: comp.instanceId, packageId: comp.packageId },
            `Use a target-native implementation or select an Arduino-compatible target.`
          )
        );
      } else if (targetId === 'esp32_arduino' && (headerName === 'Servo.h' || headerName === 'SoftwareSerial.h')) {
        diagnostics.push(
          warningDiagnostic(
            'dependencies',
            'DEPENDENCY_TARGET_HEADER_COMPATIBILITY',
            `Header "${headerName}" required by "${comp.instanceName}" may require target-specific replacement on "${targetId}" (e.g., ESP32Servo or HardwareSerial).`,
            { componentId: comp.instanceId, packageId: comp.packageId }
          )
        );
      }
    }

    for (const rawLib of comp.requiredLibraries || []) {
      const parsed = parseLibraryDependency(rawLib, comp.packageId);
      if (!parsed) continue;
      const key = parsed.name.toLowerCase();
      const existing = libraryMap.get(key);

      if (!existing) {
        libraryMap.set(key, parsed);
      } else if (existing.version && parsed.version && existing.version !== parsed.version) {
        diagnostics.push(
          errorDiagnostic(
            'dependencies',
            'DEPENDENCY_LIBRARY_VERSION_CONFLICT',
            `Library version conflict for "${parsed.name}": "${existing.version}" (from ${existing.source || 'component'}) vs "${parsed.version}" (from ${comp.packageId}).`,
            { componentId: comp.instanceId, packageId: comp.packageId }
          )
        );
      } else if (!existing.version && parsed.version) {
        libraryMap.set(key, { ...existing, version: parsed.version });
      }
    }
  }

  // 3. Scan lowered IR statements & functions for runtime requirements
  const setupStmts =
    loweredIr.loweredSetup.length > 0 ? loweredIr.loweredSetup : loweredIr.ir.setup;
  const loopStmts =
    loweredIr.loweredLoop.length > 0 ? loweredIr.loweredLoop : loweredIr.ir.loop;
  const fnDefs =
    loweredIr.loweredFunctions.length > 0 ? loweredIr.loweredFunctions : loweredIr.ir.functions;

  setupStmts.forEach((s) => scanStatementRequirements(s, runtimeRequirements));
  loopStmts.forEach((s) => scanStatementRequirements(s, runtimeRequirements));
  scanFunctionsRequirements(fnDefs, runtimeRequirements);

  if (runtimeRequirements.has('pwm') && targetId === 'pico_sdk') {
    includeSet.add('#include "hardware/pwm.h"');
  }
  if (runtimeRequirements.has('adc') && targetId === 'pico_sdk') {
    includeSet.add('#include "hardware/adc.h"');
  }

  // 4. Detect physical pin & bus conflicts across IRPinBindings
  const pinUsageMap = new Map<string, Array<{ binding: IRPinBinding; busKind: ReturnType<typeof getBindingBusKind> }>>();
  const sortedBindings = [...(loweredIr.ir.pinBindings || [])].sort((a, b) =>
    `${a.boardPin}:${a.instanceName}:${a.componentPin}`.localeCompare(
      `${b.boardPin}:${b.instanceName}:${b.componentPin}`
    )
  );

  for (const binding of sortedBindings) {
    if (isPowerPinBinding(binding)) continue;

    const busKind = getBindingBusKind(binding);
    if (busKind === 'i2c') runtimeRequirements.add('i2c');
    if (busKind === 'spi_bus' || busKind === 'spi_cs') runtimeRequirements.add('spi');
    if (busKind === 'uart') runtimeRequirements.add('uart');

    const pinKey = normalizeBoardPinKey(binding.boardPin);
    const list = pinUsageMap.get(pinKey) || [];
    list.push({ binding, busKind });
    pinUsageMap.set(pinKey, list);
  }

  for (const [pinKey, usages] of pinUsageMap.entries()) {
    // Only check conflicts between DISTINCT component instances
    const distinctInstances = new Set(usages.map((u) => u.binding.componentInstanceId));
    if (distinctInstances.size <= 1) continue;

    const allI2c = usages.every((u) => u.busKind === 'i2c');
    const allSpiShared = usages.every((u) => u.busKind === 'spi_bus');

    if (allI2c || allSpiShared) {
      // Shared bus lines are valid across multiple devices on the same bus
      continue;
    }

    const allSpiCs = usages.every((u) => u.busKind === 'spi_cs');
    const first = usages[0].binding;
    const second = usages.find((u) => u.binding.componentInstanceId !== first.componentInstanceId)!.binding;

    if (allSpiCs) {
      diagnostics.push(
        errorDiagnostic(
          'dependencies',
          'DEPENDENCY_SPI_CS_CONFLICT',
          `SPI chip-select conflict on board pin "${pinKey}": shared by "${first.instanceName}" (${first.componentPin}) and "${second.instanceName}" (${second.componentPin}).`,
          { componentId: second.componentInstanceId, packageId: second.packageId, pinId: second.boardPin },
          'Assign a dedicated CS/SS pin to each SPI peripheral.'
        )
      );
    } else if (usages.some((u) => u.busKind === 'i2c' || u.busKind === 'spi_bus')) {
      diagnostics.push(
        errorDiagnostic(
          'dependencies',
          'DEPENDENCY_BUS_PIN_CONFLICT',
          `Bus pin conflict on "${pinKey}": shared bus signal conflicts with "${second.instanceName}" (${second.componentPin}, signal: ${second.signal}).`,
          { componentId: second.componentInstanceId, packageId: second.packageId, pinId: second.boardPin },
          'Rewire non-bus GPIO connections off hardware bus pins.'
        )
      );
    } else {
      diagnostics.push(
        errorDiagnostic(
          'dependencies',
          'DEPENDENCY_PIN_CONFLICT',
          `Pin conflict on board pin "${pinKey}": bound by both "${first.instanceName}" (${first.componentPin}) and "${second.instanceName}" (${second.componentPin}).`,
          { componentId: second.componentInstanceId, packageId: second.packageId, pinId: second.boardPin },
          'Assign each exclusive component signal to a distinct board pin.'
        )
      );
    }
  }

  // 5. Detect I2C address conflicts across components
  const i2cAddresses = new Map<string, typeof sortedComponents[number]>();
  for (const comp of sortedComponents) {
    const compPins = (comp as any).targetPins ?? (comp as any).pins ?? {};
    const usesI2c =
      comp.requiredHeaders.some((h) => extractHeaderName(h) === 'Wire.h') ||
      Object.keys(compPins).some((p) => p.toLowerCase() === 'sda' || p.toLowerCase() === 'scl');

    if (!usesI2c) continue;
    const rawAddr = comp.params?.address ?? comp.params?.i2cAddress;
    if (rawAddr === undefined || rawAddr === null || String(rawAddr).trim() === '') continue;

    const normAddr = String(rawAddr).trim().toLowerCase();
    const existing = i2cAddresses.get(normAddr);
    if (existing && existing.instanceId !== comp.instanceId) {
      diagnostics.push(
        errorDiagnostic(
          'dependencies',
          'DEPENDENCY_I2C_ADDRESS_CONFLICT',
          `I2C address conflict at "${String(rawAddr)}": used by both "${existing.instanceName}" (${existing.packageId}) and "${comp.instanceName}" (${comp.packageId}).`,
          { componentId: comp.instanceId, packageId: comp.packageId },
          'Configure a unique I2C address on one of the peripherals.'
        )
      );
    } else {
      i2cAddresses.set(normAddr, comp);
    }
  }

  // 6. Validate bus capabilities against TargetDefinition (skip strict error for 'generic')
  const caps = (resolvedTarget?.capabilities || loweredIr.targetCapabilities || []).map((c) =>
    c.toLowerCase()
  );
  if (caps.length > 0 && targetId !== 'generic') {
    const checkCap = (req: string, capToken: string, label: string) => {
      if (runtimeRequirements.has(req) && !caps.some((c) => c.includes(capToken))) {
        diagnostics.push(
          errorDiagnostic(
            'dependencies',
            'DEPENDENCY_TARGET_CAPABILITY_MISSING',
            `Target "${targetId}" does not declare ${label} capability required by the program.`
          )
        );
      }
    };
    checkCap('i2c', 'i2c', 'I2C');
    checkCap('spi', 'spi', 'SPI');
    checkCap('uart', 'uart', 'UART');
  }

  // Validate board I2C bus pin alignment when board metadata declares default I2C pins
  if (board?.buses?.i2c && !Array.isArray(board.buses.i2c)) {
    const expectedSda = board.buses.i2c.sda ? normalizeBoardPinKey(board.buses.i2c.sda) : undefined;
    const expectedScl = board.buses.i2c.scl ? normalizeBoardPinKey(board.buses.i2c.scl) : undefined;
    for (const binding of sortedBindings) {
      const compPinLower = binding.componentPin.toLowerCase();
      const boundKey = normalizeBoardPinKey(binding.boardPin);
      if (compPinLower === 'sda' && expectedSda && boundKey !== expectedSda) {
        diagnostics.push(
          warningDiagnostic(
            'dependencies',
            'DEPENDENCY_I2C_NONDEFAULT_PIN',
            `Component "${binding.instanceName}" SDA is wired to "${binding.boardPin}" instead of board "${board.name}" hardware SDA pin "${board.buses.i2c.sda}".`,
            { componentId: binding.componentInstanceId, packageId: binding.packageId, pinId: binding.boardPin }
          )
        );
      }
      if (compPinLower === 'scl' && expectedScl && boundKey !== expectedScl) {
        diagnostics.push(
          warningDiagnostic(
            'dependencies',
            'DEPENDENCY_I2C_NONDEFAULT_PIN',
            `Component "${binding.instanceName}" SCL is wired to "${binding.boardPin}" instead of board "${board.name}" hardware SCL pin "${board.buses.i2c.scl}".`,
            { componentId: binding.componentInstanceId, packageId: binding.packageId, pinId: binding.boardPin }
          )
        );
      }
    }
  }

  // Deterministic ordering for output fields
  const sortedIncludes = Array.from(includeSet).sort((a, b) => {
    const aCore = extractHeaderName(a) === 'Arduino.h' || extractHeaderName(a) === 'pico/stdlib.h';
    const bCore = extractHeaderName(b) === 'Arduino.h' || extractHeaderName(b) === 'pico/stdlib.h';
    if (aCore !== bCore) return aCore ? -1 : 1;
    return a.localeCompare(b);
  });

  const sortedLibraries = Array.from(libraryMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );

  const sortedRuntimeReqs = Array.from(runtimeRequirements).sort((a, b) =>
    a.localeCompare(b)
  );

  return {
    includes: sortedIncludes,
    libraries: sortedLibraries,
    runtimeRequirements: sortedRuntimeReqs,
    diagnostics,
  };
}
