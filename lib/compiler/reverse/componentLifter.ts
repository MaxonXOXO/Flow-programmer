import { getBoard } from '../../registry/boards';
import { getComponentPackage } from '../../registry/components';
import type { ResolvedHardwareContract } from '../api/types';
import { warningDiagnostic } from '../diagnostics';
import type { CompilerDiagnostic } from '../diagnostics/types';
import type {
  IRComponentInstance,
  IRExpression,
  IRFunction,
  IRPinBinding,
  IRProgram,
  IRStatement,
} from '../ir/types';
import {
  createTargetLiftContext,
  exprToRawString,
  isSerialSetupCall,
  liftExpression,
  liftPinToCanonical,
  liftTargetStatement,
  type TargetLiftContext,
} from './targetLifter';
import type { ParsedCppUnit, ParsedExpr, ParsedStmt } from './types';

interface RecognizedComponent {
  instanceName: string;
  packageId: string;
  pins: Record<string, string>;
  params: Record<string, string | number | boolean>;
  requiredHeaders: string[];
  requiredLibraries: string[];
}

const KNOWN_FREE_CALLS = new Set([
  'pinMode',
  'digitalWrite',
  'digitalRead',
  'analogWrite',
  'analogRead',
  'delay',
  'delayMicroseconds',
  'pulseIn',
  'tone',
  'noTone',
  'ledcSetup',
  'ledcAttachPin',
  'ledcWrite',
  'gpio_init',
  'gpio_set_dir',
  'gpio_pull_up',
  'gpio_put',
  'gpio_get',
  'pwm_set_gpio_level',
  'sleep_ms',
  'sleep_us',
  'adc_read',
  'getchar',
  'printf',
  'stdio_init_all',
  'map',
  'constrain',
  'abs',
  'min',
  'max',
  'String',
  'int',
  'float',
]);

function getBoardBusPins(
  boardId: string,
  bus: 'i2c' | 'spi'
): Record<string, string> {
  const board = getBoard(boardId);
  const buses = board?.buses as Record<string, any> | undefined;
  if (!buses || !buses[bus]) return {};
  const def = Array.isArray(buses[bus]) ? buses[bus][0] : buses[bus];
  if (!def || typeof def !== 'object') return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(def)) {
    if (typeof v === 'string' && k !== 'id') {
      out[k] = v;
    }
  }
  return out;
}

function getPackageMeta(packageId: string): {
  requiredHeaders: string[];
  requiredLibraries: string[];
} {
  const pkg = getComponentPackage(packageId);
  const deps = pkg?.dependencies as
    | { includes?: string[]; libraries?: Array<string | { name: string; version?: string }> }
    | undefined;
  const requiredHeaders = Array.isArray(deps?.includes) ? [...deps.includes] : [];
  const requiredLibraries = Array.isArray(deps?.libraries)
    ? deps.libraries.map((l) => (typeof l === 'string' ? l : l.name))
    : [];
  return { requiredHeaders, requiredLibraries };
}

function exprToParamValue(expr?: ParsedExpr): string | number | boolean | undefined {
  if (!expr) return undefined;
  if (expr.kind === 'Literal') {
    if (expr.raw && /^0x/i.test(expr.raw)) return expr.raw;
    return expr.value;
  }
  if (expr.kind === 'Identifier') return expr.name;
  return undefined;
}

const SETUP_BOILERPLATE_METHODS = new Set([
  'begin',
  'init',
  'backlight',
  'attach',
  'openReadingPipe',
  'openWritingPipe',
  'setPALevel',
  'startListening',
  'stopListening',
  'clearDisplay',
  'display',
]);

const SCALAR_PIN_TYPE_TOKENS = new Set([
  'const',
  'constexpr',
  'static',
  'unsigned',
  'signed',
  'int',
  'short',
  'long',
  'char',
  'byte',
  'uint8_t',
  'uint16_t',
  'uint32_t',
  'int8_t',
  'int16_t',
  'int32_t',
  'size_t',
]);

function isScalarPinCandidateType(typeName: string): boolean {
  const tokens = String(typeName || '').trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;
  return tokens.every((t) => SCALAR_PIN_TYPE_TOKENS.has(t));
}

function extractSimplePinToken(expr?: ParsedExpr): string | undefined {
  if (!expr) return undefined;
  if (expr.kind === 'Literal' && expr.valueType === 'int') {
    return String(expr.value);
  }
  if (expr.kind === 'Identifier') {
    return expr.name;
  }
  return undefined;
}

function collectMutatedVarsInExpr(expr: ParsedExpr | undefined, out: Set<string>): void {
  if (!expr) return;
  switch (expr.kind) {
    case 'Unary':
      if ((expr.op === '++' || expr.op === '--') && expr.operand.kind === 'Identifier') {
        out.add(expr.operand.name);
      }
      collectMutatedVarsInExpr(expr.operand, out);
      break;
    case 'Binary':
      collectMutatedVarsInExpr(expr.left, out);
      collectMutatedVarsInExpr(expr.right, out);
      break;
    case 'MemberAccess':
      collectMutatedVarsInExpr(expr.object, out);
      break;
    case 'Call':
      for (const a of expr.args) collectMutatedVarsInExpr(a, out);
      break;
    case 'MethodCall':
      collectMutatedVarsInExpr(expr.object, out);
      for (const a of expr.args) collectMutatedVarsInExpr(a, out);
      break;
    default:
      break;
  }
}

function collectMutatedVars(stmts: readonly ParsedStmt[], out: Set<string>): void {
  for (const stmt of stmts) {
    switch (stmt.kind) {
      case 'Assign':
        out.add(stmt.target);
        collectMutatedVarsInExpr(stmt.value, out);
        break;
      case 'VarDecl':
        collectMutatedVarsInExpr(stmt.init, out);
        if (stmt.constructorArgs) {
          for (const a of stmt.constructorArgs) collectMutatedVarsInExpr(a, out);
        }
        break;
      case 'If':
        collectMutatedVarsInExpr(stmt.condition, out);
        collectMutatedVars(stmt.thenBody, out);
        if (stmt.elseBody) collectMutatedVars(stmt.elseBody, out);
        break;
      case 'For':
        if (stmt.init) collectMutatedVars([stmt.init], out);
        collectMutatedVarsInExpr(stmt.condition, out);
        if (stmt.update) {
          if (stmt.update.kind === 'Assign' || stmt.update.kind === 'VarDecl' || stmt.update.kind === 'ExprStmt') {
            collectMutatedVars([stmt.update as ParsedStmt], out);
          } else {
            collectMutatedVarsInExpr(stmt.update as ParsedExpr, out);
          }
        }
        collectMutatedVars(stmt.body, out);
        break;
      case 'While':
        collectMutatedVarsInExpr(stmt.condition, out);
        collectMutatedVars(stmt.body, out);
        break;
      case 'Return':
        collectMutatedVarsInExpr(stmt.value, out);
        break;
      case 'ExprStmt':
        collectMutatedVarsInExpr(stmt.expr, out);
        break;
    }
  }
}

const SCALAR_GLOBAL_DATA_TYPE_TOKENS = new Set([
  ...SCALAR_PIN_TYPE_TOKENS,
  'float',
  'double',
  'bool',
  'boolean',
  'String',
]);

function isScalarGlobalDataType(typeName: string): boolean {
  const tokens = String(typeName || '').trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;
  return tokens.every((t) => SCALAR_GLOBAL_DATA_TYPE_TOKENS.has(t));
}

function defaultLiteralForType(typeName: string): IRExpression {
  const lower = String(typeName || '').toLowerCase();
  if (lower.includes('float') || lower.includes('double')) {
    return { kind: 'Literal', value: 0, valueType: 'float' };
  }
  if (lower.includes('bool')) {
    return { kind: 'Literal', value: false, valueType: 'boolean' };
  }
  if (/\bstring\b/.test(lower)) {
    return { kind: 'Literal', value: '', valueType: 'string' };
  }
  return { kind: 'Literal', value: 0, valueType: 'int' };
}

function collectRuntimeVarRefsInExpr(expr: IRExpression | undefined, out: Set<string>): void {
  if (!expr) return;
  switch (expr.kind) {
    case 'Var':
      out.add(expr.name);
      break;
    case 'Unary':
      collectRuntimeVarRefsInExpr(expr.operand, out);
      break;
    case 'Binary':
      collectRuntimeVarRefsInExpr(expr.left, out);
      collectRuntimeVarRefsInExpr(expr.right, out);
      break;
    case 'PulseIn':
      collectRuntimeVarRefsInExpr(expr.state, out);
      break;
    case 'Call':
      for (const a of expr.args) collectRuntimeVarRefsInExpr(a, out);
      break;
    default:
      break;
  }
}

function collectRuntimeVarRefs(stmts: readonly IRStatement[], out: Set<string>): void {
  for (const stmt of stmts) {
    switch (stmt.kind) {
      case 'VarDecl':
        collectRuntimeVarRefsInExpr(stmt.init, out);
        break;
      case 'Assign':
        out.add(stmt.target);
        collectRuntimeVarRefsInExpr(stmt.value, out);
        break;
      case 'DigitalWrite':
      case 'AnalogWrite':
        collectRuntimeVarRefsInExpr(stmt.value, out);
        break;
      case 'Delay':
        collectRuntimeVarRefsInExpr(stmt.duration, out);
        break;
      case 'SerialPrint':
        for (const a of stmt.args) collectRuntimeVarRefsInExpr(a, out);
        break;
      case 'PeripheralOp':
        for (const a of stmt.args) collectRuntimeVarRefsInExpr(a, out);
        break;
      case 'If':
        collectRuntimeVarRefsInExpr(stmt.condition, out);
        collectRuntimeVarRefs(stmt.thenBody, out);
        if (stmt.elseBody) collectRuntimeVarRefs(stmt.elseBody, out);
        break;
      case 'For':
        collectRuntimeVarRefs([stmt.init], out);
        collectRuntimeVarRefsInExpr(stmt.condition, out);
        if (stmt.update && typeof stmt.update === 'object' && 'kind' in stmt.update) {
          if (
            stmt.update.kind === 'Assign' ||
            stmt.update.kind === 'VarDecl' ||
            stmt.update.kind === 'Expr'
          ) {
            collectRuntimeVarRefs([stmt.update as IRStatement], out);
          } else {
            collectRuntimeVarRefsInExpr(stmt.update as IRExpression, out);
          }
        }
        collectRuntimeVarRefs(stmt.body, out);
        break;
      case 'Return':
        collectRuntimeVarRefsInExpr(stmt.value, out);
        break;
      case 'Expr':
        collectRuntimeVarRefsInExpr(stmt.expression, out);
        break;
      default:
        break;
    }
  }
}

function createScopedLiftContext(parent: TargetLiftContext): TargetLiftContext {
  return {
    boardId: parent.boardId,
    targetId: parent.targetId,
    pinAliases: new Map(parent.pinAliases),
    ledcChannelToPin: parent.ledcChannelToPin,
    picoInitializedPins: parent.picoInitializedPins,
  };
}

/**
 * Reconstructs canonical `IRComponentInstance[]`, `IRPinBinding[]`, `setup`, `loop`,
 * and `functions` from a parsed C++ compilation unit.
 */
export function liftParsedUnitToIR(
  parsed: ParsedCppUnit,
  hardware: ResolvedHardwareContract
): { ir: IRProgram; diagnostics: CompilerDiagnostic[] } {
  const diagnostics: CompilerDiagnostic[] = [...parsed.diagnostics];
  const liftCtx = createTargetLiftContext(hardware.boardId, hardware.targetId);
  const recognized = new Map<string, RecognizedComponent>();
  const i2cPins = getBoardBusPins(hardware.boardId, 'i2c');
  const spiPins = getBoardBusPins(hardware.boardId, 'spi');

  // 0. Collect mutated variables and populate global pin/channel aliases
  const mutatedVars = new Set<string>();
  collectMutatedVars(parsed.setup, mutatedVars);
  collectMutatedVars(parsed.loop, mutatedVars);
  for (const fn of parsed.functions) {
    collectMutatedVars(fn.body, mutatedVars);
  }

  for (const g of parsed.globals) {
    if (!g.initializer) continue;
    const isDeclaredConst = Boolean(g.isConst || /\b(const|constexpr)\b/.test(g.typeName));
    if (isScalarPinCandidateType(g.typeName) && (isDeclaredConst || !mutatedVars.has(g.name))) {
      const token = extractSimplePinToken(g.initializer);
      if (token !== undefined) {
        liftCtx.pinAliases.set(g.name, token);
      }
    }
  }

  // 1. Recognize components from global declarations
  for (const g of parsed.globals) {
    const t = g.typeName.replace(/\s+/g, '');
    const args = g.constructorArgs || [];

    if (t === 'DHT') {
      const pins: Record<string, string> = {};
      const params: Record<string, string | number | boolean> = {};
      if (args[0]) {
        pins.data = liftPinToCanonical(exprToRawString(args[0]), hardware.boardId, liftCtx.pinAliases);
      }
      if (args[1]) {
        const modelVal = exprToParamValue(args[1]);
        if (modelVal !== undefined) params.model = modelVal;
      }
      const meta = getPackageMeta('dht11');
      recognized.set(g.name, {
        instanceName: g.name,
        packageId: 'dht11',
        pins,
        params,
        ...meta,
      });
    } else if (t === 'Servo') {
      const meta = getPackageMeta('servo_motor');
      recognized.set(g.name, {
        instanceName: g.name,
        packageId: 'servo_motor',
        pins: {},
        params: {},
        ...meta,
      });
    } else if (t === 'LiquidCrystal_I2C') {
      const pins: Record<string, string> = {
        ...(i2cPins.sda ? { sda: i2cPins.sda } : {}),
        ...(i2cPins.scl ? { scl: i2cPins.scl } : {}),
      };
      const params: Record<string, string | number | boolean> = {};
      const addr = exprToParamValue(args[0]);
      const cols = exprToParamValue(args[1]);
      const rows = exprToParamValue(args[2]);
      if (addr !== undefined) params.address = addr;
      if (cols !== undefined) params.cols = cols;
      if (rows !== undefined) params.rows = rows;
      const meta = getPackageMeta('lcd_16x2');
      recognized.set(g.name, {
        instanceName: g.name,
        packageId: 'lcd_16x2',
        pins,
        params,
        ...meta,
      });
    } else if (t === 'Adafruit_SSD1306') {
      const pins: Record<string, string> = {
        ...(i2cPins.sda ? { sda: i2cPins.sda } : {}),
        ...(i2cPins.scl ? { scl: i2cPins.scl } : {}),
      };
      const params: Record<string, string | number | boolean> = {};
      const w = exprToParamValue(args[0]);
      const h = exprToParamValue(args[1]);
      if (w !== undefined) params.width = w;
      if (h !== undefined) params.height = h;
      const meta = getPackageMeta('oled_display');
      recognized.set(g.name, {
        instanceName: g.name,
        packageId: 'oled_display',
        pins,
        params,
        ...meta,
      });
    } else if (t === 'RF24') {
      const pins: Record<string, string> = {
        ...(args[0] ? { ce: liftPinToCanonical(exprToRawString(args[0]), hardware.boardId, liftCtx.pinAliases) } : {}),
        ...(args[1] ? { csn: liftPinToCanonical(exprToRawString(args[1]), hardware.boardId, liftCtx.pinAliases) } : {}),
        ...(spiPins.sck ? { sck: spiPins.sck } : {}),
        ...(spiPins.mosi ? { mosi: spiPins.mosi } : {}),
        ...(spiPins.miso ? { miso: spiPins.miso } : {}),
      };
      const meta = getPackageMeta('nrf24l01');
      recognized.set(g.name, {
        instanceName: g.name,
        packageId: 'nrf24l01',
        pins,
        params: {},
        ...meta,
      });
    } else if (t === 'SoftwareSerial') {
      const pins: Record<string, string> = {
        ...(args[0] ? { rx: liftPinToCanonical(exprToRawString(args[0]), hardware.boardId, liftCtx.pinAliases) } : {}),
        ...(args[1] ? { tx: liftPinToCanonical(exprToRawString(args[1]), hardware.boardId, liftCtx.pinAliases) } : {}),
      };
      const meta = getPackageMeta('hc05_bluetooth');
      recognized.set(g.name, {
        instanceName: g.name,
        packageId: 'hc05_bluetooth',
        pins,
        params: {},
        ...meta,
      });
    } else if (t === 'HardwareSerial' && g.isReference && g.initializer) {
      const meta = getPackageMeta('hc05_bluetooth');
      recognized.set(g.name, {
        instanceName: g.name,
        packageId: 'hc05_bluetooth',
        pins: {},
        params: { serialPort: exprToRawString(g.initializer) },
        ...meta,
      });
    }
  }

  // Track user-defined function names so calls to them are not flagged unrecognized
  const userFunctionNames = new Set(parsed.functions.map((f) => f.name));

  // Helper to lift a single expression, flagging unrecognized calls as non-fatal warnings
  const liftExprChecked = (expr: ParsedExpr, activeCtx: TargetLiftContext): IRExpression => {
    if (expr.kind === 'Call') {
      if (
        !KNOWN_FREE_CALLS.has(expr.callee) &&
        !userFunctionNames.has(expr.callee)
      ) {
        diagnostics.push(
          warningDiagnostic(
            'reverse',
            'REVERSE_UNRECOGNIZED_CALL',
            `Unrecognized function call "${expr.callee}()" preserved as canonical Call node (line ${expr.line}).`
          )
        );
      }
    } else if (expr.kind === 'MethodCall') {
      const objName = exprToRawString(expr.object);
      const isSerial = objName === 'Serial';
      if (!isSerial && !recognized.has(objName)) {
        diagnostics.push(
          warningDiagnostic(
            'reverse',
            'REVERSE_UNRECOGNIZED_CALL',
            `Unrecognized method call "${objName}.${expr.method}()" preserved as canonical Call node (line ${expr.line}).`
          )
        );
      }
    }
    return liftExpression(expr, activeCtx);
  };

  // Helper to lift a statement list with a scoped pin-alias context
  const liftStmtList = (
    stmts: ParsedStmt[],
    inSetup: boolean,
    parentCtx: TargetLiftContext
  ): IRStatement[] => {
    const activeCtx = createScopedLiftContext(parentCtx);
    const out: IRStatement[] = [];
    for (const stmt of stmts) {
      if (inSetup && isSerialSetupCall(stmt)) {
        continue;
      }

      // Absorb setup method calls on recognized component instances into pin/param metadata
      if (
        inSetup &&
        stmt.kind === 'ExprStmt' &&
        stmt.expr.kind === 'MethodCall'
      ) {
        const objName = exprToRawString(stmt.expr.object);
        const comp = recognized.get(objName);
        if (comp) {
          const method = stmt.expr.method;
          if (comp.packageId === 'servo_motor' && method === 'attach' && stmt.expr.args[0]) {
            comp.pins.signal = liftPinToCanonical(
              exprToRawString(stmt.expr.args[0]),
              hardware.boardId,
              activeCtx.pinAliases
            );
            continue;
          }
          if (comp.packageId === 'hc05_bluetooth' && method === 'begin') {
            const baud = exprToParamValue(stmt.expr.args[0]);
            if (baud !== undefined) comp.params.baud = baud;
            if (stmt.expr.args[2]) {
              comp.pins.rx = liftPinToCanonical(
                exprToRawString(stmt.expr.args[2]),
                hardware.boardId,
                activeCtx.pinAliases
              );
            }
            if (stmt.expr.args[3]) {
              comp.pins.tx = liftPinToCanonical(
                exprToRawString(stmt.expr.args[3]),
                hardware.boardId,
                activeCtx.pinAliases
              );
            }
            continue;
          }
          if (comp.packageId === 'oled_display' && method === 'begin' && stmt.expr.args[1]) {
            const addr = exprToParamValue(stmt.expr.args[1]);
            if (addr !== undefined) comp.params.address = addr;
            continue;
          }
          if (SETUP_BOILERPLATE_METHODS.has(method)) {
            continue;
          }
        }
      }

      // Variable declaration (including PeripheralOp assignment: float t = dht1.readTemperature();)
      if (stmt.kind === 'VarDecl') {
        const isDeclaredConst = Boolean(stmt.isConst || /\b(const|constexpr)\b/.test(stmt.typeName));
        const localToken = extractSimplePinToken(stmt.init);
        if (
          isScalarPinCandidateType(stmt.typeName) &&
          (isDeclaredConst || !mutatedVars.has(stmt.name)) &&
          localToken !== undefined
        ) {
          activeCtx.pinAliases.set(stmt.name, localToken);
        } else {
          // Shadowing: ensure a local non-pin or mutable declaration does not inherit a global pin alias
          activeCtx.pinAliases.delete(stmt.name);
        }

        if (stmt.init && stmt.init.kind === 'MethodCall') {
          const objName = exprToRawString(stmt.init.object);
          const comp = recognized.get(objName);
          if (comp) {
            out.push({
              kind: 'PeripheralOp',
              instanceName: comp.instanceName,
              packageId: comp.packageId,
              op: stmt.init.method,
              args: stmt.init.args.map((a) => liftExprChecked(a, activeCtx)),
              assignTo: stmt.name,
            });
            continue;
          }
        }
        const initExpr: IRExpression = stmt.init
          ? liftExprChecked(stmt.init, activeCtx)
          : { kind: 'Literal', value: 0, valueType: 'int' };
        out.push({
          kind: 'VarDecl',
          name: stmt.name,
          dataType: stmt.typeName,
          init: initExpr,
        });
        continue;
      }

      // Assignment (including PeripheralOp assignment: t = dht1.readTemperature();)
      if (stmt.kind === 'Assign') {
        if (stmt.op === '=' && stmt.value.kind === 'MethodCall') {
          const objName = exprToRawString(stmt.value.object);
          const comp = recognized.get(objName);
          if (comp) {
            out.push({
              kind: 'PeripheralOp',
              instanceName: comp.instanceName,
              packageId: comp.packageId,
              op: stmt.value.method,
              args: stmt.value.args.map((a) => liftExprChecked(a, activeCtx)),
              assignTo: stmt.target,
            });
            continue;
          }
        }
        const rhs = liftExprChecked(stmt.value, activeCtx);
        const value: IRExpression =
          stmt.op === '+=' || stmt.op === '-=' || stmt.op === '*=' || stmt.op === '/='
            ? {
                kind: 'Binary',
                op: stmt.op[0],
                left: { kind: 'Var', name: stmt.target },
                right: rhs,
              }
            : rhs;
        out.push({
          kind: 'Assign',
          target: stmt.target,
          value,
        });
        continue;
      }

      // If / Else
      if (stmt.kind === 'If') {
        out.push({
          kind: 'If',
          condition: liftExprChecked(stmt.condition, activeCtx),
          thenBody: liftStmtList(stmt.thenBody, inSetup, activeCtx),
          ...(stmt.elseBody ? { elseBody: liftStmtList(stmt.elseBody, inSetup, activeCtx) } : {}),
        });
        continue;
      }

      // For loop
      if (stmt.kind === 'For') {
        const forCtx = createScopedLiftContext(activeCtx);
        const liftedInit: IRStatement = stmt.init
          ? liftStmtList([stmt.init], inSetup, forCtx)[0] || {
              kind: 'VarDecl',
              name: 'i',
              dataType: 'int',
              init: { kind: 'Literal', value: 0, valueType: 'int' },
            }
          : {
              kind: 'VarDecl',
              name: 'i',
              dataType: 'int',
              init: { kind: 'Literal', value: 0, valueType: 'int' },
            };
        const liftedCond: IRExpression = stmt.condition
          ? liftExprChecked(stmt.condition, forCtx)
          : { kind: 'Literal', value: true, valueType: 'boolean' };
        let liftedUpdate: IRStatement | IRExpression = {
          kind: 'Assign',
          target: 'i',
          value: {
            kind: 'Binary',
            op: '+',
            left: { kind: 'Var', name: 'i' },
            right: { kind: 'Literal', value: 1, valueType: 'int' },
          },
        };
        if (stmt.update) {
          if (
            stmt.update.kind === 'Assign' ||
            stmt.update.kind === 'VarDecl' ||
            stmt.update.kind === 'ExprStmt'
          ) {
            const u = liftStmtList([stmt.update as ParsedStmt], inSetup, forCtx);
            if (u[0]) liftedUpdate = u[0];
          } else {
            liftedUpdate = liftExprChecked(stmt.update as ParsedExpr, forCtx);
          }
        }
        out.push({
          kind: 'For',
          init: liftedInit,
          condition: liftedCond,
          update: liftedUpdate,
          body: liftStmtList(stmt.body, inSetup, forCtx),
        });
        continue;
      }

      // While loop (represented as canonical For/Expr if needed)
      if (stmt.kind === 'While') {
        out.push({
          kind: 'Expr',
          expression: {
            kind: 'Call',
            callee: 'while',
            args: [liftExprChecked(stmt.condition, activeCtx)],
          },
        });
        continue;
      }

      // Return
      if (stmt.kind === 'Return') {
        out.push({
          kind: 'Return',
          ...(stmt.value ? { value: liftExprChecked(stmt.value, activeCtx) } : {}),
        });
        continue;
      }

      // Recognized component method call statement -> PeripheralOp
      if (stmt.kind === 'ExprStmt' && stmt.expr.kind === 'MethodCall') {
        const objName = exprToRawString(stmt.expr.object);
        const comp = recognized.get(objName);
        if (comp) {
          out.push({
            kind: 'PeripheralOp',
            instanceName: comp.instanceName,
            packageId: comp.packageId,
            op: stmt.expr.method,
            args: stmt.expr.args.map((a) => liftExprChecked(a, activeCtx)),
          });
          continue;
        }
      }

      // Target-level statement lifting (pinMode, digitalWrite, ledcWrite, gpio_put, delay, Serial.println, etc.)
      const targetStmt = liftTargetStatement(stmt, activeCtx);
      if (targetStmt) {
        // Flag unrecognized free/method calls when they fall through as Expr(Call)
        if (
          targetStmt.kind === 'Expr' &&
          targetStmt.expression.kind === 'Call'
        ) {
          const callee = targetStmt.expression.callee;
          const isMethod = callee.includes('.');
          if (
            !isMethod &&
            !KNOWN_FREE_CALLS.has(callee) &&
            !userFunctionNames.has(callee)
          ) {
            diagnostics.push(
              warningDiagnostic(
                'reverse',
                'REVERSE_UNRECOGNIZED_CALL',
                `Unrecognized function call "${callee}()" preserved as canonical Call node (line ${stmt.line}).`
              )
            );
          } else if (isMethod) {
            const obj = callee.split('.')[0];
            if (obj !== 'Serial' && !recognized.has(obj)) {
              diagnostics.push(
                warningDiagnostic(
                  'reverse',
                  'REVERSE_UNRECOGNIZED_CALL',
                  `Unrecognized method call "${callee}()" preserved as canonical Call node (line ${stmt.line}).`
                )
              );
            }
          }
        }
        out.push(targetStmt);
      }
    }
    return out;
  };

  // Lift setup BEFORE loop so ESP32 ledcAttachPin channel map and Servo.attach pins are populated!
  const setup = liftStmtList(parsed.setup, true, liftCtx);
  const loop = liftStmtList(parsed.loop, false, liftCtx);
  const functions: IRFunction[] = parsed.functions.map((fn) => {
    const fnCtx = createScopedLiftContext(liftCtx);
    for (const p of fn.params) {
      fnCtx.pinAliases.delete(p.name);
    }
    return {
      name: fn.name,
      returnType: fn.returnType,
      params: fn.params,
      body: liftStmtList(fn.body, false, fnCtx),
    };
  });

  // Preserve global scalar variable initializations (skipping recognized components
  // and pure compile-time const/enum pin aliases that are never referenced at runtime).
  const referencedInRuntime = new Set<string>();
  collectRuntimeVarRefs(setup, referencedInRuntime);
  collectRuntimeVarRefs(loop, referencedInRuntime);
  for (const fn of functions) {
    collectRuntimeVarRefs(fn.body, referencedInRuntime);
  }

  const globalVarDecls: IRStatement[] = [];
  for (const g of parsed.globals) {
    if (recognized.has(g.name)) continue;
    if (g.constructorArgs && g.constructorArgs.length > 0 && !g.initializer) continue;
    if (!isScalarGlobalDataType(g.typeName)) continue;

    const isDeclaredConst = Boolean(g.isConst || /\b(const|constexpr)\b/.test(g.typeName));
    const isPurePinAlias =
      isDeclaredConst &&
      liftCtx.pinAliases.has(g.name) &&
      !referencedInRuntime.has(g.name);
    if (isPurePinAlias) continue;

    const initExpr: IRExpression = g.initializer
      ? liftExprChecked(g.initializer, liftCtx)
      : defaultLiteralForType(g.typeName);
    const cleanDataType =
      g.typeName
        .split(/\s+/)
        .filter((tok) => tok !== 'const' && tok !== 'constexpr' && tok !== 'static')
        .join(' ') || 'int';
    globalVarDecls.push({
      kind: 'VarDecl',
      name: g.name,
      dataType: cleanDataType,
      init: initExpr,
    });
  }

  const combinedSetup: IRStatement[] = [...globalVarDecls, ...setup];

  // Build IRComponentInstance[] and IRPinBinding[]
  const components: IRComponentInstance[] = [];
  const pinBindings: IRPinBinding[] = [];

  for (const comp of recognized.values()) {
    const pkg = getComponentPackage(comp.packageId);
    components.push({
      instanceId: comp.instanceName,
      packageId: comp.packageId,
      instanceName: comp.instanceName,
      pins: { ...comp.pins },
      params: { ...comp.params },
      requiredHeaders: comp.requiredHeaders,
      requiredLibraries: comp.requiredLibraries,
      globals: [],
      setupStatements: [],
    });

    for (const [compPin, boardPin] of Object.entries(comp.pins)) {
      const declaredPin = pkg?.pins?.find(
        (p) => p.id.toLowerCase() === compPin.toLowerCase()
      );
      pinBindings.push({
        componentInstanceId: comp.instanceName,
        packageId: comp.packageId,
        instanceName: comp.instanceName,
        componentPin: compPin,
        boardPin,
        signal: declaredPin?.signal || 'digital',
      });
    }
  }

  return {
    ir: {
      hardware,
      components,
      pinBindings,
      functions,
      setup: combinedSetup,
      loop,
      ...(diagnostics.length > 0 ? { diagnostics } : {}),
    },
    diagnostics,
  };
}
