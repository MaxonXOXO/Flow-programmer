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
import { resolvePackageImplementation, sanitizeIdentifier } from '../packages';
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

function formatPinForCpp(boardPin: string, hardware: ResolvedHardwareContract): string {
  const trimmed = boardPin.trim();
  if (/^D\d+$/i.test(trimmed)) {
    return trimmed.slice(1);
  }
  if (hardware.architecture.startsWith('xtensa') && /^GPIO\d+$/i.test(trimmed)) {
    return trimmed.slice(4);
  }
  return trimmed;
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

function interpolatePlaceholders(
  template: string,
  pins: Record<string, string>,
  params: Record<string, string | number | boolean>,
  instanceName: string
): string {
  return template.replace(/\$([a-zA-Z0-9_]+)/g, (_, key: string) => {
    if (key === 'instanceName' || key === 'instance') return instanceName;
    if (pins[key] !== undefined) return pins[key];
    const lower = key.toLowerCase();
    if (pins[lower] !== undefined) return pins[lower];
    if (params[key] !== undefined) return String(params[key]);
    if (params[lower] !== undefined) return String(params[lower]);
    return `$${key}`;
  });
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
  const configuredSetupPins = new Set<string>();
  const setupStatements: IRStatement[] = [];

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
        const cppPin = formatPinForCpp(w.boardPin, hardware);
        pins[w.componentPin] = cppPin;
        pins[w.componentPin.toLowerCase()] = cppPin;
      }
    }

    const rawParams = (data.params || {}) as Record<string, unknown>;
    const sanitizedParams: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(rawParams)) {
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
        sanitizedParams[k] = v;
      }
    }

    const requiredHeaders: string[] = [];
    const requiredLibraries: string[] = [];
    const globals: string[] = [];
    const compSetup: string[] = [];

    let resolvedImpl: ReturnType<typeof resolvePackageImplementation> | undefined;
    if (pkg || packageId) {
      try {
        resolvedImpl = resolvePackageImplementation(pkg || packageId, hardware.targetId as any);
      } catch {
        resolvedImpl = undefined;
      }
    }

    const depSources = [pkg?.dependencies, resolvedImpl?.dependencies].filter(Boolean) as Array<Record<string, any>>;
    const headerSet = new Set<string>();
    const libSet = new Set<string>();

    for (const dep of depSources) {
      if (Array.isArray(dep.includes)) {
        dep.includes.forEach((inc: string) => {
          if (inc && !headerSet.has(inc)) {
            headerSet.add(inc);
            requiredHeaders.push(inc);
          }
        });
      }
      if (Array.isArray(dep.libraries)) {
        dep.libraries.forEach((lib: unknown) => {
          const libName = typeof lib === 'string' ? lib : (lib as any)?.name;
          if (libName && !libSet.has(libName)) {
            libSet.add(libName);
            requiredLibraries.push(libName);
          }
        });
      }
      if (Array.isArray(dep.globals)) {
        dep.globals.forEach((g: string) => {
          globals.push(interpolatePlaceholders(g, pins, sanitizedParams, instanceName));
        });
      }
      if (Array.isArray(dep.setup)) {
        dep.setup.forEach((s: string) => {
          const line = interpolatePlaceholders(s, pins, sanitizedParams, instanceName);
          compSetup.push(line);
          const pmMatch = line.match(/pinMode\s*\(\s*([^,\s]+)\s*,/);
          if (pmMatch) {
            configuredSetupPins.add(pmMatch[1]);
          }
        });
      }
    }

    components.push({
      instanceId: node.id,
      packageId,
      instanceName,
      pins,
      params: sanitizedParams,
      requiredHeaders,
      requiredLibraries,
      globals,
      setupStatements: compSetup,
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

  // Synthesize PinMode setup statements for wired digital/pwm component pins and explicit output writes
  for (const binding of pinBindings) {
    if (isPowerOrGroundPin(binding.componentPin, binding.signal) || isPowerOrGroundPin(binding.boardPin)) {
      continue;
    }
    const cppPin = formatPinForCpp(binding.boardPin, hardware);
    if (configuredSetupPins.has(cppPin)) continue;

    if (binding.signal === 'digital_output' || binding.signal === 'pwm_output') {
      configuredSetupPins.add(cppPin);
      setupStatements.push({ kind: 'PinMode', pin: cppPin, mode: 'OUTPUT' });
    } else if (binding.signal === 'digital_input') {
      configuredSetupPins.add(cppPin);
      setupStatements.push({ kind: 'PinMode', pin: cppPin, mode: 'INPUT' });
    }
  }

  const inferredPinModes = new Map<string, 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP'>();
  collectUsedPinModesFromStatements(loop, inferredPinModes);
  functions.forEach(fn => collectUsedPinModesFromStatements(fn.body, inferredPinModes));

  for (const [pin, mode] of inferredPinModes.entries()) {
    const cppPin = formatPinForCpp(pin, hardware);
    if (!configuredSetupPins.has(cppPin)) {
      configuredSetupPins.add(cppPin);
      setupStatements.push({ kind: 'PinMode', pin: cppPin, mode });
    }
  }

  return {
    hardware,
    components,
    pinBindings,
    functions,
    setup: setupStatements,
    loop,
  };
}
