import type { GraphEdgeData, GraphNodeData } from '../api/types';
import {
  ProgramNode,
  StatementNode,
  BlockStatementNode,
  ExpressionNode,
  FunctionDeclarationNode,
  VariableDeclarationNode,
  AssignmentNode,
  IfStatementNode,
  ForLoopNode,
  ReturnStatementNode,
  ExpressionStatementNode,
  PeripheralOpNode,
  Parameter,
  ProgramStatementNode,
  BinaryExpressionNode
} from '../ast/ast';
import { parseExpressionString } from './expressionParser';
import { normalizeFlowGraph, normalizeFlowGraphNode, normalizePackageId } from './nodeNormalizer';
import {
  expandComponentGraphs,
  cloneNode,
  cloneEdge,
  sanitizeIdentifier,
  ComponentCompilationContext,
} from '../packages/componentExpander';
import {
  validateFlowControl,
  FlowControlError,
  findCommonConvergeNode,
  findCommonConvergeNodeForTargets,
  FlowControlDiagnostic,
} from '../flow/flowControl';

export { FlowControlError, validateFlowControl };
export type { FlowControlDiagnostic };

function toBoundaryNode(node: GraphNodeData): any {
  const nested = node.data && typeof node.data === 'object' ? node.data : {};
  return {
    ...node,
    position: node.position ?? { x: 0, y: 0 },
    data: {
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
    },
  };
}

function toBoundaryEdge(edge: GraphEdgeData): any {
  return { ...edge };
}

export class GraphToASTCompiler {
  private visited: Set<string> = new Set();
  private declaredVars: Set<string> = new Set();
  private flowNodes: readonly GraphNodeData[] = [];
  private flowEdges: readonly GraphEdgeData[] = [];
  private subFlows: Record<string, { nodes: GraphNodeData[]; edges: GraphEdgeData[] }> = {};
  private functionSignatures: Record<string, { returnType: string; params: Parameter[] }> = {};
  private schemaNodes: readonly GraphNodeData[] = [];
  private schemaEdges: readonly GraphEdgeData[] = [];
  private compilationContext?: ComponentCompilationContext;

  constructor(
    flowNodes: GraphNodeData[],
    flowEdges: GraphEdgeData[],
    subFlows: Record<string, { nodes: GraphNodeData[]; edges: GraphEdgeData[] }> = {},
    functionSignatures: Record<string, { returnType: string; params: Parameter[] }> = {},
    schemaNodes: GraphNodeData[] = [],
    schemaEdges: GraphEdgeData[] = [],
    context?: ComponentCompilationContext
  ) {
    this.flowNodes = flowNodes;
    this.flowEdges = flowEdges;
    this.subFlows = subFlows;
    this.functionSignatures = functionSignatures;
    this.schemaNodes = schemaNodes;
    this.schemaEdges = schemaEdges;
    this.compilationContext = context;
  }

  public compile(): ProgramNode {
    // 0. Boundary normalization: map legacy node aliases (gpio, sensor, delay ms, var<Sensor>) to canonical primitives/components
    const normalized = normalizeFlowGraph([...this.flowNodes], [...this.flowEdges]);
    const inputNodes = normalized.nodes.map(n => cloneNode(toBoundaryNode(n)));
    const inputEdges = normalized.edges.map(e => cloneEdge(toBoundaryEdge(e)));

    const normalizedSubFlows: Record<string, { nodes: GraphNodeData[]; edges: GraphEdgeData[] }> = {};
    Object.entries(this.subFlows).forEach(([sfId, sf]) => {
      normalizedSubFlows[sfId] = normalizeFlowGraph(sf.nodes, sf.edges);
    });

    // Preserve canonical peripheral_op primitives across componentExpander (which treats any node with packageId as a component)
    const stashedPeripheralPkgIds = new Map<string, { dataPkg?: unknown; paramPkg?: unknown }>();
    for (const n of inputNodes) {
      const nData = n.data as Record<string, any> | undefined;
      if (nData?.nodeType === 'peripheral_op') {
        const dataPkg = nData.packageId;
        const paramPkg = nData.params?.packageId;
        if (dataPkg !== undefined || paramPkg !== undefined) {
          stashedPeripheralPkgIds.set(n.id, { dataPkg, paramPkg });
          delete nData.packageId;
          if (nData.params) delete nData.params.packageId;
        }
      }
    }

    // Expand component nodes passing schema graph and compilation context
    const expanded = expandComponentGraphs(
      inputNodes,
      inputEdges,
      this.schemaNodes.map(toBoundaryNode),
      this.schemaEdges.map(toBoundaryEdge),
      this.compilationContext
    );

    const workingNodes: GraphNodeData[] = (expanded.nodes as GraphNodeData[]).map(n => {
      const stashed = stashedPeripheralPkgIds.get(n.id);
      const nData = n.data as Record<string, any> | undefined;
      if (stashed && nData) {
        if (stashed.dataPkg !== undefined) nData.packageId = stashed.dataPkg as string;
        if (stashed.paramPkg !== undefined) {
          nData.params = (nData.params || {}) as Record<string, any>;
          nData.params.packageId = stashed.paramPkg;
        }
      }
      return n;
    });
    const workingEdges: GraphEdgeData[] = expanded.edges as GraphEdgeData[];

    // Validate control-flow primitives: enforce explicit flow_split / flow_converge and reject implicit fan-out/fan-in
    const flowDiagnostics = validateFlowControl(workingNodes.map(toBoundaryNode), workingEdges.map(toBoundaryEdge));
    const flowErrors = flowDiagnostics.filter(d => d.severity === 'error');
    if (flowErrors.length > 0) {
      const firstErr = flowErrors[0];
      throw new FlowControlError(firstErr.code, firstErr.message, {
        nodeId: firstErr.nodeId,
        diagnostics: flowDiagnostics,
      });
    }

    Object.entries(normalizedSubFlows).forEach(([, sf]) => {
      const sfDiagnostics = validateFlowControl(sf.nodes.map(toBoundaryNode), sf.edges.map(toBoundaryEdge));
      const sfErrors = sfDiagnostics.filter(d => d.severity === 'error');
      if (sfErrors.length > 0) {
        const firstErr = sfErrors[0];
        throw new FlowControlError(firstErr.code, firstErr.message, {
          nodeId: firstErr.nodeId,
          diagnostics: sfDiagnostics,
        });
      }
    });

    this.visited.clear();
    this.declaredVars.clear();
    const body: ProgramStatementNode[] = [];

    // First, scan all subFlows to register their signatures in functionSignatures
    Object.entries(this.subFlows).forEach(([funcNodeId, subFlow]) => {
      let fnNode = workingNodes.find(n => n.id === funcNodeId);
      if (!fnNode) {
        for (const sf of Object.values(this.subFlows)) {
          const found = sf.nodes.find(n => n.id === funcNodeId);
          if (found) { fnNode = found; break; }
        }
      }
      if (!fnNode) return;

      const data = fnNode.data as any;
      const fnName = data?.params?.name || 'myFn';
      const returnType = data?.params?.returnType || 'void';
      
      let parametersList: Parameter[] = [];
      const inputsVal = data?.params?.inputs || data?.params?.parameters;
      if (Array.isArray(inputsVal)) {
        parametersList = inputsVal.map((p: any) => ({ dataType: p.type || 'int', name: p.name }));
      } else if (typeof inputsVal === 'string' && inputsVal.trim() !== '') {
        try {
          const parsed = JSON.parse(inputsVal);
          if (Array.isArray(parsed)) {
            parametersList = parsed.map((p: any) => ({ dataType: p.type || 'int', name: p.name }));
          }
        } catch (e) {
          parametersList = this.parseParameterString(data?.params?.arguments || '');
        }
      } else {
        parametersList = this.parseParameterString(data?.params?.arguments || '');
      }

      this.functionSignatures[fnName] = { returnType, params: parametersList };
    });

    // Compile Sub-flows (Function Declarations)
    Object.entries(this.subFlows).forEach(([funcNodeId, subFlow]) => {
      let fnNode = workingNodes.find(n => n.id === funcNodeId);
      if (!fnNode) {
        for (const sf of Object.values(this.subFlows)) {
          const found = sf.nodes.find(n => n.id === funcNodeId);
          if (found) { fnNode = found; break; }
        }
      }
      if (!fnNode) return;

      const data = fnNode.data as any;
      const fnName = data?.params?.name || 'myFn';
      const signature = this.functionSignatures[fnName] || { returnType: 'void', params: [] };

      const subCompiler = new GraphToASTCompiler(
        subFlow.nodes,
        subFlow.edges,
        {},
        this.functionSignatures,
        [...this.schemaNodes],
        [...this.schemaEdges]
      );
      signature.params.forEach(p => subCompiler.declaredVars.add(p.name));
      const subStart = subFlow.nodes.find(n => n.data?.nodeType === 'start');
      const blockBody = subCompiler.compileBlock(subStart?.id, subFlow.nodes, subFlow.edges);

      const funcDecl: FunctionDeclarationNode = {
        kind: 'FunctionDeclaration',
        nodeId: funcNodeId,
        name: fnName,
        returnType: signature.returnType,
        params: signature.params,
        body: blockBody
      };

      body.push(funcDecl);
    });

    // Compile main flow
    const mainStart = workingNodes.find(n => n.data?.nodeType === 'start');
    if (mainStart) {
      const mainStatements = this.compileBlock(mainStart.id, workingNodes, workingEdges);
      body.push(...mainStatements.body);
    }

    return {
      kind: 'Program',
      body
    };
  }

  private parseParameterString(argsStr: string): Parameter[] {
    if (!argsStr) return [];
    return argsStr.split(',').map(part => {
      const trimmed = part.trim();
      const match = trimmed.match(/^(\w+)\s+(\w+)$/);
      if (match) {
        return { dataType: match[1], name: match[2] };
      }
      return { dataType: 'int', name: trimmed };
    }).filter(p => p.name !== '');
  }

  public compileBlock(
    startNodeId: string | undefined,
    nodes: GraphNodeData[] = [...this.flowNodes],
    edges: GraphEdgeData[] = [...this.flowEdges],
    options?: { stopAtNodeId?: string }
  ): BlockStatementNode {
    const body: StatementNode[] = [];
    let currentId = startNodeId;

    while (currentId && !this.visited.has(currentId)) {
      if (options?.stopAtNodeId && currentId === options.stopAtNodeId) {
        break;
      }

      const rawNode = nodes.find(n => n.id === currentId);
      if (!rawNode) break;

      const node = normalizeFlowGraphNode(rawNode);
      const data = node.data as any;
      const type = data?.nodeType || 'start';

      if (type === 'end') {
        this.visited.add(currentId);
        break;
      }

      if (type === 'return') {
        this.visited.add(currentId);
        const retValue = data?.params?.value;
        body.push({
          kind: 'ReturnStatement',
          nodeId: currentId,
          value: retValue ? parseExpressionString(retValue, currentId) : undefined
        } as ReturnStatementNode);
        break;
      }

      this.visited.add(currentId);

      if (type === 'variable') {
        const varName = data?.params?.name || data?.params?.target || 'x';
        const rawValue = String(data?.params?.value ?? data?.params?.expression ?? '0');
        const varType = data?.params?.varType ? String(data.params.varType) : (rawValue.includes('.') ? 'float' : 'int');
        if (data?.sourcePackageId && this.declaredVars.has(varName)) {
          body.push({
            kind: 'Assignment',
            nodeId: currentId,
            name: varName,
            value: parseExpressionString(rawValue, currentId)
          } as AssignmentNode);
        } else {
          this.declaredVars.add(varName);
          body.push({
            kind: 'VariableDeclaration',
            nodeId: currentId,
            name: varName,
            varType,
            value: parseExpressionString(rawValue, currentId),
            ...(data?.sourcePackageId ? { autoDeclare: true } : {})
          } as VariableDeclarationNode);
        }
      } else if (type === 'assignment') {
        const target = data?.params?.target || 'x';
        const expression = data?.params?.expression || '0';
        body.push({
          kind: 'Assignment',
          nodeId: currentId,
          name: target,
          value: parseExpressionString(expression, currentId)
        } as AssignmentNode);
      } else if (type === 'print') {
        const rawMsg = data?.params?.message || '""';
        const parts = this.parsePrintArguments(rawMsg);
        if (parts.length <= 1) {
          body.push({
            kind: 'ExpressionStatement',
            nodeId: currentId,
            expression: {
              kind: 'CallExpression',
              nodeId: currentId,
              callee: 'Serial.println',
              arguments: [parseExpressionString(rawMsg, currentId)]
            }
          } as ExpressionStatementNode);
        } else {
          parts.forEach((part, idx) => {
            const isLast = idx === parts.length - 1;
            body.push({
              kind: 'ExpressionStatement',
              nodeId: currentId,
              expression: {
                kind: 'CallExpression',
                nodeId: currentId,
                callee: isLast ? 'Serial.println' : 'Serial.print',
                arguments: [parseExpressionString(part, currentId)]
              }
            } as ExpressionStatementNode);
          });
        }
      } else if (type === 'input') {
        const varName = data?.params?.var || 'val';
        body.push({
          kind: 'ExpressionStatement',
          nodeId: currentId,
          expression: {
            kind: 'CallExpression',
            nodeId: currentId,
            callee: 'Serial.print',
            arguments: [parseExpressionString(data?.params?.prompt || '""', currentId)]
          }
        } as ExpressionStatementNode);
        body.push({
          kind: 'Assignment',
          nodeId: currentId,
          name: varName,
          value: {
            kind: 'CallExpression',
            nodeId: currentId,
            callee: 'Serial.parseInt',
            arguments: []
          }
        } as AssignmentNode);
      } else if (type === 'delay') {
        const duration = data?.params?.duration || '1000';
        const unit = data?.params?.unit || 'ms';
        const callee = unit === 'us' ? 'delayMicroseconds' : 'delay';
        body.push({
          kind: 'ExpressionStatement',
          nodeId: currentId,
          expression: {
            kind: 'CallExpression',
            nodeId: currentId,
            callee: callee,
            arguments: [parseExpressionString(duration, currentId)]
          }
        } as ExpressionStatementNode);
      } else if (type === 'digital_write') {
        body.push({
          kind: 'ExpressionStatement',
          nodeId: currentId,
          expression: {
            kind: 'CallExpression',
            nodeId: currentId,
            callee: 'digitalWrite',
            arguments: [
              parseExpressionString(data?.params?.pin || '13', currentId),
              parseExpressionString(data?.params?.value || 'HIGH', currentId)
            ]
          }
        } as ExpressionStatementNode);
      } else if (type === 'digital_read') {
        const targetVar = data?.params?.target || 'digitalVal';
        const pin = data?.params?.pin || '2';
        const readExpr: ExpressionNode = {
          kind: 'CallExpression',
          nodeId: currentId,
          callee: 'digitalRead',
          arguments: [parseExpressionString(pin, currentId)]
        };
        if (data?.sourcePackageId && this.declaredVars.has(targetVar)) {
          body.push({
            kind: 'Assignment',
            nodeId: currentId,
            name: targetVar,
            value: readExpr
          } as AssignmentNode);
        } else {
          this.declaredVars.add(targetVar);
          body.push({
            kind: 'VariableDeclaration',
            nodeId: currentId,
            name: targetVar,
            varType: 'int',
            value: readExpr,
            ...(data?.sourcePackageId ? { autoDeclare: true } : {})
          } as VariableDeclarationNode);
        }
      } else if (type === 'pwm_write') {
        body.push({
          kind: 'ExpressionStatement',
          nodeId: currentId,
          expression: {
            kind: 'CallExpression',
            nodeId: currentId,
            callee: 'analogWrite',
            arguments: [
              parseExpressionString(data?.params?.pin || '9', currentId),
              parseExpressionString(data?.params?.value || '255', currentId)
            ]
          }
        } as ExpressionStatementNode);
      } else if (type === 'pulse_in') {
        const targetVar = data?.params?.target || 'duration';
        const pin = data?.params?.pin || '10';
        const pulseVal = data?.params?.value || 'HIGH';
        const pulseExpr: ExpressionNode = {
          kind: 'CallExpression',
          nodeId: currentId,
          callee: 'pulseIn',
          arguments: [
            parseExpressionString(pin, currentId),
            parseExpressionString(pulseVal, currentId)
          ]
        };
        if (data?.sourcePackageId && this.declaredVars.has(targetVar)) {
          body.push({
            kind: 'Assignment',
            nodeId: currentId,
            name: targetVar,
            value: pulseExpr
          } as AssignmentNode);
        } else {
          this.declaredVars.add(targetVar);
          body.push({
            kind: 'VariableDeclaration',
            nodeId: currentId,
            name: targetVar,
            varType: 'unsigned long',
            value: pulseExpr,
            ...(data?.sourcePackageId ? { autoDeclare: true } : {})
          } as VariableDeclarationNode);
        }
      } else if (type === 'analog_read') {
        const targetVar = data?.params?.target || 'sensorVal';
        const pin = data?.params?.pin || 'A0';
        const analogExpr: ExpressionNode = {
          kind: 'CallExpression',
          nodeId: currentId,
          callee: 'analogRead',
          arguments: [parseExpressionString(pin, currentId)]
        };
        if (data?.sourcePackageId && this.declaredVars.has(targetVar)) {
          body.push({
            kind: 'Assignment',
            nodeId: currentId,
            name: targetVar,
            value: analogExpr
          } as AssignmentNode);
        } else {
          this.declaredVars.add(targetVar);
          body.push({
            kind: 'VariableDeclaration',
            nodeId: currentId,
            name: targetVar,
            varType: 'int',
            value: analogExpr,
            ...(data?.sourcePackageId ? { autoDeclare: true } : {})
          } as VariableDeclarationNode);
        }
      } else if (type === 'tone') {
        const pin = String(data?.params?.pin ?? '8');
        const freq = String(data?.params?.frequency ?? data?.params?.freq ?? '1000');
        const duration = data?.params?.duration;
        const toneArgs: ExpressionNode[] = [
          parseExpressionString(pin, currentId),
          parseExpressionString(freq, currentId)
        ];
        if (duration !== undefined && duration !== null && String(duration).trim() !== '') {
          toneArgs.push(parseExpressionString(String(duration), currentId));
        }
        body.push({
          kind: 'ExpressionStatement',
          nodeId: currentId,
          expression: {
            kind: 'CallExpression',
            nodeId: currentId,
            callee: 'tone',
            arguments: toneArgs
          }
        } as ExpressionStatementNode);
      } else if (type === 'no_tone') {
        const pin = String(data?.params?.pin ?? '8');
        body.push({
          kind: 'ExpressionStatement',
          nodeId: currentId,
          expression: {
            kind: 'CallExpression',
            nodeId: currentId,
            callee: 'noTone',
            arguments: [parseExpressionString(pin, currentId)]
          }
        } as ExpressionStatementNode);
      } else if (type === 'peripheral_op') {
        const rawPkgId = data?.params?.packageId || data?.packageId || data?.params?.peripheral || '';
        const packageId = normalizePackageId(rawPkgId ? String(rawPkgId) : 'peripheral') || 'peripheral';
        const compInstanceId = data?.params?.componentInstanceId || data?.componentInstanceId || currentId;
        const rawInstanceName = data?.params?.instanceName || data?.instanceName;
        const instanceName = rawInstanceName
          ? sanitizeIdentifier(String(rawInstanceName))
          : sanitizeIdentifier(`${packageId}_${compInstanceId}`);
        const op = String(data?.params?.op || data?.params?.operation || data?.params?.method || 'exec');
        const rawArgs = data?.params?.args ?? data?.params?.arguments;
        let args: ExpressionNode[] = [];
        if (Array.isArray(rawArgs)) {
          args = rawArgs.map((arg: unknown) => {
            if (arg && typeof arg === 'object' && 'kind' in (arg as Record<string, unknown>)) {
              return arg as ExpressionNode;
            }
            return parseExpressionString(String(arg ?? '0'), currentId);
          });
        } else if (typeof rawArgs === 'string' && rawArgs.trim() !== '') {
          args = this.parsePrintArguments(rawArgs).map(part => parseExpressionString(part, currentId));
        } else if (data?.params?.value !== undefined && String(data.params.value).trim() !== '') {
          args = [parseExpressionString(String(data.params.value), currentId)];
        }
        const rawAssignTo = data?.params?.assignTo || data?.params?.target || data?.params?.var;
        const assignTo = rawAssignTo ? String(rawAssignTo).trim() : undefined;
        const varType = data?.params?.varType || data?.params?.returnType;
        body.push({
          kind: 'PeripheralOp',
          nodeId: currentId,
          instanceName,
          packageId,
          op,
          arguments: args,
          ...(assignTo ? { assignTo } : {}),
          ...(varType ? { varType: String(varType) } : {})
        } as PeripheralOpNode);
      } else if (type === 'component') {
        throw new Error(
          `Unexpanded component node encountered during AST compilation: "${currentId}" (instance: "${data?.instanceName || currentId}", package: "${data?.params?.packageId || data?.packageId || 'unknown'}"). Components must be expanded into canonical primitives before code generation.`
        );
      } else if (type === 'function' || type === 'function_call') {
        const fnName = type === 'function_call' ? (data?.params?.functionName || '') : (data?.params?.name || 'myFn');
        const assignTo = data?.params?.assignTo || '';
        
        const signature = this.functionSignatures[fnName];
        const returnType = signature ? signature.returnType : (data?.params?.returnType || 'void');

        let argsExprs: ExpressionNode[] = [];

        // Inspect signature parameters and connected input handle edges
        const fnParams = signature?.params || [];
        if (fnParams.length > 0) {
          argsExprs = fnParams.map((p, idx) => {
            // Check if there is an edge connecting to input_${p.name} or input_${idx}
            const edge = edges.find(e => 
              e.target === currentId && 
              (e.targetHandle === `input_${p.name}` || e.targetHandle === `input_${idx}`)
            );
            if (edge) {
              const srcNode = nodes.find(n => n.id === edge.source);
              if (srcNode) {
                const srcData = srcNode.data as any;
                const srcVar =
                  srcData?.params?.target ||
                  srcData?.params?.var ||
                  srcData?.params?.assignTo ||
                  srcData?.params?.name ||
                  srcData?.instanceName ||
                  srcNode.instanceName ||
                  'val';
                return parseExpressionString(srcVar, currentId);
              }
            }

            // Fallback to explicit argument values or defaults
            const argsVal = type === 'function_call' ? data?.params?.arguments : data?.params?.argValues;
            if (Array.isArray(argsVal) && argsVal[idx] !== undefined) {
              const valStr = typeof argsVal[idx] === 'object' ? (argsVal[idx].value !== undefined ? argsVal[idx].value : '') : String(argsVal[idx]);
              return parseExpressionString(valStr || '0', currentId);
            }
            return parseExpressionString('0', currentId);
          });
        } else {
          const argsVal = type === 'function_call' ? data?.params?.arguments : data?.params?.argValues;
          if (Array.isArray(argsVal)) {
            argsExprs = argsVal.map((arg: any) => {
              const valStr = typeof arg === 'object' ? (arg.value !== undefined ? arg.value : '') : String(arg);
              return parseExpressionString(valStr || '0', currentId);
            });
          }
        }

        const callExpr: ExpressionNode = {
          kind: 'CallExpression',
          nodeId: currentId,
          callee: fnName,
          arguments: argsExprs
        };

        if (returnType !== 'void' && assignTo) {
          body.push({
            kind: 'Assignment',
            nodeId: currentId,
            name: assignTo,
            value: callExpr
          } as AssignmentNode);
        } else {
          body.push({
            kind: 'ExpressionStatement',
            nodeId: currentId,
            expression: callExpr
          } as ExpressionStatementNode);
        }
      } else if (type === 'api') {
        body.push({
          kind: 'ExpressionStatement',
          nodeId: currentId,
          expression: {
            kind: 'CallExpression',
            nodeId: currentId,
            callee: 'apiMock',
            arguments: [
              parseExpressionString(data?.params?.method || 'GET', currentId),
              parseExpressionString(data?.params?.url || '""', currentId)
            ]
          }
        } as ExpressionStatementNode);
      } else if (type === 'condition') {
        const condExpr = parseExpressionString(data?.params?.condition || 'true', currentId);
        
        const trueEdge = edges.find(e => e.source === currentId && e.sourceHandle === 'true');
        const falseEdge = edges.find(e => e.source === currentId && e.sourceHandle === 'false');

        // Check if both branches converge at a downstream flow_converge node
        const branchTargets = [trueEdge?.target, falseEdge?.target].filter(Boolean) as string[];
        const convergeNodeId =
          branchTargets.length > 0
            ? findCommonConvergeNodeForTargets(branchTargets, nodes.map(toBoundaryNode), edges.map(toBoundaryEdge))
            : undefined;

        const consequentCompiler = new GraphToASTCompiler(
          nodes, 
          edges, 
          this.subFlows, 
          this.functionSignatures, 
          [...this.schemaNodes], 
          [...this.schemaEdges],
          this.compilationContext
        );
        consequentCompiler.visited = new Set(this.visited);
        consequentCompiler.declaredVars = new Set(this.declaredVars);
        const consequent = consequentCompiler.compileBlock(trueEdge?.target, nodes, edges, {
          stopAtNodeId: convergeNodeId,
        });

        let alternate: BlockStatementNode | undefined = undefined;
        if (falseEdge) {
          const alternateCompiler = new GraphToASTCompiler(
            nodes, 
            edges, 
            this.subFlows, 
            this.functionSignatures, 
            [...this.schemaNodes], 
            [...this.schemaEdges],
            this.compilationContext
          );
          alternateCompiler.visited = new Set(this.visited);
          alternateCompiler.declaredVars = new Set(this.declaredVars);
          alternate = alternateCompiler.compileBlock(falseEdge.target, nodes, edges, {
            stopAtNodeId: convergeNodeId,
          });
        }

        body.push({
          kind: 'IfStatement',
          nodeId: currentId,
          condition: condExpr,
          consequent,
          alternate
        } as IfStatementNode);

        consequentCompiler.visited.forEach(v => {
          if (v !== convergeNodeId) this.visited.add(v);
        });

        if (convergeNodeId) {
          currentId = convergeNodeId;
        } else {
          const doneEdge = edges.find(e => e.source === currentId && e.sourceHandle === 'flow');
          currentId = doneEdge?.target;
        }
        continue;
      } else if (type === 'flow_split') {
        const rawCount = data?.params?.branchCount;
        const parsed = Number(rawCount);
        const branchCount = Number.isInteger(parsed) && parsed >= 1 ? parsed : 0;
        const convergeNodeId = findCommonConvergeNode(currentId, nodes.map(toBoundaryNode), edges.map(toBoundaryEdge));

        for (let i = 0; i < branchCount; i++) {
          const branchEdge = edges.find(
            e =>
              e.source === currentId &&
              (e.sourceHandle === `branch_${i}` ||
                e.sourceHandle === `branch${i}` ||
                (i === 0 && (e.sourceHandle === 'flow' || !e.sourceHandle)))
          );

          if (branchEdge?.target) {
            const branchCompiler = new GraphToASTCompiler(
              nodes,
              edges,
              this.subFlows,
              this.functionSignatures,
              [...this.schemaNodes],
              [...this.schemaEdges],
              this.compilationContext
            );
            branchCompiler.visited = new Set(this.visited);
            branchCompiler.declaredVars = new Set(this.declaredVars);
            const branchBlock = branchCompiler.compileBlock(branchEdge.target, nodes, edges, {
              stopAtNodeId: convergeNodeId,
            });
            body.push(...branchBlock.body);

            branchCompiler.visited.forEach(v => {
              if (v !== convergeNodeId) {
                this.visited.add(v);
              }
            });
            branchCompiler.declaredVars.forEach(v => this.declaredVars.add(v));
          }
        }

        if (convergeNodeId) {
          currentId = convergeNodeId;
        } else {
          currentId = undefined;
        }
        continue;
      } else if (type === 'flow_converge') {
        const outEdge = edges.find(e => e.source === currentId && (e.sourceHandle === 'flow' || !e.sourceHandle));
        currentId = outEdge?.target;
        continue;
      } else if (type === 'loop') {
        const loopVar = data?.params?.var || 'i';
        const from = data?.params?.from || '0';
        const to = data?.params?.to || '10';
        const step = data?.params?.step || '1';

        const init: VariableDeclarationNode = {
          kind: 'VariableDeclaration',
          nodeId: currentId,
          name: loopVar,
          varType: 'int',
          value: parseExpressionString(from, currentId)
        };

        const condition: BinaryExpressionNode = {
          kind: 'BinaryExpression',
          nodeId: currentId,
          operator: '<',
          left: { kind: 'Identifier', nodeId: currentId, name: loopVar },
          right: parseExpressionString(to, currentId)
        };

        const update: AssignmentNode = {
          kind: 'Assignment',
          nodeId: currentId,
          name: loopVar,
          value: {
            kind: 'BinaryExpression',
            nodeId: currentId,
            operator: '+',
            left: { kind: 'Identifier', nodeId: currentId, name: loopVar },
            right: parseExpressionString(step, currentId)
          }
        };

        const bodyEdge = edges.find(e => e.source === currentId && e.sourceHandle === 'body');
        const bodyCompiler = new GraphToASTCompiler(
          nodes, 
          edges, 
          this.subFlows, 
          this.functionSignatures, 
          [...this.schemaNodes], 
          [...this.schemaEdges],
          this.compilationContext
        );
        bodyCompiler.visited = new Set(this.visited);
        bodyCompiler.declaredVars = new Set(this.declaredVars);
        bodyCompiler.declaredVars.add(loopVar);
        const loopBody = bodyCompiler.compileBlock(bodyEdge?.target, nodes, edges);

        body.push({
          kind: 'ForLoop',
          nodeId: currentId,
          init,
          condition,
          update,
          body: loopBody
        } as ForLoopNode);

        const doneEdge = edges.find(e => e.source === currentId && e.sourceHandle === 'done');
        currentId = doneEdge?.target;
        continue;
      } else if (type !== 'start') {
        throw new Error(
          `Unsupported or unexpanded node type encountered during AST compilation: "${type}" (nodeId: "${currentId}", instance: "${data?.instanceName || currentId}"). All components must expand to canonical primitives.`
        );
      }

      const edge = edges.find(e => e.source === currentId && e.sourceHandle === 'flow');
      currentId = edge?.target;
    }

    return {
      kind: 'BlockStatement',
      body
    };
  }

  private parsePrintArguments(str: string): string[] {
    if (!str) return [];
    const parts: string[] = [];
    let current = '';
    let inQuotes = false;
    let quoteChar = '';

    for (let i = 0; i < str.length; i++) {
      const char = str[i];
      if ((char === '"' || char === "'") && (i === 0 || str[i-1] !== '\\')) {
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
    return parts.filter(p => p !== '');
  }
}
