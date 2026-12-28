import type { GraphNodeData } from '../api/types';
import type {
  ExpressionNode,
  ProgramNode,
  StatementNode,
} from '../ast/ast';
import type {
  IRExpression,
  IRProgram,
  IRStatement,
  LoweredIRProgram,
} from '../ir/types';
import { getComponentPackage } from '../../registry/components';
import { parseExpressionString } from '../parser/expressionParser';

export interface StackFrame {
  functionName: string;
  variables: Record<string, any>;
  statements: Array<StatementNode | IRStatement>;
  currentStatementIndex: number;
  loopState?: {
    init: boolean;
    updateExpr?: any;
    conditionExpr?: any;
    bodyStatements?: Array<StatementNode | IRStatement>;
  };
}

const DEFAULT_MOCK_STATE_BY_PACKAGE: Record<string, (params: Record<string, any>) => Record<string, any>> = {
  dht11: () => ({ temperature: 24.0, humidity: 45.0 }),
  ultrasonic_hcsr04: () => ({ distance: 50 }),
  ldr_light: () => ({ val: 512, lightLevel: 512 }),
  soil_moisture: () => ({ val: 512, moisture: 512 }),
  water_level: () => ({ val: 512, waterLevel: 512 }),
  mq_gas: () => ({ val: 512, gasLevel: 512 }),
  pir_motion: () => ({ val: 0, motion: 0 }),
  ir_obstacle: () => ({ val: 0, obstacle: 0 }),
  vibration_sensor: () => ({ val: 0, vibration: 0 }),
  flame_sensor: () => ({ val: 0, flame: 0 }),
  push_button: () => ({ val: 0, pressed: 0 }),
  servo_motor: (params) => ({ angle: Number(params.angle ?? 90) }),
  lcd_16x2: () => ({ lines: ['', ''] }),
  oled_display: () => ({ text: '' }),
  led: () => ({ state: 0 }),
  buzzer: () => ({ state: 0, frequency: 0 }),
  relay: () => ({ state: 0 }),
  dc_motor: () => ({ speed: 0, direction: 'forward' }),
  l298n: () => ({ speed: 0, direction: 'Forward' }),
  l293d: () => ({ speed: 0, direction: 'Forward' }),
};

const BUILTIN_CONSTANTS: Record<string, number | boolean> = {
  HIGH: 1,
  LOW: 0,
  INPUT: 0,
  OUTPUT: 1,
  INPUT_PULLUP: 2,
  true: true,
  false: false,
  TRUE: true,
  FALSE: false,
  LED_BUILTIN: 13,
};

const LEGACY_CALLEE_TO_PACKAGE: Record<string, string> = {
  dht: 'dht11',
  ultrasonic: 'ultrasonic_hcsr04',
  ldr: 'ldr_light',
  soilMoisture: 'soil_moisture',
  waterLevel: 'water_level',
  mqGas: 'mq_gas',
  pir: 'pir_motion',
  ir: 'ir_obstacle',
  vibration: 'vibration_sensor',
  flame: 'flame_sensor',
  servo: 'servo_motor',
  lcd: 'lcd_16x2',
  oled: 'oled_display',
  l298n: 'l298n',
  l293d: 'l293d',
};

function sanitizeSimKey(raw: string): string {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
  return cleaned || 'component';
}

function isBoardNode(node: GraphNodeData): boolean {
  return (
    node.type === 'boardNode' ||
    node.type === 'unoNode' ||
    node.id === 'arduino-uno' ||
    node.id === 'board'
  );
}

function isIRProgramLike(input: unknown): input is IRProgram {
  return Boolean(
    input &&
      typeof input === 'object' &&
      'loop' in input &&
      'setup' in input &&
      Array.isArray((input as IRProgram).loop)
  );
}

function isLoweredIRProgramLike(input: unknown): input is LoweredIRProgram {
  return Boolean(
    input &&
      typeof input === 'object' &&
      'ir' in input &&
      'loweredLoop' in input &&
      Array.isArray((input as LoweredIRProgram).loweredLoop)
  );
}

function isIRStatement(stmt: StatementNode | IRStatement): stmt is IRStatement {
  const kind = (stmt as IRStatement).kind;
  return (
    kind === 'VarDecl' ||
    kind === 'Assign' ||
    kind === 'PinMode' ||
    kind === 'DigitalWrite' ||
    kind === 'AnalogWrite' ||
    kind === 'Delay' ||
    kind === 'SerialPrint' ||
    kind === 'PeripheralOp' ||
    kind === 'If' ||
    kind === 'For' ||
    kind === 'Return' ||
    kind === 'Expr'
  );
}

function isIRExpression(expr: ExpressionNode | IRExpression): expr is IRExpression {
  const kind = (expr as IRExpression).kind;
  return (
    kind === 'Var' ||
    kind === 'DigitalRead' ||
    kind === 'AnalogRead' ||
    kind === 'PulseIn' ||
    kind === 'SerialReadInt' ||
    kind === 'Binary' ||
    kind === 'Unary' ||
    kind === 'Call'
  );
}

export interface SimPinState {
  pin: string;
  mode: 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP';
  value: number;
  kind: 'digital' | 'analog';
  lastUpdatedStep: number;
}

export interface SimLogEntry {
  id: number;
  step: number;
  source: 'serial' | 'pin' | 'peripheral' | 'system' | 'error';
  message: string;
  timestamp: number;
}

export interface SimSnapshot {
  running: boolean;
  phase: 'setup' | 'loop';
  stepCount: number;
  cycleCount: number;
  currentNodeId: string | null;
  variables: Record<string, any>;
  pinStates: Record<string, SimPinState>;
  hardwareStates: Record<string, Record<string, any>>;
  logs: SimLogEntry[];
}

export interface LoadProgramOptions {
  continuousLoop?: boolean;
}

export class SimulationEngine {
  private callStack: StackFrame[] = [];
  private globals: Record<string, any> = {};
  private consoleLogs: string[] = [];
  private structuredLogs: SimLogEntry[] = [];
  private nextLogId = 1;
  private pinStates: Record<string, SimPinState> = {};
  private serialInputQueue: string[] = [];
  private continuousLoop = false;
  private loopStatementsCache: Array<StatementNode | IRStatement> = [];
  private phase: 'setup' | 'loop' = 'setup';
  private stepCount = 0;
  private cycleCount = 0;
  private lastNodeId: string | null = null;
  private lastFrameVariables: Record<string, any> = {};
  private pinToComponentKey: Record<string, string> = {};
  private startTimeMs = Date.now();
  private hardwareStates: Record<string, any> = {};
  private instanceIdIndex: Record<string, string> = {};
  private packageIdIndex: Record<string, string[]> = {};
  private isRunning: boolean = false;
  private maxStackDepth = 100;
  private functionDeclarations: Record<string, any> = {};

  public loadProgram(
    program: ProgramNode | IRProgram | LoweredIRProgram,
    schemaNodes: GraphNodeData[] = [],
    options: LoadProgramOptions = {}
  ): void {
    this.callStack = [];
    this.globals = {};
    this.consoleLogs = [];
    this.structuredLogs = [];
    this.nextLogId = 1;
    this.pinStates = {};
    this.serialInputQueue = [];
    this.continuousLoop = Boolean(options.continuousLoop);
    this.loopStatementsCache = [];
    this.phase = 'setup';
    this.stepCount = 0;
    this.cycleCount = 0;
    this.lastNodeId = null;
    this.lastFrameVariables = {};
    this.pinToComponentKey = {};
    this.startTimeMs = Date.now();
    this.hardwareStates = {};
    this.instanceIdIndex = {};
    this.packageIdIndex = {};
    this.isRunning = true;
    this.functionDeclarations = {};

    if (isLoweredIRProgramLike(program)) {
      this.loadFromIR(
        program.ir,
        program.loweredFunctions.length > 0 ? program.loweredFunctions : program.ir.functions,
        program.loweredSetup.length > 0 ? program.loweredSetup : program.ir.setup,
        program.loweredLoop.length > 0 ? program.loweredLoop : program.ir.loop
      );
      return;
    }

    if (isIRProgramLike(program)) {
      this.loadFromIR(program, program.functions, program.setup, program.loop);
      return;
    }

    // AST ProgramNode path
    for (const stmt of program.body) {
      if (stmt.kind === 'FunctionDeclaration') {
        this.functionDeclarations[stmt.name] = stmt;
      }
    }

    // Seed mock hardware states strictly by canonical instanceName / componentInstanceId / packageId (never data.label)
    for (const node of schemaNodes) {
      if (isBoardNode(node)) continue;

      const nodeData = (node.data && typeof node.data === 'object' ? node.data : {}) as Record<string, any>;
      const params = (nodeData.params && typeof nodeData.params === 'object'
        ? nodeData.params
        : node.params || {}) as Record<string, any>;

      const packageId =
        (typeof params.packageId === 'string' && params.packageId.trim()) ||
        (typeof nodeData.packageId === 'string' && nodeData.packageId.trim()) ||
        (typeof node.packageId === 'string' && node.packageId.trim()) ||
        (typeof nodeData.definition?.metadata?.id === 'string' && nodeData.definition.metadata.id.trim()) ||
        (typeof nodeData.definition?.id === 'string' && nodeData.definition.id.trim()) ||
        (typeof nodeData.componentType === 'string' && nodeData.componentType.trim()) ||
        '';

      const instanceId =
        (typeof nodeData.componentInstanceId === 'string' && nodeData.componentInstanceId.trim()) ||
        (typeof node.componentInstanceId === 'string' && node.componentInstanceId.trim()) ||
        (typeof params.componentInstanceId === 'string' && params.componentInstanceId.trim()) ||
        node.id;

      const explicitInstanceName =
        (typeof nodeData.instanceName === 'string' && nodeData.instanceName.trim()) ||
        (typeof node.instanceName === 'string' && node.instanceName.trim()) ||
        (typeof params.instanceName === 'string' && params.instanceName.trim());

      const canonicalKey = sanitizeSimKey(
        explicitInstanceName || (packageId ? `${packageId}_${instanceId}` : instanceId)
      );

      if (packageId || explicitInstanceName) {
        this.seedHardwareComponent(canonicalKey, instanceId, packageId, params);
      }
    }

    const loopStatements = program.body.filter(
      (stmt): stmt is StatementNode => stmt.kind !== 'FunctionDeclaration'
    );

    this.loopStatementsCache = [...loopStatements];
    this.phase = 'loop';
    this.callStack.push({
      functionName: 'loop',
      variables: {},
      statements: [...loopStatements],
      currentStatementIndex: 0,
    });
  }

  private loadFromIR(
    ir: IRProgram,
    functions: IRProgram['functions'],
    setup: IRStatement[],
    loop: IRStatement[]
  ): void {
    for (const fn of functions) {
      this.functionDeclarations[fn.name] = fn;
    }

    for (const comp of ir.components || []) {
      const canonicalKey = sanitizeSimKey(
        comp.instanceName || (comp.packageId ? `${comp.packageId}_${comp.instanceId}` : comp.instanceId)
      );
      this.seedHardwareComponent(canonicalKey, comp.instanceId, comp.packageId, comp.params || {});
    }

    for (const binding of ir.pinBindings || []) {
      if (binding.boardPin) {
        if (!this.pinStates[binding.boardPin]) {
          this.pinStates[binding.boardPin] = {
            pin: binding.boardPin,
            mode: 'OUTPUT',
            value: 0,
            kind: 'digital',
            lastUpdatedStep: 0,
          };
        }
        const resolvedCompKey =
          this.resolveHardwareStateKey(binding.instanceName) ||
          this.resolveHardwareStateKey(binding.componentInstanceId);
        if (resolvedCompKey) {
          this.pinToComponentKey[binding.boardPin] = resolvedCompKey;
        }
      }
    }

    this.loopStatementsCache = [...loop];

    if (setup.length > 0) {
      this.phase = 'setup';
      this.callStack.push({
        functionName: 'setup',
        variables: {},
        statements: [...setup],
        currentStatementIndex: 0,
      });
    } else {
      this.phase = 'loop';
      this.callStack.push({
        functionName: 'loop',
        variables: {},
        statements: [...loop],
        currentStatementIndex: 0,
      });
    }
  }

  private seedHardwareComponent(
    canonicalKey: string,
    instanceId: string,
    packageId: string,
    params: Record<string, any>
  ): void {
    const initializer = packageId ? DEFAULT_MOCK_STATE_BY_PACKAGE[packageId] : undefined;
    let initialState: Record<string, any>;

    if (initializer) {
      initialState = initializer(params);
    } else {
      initialState = {};
      const pkg = packageId ? getComponentPackage(packageId) : undefined;
      if (pkg?.outputs) {
        for (const out of pkg.outputs) {
          if (out.type === 'int' || out.type === 'float') {
            initialState[out.id] = 0;
          } else if (out.type === 'bool') {
            initialState[out.id] = false;
          } else {
            initialState[out.id] = '';
          }
        }
      }
    }

    this.hardwareStates[canonicalKey] = {
      ...initialState,
      _instanceId: instanceId,
      _packageId: packageId,
    };

    if (instanceId) {
      this.instanceIdIndex[instanceId] = canonicalKey;
      this.instanceIdIndex[sanitizeSimKey(instanceId)] = canonicalKey;
    }
    if (packageId) {
      const list = this.packageIdIndex[packageId] || [];
      if (!list.includes(canonicalKey)) {
        list.push(canonicalKey);
        this.packageIdIndex[packageId] = list;
      }
    }
  }

  public getVariables(): Record<string, any> {
    const currentFrame = this.getCurrentFrame();
    if (!currentFrame) return { ...this.globals, ...this.lastFrameVariables };
    return { ...this.globals, ...currentFrame.variables };
  }

  public getConsoleLogs(): string[] {
    return this.consoleLogs;
  }

  public getStructuredLogs(): SimLogEntry[] {
    return [...this.structuredLogs];
  }

  public clearLogs(): void {
    this.consoleLogs = [];
    this.structuredLogs = [];
  }

  public getPinStates(): Record<string, SimPinState> {
    const out: Record<string, SimPinState> = {};
    for (const [k, v] of Object.entries(this.pinStates)) {
      out[k] = { ...v };
    }
    return out;
  }

  private resolvePinKey(rawPin: string): string {
    const pin = String(rawPin || '');
    if (!pin) return pin;
    if (this.pinStates[pin]) return pin;
    if (/^\d+$/.test(pin) && this.pinStates[`D${pin}`]) return `D${pin}`;
    if (/^D(\d+)$/i.test(pin) && this.pinStates[pin.slice(1)]) return pin.slice(1);
    return pin;
  }

  public setPinInput(pin: string, value: number, kind: 'digital' | 'analog' = 'digital'): void {
    if (!pin) return;
    const pinKey = this.resolvePinKey(pin);
    const normalized =
      kind === 'digital'
        ? Number(value) ? 1 : 0
        : Math.max(0, Math.min(1023, Math.round(Number(value) || 0)));
    const existing = this.pinStates[pinKey];
    this.pinStates[pinKey] = {
      pin: pinKey,
      mode: existing?.mode === 'INPUT_PULLUP' ? 'INPUT_PULLUP' : 'INPUT',
      value: normalized,
      kind,
      lastUpdatedStep: this.stepCount,
    };
  }

  public pushSerialInput(line: string): void {
    this.serialInputQueue.push(String(line));
    this.pushStructuredLog('system', `[TX] ${line}`);
  }

  public getAllHardwareStates(): Record<string, Record<string, any>> {
    const out: Record<string, Record<string, any>> = {};
    for (const [k, v] of Object.entries(this.hardwareStates)) {
      out[k] = {
        ...v,
        ...(Array.isArray(v?.lines) ? { lines: [...v.lines] } : {}),
      };
    }
    return out;
  }

  public getSnapshot(): SimSnapshot {
    return {
      running: this.isRunning,
      phase: this.phase,
      stepCount: this.stepCount,
      cycleCount: this.cycleCount,
      currentNodeId: this.lastNodeId,
      variables: this.getVariables(),
      pinStates: this.getPinStates(),
      hardwareStates: this.getAllHardwareStates(),
      logs: this.getStructuredLogs(),
    };
  }

  private pushStructuredLog(
    source: SimLogEntry['source'],
    message: string
  ): void {
    this.structuredLogs.push({
      id: this.nextLogId++,
      step: this.stepCount,
      source,
      message,
      timestamp: Date.now(),
    });
    if (this.structuredLogs.length > 500) {
      this.structuredLogs.splice(0, this.structuredLogs.length - 500);
    }
  }

  private handleFrameExhausted(poppedName?: string): boolean {
    if (this.callStack.length > 0) return true;
    if (poppedName === 'setup' && this.loopStatementsCache.length > 0) {
      this.phase = 'loop';
      this.callStack.push({
        functionName: 'loop',
        variables: {},
        statements: [...this.loopStatementsCache],
        currentStatementIndex: 0,
      });
      return true;
    }
    if (poppedName === 'loop' && this.continuousLoop && this.loopStatementsCache.length > 0) {
      this.cycleCount++;
      this.phase = 'loop';
      this.callStack.push({
        functionName: 'loop',
        variables: {},
        statements: [...this.loopStatementsCache],
        currentStatementIndex: 0,
      });
      return true;
    }
    this.isRunning = false;
    return false;
  }

  public setHardwareMockValue(canonicalKeyOrId: string, key: string, value: any): void {
    const resolvedKey = this.resolveHardwareStateKey(canonicalKeyOrId);
    if (resolvedKey && this.hardwareStates[resolvedKey]) {
      this.hardwareStates[resolvedKey][key] = value;
    }
  }

  public getHardwareState(canonicalKeyOrId: string): Record<string, any> | undefined {
    const resolvedKey = this.resolveHardwareStateKey(canonicalKeyOrId);
    return resolvedKey ? this.hardwareStates[resolvedKey] : undefined;
  }

  private resolveHardwareStateKey(keyOrId: string): string | undefined {
    if (!keyOrId) return undefined;
    if (this.hardwareStates[keyOrId]) return keyOrId;

    const sanitized = sanitizeSimKey(keyOrId);
    if (this.hardwareStates[sanitized]) return sanitized;

    if (this.instanceIdIndex[keyOrId]) return this.instanceIdIndex[keyOrId];
    if (this.instanceIdIndex[sanitized]) return this.instanceIdIndex[sanitized];

    const byPkg = this.packageIdIndex[keyOrId] || this.packageIdIndex[sanitized];
    if (byPkg && byPkg.length > 0) return byPkg[0];

    return undefined;
  }

  public step(): {
    currentNodeId: string | null;
    done: boolean;
    error?: string;
    log?: string;
    delayMs?: number;
  } {
    if (!this.isRunning) return { currentNodeId: null, done: true };

    const frame = this.getCurrentFrame();
    if (!frame) {
      this.isRunning = false;
      return { currentNodeId: null, done: true };
    }

    if (frame.loopState) {
      return this.stepLoopFrame(frame);
    }

    if (frame.currentStatementIndex >= frame.statements.length) {
      const poppedName = frame.functionName;
      this.popFrameAndSync();
      if (!this.handleFrameExhausted(poppedName)) {
        this.lastNodeId = null;
        return { currentNodeId: null, done: true };
      }
      return this.step();
    }

    const stmt = frame.statements[frame.currentStatementIndex];
    frame.currentStatementIndex++;
    this.stepCount++;

    const nodeId = stmt.nodeId || null;
    this.lastNodeId = nodeId;

    try {
      if (isIRStatement(stmt)) {
        return this.stepIRStatement(stmt, frame, nodeId);
      }
      return this.stepASTStatement(stmt, frame, nodeId);
    } catch (e: any) {
      const errMsg = e?.message || String(e);
      this.pushStructuredLog('error', `[Error] ${errMsg}`);
      return { currentNodeId: nodeId, done: false, error: errMsg };
    }
  }

  private stepIRStatement(
    stmt: IRStatement,
    frame: StackFrame,
    nodeId: string | null
  ): { currentNodeId: string | null; done: boolean; log?: string; delayMs?: number } {
    switch (stmt.kind) {
      case 'VarDecl': {
        const expr = stmt.init;
        if (expr.kind === 'Call' && this.functionDeclarations[expr.callee]) {
          frame.variables[stmt.name] = undefined;
          this.invokeUserFunction(expr.callee, expr.args, frame.variables);
          return { currentNodeId: nodeId, done: false };
        }
        frame.variables[stmt.name] = this.evaluateIR(expr, frame.variables);
        return { currentNodeId: nodeId, done: false };
      }

      case 'Assign': {
        const expr = stmt.value;
        if (expr.kind === 'Call' && this.functionDeclarations[expr.callee]) {
          this.invokeUserFunction(expr.callee, expr.args, frame.variables);
          return { currentNodeId: nodeId, done: false };
        }
        const val = this.evaluateIR(expr, frame.variables);
        if (stmt.target in frame.variables) {
          frame.variables[stmt.target] = val;
        } else {
          this.globals[stmt.target] = val;
        }
        return { currentNodeId: nodeId, done: false };
      }

      case 'PinMode': {
        const pinKey = this.resolvePinKey(stmt.pin);
        const existing = this.pinStates[pinKey];
        const defaultValue =
          existing?.value !== undefined
            ? existing.value
            : stmt.mode === 'INPUT_PULLUP'
              ? 1
              : 0;
        this.pinStates[pinKey] = {
          pin: pinKey,
          mode: stmt.mode,
          value: defaultValue,
          kind: existing?.kind || 'digital',
          lastUpdatedStep: this.stepCount,
        };
        return { currentNodeId: nodeId, done: false };
      }

      case 'DigitalWrite': {
        const pinKey = this.resolvePinKey(stmt.pin);
        const val = this.evaluateIR(stmt.value, frame.variables);
        const normalized = val === true || val === 'HIGH' || Number(val) > 0 ? 1 : 0;
        const existing = this.pinStates[pinKey];
        this.pinStates[pinKey] = {
          pin: pinKey,
          mode: existing?.mode || 'OUTPUT',
          value: normalized,
          kind: 'digital',
          lastUpdatedStep: this.stepCount,
        };
        const logMsg = `[MCU Pin] Pin ${pinKey} set to ${val}`;
        this.consoleLogs.push(logMsg);
        this.pushStructuredLog('pin', logMsg);
        return { currentNodeId: nodeId, done: false, log: logMsg };
      }

      case 'AnalogWrite': {
        const pinKey = this.resolvePinKey(stmt.pin);
        const val = this.evaluateIR(stmt.value, frame.variables);
        const clamped = Math.max(0, Math.min(255, Math.round(Number(val) || 0)));
        const existing = this.pinStates[pinKey];
        this.pinStates[pinKey] = {
          pin: pinKey,
          mode: existing?.mode || 'OUTPUT',
          value: clamped,
          kind: 'analog',
          lastUpdatedStep: this.stepCount,
        };
        const logMsg = `[MCU PWM] Pin ${pinKey} duty set to ${val}`;
        this.consoleLogs.push(logMsg);
        this.pushStructuredLog('pin', logMsg);
        return { currentNodeId: nodeId, done: false, log: logMsg };
      }

      case 'Delay': {
        const dur = Number(this.evaluateIR(stmt.duration, frame.variables));
        const delayMs = stmt.unit === 'us' ? Math.max(1, Math.round(dur / 1000)) : dur;
        return { currentNodeId: nodeId, done: false, delayMs };
      }

      case 'SerialPrint': {
        const rendered = stmt.args.map((a) => String(this.evaluateIR(a, frame.variables))).join(' ');
        const logMsg = `[Serial Monitor] ${rendered}`;
        this.consoleLogs.push(logMsg);
        this.pushStructuredLog('serial', logMsg);
        return { currentNodeId: nodeId, done: false, log: logMsg };
      }

      case 'PeripheralOp': {
        const resolvedKey =
          this.resolveHardwareStateKey(stmt.instanceName) ||
          this.resolveHardwareStateKey(stmt.packageId);
        const state = (resolvedKey ? this.hardwareStates[resolvedKey] : undefined) || {};
        const args = stmt.args.map((a) => this.evaluateIR(a, frame.variables));
        const op = stmt.op;

        let resultVal: any = 0;
        let outLog = `[${stmt.packageId || stmt.instanceName}] ${op}(${args.join(', ')})`;

        if (op.toLowerCase().includes('temp')) {
          resultVal = state.temperature ?? 24.0;
          outLog = `[${stmt.packageId}] Read Temp: ${resultVal}°C`;
        } else if (op.toLowerCase().includes('hum')) {
          resultVal = state.humidity ?? 45.0;
          outLog = `[${stmt.packageId}] Read Hum: ${resultVal}%`;
        } else if (op.toLowerCase().includes('dist')) {
          resultVal = state.distance ?? 50;
          outLog = `[${stmt.packageId}] Measured Distance: ${resultVal} cm`;
        } else if (op.toLowerCase().includes('write') && stmt.packageId === 'servo_motor') {
          const angle = Number(args[0] ?? 90);
          state.angle = angle;
          outLog = `[${stmt.packageId}] Rotated to ${angle}°`;
        }

        if (stmt.assignTo) {
          frame.variables[stmt.assignTo] = resultVal;
        }
        this.consoleLogs.push(outLog);
        this.pushStructuredLog('peripheral', outLog);
        return { currentNodeId: nodeId, done: false, log: outLog };
      }

      case 'If': {
        const cond = this.evaluateIR(stmt.condition, frame.variables);
        if (cond) {
          this.pushFrame('if_true', stmt.thenBody, frame.variables);
        } else if (stmt.elseBody) {
          this.pushFrame('if_false', stmt.elseBody, frame.variables);
        }
        return { currentNodeId: nodeId, done: false };
      }

      case 'For': {
        const loopVars = { ...frame.variables };
        if (stmt.init.kind === 'VarDecl') {
          loopVars[stmt.init.name] = this.evaluateIR(stmt.init.init, frame.variables);
        } else if (stmt.init.kind === 'Assign') {
          loopVars[stmt.init.target] = this.evaluateIR(stmt.init.value, frame.variables);
        }
        this.pushFrame('for_loop', [], loopVars);
        const loopFrame = this.getCurrentFrame()!;
        loopFrame.loopState = {
          init: true,
          updateExpr: stmt.update,
          conditionExpr: stmt.condition,
          bodyStatements: stmt.body,
        };
        return { currentNodeId: nodeId, done: false };
      }

      case 'Return': {
        const val = stmt.value ? this.evaluateIR(stmt.value, frame.variables) : undefined;
        this.completeReturn(val);
        return { currentNodeId: nodeId, done: false };
      }

      case 'Expr': {
        if (stmt.expression.kind === 'Call' && this.functionDeclarations[stmt.expression.callee]) {
          this.invokeUserFunction(stmt.expression.callee, stmt.expression.args, frame.variables);
          return { currentNodeId: nodeId, done: false };
        }
        this.evaluateIR(stmt.expression, frame.variables);
        return { currentNodeId: nodeId, done: false };
      }
    }
  }

  private stepASTStatement(
    stmt: StatementNode,
    frame: StackFrame,
    nodeId: string | null
  ): { currentNodeId: string | null; done: boolean; log?: string; delayMs?: number } {
    switch (stmt.kind) {
      case 'VariableDeclaration': {
        const expr = stmt.value;
        if (expr && expr.kind === 'CallExpression' && this.functionDeclarations[expr.callee]) {
          frame.variables[stmt.name] = undefined;
          this.invokeUserFunction(expr.callee, expr.arguments, frame.variables);
          return { currentNodeId: nodeId, done: false };
        }
        frame.variables[stmt.name] = this.evaluate(stmt.value, frame.variables);
        return { currentNodeId: nodeId, done: false };
      }

      case 'Assignment': {
        const expr = stmt.value;
        if (expr && expr.kind === 'CallExpression' && this.functionDeclarations[expr.callee]) {
          this.invokeUserFunction(expr.callee, expr.arguments, frame.variables);
          return { currentNodeId: nodeId, done: false };
        }
        const val = this.evaluate(stmt.value, frame.variables);
        if (stmt.name in frame.variables) {
          frame.variables[stmt.name] = val;
        } else {
          this.globals[stmt.name] = val;
        }
        return { currentNodeId: nodeId, done: false };
      }

      case 'ReturnStatement': {
        const val = stmt.value ? this.evaluate(stmt.value, frame.variables) : undefined;
        this.completeReturn(val);
        return { currentNodeId: nodeId, done: false };
      }

      case 'IfStatement': {
        const cond = this.evaluate(stmt.condition, frame.variables);
        if (cond) {
          this.pushFrame('if_true', stmt.consequent.body, frame.variables);
        } else if (stmt.alternate) {
          this.pushFrame('if_false', stmt.alternate.body, frame.variables);
        }
        return { currentNodeId: nodeId, done: false };
      }

      case 'ForLoop': {
        const loopVars = { ...frame.variables };
        const loopVarName = (stmt.init as any).name;
        const startVal = this.evaluate((stmt.init as any).value, frame.variables);
        loopVars[loopVarName] = startVal;

        this.pushFrame('for_loop', [], loopVars);
        const loopFrame = this.getCurrentFrame()!;
        loopFrame.loopState = {
          init: true,
          updateExpr: stmt.update,
          conditionExpr: stmt.condition,
          bodyStatements: stmt.body.body,
        };
        return { currentNodeId: nodeId, done: false };
      }

      case 'ExpressionStatement': {
        const expr = stmt.expression;

        if (expr.kind === 'CallExpression' && expr.callee.includes('.custom')) {
          const rawCalleeKey = expr.callee.split('.')[0];
          const packageId = LEGACY_CALLEE_TO_PACKAGE[rawCalleeKey] || rawCalleeKey;
          const rawParams = expr.arguments[0] as any;
          let params: Record<string, string> = {};
          if (rawParams && rawParams.kind === 'Literal') {
            try {
              params = JSON.parse(String(rawParams.value));
            } catch {
              // ignore non-JSON param payloads
            }
          }

          const stateKey =
            (params.instanceName && this.resolveHardwareStateKey(params.instanceName)) ||
            (params.componentInstanceId && this.resolveHardwareStateKey(params.componentInstanceId)) ||
            this.resolveHardwareStateKey(packageId) ||
            this.resolveHardwareStateKey(rawCalleeKey);

          const mockState = (stateKey ? this.hardwareStates[stateKey] : undefined) || {};
          const pkgDef = getComponentPackage(packageId);
          const displayTitle = pkgDef?.metadata?.name || packageId;

          const evalPrintText = (rawStr: string, vars: Record<string, any>): string => {
            const parts = this.parsePrintArguments(rawStr);
            return parts
              .map((part) => {
                const parsedExpr = parseExpressionString(part);
                try {
                  const val = this.evaluate(parsedExpr, vars);
                  return val === undefined ? '' : String(val);
                } catch {
                  return part.replace(/^["']|["']$/g, '');
                }
              })
              .join('');
          };

          let outLog = '';
          if (packageId === 'dht11' || rawCalleeKey === 'dht') {
            const tempVar = params.varTemp || 'temp';
            const humVar = params.varHum || 'hum';
            const tempVal = mockState.temperature ?? 24.0;
            const humVal = mockState.humidity ?? 45.0;
            frame.variables[tempVar] = tempVal;
            frame.variables[humVar] = humVal;
            outLog = `[${displayTitle}] Read Temp: ${tempVal}°C, Hum: ${humVal}%`;
          } else if (packageId === 'ultrasonic_hcsr04' || rawCalleeKey === 'ultrasonic') {
            const distVar = params.varDist || 'distance';
            const distVal = mockState.distance ?? 50;
            frame.variables[distVar] = distVal;
            outLog = `[${displayTitle}] Measured Distance: ${distVal} cm`;
          } else if (
            ['ldr_light', 'soil_moisture', 'water_level', 'mq_gas'].includes(packageId)
          ) {
            const defaultVars: Record<string, string> = {
              ldr_light: 'lightVal',
              soil_moisture: 'moisture',
              water_level: 'waterLevel',
              mq_gas: 'gasVal',
            };
            const varName = params[defaultVars[packageId]] || defaultVars[packageId];
            const val = mockState.val ?? 512;
            frame.variables[varName] = val;
            outLog = `[${displayTitle}] Measured Value: ${val}`;
          } else if (
            ['pir_motion', 'ir_obstacle', 'vibration_sensor', 'flame_sensor'].includes(packageId)
          ) {
            const defaultVars: Record<string, string> = {
              pir_motion: 'motion',
              ir_obstacle: 'obstacle',
              vibration_sensor: 'vibration',
              flame_sensor: 'flameVal',
            };
            const varName = params[defaultVars[packageId]] || defaultVars[packageId];
            const val = mockState.val ?? 0;
            frame.variables[varName] = val;
            outLog = `[${displayTitle}] Signal: ${val === 1 ? 'HIGH' : 'LOW'}`;
          } else if (packageId === 'servo_motor' || rawCalleeKey === 'servo') {
            const angle = Number(params.angle || '90');
            mockState.angle = angle;
            outLog = `[${displayTitle}] Rotated to ${angle}°`;
          } else if (packageId === 'lcd_16x2' || rawCalleeKey === 'lcd') {
            const text = evalPrintText(params.text || '', frame.variables);
            const row = Number(params.row || '0');
            const lines = mockState.lines || ['', ''];
            lines[row] = text;
            mockState.lines = lines;
            outLog = `[${displayTitle}] Prints line ${row}: "${text}"`;
          } else if (packageId === 'oled_display' || rawCalleeKey === 'oled') {
            const text = evalPrintText(params.text || '', frame.variables);
            mockState.text = text;
            outLog = `[${displayTitle}] Display text: "${text}"`;
          } else if (packageId === 'l298n' || packageId === 'l293d') {
            const motor = params.motor || 'Motor A';
            const dir = params.direction || 'Forward';
            const spd = params.speed || '255';
            outLog = `[${displayTitle}] Control ${motor}: Direction: ${dir}, Speed: ${spd}`;
          }

          if (outLog) {
            this.consoleLogs.push(outLog);
            this.pushStructuredLog('peripheral', outLog);
          }
          return { currentNodeId: nodeId, done: false, log: outLog };
        }

        if (expr.kind === 'CallExpression') {
          if (this.functionDeclarations[expr.callee]) {
            this.invokeUserFunction(expr.callee, expr.arguments, frame.variables);
            return { currentNodeId: nodeId, done: false };
          }

          if (expr.callee === 'Serial.println' || expr.callee === 'Serial.print') {
            const val = this.evaluate(expr.arguments[0], frame.variables);
            const logMsg = `[Serial Monitor] ${val}`;
            this.consoleLogs.push(logMsg);
            this.pushStructuredLog('serial', logMsg);
            return { currentNodeId: nodeId, done: false, log: logMsg };
          }

          if (expr.callee === 'delay') {
            const ms = Number(this.evaluate(expr.arguments[0], frame.variables));
            return { currentNodeId: nodeId, done: false, delayMs: ms };
          }

          if (expr.callee === 'delayMicroseconds') {
            const us = Number(this.evaluate(expr.arguments[0], frame.variables));
            return { currentNodeId: nodeId, done: false, delayMs: Math.max(1, Math.round(us / 1000)) };
          }

          if (expr.callee === 'digitalWrite') {
            const pinKey = this.resolvePinKey(String(this.evaluate(expr.arguments[0], frame.variables)));
            const val = this.evaluate(expr.arguments[1], frame.variables);
            const normalized = val === true || val === 'HIGH' || Number(val) > 0 ? 1 : 0;
            const existing = this.pinStates[pinKey];
            this.pinStates[pinKey] = {
              pin: pinKey,
              mode: existing?.mode || 'OUTPUT',
              value: normalized,
              kind: 'digital',
              lastUpdatedStep: this.stepCount,
            };
            const logMsg = `[MCU Pin] Pin ${pinKey} set to ${val}`;
            this.consoleLogs.push(logMsg);
            this.pushStructuredLog('pin', logMsg);
            return { currentNodeId: nodeId, done: false, log: logMsg };
          }
        }

        this.evaluate(expr, frame.variables);
        return { currentNodeId: nodeId, done: false };
      }
    }

    return { currentNodeId: nodeId, done: false };
  }

  private stepLoopFrame(frame: StackFrame): {
    currentNodeId: string | null;
    done: boolean;
    error?: string;
    log?: string;
    delayMs?: number;
  } {
    const state = frame.loopState!;
    try {
      if (!state.init) {
        const updateStmt = state.updateExpr;
        if (updateStmt?.kind === 'Assignment') {
          frame.variables[updateStmt.name] = this.evaluate(updateStmt.value, frame.variables);
        } else if (updateStmt?.kind === 'Assign') {
          frame.variables[updateStmt.target] = this.evaluateIR(updateStmt.value, frame.variables);
        } else if (updateStmt?.kind === 'Expr') {
          this.evaluateIR(updateStmt.expression, frame.variables);
        } else if (updateStmt && 'kind' in updateStmt) {
          this.evaluateAnyExpr(updateStmt, frame.variables);
        }
      }
      state.init = false;

      const checkCond = this.evaluateAnyExpr(state.conditionExpr, frame.variables);
      if (checkCond) {
        this.pushFrame('loop_body', state.bodyStatements || [], frame.variables);
        return this.step();
      }

      const poppedName = frame.functionName;
      this.popFrameAndSync();
      if (!this.handleFrameExhausted(poppedName)) {
        this.lastNodeId = null;
        return { currentNodeId: null, done: true };
      }
      return this.step();
    } catch (e: any) {
      const errMsg = e?.message || String(e);
      this.pushStructuredLog('error', `[Error] ${errMsg}`);
      return { currentNodeId: null, done: false, error: errMsg };
    }
  }

  private popFrameAndSync(): void {
    const popped = this.callStack.pop();
    if (!popped) return;
    if (this.callStack.length === 0 && popped.functionName === 'loop') {
      this.lastFrameVariables = { ...popped.variables };
    }
    if (popped.functionName === 'if_true' || popped.functionName === 'if_false' || popped.functionName === 'loop_body' || popped.functionName === 'for_loop') {
      const parent = this.getCurrentFrame();
      if (parent) {
        for (const key of Object.keys(parent.variables)) {
          if (key in popped.variables) {
            parent.variables[key] = popped.variables[key];
          }
        }
      }
    }
  }

  private invokeUserFunction(
    fnName: string,
    argExprs: Array<ExpressionNode | IRExpression>,
    callerVars: Record<string, any>
  ): void {
    const userFn = this.functionDeclarations[fnName];
    if (!userFn) return;
    const args = argExprs.map((arg) => this.evaluateAnyExpr(arg, callerVars));
    const localVars: Record<string, any> = {};
    (userFn.params || []).forEach((param: any, idx: number) => {
      localVars[param.name] = args[idx] !== undefined ? args[idx] : 0;
    });
    const bodyStmts = Array.isArray(userFn.body) ? userFn.body : userFn.body?.body || [];
    this.pushFrame(userFn.name, bodyStmts, localVars);
  }

  private completeReturn(val: any): void {
    this.callStack.pop();
    const parentFrame = this.getCurrentFrame();
    if (!parentFrame) return;
    const parentStmt = parentFrame.statements[parentFrame.currentStatementIndex - 1];
    if (!parentStmt) return;
    if (parentStmt.kind === 'Assignment' || parentStmt.kind === 'VariableDeclaration') {
      parentFrame.variables[parentStmt.name] = val;
    } else if (parentStmt.kind === 'VarDecl') {
      parentFrame.variables[parentStmt.name] = val;
    } else if (parentStmt.kind === 'Assign') {
      parentFrame.variables[parentStmt.target] = val;
    }
  }

  private evaluateAnyExpr(expr: ExpressionNode | IRExpression, variables: Record<string, any>): any {
    if (!expr) return undefined;
    if (isIRExpression(expr)) {
      return this.evaluateIR(expr, variables);
    }
    return this.evaluate(expr as ExpressionNode, variables);
  }

  private evaluateIR(expr: IRExpression, variables: Record<string, any>): any {
    switch (expr.kind) {
      case 'Literal':
        return expr.value;
      case 'Var':
        if (expr.name in variables) return variables[expr.name];
        if (expr.name in this.globals) return this.globals[expr.name];
        if (expr.name in BUILTIN_CONSTANTS) return BUILTIN_CONSTANTS[expr.name];
        throw new Error(`Undeclared identifier reference: "${expr.name}"`);
      case 'DigitalRead': {
        const pinKey = this.resolvePinKey(expr.pin);
        const existing = this.pinStates[pinKey];
        if (!existing) {
          this.pinStates[pinKey] = {
            pin: pinKey,
            mode: 'INPUT',
            value: 0,
            kind: 'digital',
            lastUpdatedStep: this.stepCount,
          };
          return 0;
        }
        return existing.value ? 1 : 0;
      }
      case 'AnalogRead': {
        const pinKey = this.resolvePinKey(expr.pin);
        const existing = this.pinStates[pinKey];
        if (!existing) {
          this.pinStates[pinKey] = {
            pin: pinKey,
            mode: 'INPUT',
            value: 512,
            kind: 'analog',
            lastUpdatedStep: this.stepCount,
          };
          return 512;
        }
        return Number(existing.value) || 0;
      }
      case 'PulseIn': {
        const pinKey = this.resolvePinKey(expr.pin);
        const compKey =
          this.pinToComponentKey[pinKey] ||
          this.pinToComponentKey[expr.pin] ||
          this.packageIdIndex['ultrasonic_hcsr04']?.[0];
        const compState = compKey ? this.hardwareStates[compKey] : undefined;
        if (compState && typeof compState.distance === 'number') {
          return Math.round((Number(compState.distance) * 2) / 0.034);
        }
        return 1000;
      }
      case 'SerialReadInt': {
        const raw = this.serialInputQueue.shift();
        if (raw === undefined) return 0;
        const parsed = parseInt(raw, 10);
        return Number.isNaN(parsed) ? 0 : parsed;
      }
      case 'Binary':
        return this.applyBinaryOp(
          expr.op,
          this.evaluateIR(expr.left, variables),
          this.evaluateIR(expr.right, variables)
        );
      case 'Unary': {
        const val = this.evaluateIR(expr.operand, variables);
        if (expr.op === '!') return !val;
        if (expr.op === '-') return -val;
        if (expr.op === '+') return +val;
        throw new Error(`Unsupported unary operator "${expr.op}"`);
      }
      case 'Call':
        if (expr.callee === 'millis') {
          return Date.now() - this.startTimeMs;
        }
        if (expr.callee === 'micros') {
          return (Date.now() - this.startTimeMs) * 1000;
        }
        if (expr.callee === 'digitalRead') {
          const pinArg = expr.args[0] ? this.resolvePinKey(String(this.evaluateIR(expr.args[0], variables))) : '';
          if (pinArg) {
            const existing = this.pinStates[pinArg];
            if (!existing) {
              this.pinStates[pinArg] = {
                pin: pinArg,
                mode: 'INPUT',
                value: 0,
                kind: 'digital',
                lastUpdatedStep: this.stepCount,
              };
              return 0;
            }
            return existing.value ? 1 : 0;
          }
          return 0;
        }
        if (expr.callee === 'analogRead') {
          const pinArg = expr.args[0] ? this.resolvePinKey(String(this.evaluateIR(expr.args[0], variables))) : '';
          if (pinArg) {
            const existing = this.pinStates[pinArg];
            if (!existing) {
              this.pinStates[pinArg] = {
                pin: pinArg,
                mode: 'INPUT',
                value: 512,
                kind: 'analog',
                lastUpdatedStep: this.stepCount,
              };
              return 512;
            }
            return Number(existing.value) || 0;
          }
          return 512;
        }
        return 0;
    }
  }

  private evaluate(expr: ExpressionNode, variables: Record<string, any>): any {
    switch (expr.kind) {
      case 'Literal':
        return expr.value;

      case 'Identifier':
        if (expr.name in variables) {
          return variables[expr.name];
        }
        if (expr.name in this.globals) {
          return this.globals[expr.name];
        }
        if (expr.name in BUILTIN_CONSTANTS) {
          return BUILTIN_CONSTANTS[expr.name];
        }
        throw new Error(`Undeclared identifier reference: "${expr.name}"`);

      case 'BinaryExpression':
        return this.applyBinaryOp(
          expr.operator,
          this.evaluate(expr.left, variables),
          this.evaluate(expr.right, variables)
        );

      case 'UnaryExpression': {
        const val = this.evaluate(expr.argument, variables);
        if (expr.operator === '!') return !val;
        if (expr.operator === '-') return -val;
        if (expr.operator === '+') return +val;
        throw new Error(`Unsupported unary operator "${expr.operator}"`);
      }

      case 'CallExpression':
        if (expr.callee === 'millis') {
          return Date.now() - this.startTimeMs;
        }
        if (expr.callee === 'micros') {
          return (Date.now() - this.startTimeMs) * 1000;
        }
        if (expr.callee === 'digitalRead') {
          const pinArg = expr.arguments[0] ? this.resolvePinKey(String(this.evaluate(expr.arguments[0], variables))) : '';
          if (pinArg && this.pinStates[pinArg]) {
            return this.pinStates[pinArg].value ? 1 : 0;
          }
          return 0;
        }
        if (expr.callee === 'analogRead') {
          const pinArg = expr.arguments[0] ? this.resolvePinKey(String(this.evaluate(expr.arguments[0], variables))) : '';
          if (pinArg && this.pinStates[pinArg]) {
            return Number(this.pinStates[pinArg].value) || 0;
          }
          return 512;
        }
        return 0;
    }
    return 0;
  }

  private applyBinaryOp(operator: string, leftVal: any, rightVal: any): any {
    switch (operator) {
      case '+':
        return leftVal + rightVal;
      case '-':
        return leftVal - rightVal;
      case '*':
        return leftVal * rightVal;
      case '/':
        return leftVal / rightVal;
      case '%':
        return leftVal % rightVal;
      case '>':
        return leftVal > rightVal;
      case '<':
        return leftVal < rightVal;
      case '>=':
        return leftVal >= rightVal;
      case '<=':
        return leftVal <= rightVal;
      case '==':
        return leftVal == rightVal;
      case '!=':
        return leftVal != rightVal;
      case '&&':
        return leftVal && rightVal;
      case '||':
        return leftVal || rightVal;
      default:
        throw new Error(`Unsupported binary operator "${operator}"`);
    }
  }

  private getCurrentFrame(): StackFrame | null {
    if (this.callStack.length === 0) return null;
    return this.callStack[this.callStack.length - 1];
  }

  private pushFrame(
    name: string,
    statements: Array<StatementNode | IRStatement>,
    variables: Record<string, any>
  ): void {
    if (this.callStack.length > this.maxStackDepth) {
      throw new Error(`Stack Overflow: Max call stack depth of ${this.maxStackDepth} exceeded.`);
    }
    this.callStack.push({
      functionName: name,
      variables: { ...variables },
      statements: [...statements],
      currentStatementIndex: 0,
    });
  }

  private parsePrintArguments(str: string): string[] {
    if (!str) return [];
    const parts: string[] = [];
    let current = '';
    let inQuotes = false;
    let quoteChar = '';

    for (let i = 0; i < str.length; i++) {
      const char = str[i];
      if ((char === '"' || char === "'") && (i === 0 || str[i - 1] !== '\\')) {
        if (!inQuotes) {
          inQuotes = true;
          quoteChar = char;
        } else if (char === quoteChar) {
          inQuotes = false;
          quoteChar = '';
        }
        current += char;
      } else if (char === ',' && !inQuotes) {
        parts.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    if (current.trim()) {
      parts.push(current.trim());
    }
    return parts.filter((p) => p !== '');
  }
}
