import type { GraphEdgeData, GraphNodeData } from '../api/types';
import type {
  BlockStatementNode,
  ExpressionNode,
  FunctionDeclarationNode,
  ProgramNode,
  ProgramStatementNode,
  StatementNode,
} from '../ast/ast';
import type { CompilerDiagnostic } from '../diagnostics/types';
import { fromRelationshipDiagnostic } from '../diagnostics';
import { parseExpressionString } from '../parser/expressionParser';
import { normalizeFlowGraph } from '../parser/nodeNormalizer';
import {
  ImmutableProgramRelationshipModel,
  ProgramRelationshipModel,
} from './relationshipModel';
import type { RelationshipDiagnostic } from './relationshipDiagnostics';
import {
  BranchRef,
  CallRelationship,
  ConditionRegion,
  ControlRelationship,
  ControlRelationshipKind,
  DataRelationship,
  ExecutionConstraint,
  ExecutionOrderingMode,
  LoopRegion,
  NodeRef,
  Region,
  RelationshipNode,
  SemanticFact,
  SplitBranchRegion,
  SplitRegion,
  VariableRef,
  branchRef,
  functionRef,
  nodeRef,
  regionRef,
  variableRef,
} from './relationshipTypes';

export interface RelationshipBuilderInput {
  nodes?: readonly GraphNodeData[];
  edges?: readonly GraphEdgeData[];
  program?: ProgramNode;
  subFlows?: Record<string, { nodes: GraphNodeData[]; edges: GraphEdgeData[] }>;
  orderingMode?: ExecutionOrderingMode;
}

export interface RelationshipBuilderOptions {
  program?: ProgramNode;
  subFlows?: Record<string, { nodes: GraphNodeData[]; edges: GraphEdgeData[] }>;
  orderingMode?: ExecutionOrderingMode;
}

interface VariableAccessInfo {
  defs: Array<{ name: string; scope: string }>;
  uses: Array<{ name: string; scope: string }>;
  calls: string[];
}

interface VarReachState {
  lifecycle: 'UNDEFINED' | 'DEFINED' | 'MAYBE_DEFINED';
  producers: Set<string>;
}

const HARDWARE_AND_LANGUAGE_CONSTANTS = new Set<string>([
  'HIGH',
  'LOW',
  'INPUT',
  'OUTPUT',
  'INPUT_PULLUP',
  'LED_BUILTIN',
  'true',
  'false',
  'NULL',
  'nullptr',
  'Serial',
  'Wire',
  'SPI',
  'Math',
]);

function isPinOrHardwareConstant(name: string): boolean {
  if (!name) return true;
  if (HARDWARE_AND_LANGUAGE_CONSTANTS.has(name)) return true;
  if (/^(A|D)\d+$/i.test(name)) return true;
  if (/^GPIO\d+$/i.test(name)) return true;
  if (/^GP\d+$/i.test(name)) return true;
  if (/^P[A-E]\d+$/i.test(name)) return true;
  if (name.includes('.')) return true;
  return false;
}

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

function getNodeType(node: GraphNodeData): string {
  const data = getNodePayload(node);
  return String(data.nodeType || node.nodeType || node.type || 'unknown');
}

function getNodeScope(node: GraphNodeData, fallbackScope = 'global'): string {
  const data = getNodePayload(node);
  const explicit = data.params?.scope || data.scope || data.instanceName;
  if (typeof explicit === 'string' && explicit.trim() !== '') {
    return explicit.trim();
  }
  return fallbackScope;
}

function collectExpressionIdentifiers(expr: ExpressionNode | undefined, out: Set<string>): void {
  if (!expr) return;
  switch (expr.kind) {
    case 'Identifier':
      if (!isPinOrHardwareConstant(expr.name)) {
        out.add(expr.name);
      }
      break;
    case 'BinaryExpression':
      collectExpressionIdentifiers(expr.left, out);
      collectExpressionIdentifiers(expr.right, out);
      break;
    case 'UnaryExpression':
      collectExpressionIdentifiers(expr.argument, out);
      break;
    case 'CallExpression':
      expr.arguments.forEach(arg => collectExpressionIdentifiers(arg, out));
      break;
    case 'Literal':
      break;
  }
}

function extractIdentifiersFromString(raw: unknown, out: Set<string>): void {
  if (typeof raw !== 'string') return;
  const trimmed = raw.trim();
  if (!trimmed) return;
  try {
    const parsed = parseExpressionString(trimmed);
    collectExpressionIdentifiers(parsed, out);
  } catch {
    // Fallback token scan if expression contains comma-separated print parts or partial text
    const tokens = trimmed.match(/[a-zA-Z_][a-zA-Z0-9_]*/g) || [];
    for (const tok of tokens) {
      if (!isPinOrHardwareConstant(tok)) {
        out.add(tok);
      }
    }
  }
}

function splitTopLevelCommas(str: string): string[] {
  const parts: string[] = [];
  let current = '';
  let inQuotes = false;
  let quoteChar = '';
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if ((ch === '"' || ch === "'") && (i === 0 || str[i - 1] !== '\\')) {
      if (!inQuotes) {
        inQuotes = true;
        quoteChar = ch;
      } else if (ch === quoteChar) {
        inQuotes = false;
        quoteChar = '';
      }
      current += ch;
    } else if (ch === ',' && !inQuotes) {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function extractNodeVariableAccess(
  node: GraphNodeData,
  edges: readonly GraphEdgeData[],
  nodeMap: ReadonlyMap<string, GraphNodeData>,
  defaultScope = 'global'
): VariableAccessInfo {
  const data = getNodePayload(node);
  const type = getNodeType(node);
  const params = (data.params || {}) as Record<string, any>;
  const scope = params.scope ? String(params.scope) : defaultScope;
  const defs: Array<{ name: string; scope: string }> = [];
  const usedNames = new Set<string>();
  const calls: string[] = [];

  const addDef = (rawName: unknown, defScope = scope) => {
    if (typeof rawName === 'string' && rawName.trim() !== '') {
      defs.push({ name: rawName.trim(), scope: defScope });
    }
  };

  switch (type) {
    case 'variable': {
      addDef(params.name);
      extractIdentifiersFromString(params.value, usedNames);
      break;
    }
    case 'assignment': {
      addDef(params.target);
      extractIdentifiersFromString(params.expression, usedNames);
      break;
    }
    case 'digital_read':
    case 'analog_read':
    case 'pulse_in': {
      addDef(params.target || params.var);
      extractIdentifiersFromString(params.pin, usedNames);
      break;
    }
    case 'input': {
      addDef(params.var || params.target);
      break;
    }
    case 'peripheral_op': {
      const assignTarget = params.assignTo || params.target || params.var;
      if (assignTarget) addDef(assignTarget);
      const rawArgs = params.args ?? params.arguments;
      if (Array.isArray(rawArgs)) {
        rawArgs.forEach(a => extractIdentifiersFromString(String(a ?? ''), usedNames));
      } else if (typeof rawArgs === 'string') {
        splitTopLevelCommas(rawArgs).forEach(part => extractIdentifiersFromString(part, usedNames));
      } else if (params.value !== undefined) {
        extractIdentifiersFromString(String(params.value), usedNames);
      }
      break;
    }
    case 'component': {
      const target = params.target || params.var;
      if (target) addDef(target);
      break;
    }
    case 'condition': {
      extractIdentifiersFromString(params.condition, usedNames);
      break;
    }
    case 'print': {
      if (typeof params.message === 'string') {
        splitTopLevelCommas(params.message).forEach(part => extractIdentifiersFromString(part, usedNames));
      }
      break;
    }
    case 'delay': {
      extractIdentifiersFromString(params.duration, usedNames);
      break;
    }
    case 'digital_write':
    case 'pwm_write': {
      extractIdentifiersFromString(params.pin, usedNames);
      extractIdentifiersFromString(params.value, usedNames);
      break;
    }
    case 'tone': {
      extractIdentifiersFromString(params.pin, usedNames);
      extractIdentifiersFromString(params.frequency ?? params.freq, usedNames);
      if (params.duration !== undefined) {
        extractIdentifiersFromString(String(params.duration), usedNames);
      }
      break;
    }
    case 'no_tone': {
      extractIdentifiersFromString(params.pin, usedNames);
      break;
    }
    case 'loop': {
      const loopVar = params.var || 'i';
      addDef(loopVar);
      usedNames.add(String(loopVar));
      extractIdentifiersFromString(params.from, usedNames);
      extractIdentifiersFromString(params.to, usedNames);
      extractIdentifiersFromString(params.step, usedNames);
      break;
    }
    case 'return': {
      extractIdentifiersFromString(params.value, usedNames);
      break;
    }
    case 'function': {
      const fnName = params.name || 'myFn';
      const inputsVal = params.inputs || params.parameters;
      if (Array.isArray(inputsVal)) {
        inputsVal.forEach((p: any) => {
          if (p?.name) addDef(p.name, `fn:${fnName}`);
        });
      }
      break;
    }
    case 'function_call': {
      const fnName = params.functionName || params.name;
      if (typeof fnName === 'string' && fnName.trim() !== '') {
        calls.push(fnName.trim());
      }
      if (params.assignTo) {
        addDef(params.assignTo);
      }
      const argsVal = params.arguments ?? params.argValues;
      if (Array.isArray(argsVal)) {
        argsVal.forEach((arg: any) => {
          const valStr = typeof arg === 'object' && arg !== null ? String(arg.value ?? '') : String(arg ?? '');
          extractIdentifiersFromString(valStr, usedNames);
        });
      }
      // Also check connected data-port input edges
      for (const edge of edges) {
        if (edge.target === node.id && edge.targetHandle?.startsWith('input_')) {
          const srcNode = nodeMap.get(edge.source);
          if (srcNode) {
            const srcData = getNodePayload(srcNode);
            const srcVar =
              srcData.params?.target ||
              srcData.params?.var ||
              srcData.params?.assignTo ||
              srcData.params?.name;
            if (typeof srcVar === 'string' && srcVar.trim() !== '') {
              usedNames.add(srcVar.trim());
            }
          }
        }
      }
      break;
    }
  }

  const uses = Array.from(usedNames).map(name => ({ name, scope }));
  return { defs, uses, calls };
}

function getVarKey(scope: string, name: string): string {
  return `${scope}:${name}`;
}

function cloneReachMap(src: Map<string, VarReachState>): Map<string, VarReachState> {
  const out = new Map<string, VarReachState>();
  for (const [k, v] of src.entries()) {
    out.set(k, { lifecycle: v.lifecycle, producers: new Set(v.producers) });
  }
  return out;
}

function reachMapsEqual(a: Map<string, VarReachState>, b: Map<string, VarReachState>): boolean {
  if (a.size !== b.size) return false;
  for (const [k, va] of a.entries()) {
    const vb = b.get(k);
    if (!vb) return false;
    if (va.lifecycle !== vb.lifecycle) return false;
    if (va.producers.size !== vb.producers.size) return false;
    for (const p of va.producers) {
      if (!vb.producers.has(p)) return false;
    }
  }
  return true;
}

function mergeReachMaps(maps: Array<Map<string, VarReachState>>): Map<string, VarReachState> {
  if (maps.length === 0) return new Map();
  if (maps.length === 1) return cloneReachMap(maps[0]);

  const allKeys = new Set<string>();
  maps.forEach(m => m.forEach((_, k) => allKeys.add(k)));

  const merged = new Map<string, VarReachState>();
  for (const key of allKeys) {
    const producers = new Set<string>();
    let allDefined = true;
    let anyDefinedOrMaybe = false;

    for (const m of maps) {
      const st = m.get(key);
      if (!st || st.lifecycle === 'UNDEFINED') {
        allDefined = false;
      } else {
        anyDefinedOrMaybe = true;
        if (st.lifecycle === 'MAYBE_DEFINED') {
          allDefined = false;
        }
        st.producers.forEach(p => producers.add(p));
      }
    }

    if (anyDefinedOrMaybe) {
      merged.set(key, {
        lifecycle: allDefined ? 'DEFINED' : 'MAYBE_DEFINED',
        producers,
      });
    }
  }
  return merged;
}

function parseBranchIndex(handle?: string | null): number | null {
  if (!handle) return null;
  const match = handle.match(/^branch_?(\d+)$/i);
  if (!match) return null;
  return parseInt(match[1], 10);
}

function synthesizeGraphFromProgram(program: ProgramNode): {
  nodes: GraphNodeData[];
  edges: GraphEdgeData[];
} {
  const nodes: GraphNodeData[] = [];
  const edges: GraphEdgeData[] = [];
  let seq = 0;

  const nextId = (prefix: string) => `${prefix}_${++seq}`;

  const emitBlock = (stmts: readonly StatementNode[], prevId?: string): string | undefined => {
    let prev = prevId;
    for (const stmt of stmts) {
      const id = stmt.nodeId || nextId('ast');
      if (stmt.kind === 'VariableDeclaration') {
        nodes.push({
          id,
          type: 'baseNode',
          data: { nodeType: 'variable', params: { name: stmt.name, value: '' } },
          metadata: { astExpr: stmt.value },
        } as any);
        if (prev) {
          edges.push({ id: nextId('e'), source: prev, target: id, sourceHandle: 'flow', targetHandle: 'flow' });
        }
        prev = id;
      } else if (stmt.kind === 'Assignment') {
        nodes.push({
          id,
          type: 'baseNode',
          data: { nodeType: 'assignment', params: { target: stmt.name, expression: '' } },
          metadata: { astExpr: stmt.value },
        } as any);
        if (prev) {
          edges.push({ id: nextId('e'), source: prev, target: id, sourceHandle: 'flow', targetHandle: 'flow' });
        }
        prev = id;
      } else if (stmt.kind === 'PeripheralOp') {
        nodes.push({
          id,
          type: 'baseNode',
          data: {
            nodeType: 'peripheral_op',
            params: {
              packageId: stmt.packageId,
              instanceName: stmt.instanceName,
              op: stmt.op,
              ...(stmt.assignTo ? { assignTo: stmt.assignTo } : {}),
            },
          },
          metadata: { astArgs: stmt.arguments },
        } as any);
        if (prev) {
          edges.push({ id: nextId('e'), source: prev, target: id, sourceHandle: 'flow', targetHandle: 'flow' });
        }
        prev = id;
      } else if (stmt.kind === 'IfStatement') {
        nodes.push({
          id,
          type: 'baseNode',
          data: { nodeType: 'condition', params: { condition: 'true' } },
          metadata: { astExpr: stmt.condition },
        } as any);
        if (prev) {
          edges.push({ id: nextId('e'), source: prev, target: id, sourceHandle: 'flow', targetHandle: 'flow' });
        }
        const convId = nextId('converge');
        nodes.push({
          id: convId,
          type: 'baseNode',
          data: { nodeType: 'flow_converge', params: { branchCount: stmt.alternate ? 2 : 1 } },
        });
        const trueFirst = stmt.consequent.body[0];
        if (trueFirst) {
          const tStart = trueFirst.nodeId || nextId('ast');
          // Connect after emitting
          const beforeCount = nodes.length;
          const trueLast = emitBlock(stmt.consequent.body);
          const firstAdded = nodes[beforeCount];
          if (firstAdded) {
            edges.push({ id: nextId('e'), source: id, target: firstAdded.id, sourceHandle: 'true', targetHandle: 'flow' });
          } else {
            edges.push({ id: nextId('e'), source: id, target: convId, sourceHandle: 'true', targetHandle: 'branch_0' });
          }
          if (trueLast) {
            edges.push({ id: nextId('e'), source: trueLast, target: convId, sourceHandle: 'flow', targetHandle: 'branch_0' });
          }
          void tStart;
        }
        if (stmt.alternate && stmt.alternate.body.length > 0) {
          const beforeCount = nodes.length;
          const falseLast = emitBlock(stmt.alternate.body);
          const firstAdded = nodes[beforeCount];
          if (firstAdded) {
            edges.push({ id: nextId('e'), source: id, target: firstAdded.id, sourceHandle: 'false', targetHandle: 'flow' });
          }
          if (falseLast) {
            edges.push({ id: nextId('e'), source: falseLast, target: convId, sourceHandle: 'flow', targetHandle: 'branch_1' });
          }
        }
        prev = convId;
      } else if (stmt.kind === 'ForLoop') {
        nodes.push({
          id,
          type: 'baseNode',
          data: {
            nodeType: 'loop',
            params: {
              var: stmt.init.kind === 'VariableDeclaration' ? stmt.init.name : stmt.init.name,
              from: '0',
              to: '10',
              step: '1',
            },
          },
        });
        if (prev) {
          edges.push({ id: nextId('e'), source: prev, target: id, sourceHandle: 'flow', targetHandle: 'flow' });
        }
        const beforeCount = nodes.length;
        emitBlock(stmt.body.body);
        const firstAdded = nodes[beforeCount];
        if (firstAdded) {
          edges.push({ id: nextId('e'), source: id, target: firstAdded.id, sourceHandle: 'body', targetHandle: 'flow' });
        }
        prev = id;
      } else if (stmt.kind === 'ReturnStatement') {
        nodes.push({
          id,
          type: 'baseNode',
          data: { nodeType: 'return', params: {} },
          metadata: { astExpr: stmt.value },
        } as any);
        if (prev) {
          edges.push({ id: nextId('e'), source: prev, target: id, sourceHandle: 'flow', targetHandle: 'flow' });
        }
        prev = id;
      } else if (stmt.kind === 'ExpressionStatement') {
        nodes.push({
          id,
          type: 'baseNode',
          data: { nodeType: 'expression', params: {} },
          metadata: { astExpr: stmt.expression },
        } as any);
        if (prev) {
          edges.push({ id: nextId('e'), source: prev, target: id, sourceHandle: 'flow', targetHandle: 'flow' });
        }
        prev = id;
      } else if (stmt.kind === 'BlockStatement') {
        prev = emitBlock(stmt.body, prev);
      }
    }
    return prev;
  };

  const startId = 'ast_start';
  nodes.push({ id: startId, type: 'baseNode', data: { nodeType: 'start' } });
  const topStmts = program.body.filter((s): s is StatementNode => s.kind !== 'FunctionDeclaration');
  emitBlock(topStmts, startId);
  return { nodes, edges };
}

function collectAstAccessForSynthesizedNode(
  node: GraphNodeData,
  access: VariableAccessInfo
): void {
  const meta = (node as any).metadata as Record<string, any> | undefined;
  if (!meta) return;
  const used = new Set<string>(access.uses.map(u => u.name));
  if (meta.astExpr) {
    collectExpressionIdentifiers(meta.astExpr as ExpressionNode, used);
    if ((meta.astExpr as ExpressionNode).kind === 'CallExpression') {
      const callee = (meta.astExpr as any).callee;
      if (typeof callee === 'string' && !callee.includes('.')) {
        access.calls.push(callee);
      }
    }
  }
  if (Array.isArray(meta.astArgs)) {
    meta.astArgs.forEach((arg: ExpressionNode) => collectExpressionIdentifiers(arg, used));
  }
  access.uses.length = 0;
  used.forEach(name => access.uses.push({ name, scope: 'global' }));
}

function isProgramNode(val: unknown): val is ProgramNode {
  return Boolean(val && typeof val === 'object' && (val as ProgramNode).kind === 'Program' && Array.isArray((val as ProgramNode).body));
}

function isBuilderInputObject(val: unknown): val is RelationshipBuilderInput {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val) && !isProgramNode(val));
}

/**
 * Builds an immutable ProgramRelationshipModel capturing control flow, data flow,
 * call graph, structured regions, execution constraints, analytical facts, and
 * relationship diagnostics (including unread definitions and use-before-def).
 */
export function buildProgramRelationshipModel(
  nodesOrProgram: readonly GraphNodeData[] | ProgramNode | RelationshipBuilderInput,
  edgesArg: readonly GraphEdgeData[] = [],
  options: RelationshipBuilderOptions = {}
): ImmutableProgramRelationshipModel {
  let rawNodes: readonly GraphNodeData[] = [];
  let rawEdges: readonly GraphEdgeData[] = edgesArg;
  let program: ProgramNode | undefined = options.program;
  let subFlows: Record<string, { nodes: GraphNodeData[]; edges: GraphEdgeData[] }> = options.subFlows || {};
  let orderingMode: ExecutionOrderingMode = options.orderingMode || 'AUTOMATIC';

  if (isProgramNode(nodesOrProgram)) {
    program = nodesOrProgram;
    const synthesized = synthesizeGraphFromProgram(program);
    rawNodes = synthesized.nodes;
    rawEdges = synthesized.edges;
  } else if (isBuilderInputObject(nodesOrProgram)) {
    rawNodes = nodesOrProgram.nodes || [];
    rawEdges = nodesOrProgram.edges || [];
    program = nodesOrProgram.program ?? program;
    subFlows = nodesOrProgram.subFlows ?? subFlows;
    orderingMode = nodesOrProgram.orderingMode ?? orderingMode;
    if (rawNodes.length === 0 && program) {
      const synthesized = synthesizeGraphFromProgram(program);
      rawNodes = synthesized.nodes;
      rawEdges = synthesized.edges;
    }
  } else {
    rawNodes = nodesOrProgram;
  }

  const normalized = normalizeFlowGraph([...rawNodes], [...rawEdges]);
  const nodes = normalized.nodes;
  const edges = normalized.edges;

  const nodeMap = new Map<string, GraphNodeData>();
  const relNodes: RelationshipNode[] = [];
  for (const n of nodes) {
    nodeMap.set(n.id, n);
    relNodes.push({
      ref: nodeRef(n.id),
      id: n.id,
      nodeType: getNodeType(n),
      canonicalNode: n as any,
      scope: getNodeScope(n),
    });
  }

  const outgoingEdges = new Map<string, GraphEdgeData[]>();
  const incomingEdges = new Map<string, GraphEdgeData[]>();
  for (const edge of edges) {
    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) continue;
    // Skip data-port edges (input_*) from control-flow graph
    if (edge.targetHandle?.startsWith('input_')) continue;
    if (!outgoingEdges.has(edge.source)) outgoingEdges.set(edge.source, []);
    outgoingEdges.get(edge.source)!.push(edge);
    if (!incomingEdges.has(edge.target)) incomingEdges.set(edge.target, []);
    incomingEdges.get(edge.target)!.push(edge);
  }

  // 1. Build Control Flow Relationships (forward direction only)
  const controlFlow: ControlRelationship[] = [];
  for (const edge of edges) {
    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) continue;
    if (edge.targetHandle?.startsWith('input_')) continue;

    const srcNode = nodeMap.get(edge.source)!;
    const tgtNode = nodeMap.get(edge.target)!;
    const srcType = getNodeType(srcNode);
    const tgtType = getNodeType(tgtNode);

    let kind: ControlRelationshipKind = 'SEQUENTIAL_FLOW';
    let branch: BranchRef | undefined;
    let region: ReturnType<typeof regionRef> | undefined;

    if (srcType === 'condition') {
      if (edge.sourceHandle === 'true') kind = 'CONDITIONAL_TRUE';
      else if (edge.sourceHandle === 'false') kind = 'CONDITIONAL_FALSE';
      else kind = 'CONTINUATION';
      region = regionRef(`region_cond_${srcNode.id}`);
    } else if (srcType === 'flow_split') {
      kind = 'SPLIT_BRANCH';
      const idx = parseBranchIndex(edge.sourceHandle) ?? 0;
      const regId = `region_split_${srcNode.id}`;
      region = regionRef(regId);
      branch = branchRef(regId, idx, edge.sourceHandle || `branch_${idx}`);
    } else if (tgtType === 'flow_converge') {
      kind = 'CONVERGE_INPUT';
    } else if (srcType === 'flow_converge') {
      kind = 'CONTINUATION';
    } else if (srcType === 'loop') {
      if (edge.sourceHandle === 'body') kind = 'LOOP_BODY';
      else if (edge.sourceHandle === 'done') kind = 'LOOP_EXIT';
      region = regionRef(`region_loop_${srcNode.id}`);
    } else if (srcType === 'return') {
      kind = 'RETURN_FLOW';
    } else if (srcType === 'function_call') {
      kind = 'CALL_FLOW';
    }

    controlFlow.push({
      id: `ctrl_${edge.id}`,
      source: nodeRef(edge.source),
      target: nodeRef(edge.target),
      kind,
      ...(branch ? { branch } : {}),
      ...(region ? { region } : {}),
    });
  }

  // 2. Extract Variable Accesses (DEFS / USES / CALLS) per node
  const accessByNode = new Map<string, VariableAccessInfo>();
  for (const node of nodes) {
    const access = extractNodeVariableAccess(node, edges, nodeMap);
    collectAstAccessForSynthesizedNode(node, access);
    accessByNode.set(node.id, access);
  }

  // 3. Build Regions (Condition, Split, Loop)
  const regions: Region[] = [];
  const diagnostics: RelationshipDiagnostic[] = [];
  const facts: SemanticFact[] = [];
  let factCounter = 0;
  const addFact = (fact: Omit<SemanticFact, 'id'>) => {
    facts.push({ id: `fact_${++factCounter}`, ...fact });
  };

  const collectPathUntilStop = (startId: string | undefined, stopSet: Set<string>): string[] => {
    const collected: string[] = [];
    const seen = new Set<string>();
    const queue: string[] = startId ? [startId] : [];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (seen.has(curr) || stopSet.has(curr)) continue;
      seen.add(curr);
      collected.push(curr);
      const out = outgoingEdges.get(curr) || [];
      for (const e of out) {
        if (!seen.has(e.target) && !stopSet.has(e.target)) {
          queue.push(e.target);
        }
      }
    }
    return collected;
  };

  const findConvergeTargets = (roots: string[]): string | undefined => {
    const reachSets = roots.map(root => {
      const set = new Set<string>();
      const queue = [root];
      while (queue.length > 0) {
        const curr = queue.shift()!;
        if (set.has(curr)) continue;
        set.add(curr);
        const out = outgoingEdges.get(curr) || [];
        for (const e of out) {
          queue.push(e.target);
        }
      }
      return set;
    });
    if (reachSets.length === 0) return undefined;
    for (const candidateId of reachSets[0]) {
      const candidateNode = nodeMap.get(candidateId);
      if (candidateNode && getNodeType(candidateNode) === 'flow_converge') {
        if (reachSets.every(s => s.has(candidateId))) {
          return candidateId;
        }
      }
    }
    return undefined;
  };

  for (const node of nodes) {
    const type = getNodeType(node);
    const out = outgoingEdges.get(node.id) || [];

    if (type === 'condition') {
      const regId = `region_cond_${node.id}`;
      const trueEdge = out.find(e => e.sourceHandle === 'true');
      const falseEdge = out.find(e => e.sourceHandle === 'false');
      const branchRoots = [trueEdge?.target, falseEdge?.target].filter((x): x is string => Boolean(x));
      const convId = branchRoots.length > 0 ? findConvergeTargets(branchRoots) : undefined;
      const stopSet = new Set<string>(convId ? [convId] : []);
      const trueIds = collectPathUntilStop(trueEdge?.target, stopSet);
      const falseIds = collectPathUntilStop(falseEdge?.target, stopSet);
      const contained = [node.id, ...trueIds, ...falseIds];

      const condRegion: ConditionRegion = {
        ref: regionRef(regId),
        id: regId,
        kind: 'condition',
        entry: nodeRef(node.id),
        ...(convId ? { exit: nodeRef(convId), continuationNode: nodeRef(convId) } : {}),
        conditionNode: nodeRef(node.id),
        containedNodes: contained.map(nodeRef),
        trueNodes: trueIds.map(nodeRef),
        falseNodes: falseIds.map(nodeRef),
      };
      regions.push(condRegion);

      trueIds.forEach(tid => addFact({ kind: 'TRUE_BRANCH', subject: nodeRef(tid), object: regionRef(regId) }));
      falseIds.forEach(fid => addFact({ kind: 'FALSE_BRANCH', subject: nodeRef(fid), object: regionRef(regId) }));
      if (convId) {
        addFact({ kind: 'CONVERGES_AT', subject: nodeRef(node.id), object: nodeRef(convId) });
      }
    } else if (type === 'flow_split') {
      const regId = `region_split_${node.id}`;
      const branchEdges = out
        .map((e, idx) => ({
          edge: e,
          branchIndex: parseBranchIndex(e.sourceHandle) ?? idx,
          branchId: e.sourceHandle || `branch_${idx}`,
        }))
        .sort((a, b) => a.branchIndex - b.branchIndex);

      const branchRoots = branchEdges.map(b => b.edge.target);
      const convId = branchRoots.length > 0 ? findConvergeTargets(branchRoots) : undefined;
      const stopSet = new Set<string>(convId ? [convId] : []);

      const branchRegions: SplitBranchRegion[] = [];
      const allContained = new Set<string>([node.id]);

      for (const b of branchEdges) {
        const bNodes = collectPathUntilStop(b.edge.target, stopSet);
        bNodes.forEach(id => allContained.add(id));
        const bDefs: VariableRef[] = [];
        const bUses: VariableRef[] = [];
        for (const bNodeId of bNodes) {
          const acc = accessByNode.get(bNodeId);
          if (acc) {
            acc.defs.forEach(d => bDefs.push(variableRef(d.name, d.scope)));
            acc.uses.forEach(u => bUses.push(variableRef(u.name, u.scope)));
          }
        }
        const bRef = branchRef(regId, b.branchIndex, b.branchId);
        branchRegions.push({
          ref: bRef,
          rootNode: nodeRef(b.edge.target),
          containedNodes: bNodes.map(nodeRef),
          definitions: bDefs,
          uses: bUses,
        });
        bNodes.forEach(bn => addFact({ kind: 'SPLIT_BRANCH', subject: nodeRef(bn), object: bRef }));
      }
      if (convId) allContained.add(convId);

      const splitReg: SplitRegion = {
        ref: regionRef(regId),
        id: regId,
        kind: 'split',
        entry: nodeRef(node.id),
        ...(convId ? { exit: nodeRef(convId), convergeNode: nodeRef(convId) } : {}),
        splitNode: nodeRef(node.id),
        branches: branchRegions,
        containedNodes: Array.from(allContained).map(nodeRef),
      };
      regions.push(splitReg);

      if (convId) {
        addFact({ kind: 'CONVERGES_AT', subject: nodeRef(node.id), object: nodeRef(convId) });
      }

      // Check for ORDER_SENSITIVE_BRANCHES (two branches in the same split writing the same scoped variable)
      const writersByVar = new Map<string, Set<string>>();
      for (const b of branchRegions) {
        const seenInBranch = new Set<string>();
        for (const def of b.definitions) {
          const key = getVarKey(def.scope, def.name);
          if (seenInBranch.has(key)) continue;
          seenInBranch.add(key);
          if (!writersByVar.has(key)) writersByVar.set(key, new Set());
          // Find producing node in this branch
          for (const cn of b.containedNodes) {
            const acc = accessByNode.get(cn.id);
            if (acc?.defs.some(d => d.name === def.name && d.scope === def.scope)) {
              writersByVar.get(key)!.add(cn.id);
            }
          }
        }
      }
      let hasWriteConflict = false;
      for (const [varKey, writerIds] of writersByVar.entries()) {
        if (writerIds.size > 1) {
          hasWriteConflict = true;
          const ids = Array.from(writerIds);
          diagnostics.push({
            code: 'ORDER_SENSITIVE_BRANCHES',
            severity: 'warning',
            message: `Multiple split branches write to variable "${varKey.split(':').slice(1).join(':')}" without explicit synchronization.`,
            regionRef: regionRef(regId),
            regionId: regId,
            nodeRefs: ids.map(nodeRef),
            nodeIds: ids,
          });
        }
      }
      if (!hasWriteConflict && branchRegions.length > 1) {
        diagnostics.push({
          code: 'INDEPENDENT_BRANCHES',
          severity: 'info',
          message: `Split region "${regId}" has ${branchRegions.length} independent branches.`,
          regionRef: regionRef(regId),
          regionId: regId,
        });
      }
    } else if (type === 'loop') {
      const regId = `region_loop_${node.id}`;
      const bodyEdge = out.find(e => e.sourceHandle === 'body');
      const doneEdge = out.find(e => e.sourceHandle === 'done');
      const stopSet = new Set<string>([node.id, ...(doneEdge?.target ? [doneEdge.target] : [])]);
      const bodyIds = collectPathUntilStop(bodyEdge?.target, stopSet);
      const loopReg: LoopRegion = {
        ref: regionRef(regId),
        id: regId,
        kind: 'loop',
        entry: nodeRef(node.id),
        ...(doneEdge?.target ? { exit: nodeRef(doneEdge.target), exitNode: nodeRef(doneEdge.target) } : {}),
        loopNode: nodeRef(node.id),
        bodyNodes: bodyIds.map(nodeRef),
        containedNodes: [node.id, ...bodyIds].map(nodeRef),
        requiresFixpointIteration: true,
      };
      regions.push(loopReg);
    }
  }

  // 4. Build Call Graph + Call Cycle Detection
  const fnNodesByName = new Map<string, GraphNodeData>();
  for (const node of nodes) {
    if (getNodeType(node) === 'function') {
      const name = String(getNodePayload(node).params?.name || 'myFn');
      fnNodesByName.set(name, node);
    }
  }
  const callGraph: CallRelationship[] = [];
  let callCounter = 0;
  for (const node of nodes) {
    const acc = accessByNode.get(node.id);
    if (!acc) continue;
    for (const calleeName of acc.calls) {
      const calleeNode = fnNodesByName.get(calleeName);
      callGraph.push({
        id: `call_${++callCounter}`,
        kind: 'CALLS',
        caller: nodeRef(node.id),
        callee: functionRef(calleeName),
        ...(calleeNode ? { calleeNode: nodeRef(calleeNode.id) } : {}),
        scope: 'global',
      });
    }
  }

  // Also inspect subFlows for inter-function call cycles
  const subFlowCallAdj = new Map<string, Set<string>>();
  for (const [fnNodeId, sf] of Object.entries(subFlows)) {
    const fnNode = nodeMap.get(fnNodeId) || sf.nodes.find(n => n.id === fnNodeId);
    const callerFnName = String(getNodePayload(fnNode || { id: fnNodeId }).params?.name || fnNodeId);
    if (!subFlowCallAdj.has(callerFnName)) subFlowCallAdj.set(callerFnName, new Set());
    for (const sfNode of sf.nodes) {
      const sfAcc = extractNodeVariableAccess(sfNode, sf.edges, new Map(sf.nodes.map(n => [n.id, n])), `fn:${callerFnName}`);
      sfAcc.calls.forEach(c => subFlowCallAdj.get(callerFnName)!.add(c));
    }
  }
  const visitedFns = new Set<string>();
  const stackFns = new Set<string>();
  const checkFnCycle = (fnName: string) => {
    if (stackFns.has(fnName)) {
      diagnostics.push({
        code: 'CALL_CYCLE_DETECTED',
        severity: 'warning',
        message: `Recursive or cyclic call detected involving function "${fnName}".`,
      });
      return;
    }
    if (visitedFns.has(fnName)) return;
    visitedFns.add(fnName);
    stackFns.add(fnName);
    for (const next of subFlowCallAdj.get(fnName) || []) {
      checkFnCycle(next);
    }
    stackFns.delete(fnName);
  };
  for (const fnName of subFlowCallAdj.keys()) {
    checkFnCycle(fnName);
  }

  // 5. Reachability & Control Cycle Analysis
  const reachableIds = new Set<string>();
  const startNodes = nodes.filter(n => getNodeType(n) === 'start');
  const reachQueue = startNodes.map(n => n.id);
  while (reachQueue.length > 0) {
    const curr = reachQueue.shift()!;
    if (reachableIds.has(curr)) continue;
    reachableIds.add(curr);
    for (const e of outgoingEdges.get(curr) || []) {
      if (!reachableIds.has(e.target)) {
        reachQueue.push(e.target);
      }
    }
  }

  for (const node of nodes) {
    const type = getNodeType(node);
    if (type === 'function') continue; // Top-level function declarations are not wired on main flow
    if (startNodes.length > 0 && !reachableIds.has(node.id)) {
      addFact({ kind: 'UNREACHABLE', subject: nodeRef(node.id) });
      diagnostics.push({
        code: 'UNREACHABLE_REGION',
        severity: 'warning',
        message: `Node "${node.id}" (${type}) is unreachable from start.`,
        nodeRefs: [nodeRef(node.id)],
        nodeIds: [node.id],
      });
    } else {
      addFact({ kind: 'REACHABLE', subject: nodeRef(node.id) });
    }
  }

  // Detect unstructured control cycles (excluding loop nodes' structured body)
  const ctrlState = new Map<string, 'visiting' | 'visited'>();
  const detectCtrlCycle = (nodeId: string, path: string[]) => {
    ctrlState.set(nodeId, 'visiting');
    for (const e of outgoingEdges.get(nodeId) || []) {
      const st = ctrlState.get(e.target);
      if (st === 'visiting') {
        const cycleStart = path.indexOf(e.target);
        const cycleIds = cycleStart >= 0 ? path.slice(cycleStart) : [e.target, nodeId];
        diagnostics.push({
          code: 'CONTROL_CYCLE_DETECTED',
          severity: 'error',
          message: `Control cycle detected involving nodes: ${cycleIds.join(' -> ')}.`,
          nodeRefs: cycleIds.map(nodeRef),
          nodeIds: cycleIds,
        });
      } else if (!st) {
        detectCtrlCycle(e.target, [...path, e.target]);
      }
    }
    ctrlState.set(nodeId, 'visited');
  };
  for (const n of nodes) {
    if (!ctrlState.has(n.id)) {
      detectCtrlCycle(n.id, [n.id]);
    }
  }

  // 6. Iterative Fixpoint Data-Flow Analysis (Reaching Definitions, Loop-Carried Support, Use-Before-Def, Unused Vars)
  // Build effective CFG edges including loop back-edges (end of loop body -> loop node) for fixpoint analysis
  const cfgPreds = new Map<string, Array<{ from: string; isLoopBackEdge: boolean }>>();
  for (const n of nodes) {
    cfgPreds.set(n.id, []);
  }
  for (const e of edges) {
    if (!nodeMap.has(e.source) || !nodeMap.has(e.target)) continue;
    if (e.targetHandle?.startsWith('input_')) continue;
    cfgPreds.get(e.target)!.push({ from: e.source, isLoopBackEdge: false });
  }
  for (const reg of regions) {
    if (reg.kind === 'loop') {
      const loopReg = reg as LoopRegion;
      // Find terminal nodes inside the loop body (nodes with no outgoing edges inside body)
      const bodySet = new Set(loopReg.bodyNodes.map(n => n.id));
      for (const bId of bodySet) {
        const outs = (outgoingEdges.get(bId) || []).filter(e => bodySet.has(e.target));
        if (outs.length === 0) {
          cfgPreds.get(loopReg.loopNode.id)!.push({ from: bId, isLoopBackEdge: true });
        }
      }
    }
  }

  const inMap = new Map<string, Map<string, VarReachState>>();
  const outMap = new Map<string, Map<string, VarReachState>>();
  for (const n of nodes) {
    inMap.set(n.id, new Map());
    outMap.set(n.id, new Map());
  }

  const transferNode = (nodeId: string, inState: Map<string, VarReachState>): Map<string, VarReachState> => {
    const outState = cloneReachMap(inState);
    const acc = accessByNode.get(nodeId);
    if (!acc) return outState;
    for (const def of acc.defs) {
      const key = getVarKey(def.scope, def.name);
      outState.set(key, {
        lifecycle: 'DEFINED',
        producers: new Set([nodeId]),
      });
    }
    return outState;
  };

  // Run fixpoint iteration
  let changed = true;
  let iterations = 0;
  const maxIterations = Math.max(20, nodes.length * 4);
  while (changed && iterations < maxIterations) {
    changed = false;
    iterations++;
    for (const n of nodes) {
      const preds = cfgPreds.get(n.id) || [];
      const predOutMaps = preds.map(p => outMap.get(p.from)!);
      const nextIn = mergeReachMaps(predOutMaps);
      const nextOut = transferNode(n.id, nextIn);
      if (!reachMapsEqual(nextIn, inMap.get(n.id)!) || !reachMapsEqual(nextOut, outMap.get(n.id)!)) {
        inMap.set(n.id, nextIn);
        outMap.set(n.id, nextOut);
        changed = true;
      }
    }
  }

  // Record DataRelationships (DEFINES, USES, REACHING_DEFINITION, DATA_DEPENDENCY) and ExecutionConstraints
  const dataFlow: DataRelationship[] = [];
  const executionConstraints: ExecutionConstraint[] = [];
  let dataCounter = 0;
  let constraintCounter = 0;
  const usedVariables = new Set<string>();
  const usedProducerKeys = new Set<string>();
  const recordedConstraints = new Set<string>();

  const loopBodyNodeToLoopId = new Map<string, string>();
  for (const reg of regions) {
    if (reg.kind === 'loop') {
      const loopReg = reg as LoopRegion;
      loopReg.bodyNodes.forEach(bn => loopBodyNodeToLoopId.set(bn.id, loopReg.loopNode.id));
    }
  }

  // Precompute all loop-carried producers reachable inside loops
  const loopCarriedProducers = new Map<string, Set<string>>();
  for (const reg of regions) {
    if (reg.kind === 'loop') {
      const loopReg = reg as LoopRegion;
      const loopIn = inMap.get(loopReg.loopNode.id)!;
      for (const [varKey, st] of loopIn.entries()) {
        for (const pId of st.producers) {
          if (loopReg.bodyNodes.some(bn => bn.id === pId)) {
            if (!loopCarriedProducers.has(varKey)) loopCarriedProducers.set(varKey, new Set());
            loopCarriedProducers.get(varKey)!.add(pId);
          }
        }
      }
    }
  }

  // First record all DEFINES
  for (const node of nodes) {
    const acc = accessByNode.get(node.id);
    if (!acc) continue;
    for (const def of acc.defs) {
      dataFlow.push({
        id: `data_${++dataCounter}`,
        kind: 'DEFINES',
        producer: nodeRef(node.id),
        variable: variableRef(def.name, def.scope),
        scope: def.scope,
      });
    }
  }

  // Evaluate USES against reaching definitions at each node
  for (const node of nodes) {
    const acc = accessByNode.get(node.id);
    if (!acc) continue;
    const nodeIn = inMap.get(node.id)!;
    const enclosingLoopId = loopBodyNodeToLoopId.get(node.id);

    for (const use of acc.uses) {
      const key = getVarKey(use.scope, use.name);
      usedVariables.add(key);

      // Ignore self-use on loop header for its own loop counter
      if (getNodeType(node) === 'loop' && acc.defs.some(d => d.name === use.name && d.scope === use.scope)) {
        usedProducerKeys.add(`${node.id}:${key}`);
        dataFlow.push({
          id: `data_${++dataCounter}`,
          kind: 'USES',
          producer: nodeRef(node.id),
          consumer: nodeRef(node.id),
          variable: variableRef(use.name, use.scope),
          scope: use.scope,
        });
        continue;
      }

      const reach = nodeIn.get(key);
      const isLoopCarriedCandidate = Boolean(enclosingLoopId && loopCarriedProducers.get(key)?.size);

      if (!reach || reach.lifecycle === 'UNDEFINED') {
        if (isLoopCarriedCandidate) {
          const lcProducers = Array.from(loopCarriedProducers.get(key)!);
          for (const prodId of lcProducers) {
            usedProducerKeys.add(`${prodId}:${key}`);
            dataFlow.push({
              id: `data_${++dataCounter}`,
              kind: 'REACHING_DEFINITION',
              producer: nodeRef(prodId),
              consumer: nodeRef(node.id),
              variable: variableRef(use.name, use.scope),
              scope: use.scope,
              isLoopCarried: true,
            });
          }
        } else {
          dataFlow.push({
            id: `data_${++dataCounter}`,
            kind: 'USES',
            consumer: nodeRef(node.id),
            variable: variableRef(use.name, use.scope),
            scope: use.scope,
          });
          diagnostics.push({
            code: 'USE_BEFORE_DEF',
            severity: 'error',
            message: `Variable "${use.name}" (scope "${use.scope}") is used at node "${node.id}" before being defined.`,
            nodeRefs: [nodeRef(node.id)],
            nodeIds: [node.id],
          });
        }
        continue;
      }

      if (reach.lifecycle === 'MAYBE_DEFINED' && !isLoopCarriedCandidate) {
        diagnostics.push({
          code: 'MAYBE_UNDEFINED_USE',
          severity: 'warning',
          message: `Variable "${use.name}" (scope "${use.scope}") may be undefined on some paths reaching node "${node.id}".`,
          nodeRefs: [nodeRef(node.id)],
          nodeIds: [node.id],
        });
      }

      for (const prodId of reach.producers) {
        usedProducerKeys.add(`${prodId}:${key}`);
        const isLoopCarried = Boolean(
          enclosingLoopId && loopCarriedProducers.get(key)?.has(prodId)
        );
        dataFlow.push({
          id: `data_${++dataCounter}`,
          kind: 'USES',
          producer: nodeRef(prodId),
          consumer: nodeRef(node.id),
          variable: variableRef(use.name, use.scope),
          scope: use.scope,
          ...(isLoopCarried ? { isLoopCarried: true } : {}),
        });
        dataFlow.push({
          id: `data_${++dataCounter}`,
          kind: 'DATA_DEPENDENCY',
          producer: nodeRef(prodId),
          consumer: nodeRef(node.id),
          variable: variableRef(use.name, use.scope),
          scope: use.scope,
          ...(isLoopCarried ? { isLoopCarried: true } : {}),
        });

        if (prodId !== node.id) {
          const cKey = `${prodId}->${node.id}`;
          if (!recordedConstraints.has(cKey)) {
            recordedConstraints.add(cKey);
            executionConstraints.push({
              id: `ec_${++constraintCounter}`,
              before: nodeRef(prodId),
              after: nodeRef(node.id),
              kind: 'MUST_PRECEDE',
              reason: 'DATA_DEPENDENCY',
              scope: use.scope,
              strength: 'hard',
            });
          }
        }
      }
    }
  }

  // 7. Detect Unused Variables (UNREAD_DEFINITION)
  for (const node of nodes) {
    const acc = accessByNode.get(node.id);
    if (!acc) continue;
    const type = getNodeType(node);
    if (type === 'function') continue; // Function parameter declarations may be read inside subflow
    for (const def of acc.defs) {
      const key = getVarKey(def.scope, def.name);
      if (!usedVariables.has(key) && !usedProducerKeys.has(`${node.id}:${key}`)) {
        diagnostics.push({
          code: 'UNREAD_DEFINITION',
          severity: 'warning',
          message: `Variable "${def.name}" defined at node "${node.id}" is never read.`,
          nodeRefs: [nodeRef(node.id)],
          nodeIds: [node.id],
        });
      }
    }
  }

  return new ImmutableProgramRelationshipModel({
    nodes: relNodes,
    controlFlow,
    dataFlow,
    callGraph,
    regions,
    executionConstraints,
    facts,
    diagnostics,
    orderingMode,
  });
}

export function relationshipDiagnosticsToCompilerDiagnostics(
  model: ProgramRelationshipModel
): CompilerDiagnostic[] {
  return model.diagnostics.map(fromRelationshipDiagnostic);
}
