import type { GraphEdgeData, GraphNodeData, ResolvedHardwareContract } from '../api/types';
import type {
  BlockStatementNode,
  ExpressionNode,
  FunctionDeclarationNode,
  PeripheralOpNode,
  ProgramNode,
  StatementNode,
} from '../ast/ast';
import { getComponentPackage } from '../../registry/components';
import { warningDiagnostic } from '../diagnostics';
import type { CompilerDiagnostic } from '../diagnostics/types';
import { sanitizeIdentifier } from '../packages';
import { normalizePackageId } from '../parser/nodeNormalizer';
import type {
  IRComponentInstance,
  IRExpression,
  IRFunction,
  IRPinBinding,
  IRProgram,
  IRStatement,
} from './types';

function getNodePayload(node: GraphNodeData): Record<string, any> {
  const nested = node.data && typeof node.data === 'object' ? node.data : {};
  return {
    ...nested,
    ...(node.nodeType !== undefined && nested.nodeType === undefined ? { nodeType: node.nodeType } : {}),
    ...(node.packageId !== undefined && nested.packageId === undefined ? { packageId: node.packageId } : {}),
    ...(node.componentInstanceId !== undefined && nested.componentInstanceId === undefined
      ? { componentInstanceId: node.componentInstanceId }
      : {}),
    ...(node.instanceName !== undefined && nested.instanceName === undefined
      ? { instanceName: node.instanceName }
      : {}),
    ...(node.params !== undefined && nested.params === undefined ? { params: node.params } : {}),
  };
}

function isBoardNode(node: GraphNodeData): boolean {
  const data = getNodePayload(node);
  const hasPkg = Boolean(data.params?.packageId || data.packageId || data.definition?.metadata?.id || data.definition?.id);
  return (
    node.type === 'boardNode' ||
    node.type === 'unoNode' ||
    node.id === 'arduino-uno' ||
    node.id === 'board' ||
    node.id === 'uno' ||
    Boolean(data.boardId && !hasPkg)
  );
}

function isPowerOrGroundPin(pinName: string, signal?: string): boolean {
  if (signal === 'power' || signal === 'ground') return true;
  const lower = pinName.toLowerCase();
  return ['gnd', 'vcc', 'vdd', 'vss', 'vin', '5v', '3.3v', '3v3', 'cathode', 'neg'].includes(lower);
}

function resolveCanonicalPackageId(node: GraphNodeData): string {
  const data = getNodePayload(node);
  const raw =
    data.params?.packageId ||
    data.packageId ||
    data.definition?.metadata?.id ||
    data.definition?.id ||
    data.componentType ||
    '';
  return normalizePackageId(typeof raw === 'string' ? raw : '');
}

function resolveDeterministicInstanceName(node: GraphNodeData, packageId: string): string {
  const data = getNodePayload(node);
  const explicit = data.instanceName || data.params?.instanceName;
  if (typeof explicit === 'string' && explicit.trim() !== '') {
    return sanitizeIdentifier(explicit.trim());
  }
  const instanceId =
    typeof data.componentInstanceId === 'string' && data.componentInstanceId.trim() !== ''
      ? data.componentInstanceId.trim()
      : node.id;
  return sanitizeIdentifier(packageId ? `${packageId}_${instanceId}` : instanceId);
}

function extractExplicitPinModeMapFromSetup(
  setupLines: unknown,
  canonicalPins: Record<string, string>
): Map<string, 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP'> {
  const result = new Map<string, 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP'>();
  if (!Array.isArray(setupLines)) return result;

  for (const rawLine of setupLines) {
    if (typeof rawLine !== 'string') continue;
    const match = rawLine.match(/pinMode\s*\(\s*\$?([a-zA-Z0-9_]+)\s*,\s*(INPUT_PULLUP|INPUT|OUTPUT)\s*\)/);
    if (!match) continue;
    const token = match[1];
    const mode = match[2] as 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP';
    const boundPin = canonicalPins[token] ?? canonicalPins[token.toLowerCase()];
    if (boundPin) {
      result.set(boundPin, mode);
    }
  }
  return result;
}

function canonicalPinKey(rawPin: string): string {
  const trimmed = rawPin.trim();
  if (/^D\d+$/i.test(trimmed)) return trimmed.slice(1);
  if (/^GPIO\d+$/i.test(trimmed)) return trimmed.slice(4);
  return trimmed.toUpperCase();
}

function extractPinFromExpr(expr?: ExpressionNode): string {
  if (!expr) return '';
  if (expr.kind === 'Literal') return String(expr.value);
  if (expr.kind === 'Identifier') return expr.name;
  return '';
}

function extractPinMode(expr?: ExpressionNode): 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP' {
  const raw = extractPinFromExpr(expr).toUpperCase();
  if (raw === 'INPUT') return 'INPUT';
  if (raw === 'INPUT_PULLUP') return 'INPUT_PULLUP';
  return 'OUTPUT';
}

export function astExprToIR(expr: ExpressionNode): IRExpression {
  switch (expr.kind) {
    case 'Literal':
      return {
        kind: 'Literal',
        value: expr.value,
        valueType: expr.valueType,
      };
    case 'Identifier':
      return {
        kind: 'Var',
        name: expr.name,
      };
    case 'BinaryExpression':
      return {
        kind: 'Binary',
        op: expr.operator,
        left: astExprToIR(expr.left),
        right: astExprToIR(expr.right),
      };
    case 'UnaryExpression':
      return {
        kind: 'Unary',
        op: expr.operator,
        operand: astExprToIR(expr.argument),
      };
    case 'CallExpression': {
      if (expr.callee === 'digitalRead') {
        return {
          kind: 'DigitalRead',
          pin: extractPinFromExpr(expr.arguments[0]),
        };
      }
      if (expr.callee === 'analogRead') {
        return {
          kind: 'AnalogRead',
          pin: extractPinFromExpr(expr.arguments[0]),
        };
      }
      if (expr.callee === 'pulseIn') {
        return {
          kind: 'PulseIn',
          pin: extractPinFromExpr(expr.arguments[0]),
          state: expr.arguments[1] ? astExprToIR(expr.arguments[1]) : { kind: 'Var', name: 'HIGH' },
        };
      }
      if (expr.callee === 'Serial.parseInt') {
        return { kind: 'SerialReadInt' };
      }
      return {
        kind: 'Call',
        callee: expr.callee,
        args: expr.arguments.map(astExprToIR),
      };
    }
  }
}

export function astStmtToIR(stmt: StatementNode): IRStatement[] {
  switch (stmt.kind) {
    case 'BlockStatement':
      return (stmt as BlockStatementNode).body.flatMap(astStmtToIR);

    case 'VariableDeclaration':
      return [
        {
          kind: 'VarDecl',
          name: stmt.name,
          dataType: stmt.varType,
          init: astExprToIR(stmt.value),
          ...(stmt.nodeId ? { nodeId: stmt.nodeId } : {}),
        },
      ];

    case 'Assignment':
      return [
        {
          kind: 'Assign',
          target: stmt.name,
          value: astExprToIR(stmt.value),
          ...(stmt.nodeId ? { nodeId: stmt.nodeId } : {}),
        },
      ];

    case 'PeripheralOp': {
      const pStmt = stmt as PeripheralOpNode;
      return [
        {
          kind: 'PeripheralOp',
          instanceName: pStmt.instanceName,
          packageId: pStmt.packageId,
          op: pStmt.op,
          args: pStmt.arguments.map(astExprToIR),
          ...(pStmt.assignTo ? { assignTo: pStmt.assignTo } : {}),
          ...(pStmt.nodeId ? { nodeId: pStmt.nodeId } : {}),
        },
      ];
    }

    case 'IfStatement':
      return [
        {
          kind: 'If',
          condition: astExprToIR(stmt.condition),
          thenBody: stmt.consequent.body.flatMap(astStmtToIR),
          ...(stmt.alternate ? { elseBody: stmt.alternate.body.flatMap(astStmtToIR) } : {}),
          ...(stmt.nodeId ? { nodeId: stmt.nodeId } : {}),
        },
      ];

    case 'ForLoop': {
      const initStmt = astStmtToIR(stmt.init)[0] ?? {
        kind: 'VarDecl',
        name: 'i',
        dataType: 'int',
        init: { kind: 'Literal', value: 0, valueType: 'int' },
      };
      const updateNode: IRStatement | IRExpression =
        'kind' in stmt.update && stmt.update.kind === 'Assignment'
          ? astStmtToIR(stmt.update)[0]
          : astExprToIR(stmt.update as ExpressionNode);
      return [
        {
          kind: 'For',
          init: initStmt,
          condition: astExprToIR(stmt.condition),
          update: updateNode,
          body: stmt.body.body.flatMap(astStmtToIR),
          ...(stmt.nodeId ? { nodeId: stmt.nodeId } : {}),
        },
      ];
    }

    case 'ReturnStatement':
      return [
        {
          kind: 'Return',
          ...(stmt.value ? { value: astExprToIR(stmt.value) } : {}),
          ...(stmt.nodeId ? { nodeId: stmt.nodeId } : {}),
        },
      ];

    case 'ExpressionStatement': {
      const expr = stmt.expression;
      if (expr.kind === 'CallExpression') {
        const nodePart = stmt.nodeId ? { nodeId: stmt.nodeId } : {};
        if (expr.callee === 'pinMode') {
          return [
            {
              kind: 'PinMode',
              pin: extractPinFromExpr(expr.arguments[0]),
              mode: extractPinMode(expr.arguments[1]),
              ...nodePart,
            },
          ];
        }
        if (expr.callee === 'digitalWrite') {
          return [
            {
              kind: 'DigitalWrite',
              pin: extractPinFromExpr(expr.arguments[0]),
              value: expr.arguments[1] ? astExprToIR(expr.arguments[1]) : { kind: 'Var', name: 'HIGH' },
              ...nodePart,
            },
          ];
        }
        if (expr.callee === 'analogWrite') {
          return [
            {
              kind: 'AnalogWrite',
              pin: extractPinFromExpr(expr.arguments[0]),
              value: expr.arguments[1] ? astExprToIR(expr.arguments[1]) : { kind: 'Literal', value: 255, valueType: 'int' },
              ...nodePart,
            },
          ];
        }
        if (expr.callee === 'delay') {
          return [
            {
              kind: 'Delay',
              duration: expr.arguments[0] ? astExprToIR(expr.arguments[0]) : { kind: 'Literal', value: 1000, valueType: 'int' },
              unit: 'ms',
              ...nodePart,
            },
          ];
        }
        if (expr.callee === 'delayMicroseconds') {
          return [
            {
              kind: 'Delay',
              duration: expr.arguments[0] ? astExprToIR(expr.arguments[0]) : { kind: 'Literal', value: 10, valueType: 'int' },
              unit: 'us',
              ...nodePart,
            },
          ];
        }
        if (expr.callee === 'Serial.println' || expr.callee === 'Serial.print') {
          return [
            {
              kind: 'SerialPrint',
              args: expr.arguments.map(astExprToIR),
              newline: expr.callee === 'Serial.println',
              ...nodePart,
            },
          ];
        }
      }

      return [
        {
          kind: 'Expr',
          expression: astExprToIR(expr),
          ...(stmt.nodeId ? { nodeId: stmt.nodeId } : {}),
        },
      ];
    }
  }
}

function collectUsedPinModesFromStatements(
  stmts: readonly IRStatement[],
  out: Map<string, 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP'>
): void {
  for (const s of stmts) {
    if (s.kind === 'DigitalWrite' || s.kind === 'AnalogWrite') {
      if (s.pin && !out.has(s.pin)) {
        out.set(s.pin, 'OUTPUT');
      }
    } else if (s.kind === 'Expr' && s.expression.kind === 'Call') {
      if (s.expression.callee === 'tone' && s.expression.args.length > 0) {
        const arg0 = s.expression.args[0];
        const pin = arg0.kind === 'Literal' ? String(arg0.value) : arg0.kind === 'Var' ? arg0.name : '';
        if (pin && !out.has(pin)) {
          out.set(pin, 'OUTPUT');
        }
      }
    } else if (s.kind === 'If') {
      collectUsedPinModesFromStatements(s.thenBody, out);
      if (s.elseBody) collectUsedPinModesFromStatements(s.elseBody, out);
    } else if (s.kind === 'For') {
      collectUsedPinModesFromStatements(s.body, out);
    }
  }
}

/**
 * Builds an explicit, target-independent IRProgram from a validated AST,
 * resolved hardware contract, and schematic component/wiring graph.
 */
export function buildIR(
  program: ProgramNode,
  hardware: ResolvedHardwareContract,
  schemaNodes: GraphNodeData[] = [],
  schemaEdges: GraphEdgeData[] = []
): IRProgram {
  const nodeMap = new Map<string, GraphNodeData>();
  schemaNodes.forEach(n => nodeMap.set(n.id, n));

  const pinBindings: IRPinBinding[] = [];
  const componentEdgesByCompId = new Map<string, Array<{ componentPin: string; boardPin: string }>>();

  for (const edge of schemaEdges) {
    const srcNode = nodeMap.get(edge.source);
    const tgtNode = nodeMap.get(edge.target);
    if (!srcNode || !tgtNode) continue;

    const srcIsBoard = isBoardNode(srcNode);
    const tgtIsBoard = isBoardNode(tgtNode);
    if (srcIsBoard === tgtIsBoard) continue;

    const compNode = srcIsBoard ? tgtNode : srcNode;
    const compPin = srcIsBoard ? edge.targetHandle : edge.sourceHandle;
    const boardPin = srcIsBoard ? edge.sourceHandle : edge.targetHandle;
    if (!compPin || !boardPin) continue;

    if (!componentEdgesByCompId.has(compNode.id)) {
      componentEdgesByCompId.set(compNode.id, []);
    }
    componentEdgesByCompId.get(compNode.id)!.push({ componentPin: compPin, boardPin });
  }

  const components: IRComponentInstance[] = [];
  const configuredPinModes = new Map<string, 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP'>();
  const libraryManagedComponentIds = new Set<string>();
  const setupStatements: IRStatement[] = [];
  const diagnostics: CompilerDiagnostic[] = [];

  for (const node of schemaNodes) {
    if (isBoardNode(node)) continue;

    const data = getNodePayload(node);
    const packageId = resolveCanonicalPackageId(node);
    const instanceName = resolveDeterministicInstanceName(node, packageId);

    let pkg: any = data.definition;
    if (!pkg && packageId) {
      pkg = getComponentPackage(packageId);
    }

    const wiredEdges = componentEdgesByCompId.get(node.id) || [];
    const pins: Record<string, string> = {};

    for (const w of wiredEdges) {
      const declaredPin = pkg?.pins?.find((p: any) => p.id?.toLowerCase() === w.componentPin.toLowerCase());
      const signal: string = declaredPin?.signal || (isPowerOrGroundPin(w.componentPin) ? 'power' : 'digital');

      pinBindings.push({
        componentInstanceId: node.id,
        packageId,
        instanceName,
        componentPin: w.componentPin,
        boardPin: w.boardPin,
        signal,
      });

      if (!isPowerOrGroundPin(w.componentPin, signal) && !isPowerOrGroundPin(w.boardPin)) {
        const canonicalBoardPin = w.boardPin.trim();
        pins[w.componentPin] = canonicalBoardPin;
        pins[w.componentPin.toLowerCase()] = canonicalBoardPin;
      }
    }

    const rawParams = (data.params || {}) as Record<string, unknown>;
    const rawConfig = (data.config && typeof data.config === 'object' ? data.config : {}) as Record<string, unknown>;
    const sanitizedParams: Record<string, string | number | boolean> = {};
    if (Array.isArray(pkg?.properties)) {
      for (const prop of pkg.properties) {
        if (
          prop?.id &&
          prop.defaultValue !== undefined &&
          prop.defaultValue !== '' &&
          (typeof prop.defaultValue === 'string' ||
            typeof prop.defaultValue === 'number' ||
            typeof prop.defaultValue === 'boolean')
        ) {
          sanitizedParams[prop.id] = prop.defaultValue;
        }
      }
    }
    for (const [k, v] of Object.entries(rawConfig)) {
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
        sanitizedParams[k] = v;
      }
    }
    for (const [k, v] of Object.entries(rawParams)) {
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
        sanitizedParams[k] = v;
      }
    }

    // Track library-managed components & explicit pinMode declarations from package metadata
    // without resolving target-specific implementations or emitting target C++ strings into canonical IR.
    const pkgDeps = pkg?.dependencies as Record<string, any> | undefined;
    if (
      (Array.isArray(pkgDeps?.includes) && pkgDeps.includes.length > 0) ||
      (Array.isArray(pkgDeps?.globals) && pkgDeps.globals.length > 0)
    ) {
      libraryManagedComponentIds.add(node.id);
    }

    const explicitModes = extractExplicitPinModeMapFromSetup(pkgDeps?.setup, pins);
    for (const [pin, mode] of explicitModes.entries()) {
      const key = canonicalPinKey(pin);
      const existing = configuredPinModes.get(key);
      if (existing && existing !== mode) {
        diagnostics.push(
          warningDiagnostic(
            'ir',
            'IR_PIN_MODE_CONFLICT',
            `Conflicting pin mode declarations on pin "${pin}": "${existing}" vs "${mode}". Keeping "${existing}".`,
            { componentId: node.id, packageId, pinId: pin }
          )
        );
      } else if (!existing) {
        configuredPinModes.set(key, mode);
      }
    }

    components.push({
      instanceId: node.id,
      packageId,
      instanceName,
      pins,
      params: sanitizedParams,
      requiredHeaders: [],
      requiredLibraries: [],
      globals: [],
      setupStatements: [],
    });
  }

  const functions: IRFunction[] = [];
  const loop: IRStatement[] = [];

  for (const stmt of program.body) {
    if (stmt.kind === 'FunctionDeclaration') {
      const fn = stmt as FunctionDeclarationNode;
      functions.push({
        name: fn.name,
        returnType: fn.returnType,
        params: fn.params.map(p => ({ name: p.name, dataType: p.dataType })),
        body: fn.body.body.flatMap(astStmtToIR),
        ...(fn.nodeId ? { nodeId: fn.nodeId } : {}),
      });
    } else {
      loop.push(...astStmtToIR(stmt));
    }
  }

  // Record any explicit PinMode statements inside loop/functions for conflict detection
  const recordExplicitStmtModes = (stmts: readonly IRStatement[]) => {
    for (const s of stmts) {
      if (s.kind === 'PinMode' && s.pin) {
        const key = canonicalPinKey(s.pin);
        const existing = configuredPinModes.get(key);
        if (existing && existing !== s.mode) {
          diagnostics.push(
            warningDiagnostic(
              'ir',
              'IR_PIN_MODE_CONFLICT',
              `Conflicting pinMode on pin "${s.pin}": "${existing}" vs "${s.mode}".`,
              s.nodeId ? { nodeId: s.nodeId, pinId: s.pin } : { pinId: s.pin }
            )
          );
        } else if (!existing) {
          configuredPinModes.set(key, s.mode);
        }
      } else if (s.kind === 'If') {
        recordExplicitStmtModes(s.thenBody);
        if (s.elseBody) recordExplicitStmtModes(s.elseBody);
      } else if (s.kind === 'For') {
        recordExplicitStmtModes(s.body);
      }
    }
  };
  recordExplicitStmtModes(loop);
  functions.forEach(fn => recordExplicitStmtModes(fn.body));

  // V-01: Synthesize MCU-side PinMode statements from component-perspective pin signals:
  //   component `digital_output` / `pwm_output` drives the MCU → MCU PinMode is INPUT
  //   component `digital_input` / `pwm_input` receives from MCU → MCU PinMode is OUTPUT
  for (const binding of pinBindings) {
    if (libraryManagedComponentIds.has(binding.componentInstanceId)) {
      continue;
    }
    if (isPowerOrGroundPin(binding.componentPin, binding.signal) || isPowerOrGroundPin(binding.boardPin)) {
      continue;
    }
    const canonicalPin = binding.boardPin.trim();
    const key = canonicalPinKey(canonicalPin);
    if (configuredPinModes.has(key)) continue;

    if (binding.signal === 'digital_output' || binding.signal === 'pwm_output') {
      configuredPinModes.set(key, 'INPUT');
      setupStatements.push({ kind: 'PinMode', pin: canonicalPin, mode: 'INPUT' });
    } else if (binding.signal === 'digital_input' || binding.signal === 'pwm_input') {
      configuredPinModes.set(key, 'OUTPUT');
      setupStatements.push({ kind: 'PinMode', pin: canonicalPin, mode: 'OUTPUT' });
    }
  }

  const inferredPinModes = new Map<string, 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP'>();
  collectUsedPinModesFromStatements(loop, inferredPinModes);
  functions.forEach(fn => collectUsedPinModesFromStatements(fn.body, inferredPinModes));

  for (const [pin, mode] of inferredPinModes.entries()) {
    const canonicalPin = pin.trim();
    const key = canonicalPinKey(canonicalPin);
    const existing = configuredPinModes.get(key);
    if (existing && existing !== mode) {
      diagnostics.push(
        warningDiagnostic(
          'ir',
          'IR_PIN_MODE_CONFLICT',
          `Pin "${canonicalPin}" is configured as "${existing}" but used in an operation requiring "${mode}".`,
          { pinId: canonicalPin }
        )
      );
      continue;
    }
    if (!existing) {
      configuredPinModes.set(key, mode);
      setupStatements.push({ kind: 'PinMode', pin: canonicalPin, mode });
    }
  }

  return {
    hardware,
    components,
    pinBindings,
    functions,
    setup: setupStatements,
    loop,
    ...(diagnostics.length > 0 ? { diagnostics } : {}),
  };
}
