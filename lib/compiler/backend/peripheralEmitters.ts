export interface PeripheralOpEmitContext {
  packageId: string;
  op: string;
  instanceName: string;
  args: string[];
  assignTo?: string;
  indent: string;
  declaredVars: Set<string>;
}

export type PeripheralOpEmitter = (ctx: PeripheralOpEmitContext) => string;

const PACKAGE_OP_EMITTERS = new Map<string, PeripheralOpEmitter>();
const OP_EMITTERS = new Map<string, PeripheralOpEmitter>();

export function registerPackagePeripheralOpEmitter(
  packageId: string,
  op: string,
  emitter: PeripheralOpEmitter
): void {
  PACKAGE_OP_EMITTERS.set(`${packageId}:${op}`, emitter);
}

export function registerPeripheralOpEmitter(
  op: string,
  emitter: PeripheralOpEmitter
): void {
  OP_EMITTERS.set(op, emitter);
}

function assignCallExpr(ctx: PeripheralOpEmitContext, callExpr: string): string {
  if (ctx.assignTo) {
    if (ctx.declaredVars.has(ctx.assignTo)) {
      return `${ctx.indent}${ctx.assignTo} = ${callExpr};`;
    }
    ctx.declaredVars.add(ctx.assignTo);
    return `${ctx.indent}auto ${ctx.assignTo} = ${callExpr};`;
  }
  return `${ctx.indent}${callExpr};`;
}

function registerDefaultArduinoPeripheralEmitters(): void {
  // OLED display 3-arg setCursor(x, y, size) → setTextSize(size); setCursor(x, y);
  registerPackagePeripheralOpEmitter('oled_display', 'setCursor', (ctx) => {
    if (ctx.args.length === 3) {
      return `${ctx.indent}${ctx.instanceName}.setTextSize(${ctx.args[2]});\n${ctx.indent}${ctx.instanceName}.setCursor(${ctx.args[0]}, ${ctx.args[1]});`;
    }
    return assignCallExpr(ctx, `${ctx.instanceName}.setCursor(${ctx.args.join(', ')})`);
  });

  // Direct DC motor placeholder (must be driven via H-bridge driver)
  registerPackagePeripheralOpEmitter('dc_motor', 'drive', (ctx) => {
    return `${ctx.indent}// DC Motor (${ctx.instanceName}): drive(${ctx.args.join(', ')}) — drive via L298N/L293D motor driver`;
  });

  // UART helpers (HC-05 Bluetooth / SoftwareSerial / HardwareSerial)
  registerPeripheralOpEmitter('uartWrite', (ctx) => {
    return `${ctx.indent}${ctx.instanceName}.println(${ctx.args.join(', ') || '""'});`;
  });
  registerPeripheralOpEmitter('uartRead', (ctx) => {
    return assignCallExpr(ctx, `${ctx.instanceName}.readString()`);
  });

  // RF24 helpers (NRF24L01)
  registerPeripheralOpEmitter('rfWrite', (ctx) => {
    const payload = ctx.args.join(', ') || '""';
    return `${ctx.indent}{ String _rfTx = String(${payload}); ${ctx.instanceName}.stopListening(); ${ctx.instanceName}.write(_rfTx.c_str(), _rfTx.length() + 1); }`;
  });
  registerPeripheralOpEmitter('rfRead', (ctx) => {
    if (ctx.assignTo) {
      const readBlock = `${ctx.indent}{ char _rfRx[32] = {0}; ${ctx.instanceName}.startListening(); if (${ctx.instanceName}.available()) { ${ctx.instanceName}.read(&_rfRx, sizeof(_rfRx)); ${ctx.assignTo} = String(_rfRx); } }`;
      if (ctx.declaredVars.has(ctx.assignTo)) {
        return `${ctx.indent}${ctx.assignTo} = "";\n${readBlock}`;
      }
      ctx.declaredVars.add(ctx.assignTo);
      return `${ctx.indent}String ${ctx.assignTo} = "";\n${readBlock}`;
    }
    return `${ctx.indent}{ char _rfRx[32] = {0}; ${ctx.instanceName}.startListening(); if (${ctx.instanceName}.available()) { ${ctx.instanceName}.read(&_rfRx, sizeof(_rfRx)); } }`;
  });

  // ESP32 LEDC lowered calls
  registerPeripheralOpEmitter('ledc_setup', (ctx) => assignCallExpr(ctx, `ledcSetup(${ctx.args.join(', ')})`));
  registerPeripheralOpEmitter('ledc_attach', (ctx) => assignCallExpr(ctx, `ledcAttachPin(${ctx.args.join(', ')})`));
  registerPeripheralOpEmitter('ledc_write', (ctx) => assignCallExpr(ctx, `ledcWrite(${ctx.args.join(', ')})`));

  // Arduino free-function timing/audio calls
  registerPeripheralOpEmitter('tone', (ctx) => assignCallExpr(ctx, `tone(${ctx.args.join(', ')})`));
  registerPeripheralOpEmitter('noTone', (ctx) => assignCallExpr(ctx, `noTone(${ctx.args.join(', ')})`));
}

registerDefaultArduinoPeripheralEmitters();

/**
 * Emits C++ code for a canonical IR `PeripheralOp` using registered package/op emitters,
 * falling back to standard method/function call syntax.
 */
export function emitPeripheralOp(ctx: PeripheralOpEmitContext): string {
  const pkgEmitter = PACKAGE_OP_EMITTERS.get(`${ctx.packageId}:${ctx.op}`);
  if (pkgEmitter) {
    return pkgEmitter(ctx);
  }
  const opEmitter = OP_EMITTERS.get(ctx.op);
  if (opEmitter) {
    return opEmitter(ctx);
  }

  const argsCode = ctx.args.join(', ');
  let callExpr: string;
  if (ctx.op.includes('.')) {
    callExpr = `${ctx.op}(${argsCode})`;
  } else if (ctx.instanceName) {
    callExpr = `${ctx.instanceName}.${ctx.op}(${argsCode})`;
  } else {
    callExpr = `${ctx.op}(${argsCode})`;
  }
  return assignCallExpr(ctx, callExpr);
}
