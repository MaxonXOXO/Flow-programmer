import { getBoard } from '../../registry/boards';
import type { IRExpression, IRStatement } from '../ir/types';
import type { ParsedExpr, ParsedStmt } from './types';

export interface TargetLiftContext {
  boardId: string;
  targetId: string;
  /** Identifier → raw pin/channel token resolved from const/enum/un-mutated declarations */
  pinAliases: Map<string, string>;
  /** ESP32 LEDC channel → canonical board pin */
  ledcChannelToPin: Map<string, string>;
  /** Pico SDK pin tracking for gpio_init/gpio_set_dir/gpio_pull_up fusion */
  picoInitializedPins: Set<string>;
}

export function createTargetLiftContext(boardId: string, targetId: string): TargetLiftContext {
  return {
    boardId,
    targetId,
    pinAliases: new Map(),
    ledcChannelToPin: new Map(),
    picoInitializedPins: new Set(),
  };
}

const BUILTIN_LED_PIN_BY_BOARD: Record<string, string> = {
  arduino_uno: 'D13',
  arduino_mega_2560: 'D13',
  esp32: 'GPIO2',
  nodemcu_v2: 'D4',
  stm32_bluepill: 'PC13',
  raspberry_pi_pico: 'GP25',
};

function resolveBuiltinLedPin(boardId: string): string | undefined {
  const board = getBoard(boardId);
  const normalizedId = board?.id || boardId;
  const mapped = BUILTIN_LED_PIN_BY_BOARD[normalizedId];
  if (mapped && (!board?.pins || board.pins[mapped])) {
    return mapped;
  }
  if (board?.pins) {
    const byLabel = Object.values(board.pins).find((p) =>
      /\bLED\b/i.test(p.label || '')
    );
    if (byLabel) return byLabel.id;
  }
  return mapped;
}

export function resolvePinAlias(rawPin: string, pinAliases?: Map<string, string>): string {
  let cur = String(rawPin || '').trim();
  if (!cur || !pinAliases || pinAliases.size === 0) return cur;

  const seen = new Set<string>();
  let hops = 0;
  while (hops < 16 && !seen.has(cur)) {
    const next = pinAliases.get(cur);
    if (next === undefined || next === cur) break;
    seen.add(cur);
    cur = String(next).trim();
    hops++;
  }
  return cur;
}

/**
 * Maps a raw C++ pin expression token (e.g. `10`, `A4`, `GPIO18`, `GP25`, `LED_BUILTIN`, `ledPin`)
 * back to its canonical board pin ID (e.g. `D10`, `A4`, `GPIO18`, `GP25`, `D13`).
 */
export function liftPinToCanonical(
  rawPin: string,
  boardId: string,
  pinAliases?: Map<string, string>
): string {
  const cleaned = String(rawPin || '').trim();
  if (!cleaned) return cleaned;

  const resolved = resolvePinAlias(cleaned, pinAliases);
  if (resolved.toUpperCase() === 'LED_BUILTIN') {
    return resolveBuiltinLedPin(boardId) ?? resolved;
  }

  const board = getBoard(boardId);
  if (!board?.pins) return resolved;

  const pins = board.pins;
  // Direct exact or case-insensitive match
  if (pins[resolved]) return resolved;
  const upper = resolved.toUpperCase();
  const ciKey = Object.keys(pins).find((k) => k.toUpperCase() === upper);
  if (ciKey) return ciKey;

  // Numeric pin lookup across board conventions (D<n>, GPIO<n>, GP<n>)
  if (/^\d+$/.test(resolved)) {
    const candidates = [`D${resolved}`, `GPIO${resolved}`, `GP${resolved}`];
    for (const cand of candidates) {
      if (pins[cand]) return cand;
    }
    // Fall back to physicalNumber match if defined
    const num = parseInt(resolved, 10);
    const byPhys = Object.values(pins).find((p) => p.physicalNumber === num);
    if (byPhys) return byPhys.id;
  }

  return resolved;
}

export function exprToRawString(expr?: ParsedExpr): string {
  if (!expr) return '';
  switch (expr.kind) {
    case 'Literal':
      return expr.raw !== undefined ? expr.raw : String(expr.value);
    case 'Identifier':
      return expr.name;
    case 'Unary':
      return `${expr.op}${exprToRawString(expr.operand)}`;
    case 'MemberAccess':
      return `${exprToRawString(expr.object)}.${expr.member}`;
    default:
      return '';
  }
}

export function liftExpression(expr: ParsedExpr, ctx: TargetLiftContext): IRExpression {
  switch (expr.kind) {
    case 'Literal':
      return {
        kind: 'Literal',
        value: expr.value,
        valueType: expr.valueType,
      };

    case 'Identifier':
      return { kind: 'Var', name: expr.name };

    case 'MemberAccess':
      return {
        kind: 'Var',
        name: `${exprToRawString(expr.object)}.${expr.member}`,
      };

    case 'Unary':
      return {
        kind: 'Unary',
        op: expr.op,
        operand: liftExpression(expr.operand, ctx),
      };

    case 'Binary':
      return {
        kind: 'Binary',
        op: expr.op,
        left: liftExpression(expr.left, ctx),
        right: liftExpression(expr.right, ctx),
      };

    case 'MethodCall': {
      const objName = exprToRawString(expr.object);
      if (objName === 'Serial' && expr.method === 'parseInt') {
        return { kind: 'SerialReadInt' };
      }
      const callee = `${objName}.${expr.method}`;
      return {
        kind: 'Call',
        callee,
        args: expr.args.map((a) => liftExpression(a, ctx)),
      };
    }

    case 'Call': {
      const c = expr.callee;
      if ((c === 'digitalRead' || c === 'gpio_get') && expr.args.length >= 1) {
        return {
          kind: 'DigitalRead',
          pin: liftPinToCanonical(exprToRawString(expr.args[0]), ctx.boardId, ctx.pinAliases),
        };
      }
      if (c === 'analogRead' && expr.args.length >= 1) {
        return {
          kind: 'AnalogRead',
          pin: liftPinToCanonical(exprToRawString(expr.args[0]), ctx.boardId, ctx.pinAliases),
        };
      }
      if (c === 'adc_read') {
        return { kind: 'AnalogRead', pin: 'ADC0' };
      }
      if (c === 'getchar') {
        return { kind: 'SerialReadInt' };
      }
      if (c === 'pulseIn' && expr.args.length >= 2) {
        return {
          kind: 'PulseIn',
          pin: liftPinToCanonical(exprToRawString(expr.args[0]), ctx.boardId, ctx.pinAliases),
          state: liftExpression(expr.args[1], ctx),
        };
      }
      return {
        kind: 'Call',
        callee: c,
        args: expr.args.map((a) => liftExpression(a, ctx)),
      };
    }
  }
}

export function isSerialSetupCall(stmt: ParsedStmt): boolean {
  if (stmt.kind !== 'ExprStmt') return false;
  const e = stmt.expr;
  if (e.kind === 'MethodCall' && exprToRawString(e.object) === 'Serial' && e.method === 'begin') {
    return true;
  }
  if (e.kind === 'Call' && e.callee === 'stdio_init_all') {
    return true;
  }
  return false;
}

/**
 * Lifts target-specific statements (Arduino, ESP32 LEDC, Pico SDK) into canonical `IRStatement`s.
 * Returns `null` when a statement is pure target setup boilerplate absorbed into context (e.g., `ledcAttachPin`).
 */
export function liftTargetStatement(
  stmt: ParsedStmt,
  ctx: TargetLiftContext
): IRStatement | null {
  if (stmt.kind === 'ExprStmt') {
    const e = stmt.expr;

    // Arduino pinMode(pin, mode)
    if (e.kind === 'Call' && e.callee === 'pinMode' && e.args.length >= 2) {
      const pin = liftPinToCanonical(exprToRawString(e.args[0]), ctx.boardId, ctx.pinAliases);
      const rawMode = exprToRawString(e.args[1]).toUpperCase();
      const mode: 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP' =
        rawMode === 'OUTPUT' ? 'OUTPUT' : rawMode === 'INPUT_PULLUP' ? 'INPUT_PULLUP' : 'INPUT';
      return { kind: 'PinMode', pin, mode };
    }

    // Pico SDK gpio_init / gpio_set_dir / gpio_pull_up
    if (e.kind === 'Call' && e.callee === 'gpio_init' && e.args.length >= 1) {
      ctx.picoInitializedPins.add(liftPinToCanonical(exprToRawString(e.args[0]), ctx.boardId, ctx.pinAliases));
      return null;
    }
    if (e.kind === 'Call' && e.callee === 'gpio_set_dir' && e.args.length >= 2) {
      const pin = liftPinToCanonical(exprToRawString(e.args[0]), ctx.boardId, ctx.pinAliases);
      const dir = exprToRawString(e.args[1]).toUpperCase();
      return {
        kind: 'PinMode',
        pin,
        mode: dir.includes('OUT') ? 'OUTPUT' : 'INPUT',
      };
    }
    if (e.kind === 'Call' && e.callee === 'gpio_pull_up' && e.args.length >= 1) {
      const pin = liftPinToCanonical(exprToRawString(e.args[0]), ctx.boardId, ctx.pinAliases);
      return { kind: 'PinMode', pin, mode: 'INPUT_PULLUP' };
    }

    // ESP32 LEDC channel setup & pin binding (absorbed into context for ledcWrite lifting)
    if (e.kind === 'Call' && e.callee === 'ledcSetup') {
      return null;
    }
    if (e.kind === 'Call' && e.callee === 'ledcAttachPin' && e.args.length >= 2) {
      const pin = liftPinToCanonical(exprToRawString(e.args[0]), ctx.boardId, ctx.pinAliases);
      const channel = resolvePinAlias(exprToRawString(e.args[1]), ctx.pinAliases);
      ctx.ledcChannelToPin.set(channel, pin);
      return null;
    }
    if (e.kind === 'Call' && e.callee === 'ledcWrite' && e.args.length >= 2) {
      const channelOrPin = resolvePinAlias(exprToRawString(e.args[0]), ctx.pinAliases);
      const pin =
        ctx.ledcChannelToPin.get(channelOrPin) ??
        liftPinToCanonical(channelOrPin, ctx.boardId, ctx.pinAliases);
      return {
        kind: 'AnalogWrite',
        pin,
        value: liftExpression(e.args[1], ctx),
      };
    }

    // digitalWrite / Pico gpio_put
    if (e.kind === 'Call' && (e.callee === 'digitalWrite' || e.callee === 'gpio_put') && e.args.length >= 2) {
      const pin = liftPinToCanonical(exprToRawString(e.args[0]), ctx.boardId, ctx.pinAliases);
      let value = liftExpression(e.args[1], ctx);
      if (e.callee === 'gpio_put' && value.kind === 'Literal') {
        if (value.value === 1) value = { kind: 'Var', name: 'HIGH' };
        else if (value.value === 0) value = { kind: 'Var', name: 'LOW' };
      }
      return { kind: 'DigitalWrite', pin, value };
    }

    // analogWrite / Pico pwm_set_gpio_level
    if (
      e.kind === 'Call' &&
      (e.callee === 'analogWrite' || e.callee === 'pwm_set_gpio_level') &&
      e.args.length >= 2
    ) {
      const pin = liftPinToCanonical(exprToRawString(e.args[0]), ctx.boardId, ctx.pinAliases);
      return {
        kind: 'AnalogWrite',
        pin,
        value: liftExpression(e.args[1], ctx),
      };
    }

    // delay / delayMicroseconds / Pico sleep_ms / sleep_us
    if (
      e.kind === 'Call' &&
      (e.callee === 'delay' ||
        e.callee === 'delayMicroseconds' ||
        e.callee === 'sleep_ms' ||
        e.callee === 'sleep_us') &&
      e.args.length >= 1
    ) {
      const unit: 'ms' | 'us' =
        e.callee === 'delayMicroseconds' || e.callee === 'sleep_us' ? 'us' : 'ms';
      return {
        kind: 'Delay',
        duration: liftExpression(e.args[0], ctx),
        unit,
      };
    }

    // Serial.print / Serial.println
    if (
      e.kind === 'MethodCall' &&
      exprToRawString(e.object) === 'Serial' &&
      (e.method === 'print' || e.method === 'println')
    ) {
      return {
        kind: 'SerialPrint',
        args: e.args.map((a) => liftExpression(a, ctx)),
        newline: e.method === 'println',
      };
    }

    // Pico printf(...)
    if (e.kind === 'Call' && e.callee === 'printf') {
      const fmt = e.args[0]?.kind === 'Literal' ? String(e.args[0].value) : '';
      const newline = fmt.endsWith('\n') || fmt.endsWith('\\n');
      const rest = e.args.slice(1).map((a) => {
        if (a.kind === 'Call' && a.callee === 'String' && a.args.length === 1) {
          return liftExpression(a.args[0], ctx);
        }
        return liftExpression(a, ctx);
      });
      return {
        kind: 'SerialPrint',
        args: rest.length > 0 ? rest : e.args.map((a) => liftExpression(a, ctx)),
        newline,
      };
    }

    return {
      kind: 'Expr',
      expression: liftExpression(e, ctx),
    };
  }

  return null;
}
