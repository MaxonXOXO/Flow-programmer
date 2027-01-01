import type { GraphEdgeData, GraphNodeData } from '../api/types';
import {
  BlockStatementNode,
  ExpressionNode,
  FunctionDeclarationNode,
  ProgramNode,
  StatementNode,
} from '../ast/ast';
import type { ResolvedDependencies } from '../dependencies/types';
import { normalizeIncludeDirective } from '../dependencies/resolver';
import type {
  IRComponentInstance,
  IRExpression,
  IRPinBinding,
  IRStatement,
  LoweredIRProgram,
} from '../ir/types';
import { getComponentPackage } from '../../registry/components';
import { dispatchPackageExecution, resolvePackageImplementation } from '../packages';
import { emitPeripheralOp } from './peripheralEmitters';
import type { BackendContext, GeneratedCode, SourceMapEntry } from './types';

interface RelativeSpan {
  nodeId: string;
  startOffset: number;
  endOffset: number;
}

export interface Connection {
  componentId: string;
  packageId: string;
  instanceName: string;
  componentType: string;
  pin: string;
  arduinoPin: string;
}

export interface TargetCodegenProfile {
  targetId: string;
  platformLabel: string;
  defaultIncludes: string[];
  serialInitLine: string;
  useEsp32PinNames?: boolean;
  secondaryFileExtension?: '.ino' | '.cpp';
}

const POWER_PIN_KEYS = new Set([
  'gnd',
  'vcc',
  'vdd',
  'vss',
  'vin',
  '5v',
  '3.3v',
  '3v3',
  'cathode',
  'neg',
]);

export abstract class BaseCppGenerator {
  public abstract generate(program: ProgramNode, context: BackendContext): GeneratedCode;

  public abstract generateFromIR(
    loweredIr: LoweredIRProgram,
    deps: ResolvedDependencies,
    context?: BackendContext
  ): GeneratedCode;

  protected sanitizeIdentifier(raw: string): string {
    const cleaned = String(raw || '')
      .replace(/[^a-zA-Z0-9_]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '')
      .toLowerCase();
    if (!cleaned) return 'component';
    return /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned;
  }

  protected safeVarName(identifier: string): string {
    return this.sanitizeIdentifier(identifier);
  }

  protected extractNodeData(node?: GraphNodeData): Record<string, any> {
    if (!node) return {};
    const nested = node.data && typeof node.data === 'object' ? node.data : {};
    return {
      ...nested,
      ...(node.nodeType !== undefined && nested.nodeType === undefined
        ? { nodeType: node.nodeType }
        : {}),
      ...(node.packageId !== undefined && nested.packageId === undefined
        ? { packageId: node.packageId }
        : {}),
      ...(node.componentInstanceId !== undefined && nested.componentInstanceId === undefined
        ? { componentInstanceId: node.componentInstanceId }
        : {}),
      ...(node.instanceName !== undefined && nested.instanceName === undefined
        ? { instanceName: node.instanceName }
        : {}),
      ...(node.params !== undefined && nested.params === undefined
        ? { params: node.params }
        : {}),
    };
  }

  protected resolveCanonicalPackageId(
    nodeData: Record<string, any> = {},
    fallbackType?: string
  ): string {
    const params = (nodeData?.params as Record<string, unknown>) || {};
    const candidate =
      (typeof params.packageId === 'string' && params.packageId.trim()) ||
      (typeof nodeData.packageId === 'string' && nodeData.packageId.trim()) ||
      (typeof nodeData.definition?.metadata?.id === 'string' &&
        nodeData.definition.metadata.id.trim()) ||
      (typeof nodeData.definition?.id === 'string' && nodeData.definition.id.trim()) ||
      (typeof nodeData.componentType === 'string' && nodeData.componentType.trim()) ||
      (typeof nodeData.nodeType === 'string' && nodeData.nodeType.trim()) ||
      (typeof fallbackType === 'string' && fallbackType.trim()) ||
      '';
    return candidate;
  }

  protected resolveCanonicalInstanceName(
    componentId: string,
    nodeData: Record<string, any> = {},
    packageId?: string
  ): string {
    const explicit =
      (typeof nodeData.instanceName === 'string' && nodeData.instanceName.trim()) ||
      (typeof nodeData.params?.instanceName === 'string' &&
        nodeData.params.instanceName.trim());
    if (explicit) {
      return this.sanitizeIdentifier(explicit);
    }

    const canonicalPkg = packageId || this.resolveCanonicalPackageId(nodeData);
    const instanceId =
      (typeof nodeData.componentInstanceId === 'string' && nodeData.componentInstanceId.trim()) ||
      (typeof nodeData.params?.componentInstanceId === 'string' &&
        nodeData.params.componentInstanceId.trim()) ||
      componentId;

    if (canonicalPkg && canonicalPkg !== 'device') {
      return this.sanitizeIdentifier(`${canonicalPkg}_${instanceId}`);
    }
    return this.sanitizeIdentifier(instanceId);
  }

  protected parseConnections(
    schemaNodes: GraphNodeData[] = [],
    schemaEdges: GraphEdgeData[] = []
  ): Connection[] {
    const connections: Connection[] = [];
    const nodeById = new Map<string, GraphNodeData>();
    for (const node of schemaNodes) {
      nodeById.set(node.id, node);
    }

    for (const edge of schemaEdges) {
      const sourceNode = nodeById.get(edge.source);
      const targetNode = nodeById.get(edge.target);
      if (!sourceNode || !targetNode) continue;

      const isSourceBoard =
        sourceNode.type === 'boardNode' ||
        sourceNode.type === 'unoNode' ||
        sourceNode.id === 'arduino-uno' ||
        sourceNode.id === 'board';

      const boardPin = isSourceBoard ? edge.sourceHandle : edge.targetHandle;
      const compNode = isSourceBoard ? targetNode : sourceNode;
      const compPin = isSourceBoard ? edge.targetHandle : edge.sourceHandle;

      if (!boardPin || !compNode || !compPin) continue;

      const nodeData = this.extractNodeData(compNode);
      const packageId = this.resolveCanonicalPackageId(nodeData, compNode.type);
      const instanceName = this.resolveCanonicalInstanceName(compNode.id, nodeData, packageId);

      connections.push({
        componentId: compNode.id,
        packageId: packageId || 'device',
        instanceName,
        componentType:
          (typeof nodeData.componentType === 'string' && nodeData.componentType) ||
          packageId ||
          'device',
        pin: String(compPin),
        arduinoPin: String(boardPin),
      });
    }

    return connections;
  }

  protected isPowerPin(conn: Pick<Connection, 'pin' | 'arduinoPin'>): boolean {
    return (
      POWER_PIN_KEYS.has(conn.pin.toLowerCase()) ||
      POWER_PIN_KEYS.has(conn.arduinoPin.toLowerCase())
    );
  }

  protected isPowerBinding(binding: IRPinBinding): boolean {
    const sig = (binding.signal || '').toLowerCase();
    const compPin = (binding.componentPin || '').toLowerCase();
    const boardPin = (binding.boardPin || '').toLowerCase();
    return (
      POWER_PIN_KEYS.has(sig) ||
      POWER_PIN_KEYS.has(compPin) ||
      POWER_PIN_KEYS.has(boardPin)
    );
  }

  protected pinToNumber(pin: string): string {
    if (pin.startsWith('D') && /^\d+$/.test(pin.slice(1))) {
      return pin.slice(1);
    }
    return pin;
  }

  protected formatPin(pin: string, useEsp32PinNames: boolean = false): string {
    if (useEsp32PinNames) {
      if (pin.startsWith('D') && /^\d+$/.test(pin.slice(1))) {
        return pin.slice(1);
      }
      return pin;
    }
    return this.pinToNumber(pin);
  }

  /**
   * Resolves the authoritative physical pin binding map for a specific component instance
   * from Schema Canvas connections, normalizing schematic pin names to canonical package
   * and codegen alias keys ($PIN1, signal, trigPin, echoPin, etc.).
   */
  protected resolveInstancePinsMap(
    compId: string,
    schemaNodes: GraphNodeData[] = [],
    useEsp32PinNames: boolean = false,
    connections: Connection[] = []
  ): Record<string, string> {
    const compConnections = connections.filter(
      (c) => c.componentId === compId && !this.isPowerPin(c)
    );
    const compNode = schemaNodes.find((n) => n.id === compId);
    const nodeData = this.extractNodeData(compNode);
    const packageId = this.resolveCanonicalPackageId(nodeData);
    const pkgDef = packageId ? getComponentPackage(packageId) : undefined;

    const rawPins: Record<string, string> = {};
    for (const c of compConnections) {
      rawPins[c.pin] = this.formatPin(c.arduinoPin, useEsp32PinNames);
    }

    return this.buildCanonicalPinsMap(rawPins, pkgDef);
  }

  protected buildCanonicalPinsMap(
    rawPins: Record<string, string>,
    pkgDef?: ReturnType<typeof getComponentPackage>
  ): Record<string, string> {
    const pinsMap: Record<string, string> = {};

    for (const [rawPin, pinVal] of Object.entries(rawPins)) {
      pinsMap[rawPin] = pinVal;
      pinsMap[rawPin.toLowerCase()] = pinVal;
      pinsMap[rawPin.toUpperCase()] = pinVal;
      pinsMap[`$${rawPin}`] = pinVal;
      pinsMap[`$${rawPin.toLowerCase()}`] = pinVal;
      pinsMap[`$${rawPin.toUpperCase()}`] = pinVal;
    }

    if (pkgDef?.pins && Array.isArray(pkgDef.pins)) {
      for (const p of pkgDef.pins) {
        const pId = p.id;
        const bound =
          pinsMap[pId] || pinsMap[pId.toLowerCase()] || pinsMap[pId.toUpperCase()];
        if (!bound) continue;

        pinsMap[`$${pId.toUpperCase()}`] = bound;
        pinsMap[`$${pId.toLowerCase()}`] = bound;
        pinsMap[`$${pId}`] = bound;

        if (p.signal === 'analog_output' || p.signal === 'analog_input') {
          pinsMap['signal'] = bound;
          pinsMap['pin'] = bound;
          pinsMap['pin1'] = bound;
          pinsMap['PIN1'] = bound;
          pinsMap['ao'] = bound;
          pinsMap['analog'] = bound;
          pinsMap['sensorPin'] = bound;
        } else if (p.signal === 'digital_output' || p.signal === 'digital_input') {
          const lower = pId.toLowerCase();
          if (lower.includes('trig')) {
            pinsMap['trig'] = bound;
            pinsMap['trigPin'] = bound;
            pinsMap['trig_pin'] = bound;
            pinsMap['TRIG'] = bound;
            pinsMap['$trigPin'] = bound;
            pinsMap['$TRIG'] = bound;
          } else if (lower.includes('echo')) {
            pinsMap['echo'] = bound;
            pinsMap['echoPin'] = bound;
            pinsMap['echo_pin'] = bound;
            pinsMap['ECHO'] = bound;
            pinsMap['$echoPin'] = bound;
            pinsMap['$ECHO'] = bound;
          } else {
            if (!pinsMap['signal']) pinsMap['signal'] = bound;
            if (!pinsMap['pin']) pinsMap['pin'] = bound;
          }
        } else if (pId.toLowerCase() === 'signal') {
          pinsMap['signal'] = bound;
          pinsMap['signalPin'] = bound;
          pinsMap['$signalPin'] = bound;
        }
      }
    }

    if (pinsMap['pin1']) {
      const p = pinsMap['pin1'];
      if (!pinsMap['signal']) pinsMap['signal'] = p;
      if (!pinsMap['pin']) pinsMap['pin'] = p;
      if (!pinsMap['PIN1']) pinsMap['PIN1'] = p;
      if (!pinsMap['$PIN1']) pinsMap['$PIN1'] = p;
      if (!pinsMap['ao']) pinsMap['ao'] = p;
      if (!pinsMap['analog']) pinsMap['analog'] = p;
      if (!pinsMap['sensorPin']) pinsMap['sensorPin'] = p;
    }
    if (pinsMap['signal']) {
      const p = pinsMap['signal'];
      if (!pinsMap['pin1']) pinsMap['pin1'] = p;
      if (!pinsMap['pin']) pinsMap['pin'] = p;
      if (!pinsMap['PIN1']) pinsMap['PIN1'] = p;
      if (!pinsMap['$PIN1']) pinsMap['$PIN1'] = p;
      if (!pinsMap['signalPin']) pinsMap['signalPin'] = p;
      if (!pinsMap['$signalPin']) pinsMap['$signalPin'] = p;
    }
    if (pinsMap['ao']) {
      const p = pinsMap['ao'];
      if (!pinsMap['pin1']) pinsMap['pin1'] = p;
      if (!pinsMap['signal']) pinsMap['signal'] = p;
      if (!pinsMap['pin']) pinsMap['pin'] = p;
      if (!pinsMap['PIN1']) pinsMap['PIN1'] = p;
      if (!pinsMap['$PIN1']) pinsMap['$PIN1'] = p;
    }
    if (pinsMap['data']) {
      const p = pinsMap['data'];
      if (!pinsMap['signal']) pinsMap['signal'] = p;
      if (!pinsMap['pin']) pinsMap['pin'] = p;
      if (!pinsMap['pin1']) pinsMap['pin1'] = p;
      if (!pinsMap['PIN1']) pinsMap['PIN1'] = p;
    }
    if (pinsMap['trig']) {
      const p = pinsMap['trig'];
      if (!pinsMap['trigPin']) pinsMap['trigPin'] = p;
      if (!pinsMap['trig_pin']) pinsMap['trig_pin'] = p;
      if (!pinsMap['$trigPin']) pinsMap['$trigPin'] = p;
      if (!pinsMap['$TRIG']) pinsMap['$TRIG'] = p;
      if (!pinsMap['$trig']) pinsMap['$trig'] = p;
    }
    if (pinsMap['echo']) {
      const p = pinsMap['echo'];
      if (!pinsMap['echoPin']) pinsMap['echoPin'] = p;
      if (!pinsMap['echo_pin']) pinsMap['echo_pin'] = p;
      if (!pinsMap['$echoPin']) pinsMap['$echoPin'] = p;
      if (!pinsMap['$ECHO']) pinsMap['$ECHO'] = p;
      if (!pinsMap['$echo']) pinsMap['$echo'] = p;
    }
    if (pinsMap['trigPin'] && !pinsMap['trig']) {
      pinsMap['trig'] = pinsMap['trigPin'];
      pinsMap['$trigPin'] = pinsMap['trigPin'];
    }
    if (pinsMap['echoPin'] && !pinsMap['echo']) {
      pinsMap['echo'] = pinsMap['echoPin'];
      pinsMap['$echoPin'] = pinsMap['echoPin'];
    }

    return pinsMap;
  }

  protected interpolateTemplate(
    template: string,
    instanceName: string,
    pinsMap: Record<string, string>,
    params: Record<string, unknown> = {}
  ): string {
    return template.replace(/\$([a-zA-Z0-9_]+)/g, (_, name: string) => {
      if (name === 'instanceName') {
        return instanceName;
      }
      if (pinsMap[`$${name}`] !== undefined && pinsMap[`$${name}`] !== '') {
        return pinsMap[`$${name}`];
      }
      if (pinsMap[name] !== undefined && pinsMap[name] !== '') {
        return pinsMap[name];
      }
      const paramVal = params[name];
      if (paramVal !== undefined && paramVal !== null && String(paramVal) !== '') {
        return String(paramVal);
      }
      return `$${name}`;
    });
  }

  protected mapCppType(dataType: string): string {
    switch ((dataType || '').toLowerCase()) {
      case 'boolean':
        return 'bool';
      case 'string':
        return 'String';
      default:
        return dataType || 'int';
    }
  }

  // ─── Stateless AST Code Generation ─────────────────────────────────────────

  protected generateCppFromAST(
    program: ProgramNode,
    context: BackendContext,
    profile: TargetCodegenProfile
  ): GeneratedCode {
    const schemaNodes = context.schemaNodes || [];
    const schemaEdges = context.schemaEdges || [];
    const connections = this.parseConnections(schemaNodes, schemaEdges);

    const includesSet = new Set<string>(profile.defaultIncludes);
    const defines: string[] = [];
    const globals: string[] = [];
    const setups: string[] = [profile.serialInitLine];
    const functionPrototypes: string[] = [];
    const functionDefinitions: string[] = [];
    const functionFiles: Record<string, string> = {};

    const nodeById = new Map<string, GraphNodeData>();
    for (const node of schemaNodes) {
      nodeById.set(node.id, node);
    }

    // Group non-power connections by canonical component instance, sorted deterministically
    const componentEntries = new Map<string, Connection[]>();
    for (const conn of connections) {
      if (this.isPowerPin(conn)) continue;
      const list = componentEntries.get(conn.componentId) || [];
      list.push(conn);
      componentEntries.set(conn.componentId, list);
    }

    const sortedComponentIds = Array.from(componentEntries.keys()).sort((a, b) => {
      const instA = componentEntries.get(a)![0].instanceName;
      const instB = componentEntries.get(b)![0].instanceName;
      return instA.localeCompare(instB);
    });

    const componentSummaryEntries: string[] = [];

    for (const compId of sortedComponentIds) {
      const compConnections = [...componentEntries.get(compId)!].sort((a, b) =>
        a.pin.localeCompare(b.pin)
      );
      const firstConn = compConnections[0];
      const compNode = nodeById.get(compId);
      const nodeData = this.extractNodeData(compNode);
      const params = (nodeData?.params as Record<string, unknown>) || {};

      const packageId = firstConn.packageId;
      const instanceName = firstConn.instanceName;
      componentSummaryEntries.push(
        packageId && packageId !== 'device'
          ? `${instanceName} (${packageId})`
          : instanceName
      );

      const pinsMap = this.resolveInstancePinsMap(
        compId,
        schemaNodes,
        Boolean(profile.useEsp32PinNames),
        connections
      );

      if (packageId && packageId !== 'device' && getComponentPackage(packageId)) {
        const resolvedImpl = resolvePackageImplementation(packageId, profile.targetId as any);
        dispatchPackageExecution(resolvedImpl.packageId || packageId, {
          instanceName,
        });

        if (resolvedImpl.dependencies?.includes) {
          for (const inc of resolvedImpl.dependencies.includes) {
            const normalized = normalizeIncludeDirective(inc);
            if (normalized) includesSet.add(normalized);
          }
        }

        if (resolvedImpl.dependencies?.globals) {
          for (const g of resolvedImpl.dependencies.globals) {
            globals.push(this.interpolateTemplate(g, instanceName, pinsMap, params));
          }
        }

        if (resolvedImpl.dependencies?.setup && resolvedImpl.dependencies.setup.length > 0) {
          for (const s of resolvedImpl.dependencies.setup) {
            const line = this.interpolateTemplate(s, instanceName, pinsMap, params);
            setups.push(`  ${line.endsWith(';') ? line : `${line};`}`);
          }
        }
      }

      for (const c of compConnections) {
        const definePin = c.pin.replace(/[^a-zA-Z0-9_]/g, '_').toUpperCase();
        const defineName = `${instanceName.toUpperCase()}_${definePin}`;
        defines.push(
          `#define ${defineName} ${this.formatPin(c.arduinoPin, Boolean(profile.useEsp32PinNames))}`
        );
      }
    }

    const mainBody: StatementNode[] = [];
    for (const stmt of program.body) {
      if (stmt.kind === 'FunctionDeclaration') {
        const funcDecl = stmt as FunctionDeclarationNode;
        const paramsStr = funcDecl.params.map((p) => `${p.dataType} ${p.name}`).join(', ');
        functionPrototypes.push(`${funcDecl.returnType} ${funcDecl.name}(${paramsStr});`);

        const bodyCode = this.generateBlock(
          funcDecl.body,
          1,
          new Set(funcDecl.params.map((p) => p.name)),
          profile
        );
        const funcCode = [
          `${funcDecl.returnType} ${funcDecl.name}(${paramsStr}) {`,
          bodyCode,
          `}`,
        ].join('\n');

        functionDefinitions.push(funcCode);
        const ext = profile.secondaryFileExtension || '.ino';
        functionFiles[`${funcDecl.name}${ext}`] = funcCode;
      } else {
        mainBody.push(stmt);
      }
    }

    const mainBlock: BlockStatementNode = {
      kind: 'BlockStatement',
      body: mainBody,
    };
    const loopCode = this.generateBlock(mainBlock, 1, new Set(), profile);

    const orderedIncludes = this.orderIncludes(includesSet);
    return this.assembleSourceFile({
      profile,
      componentSummaryEntries,
      includes: orderedIncludes,
      defines,
      globals,
      functionPrototypes,
      setups,
      loopCode,
      functionDefinitions,
      functionFiles,
    });
  }

  // ─── Stateless LoweredIR Code Generation ───────────────────────────────────

  protected generateCppFromIR(
    loweredIr: LoweredIRProgram,
    deps: ResolvedDependencies,
    profile: TargetCodegenProfile
  ): GeneratedCode {
    const includesSet = new Set<string>(deps.includes || []);
    for (const coreInc of profile.defaultIncludes) {
      includesSet.add(normalizeIncludeDirective(coreInc));
    }

    const defines: string[] = [];
    const defineSeen = new Set<string>();
    const globals: string[] = [];
    const globalSeen = new Set<string>();
    const setups: string[] = [profile.serialInitLine];
    const setupSeen = new Set<string>([profile.serialInitLine]);
    const functionPrototypes: string[] = [];
    const functionDefinitions: string[] = [];
    const functionFiles: Record<string, string> = {};

    const activeComponents = loweredIr.loweredComponents ?? loweredIr.ir.components ?? [];
    const sortedComponents = [...activeComponents].sort((a, b) =>
      a.instanceName.localeCompare(b.instanceName)
    );
    const componentByInstance = new Map<string, { instanceId: string; packageId: string; instanceName: string }>();
    const componentSummaryEntries: string[] = [];

    for (const comp of sortedComponents) {
      const canonicalName = this.sanitizeIdentifier(comp.instanceName);
      componentByInstance.set(comp.instanceId, comp);
      componentSummaryEntries.push(
        comp.packageId ? `${canonicalName} (${comp.packageId})` : canonicalName
      );

      const rawPinsSource = (comp as any).targetPins ?? (comp as any).pins ?? {};
      const formattedRawPins: Record<string, string> = {};
      for (const [k, v] of Object.entries(rawPinsSource)) {
        formattedRawPins[k] = this.formatPin(String(v), Boolean(profile.useEsp32PinNames));
      }

      for (const g of comp.globals || []) {
        if (!g || /\$[a-zA-Z_][a-zA-Z0-9_]*/.test(g)) continue;
        if (!globalSeen.has(g)) {
          globalSeen.add(g);
          globals.push(g);
        }
      }

      for (const s of comp.setupStatements || []) {
        if (!s || /\$[a-zA-Z_][a-zA-Z0-9_]*/.test(s)) continue;
        const formatted = `  ${s.endsWith(';') ? s : `${s};`}`;
        if (!setupSeen.has(formatted)) {
          setupSeen.add(formatted);
          setups.push(formatted);
        }
      }

      const sortedPinEntries = Object.entries(formattedRawPins).sort(([a], [b]) =>
        a.localeCompare(b)
      );
      for (const [pinKey, boardPin] of sortedPinEntries) {
        if (POWER_PIN_KEYS.has(pinKey.toLowerCase())) continue;
        const defineName = `${canonicalName.toUpperCase()}_${pinKey.replace(/[^a-zA-Z0-9_]/g, '_').toUpperCase()}`;
        const defineLine = `#define ${defineName} ${boardPin}`;
        if (!defineSeen.has(defineName)) {
          defineSeen.add(defineName);
          defines.push(defineLine);
        }
      }
    }

    const sortedBindings = [...(loweredIr.ir.pinBindings || [])].sort((a, b) =>
      `${a.instanceName}:${a.componentPin}`.localeCompare(
        `${b.instanceName}:${b.componentPin}`
      )
    );
    for (const binding of sortedBindings) {
      if (this.isPowerBinding(binding)) continue;
      const canonicalName = this.sanitizeIdentifier(binding.instanceName);
      const defineName = `${canonicalName.toUpperCase()}_${binding.componentPin.replace(/[^a-zA-Z0-9_]/g, '_').toUpperCase()}`;
      if (!defineSeen.has(defineName)) {
        defineSeen.add(defineName);
        defines.push(
          `#define ${defineName} ${this.formatPin(binding.boardPin, Boolean(profile.useEsp32PinNames))}`
        );
      }
    }

    const setupStmts =
      loweredIr.loweredSetup.length > 0 ? loweredIr.loweredSetup : loweredIr.ir.setup;
    const loopStmts =
      loweredIr.loweredLoop.length > 0 ? loweredIr.loweredLoop : loweredIr.ir.loop;
    const fnDefs =
      loweredIr.loweredFunctions.length > 0
        ? loweredIr.loweredFunctions
        : loweredIr.ir.functions;

    const setupDeclared = new Set<string>();
    const setupSpans: RelativeSpan[] = [];
    let setupLineCursor = 0;
    for (const stmt of setupStmts) {
      const rendered = this.generateIRStatement(stmt, 1, setupDeclared, profile);
      if (rendered && !setupSeen.has(rendered)) {
        setupSeen.add(rendered);
        setups.push(rendered);
        const lineCount = rendered.split('\n').length;
        if (stmt.nodeId) {
          setupSpans.push({
            nodeId: stmt.nodeId,
            startOffset: setupLineCursor,
            endOffset: setupLineCursor + lineCount - 1,
          });
        }
        setupLineCursor += lineCount;
      }
    }

    const sortedFunctions = [...fnDefs].sort((a, b) => a.name.localeCompare(b.name));
    const functionSpanGroups: RelativeSpan[][] = [];
    for (const fn of sortedFunctions) {
      const paramsStr = fn.params
        .map((p) => `${this.mapCppType(p.dataType)} ${p.name}`)
        .join(', ');
      const retType = this.mapCppType(fn.returnType);
      functionPrototypes.push(`${retType} ${fn.name}(${paramsStr});`);

      const bodyMapped = this.generateIRBlockMapped(
        fn.body,
        1,
        new Set(fn.params.map((p) => p.name)),
        profile
      );
      const funcCode = [`${retType} ${fn.name}(${paramsStr}) {`, bodyMapped.code, `}`].join('\n');
      const totalLines = funcCode.split('\n').length;
      const fnSpans: RelativeSpan[] = [];
      if (fn.nodeId) {
        fnSpans.push({
          nodeId: fn.nodeId,
          startOffset: 0,
          endOffset: totalLines - 1,
        });
      }
      // Body starts at line offset 1 (immediately after the function header line)
      for (const s of bodyMapped.spans) {
        fnSpans.push({
          nodeId: s.nodeId,
          startOffset: s.startOffset + 1,
          endOffset: s.endOffset + 1,
        });
      }
      functionSpanGroups.push(fnSpans);
      functionDefinitions.push(funcCode);
      const ext = profile.secondaryFileExtension || '.ino';
      functionFiles[`${fn.name}${ext}`] = funcCode;
    }

    const loopMapped = this.generateIRBlockMapped(loopStmts, 1, new Set(), profile);
    const loopCode = loopMapped.code;
    const orderedIncludes = this.orderIncludes(includesSet);

    return this.assembleSourceFile({
      profile,
      componentSummaryEntries,
      includes: orderedIncludes,
      defines,
      globals,
      functionPrototypes,
      setups,
      loopCode,
      functionDefinitions,
      functionFiles,
      setupSpans,
      loopSpans: loopMapped.spans,
      functionSpanGroups,
    });
  }

  private orderIncludes(includesSet: Set<string>): string[] {
    return Array.from(includesSet)
      .map((i) => normalizeIncludeDirective(i))
      .filter(Boolean)
      .sort((a, b) => {
        const aCore = a.includes('<Arduino.h>') || a.includes('"pico/stdlib.h"');
        const bCore = b.includes('<Arduino.h>') || b.includes('"pico/stdlib.h"');
        if (aCore !== bCore) return aCore ? -1 : 1;
        return a.localeCompare(b);
      });
  }

  private assembleSourceFile(parts: {
    profile: TargetCodegenProfile;
    componentSummaryEntries: string[];
    includes: string[];
    defines: string[];
    globals: string[];
    functionPrototypes: string[];
    setups: string[];
    loopCode: string;
    functionDefinitions: string[];
    functionFiles: Record<string, string>;
    setupSpans?: RelativeSpan[];
    loopSpans?: RelativeSpan[];
    functionSpanGroups?: RelativeSpan[][];
  }): GeneratedCode {
    const {
      profile,
      componentSummaryEntries,
      includes,
      defines,
      globals,
      functionPrototypes,
      setups,
      loopCode,
      functionDefinitions,
      functionFiles,
      setupSpans = [],
      loopSpans = [],
      functionSpanGroups = [],
    } = parts;

    const componentSummary = componentSummaryEntries
      .map((entry) => ` *   - ${entry}`)
      .join('\n');

    const sections: string[] = [
      `/*`,
      ` * Generated by Flow Programmer (Universal AST/IR compiler)`,
      ` * Platform: ${profile.platformLabel}`,
      ` * Components:`,
      componentSummary || ` *   (none connected)`,
      ` */`,
    ];

    if (includes.length > 0) {
      sections.push('', includes.join('\n'));
    }

    if (defines.length > 0) {
      sections.push('', `// Pin Definitions`, defines.join('\n'));
    }

    if (globals.length > 0) {
      sections.push('', `// Global Instances`, globals.join('\n'));
    }

    if (functionPrototypes.length > 0) {
      sections.push('', `// Function Prototypes`, functionPrototypes.join('\n'));
    }

    const sourceMap: SourceMapEntry[] = [];
    const entryStartLine = sections.join('\n').split('\n').length + 1;
    const entryLines = this.emitEntrypoint(setups, loopCode);
    const setupJoined = setups.join('\n');
    const indentedLoop = loopCode
      ? loopCode
          .split('\n')
          .map((l) => `  ${l}`)
          .join('\n')
      : '';

    let entryLineCursor = entryStartLine;
    for (const chunk of entryLines) {
      if (setupSpans.length > 0 && setupJoined && chunk === setupJoined) {
        for (const s of setupSpans) {
          sourceMap.push({
            nodeId: s.nodeId,
            startLine: entryLineCursor + s.startOffset,
            endLine: entryLineCursor + s.endOffset,
            section: 'setup',
          });
        }
      }
      if (
        loopSpans.length > 0 &&
        loopCode &&
        (chunk === loopCode || chunk === indentedLoop)
      ) {
        for (const s of loopSpans) {
          sourceMap.push({
            nodeId: s.nodeId,
            startLine: entryLineCursor + s.startOffset,
            endLine: entryLineCursor + s.endOffset,
            section: 'loop',
          });
        }
      }
      entryLineCursor += chunk.split('\n').length;
    }

    sections.push(...entryLines);

    if (functionDefinitions.length > 0) {
      sections.push('', `// Function Definitions`);
      let fnLineCursor = sections.join('\n').split('\n').length + 1;
      for (let idx = 0; idx < functionDefinitions.length; idx++) {
        const funcCode = functionDefinitions[idx];
        const spans = functionSpanGroups[idx] || [];
        for (const s of spans) {
          sourceMap.push({
            nodeId: s.nodeId,
            startLine: fnLineCursor + s.startOffset,
            endLine: fnLineCursor + s.endOffset,
            section: 'function',
          });
        }
        fnLineCursor += funcCode.split('\n').length + 1; // +1 for blank separator line
      }
      sections.push(functionDefinitions.join('\n\n'));
    }

    return {
      main: sections.join('\n'),
      files: functionFiles,
      sourceMap,
    };
  }

  // ─── Overridable Target Emitter Hooks (Arduino C++ defaults) ───────────────

  protected emitEntrypoint(setups: string[], loopCode: string): string[] {
    return [
      '',
      `void setup() {`,
      setups.join('\n'),
      `}`,
      '',
      `void loop() {`,
      loopCode || '  // Empty loop',
      `}`,
    ];
  }

  protected emitPinModeStatement(
    pin: string,
    mode: 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP',
    pad: string
  ): string {
    return `${pad}pinMode(${pin}, ${mode});`;
  }

  protected emitDigitalWriteStatement(pin: string, val: string, pad: string): string {
    return `${pad}digitalWrite(${pin}, ${val});`;
  }

  protected emitAnalogWriteStatement(pin: string, val: string, pad: string): string {
    return `${pad}analogWrite(${pin}, ${val});`;
  }

  protected emitDelayStatement(dur: string, unit: 'ms' | 'us', pad: string): string {
    return unit === 'us'
      ? `${pad}delayMicroseconds(${dur});`
      : `${pad}delay(${dur});`;
  }

  protected emitSerialPrintStatement(
    renderedArgs: string[],
    newline: boolean,
    pad: string
  ): string {
    if (renderedArgs.length === 0) {
      return newline ? `${pad}Serial.println();` : '';
    }
    return renderedArgs
      .map((arg, idx) => {
        const isLast = idx === renderedArgs.length - 1;
        const fn = isLast && newline ? 'Serial.println' : 'Serial.print';
        return `${pad}${fn}(${arg});`;
      })
      .join('\n');
  }

  protected emitDigitalReadExpression(pin: string): string {
    return `digitalRead(${pin})`;
  }

  protected emitAnalogReadExpression(pin: string): string {
    return `analogRead(${pin})`;
  }

  protected emitSerialReadIntExpression(): string {
    return `Serial.parseInt()`;
  }

  // ─── IR Statement & Expression Emitters ────────────────────────────────────

  protected generateIRBlock(
    statements: IRStatement[],
    indent: number,
    declaredVars: Set<string>,
    profile: TargetCodegenProfile
  ): string {
    return this.generateIRBlockMapped(statements, indent, declaredVars, profile).code;
  }

  protected generateIRBlockMapped(
    statements: IRStatement[],
    indent: number,
    declaredVars: Set<string>,
    profile: TargetCodegenProfile
  ): { code: string; spans: RelativeSpan[] } {
    const chunks: string[] = [];
    const spans: RelativeSpan[] = [];
    let lineCursor = 0;

    for (const stmt of statements) {
      const stmtMapped = this.generateIRStatementMapped(stmt, indent, declaredVars, profile);
      if (stmtMapped.code !== '') {
        for (const s of stmtMapped.spans) {
          spans.push({
            nodeId: s.nodeId,
            startOffset: lineCursor + s.startOffset,
            endOffset: lineCursor + s.endOffset,
          });
        }
        chunks.push(stmtMapped.code);
        lineCursor += stmtMapped.code.split('\n').length;
      }
    }

    return { code: chunks.join('\n'), spans };
  }

  private generateIRStatementMapped(
    stmt: IRStatement,
    indent: number,
    declaredVars: Set<string>,
    profile: TargetCodegenProfile
  ): { code: string; spans: RelativeSpan[] } {
    const pad = '  '.repeat(indent);

    if (stmt.kind === 'If') {
      const cond = this.generateIRExpression(stmt.condition, profile);
      const thenMapped = this.generateIRBlockMapped(
        stmt.thenBody,
        indent + 1,
        new Set(declaredVars),
        profile
      );
      const lines = [
        `${pad}if (${cond}) {`,
        thenMapped.code || `${pad}  // no-op`,
        `${pad}}`,
      ];
      const spans: RelativeSpan[] = [];
      for (const s of thenMapped.spans) {
        spans.push({
          nodeId: s.nodeId,
          startOffset: s.startOffset + 1,
          endOffset: s.endOffset + 1,
        });
      }
      if (stmt.elseBody && stmt.elseBody.length > 0) {
        const elseMapped = this.generateIRBlockMapped(
          stmt.elseBody,
          indent + 1,
          new Set(declaredVars),
          profile
        );
        const thenLineCount = (thenMapped.code || `${pad}  // no-op`).split('\n').length;
        const elseBodyStartOffset = 1 + thenLineCount + 1; // if header + then body + `} else {`
        lines.splice(
          lines.length - 1,
          1,
          `${pad}} else {`,
          elseMapped.code || `${pad}  // no-op`,
          `${pad}}`
        );
        for (const s of elseMapped.spans) {
          spans.push({
            nodeId: s.nodeId,
            startOffset: elseBodyStartOffset + s.startOffset,
            endOffset: elseBodyStartOffset + s.endOffset,
          });
        }
      }
      const code = lines.join('\n');
      if (stmt.nodeId) {
        spans.unshift({
          nodeId: stmt.nodeId,
          startOffset: 0,
          endOffset: code.split('\n').length - 1,
        });
      }
      return { code, spans };
    }

    if (stmt.kind === 'For') {
      let initCode = '';
      if (stmt.init.kind === 'VarDecl') {
        initCode = `${this.mapCppType(stmt.init.dataType)} ${stmt.init.name} = ${this.generateIRExpression(stmt.init.init, profile)}`;
      } else if (stmt.init.kind === 'Assign') {
        initCode = `${stmt.init.target} = ${this.generateIRExpression(stmt.init.value, profile)}`;
      }
      const condCode = this.generateIRExpression(stmt.condition, profile);
      let updateCode = '';
      if (stmt.update && 'kind' in stmt.update) {
        if (stmt.update.kind === 'Assign') {
          updateCode = `${stmt.update.target} = ${this.generateIRExpression(stmt.update.value, profile)}`;
        } else if (stmt.update.kind === 'Expr') {
          updateCode = this.generateIRExpression(stmt.update.expression, profile);
        } else {
          updateCode = this.generateIRExpression(stmt.update as IRExpression, profile);
        }
      }
      const bodyMapped = this.generateIRBlockMapped(
        stmt.body,
        indent + 1,
        new Set(declaredVars),
        profile
      );
      const code = [
        `${pad}for (${initCode}; ${condCode}; ${updateCode}) {`,
        bodyMapped.code || `${pad}  // no-op`,
        `${pad}}`,
      ].join('\n');
      const spans: RelativeSpan[] = [];
      if (stmt.nodeId) {
        spans.push({
          nodeId: stmt.nodeId,
          startOffset: 0,
          endOffset: code.split('\n').length - 1,
        });
      }
      for (const s of bodyMapped.spans) {
        spans.push({
          nodeId: s.nodeId,
          startOffset: s.startOffset + 1,
          endOffset: s.endOffset + 1,
        });
      }
      return { code, spans };
    }

    const code = this.generateIRStatement(stmt, indent, declaredVars, profile);
    const spans: RelativeSpan[] = [];
    if (code !== '' && stmt.nodeId) {
      spans.push({
        nodeId: stmt.nodeId,
        startOffset: 0,
        endOffset: code.split('\n').length - 1,
      });
    }
    return { code, spans };
  }

  protected generateIRStatement(
    stmt: IRStatement,
    indent: number,
    declaredVars: Set<string>,
    profile: TargetCodegenProfile
  ): string {
    const pad = '  '.repeat(indent);

    switch (stmt.kind) {
      case 'VarDecl': {
        const valCode = this.generateIRExpression(stmt.init, profile);
        if (declaredVars.has(stmt.name)) {
          return `${pad}${stmt.name} = ${valCode};`;
        }
        declaredVars.add(stmt.name);
        return `${pad}${this.mapCppType(stmt.dataType)} ${stmt.name} = ${valCode};`;
      }

      case 'Assign': {
        const valCode = this.generateIRExpression(stmt.value, profile);
        return `${pad}${stmt.target} = ${valCode};`;
      }

      case 'PinMode': {
        const pin = this.formatPin(stmt.pin, Boolean(profile.useEsp32PinNames));
        return this.emitPinModeStatement(pin, stmt.mode, pad);
      }

      case 'DigitalWrite': {
        const pin = this.formatPin(stmt.pin, Boolean(profile.useEsp32PinNames));
        const val = this.generateIRExpression(stmt.value, profile);
        return this.emitDigitalWriteStatement(pin, val, pad);
      }

      case 'AnalogWrite': {
        const pin = this.formatPin(stmt.pin, Boolean(profile.useEsp32PinNames));
        const val = this.generateIRExpression(stmt.value, profile);
        return this.emitAnalogWriteStatement(pin, val, pad);
      }

      case 'Delay': {
        const dur = this.generateIRExpression(stmt.duration, profile);
        return this.emitDelayStatement(dur, stmt.unit, pad);
      }

      case 'SerialPrint': {
        const renderedArgs = stmt.args.map((a) => this.generateIRExpression(a, profile));
        return this.emitSerialPrintStatement(renderedArgs, stmt.newline, pad);
      }

      case 'PeripheralOp': {
        const args = stmt.args.map((a) => this.generateIRExpression(a, profile));
        const inst = stmt.instanceName ? this.sanitizeIdentifier(stmt.instanceName) : '';
        return emitPeripheralOp({
          packageId: stmt.packageId,
          op: stmt.op,
          instanceName: inst,
          args,
          assignTo: stmt.assignTo,
          indent: pad,
          declaredVars,
        });
      }

      case 'If': {
        const cond = this.generateIRExpression(stmt.condition, profile);
        const thenCode = this.generateIRBlock(
          stmt.thenBody,
          indent + 1,
          new Set(declaredVars),
          profile
        );
        const lines = [
          `${pad}if (${cond}) {`,
          thenCode || `${pad}  // no-op`,
          `${pad}}`,
        ];
        if (stmt.elseBody && stmt.elseBody.length > 0) {
          const elseCode = this.generateIRBlock(
            stmt.elseBody,
            indent + 1,
            new Set(declaredVars),
            profile
          );
          lines.splice(
            lines.length - 1,
            1,
            `${pad}} else {`,
            elseCode || `${pad}  // no-op`,
            `${pad}}`
          );
        }
        return lines.join('\n');
      }

      case 'For': {
        let initCode = '';
        if (stmt.init.kind === 'VarDecl') {
          initCode = `${this.mapCppType(stmt.init.dataType)} ${stmt.init.name} = ${this.generateIRExpression(stmt.init.init, profile)}`;
        } else if (stmt.init.kind === 'Assign') {
          initCode = `${stmt.init.target} = ${this.generateIRExpression(stmt.init.value, profile)}`;
        }
        const condCode = this.generateIRExpression(stmt.condition, profile);
        let updateCode = '';
        if (stmt.update && 'kind' in stmt.update) {
          if (stmt.update.kind === 'Assign') {
            updateCode = `${stmt.update.target} = ${this.generateIRExpression(stmt.update.value, profile)}`;
          } else if (stmt.update.kind === 'Expr') {
            updateCode = this.generateIRExpression(stmt.update.expression, profile);
          } else {
            updateCode = this.generateIRExpression(stmt.update as IRExpression, profile);
          }
        }
        const bodyCode = this.generateIRBlock(
          stmt.body,
          indent + 1,
          new Set(declaredVars),
          profile
        );
        return [
          `${pad}for (${initCode}; ${condCode}; ${updateCode}) {`,
          bodyCode || `${pad}  // no-op`,
          `${pad}}`,
        ].join('\n');
      }

      case 'Return':
        return stmt.value
          ? `${pad}return ${this.generateIRExpression(stmt.value, profile)};`
          : `${pad}return;`;

      case 'Expr':
        return `${pad}${this.generateIRExpression(stmt.expression, profile)};`;

      default:
        return '';
    }
  }

  protected generateIRExpression(
    expr: IRExpression,
    profile: TargetCodegenProfile
  ): string {
    switch (expr.kind) {
      case 'Literal':
        if (typeof expr.value === 'string') {
          return `"${expr.value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
        }
        return String(expr.value);

      case 'Var':
        return expr.name;

      case 'DigitalRead': {
        const pin = this.formatPin(expr.pin, Boolean(profile.useEsp32PinNames));
        return this.emitDigitalReadExpression(pin);
      }

      case 'AnalogRead': {
        const pin = this.formatPin(expr.pin, Boolean(profile.useEsp32PinNames));
        return this.emitAnalogReadExpression(pin);
      }

      case 'PulseIn': {
        const pin = this.formatPin(expr.pin, Boolean(profile.useEsp32PinNames));
        const state = this.generateIRExpression(expr.state, profile);
        return `pulseIn(${pin}, ${state})`;
      }

      case 'SerialReadInt':
        return this.emitSerialReadIntExpression();

      case 'Binary':
        return `(${this.generateIRExpression(expr.left, profile)} ${expr.op} ${this.generateIRExpression(expr.right, profile)})`;

      case 'Unary':
        return `${expr.op}(${this.generateIRExpression(expr.operand, profile)})`;

      case 'Call': {
        const args = expr.args
          .map((a) => this.generateIRExpression(a, profile))
          .join(', ');
        return `${expr.callee}(${args})`;
      }

      default:
        return '';
    }
  }

  // ─── AST Statement & Expression Emitters ───────────────────────────────────

  protected generateBlock(
    block: BlockStatementNode,
    indent: number,
    declaredVars: Set<string>,
    profile?: TargetCodegenProfile
  ): string {
    const lines: string[] = [];
    for (const stmt of block.body) {
      const code = this.generateStatement(stmt, indent, declaredVars, profile);
      if (code !== '') lines.push(code);
    }
    return lines.join('\n');
  }

  protected generateStatement(
    stmt: StatementNode,
    indent: number,
    declaredVars: Set<string>,
    profile?: TargetCodegenProfile
  ): string {
    const pad = '  '.repeat(indent);

    switch (stmt.kind) {
      case 'BlockStatement':
        return this.generateBlock(stmt, indent, declaredVars, profile);

      case 'VariableDeclaration': {
        const valCode = this.generateExpression(stmt.value, profile);
        if (declaredVars.has(stmt.name)) {
          return `${pad}${stmt.name} = ${valCode};`;
        }
        declaredVars.add(stmt.name);
        return `${pad}${stmt.varType} ${stmt.name} = ${valCode};`;
      }

      case 'Assignment': {
        const valCode = this.generateExpression(stmt.value, profile);
        return `${pad}${stmt.name} = ${valCode};`;
      }

      case 'IfStatement': {
        const condCode = this.generateExpression(stmt.condition, profile);
        const consCode = this.generateBlock(
          stmt.consequent,
          indent + 1,
          new Set(declaredVars),
          profile
        );
        const lines = [
          `${pad}if (${condCode}) {`,
          consCode || `${pad}  // no-op`,
          `${pad}}`,
        ];
        if (stmt.alternate && stmt.alternate.body.length > 0) {
          const altCode = this.generateBlock(
            stmt.alternate,
            indent + 1,
            new Set(declaredVars),
            profile
          );
          lines.splice(
            lines.length - 1,
            1,
            `${pad}} else {`,
            altCode || `${pad}  // no-op`,
            `${pad}}`
          );
        }
        return lines.join('\n');
      }

      case 'ForLoop': {
        let initCode = '';
        if (stmt.init.kind === 'VariableDeclaration') {
          initCode = `${stmt.init.varType} ${stmt.init.name} = ${this.generateExpression(stmt.init.value, profile)}`;
        } else {
          initCode = `${stmt.init.name} = ${this.generateExpression(stmt.init.value, profile)}`;
        }
        const condCode = this.generateExpression(stmt.condition, profile);
        let updateCode = '';
        if ('kind' in stmt.update && stmt.update.kind === 'Assignment') {
          updateCode = `${stmt.update.name} = ${this.generateExpression(stmt.update.value, profile)}`;
        } else {
          updateCode = this.generateExpression(stmt.update as ExpressionNode, profile);
        }
        const bodyCode = this.generateBlock(
          stmt.body,
          indent + 1,
          new Set(declaredVars),
          profile
        );
        return [
          `${pad}for (${initCode}; ${condCode}; ${updateCode}) {`,
          bodyCode || `${pad}  // no-op`,
          `${pad}}`,
        ].join('\n');
      }

      case 'ReturnStatement':
        return stmt.value
          ? `${pad}return ${this.generateExpression(stmt.value, profile)};`
          : `${pad}return;`;

      case 'ExpressionStatement':
        return `${pad}${this.generateExpression(stmt.expression, profile)};`;

      default:
        return '';
    }
  }

  protected generateExpression(
    expr: ExpressionNode,
    profile?: TargetCodegenProfile
  ): string {
    switch (expr.kind) {
      case 'Literal':
        if (typeof expr.value === 'string') {
          return `"${expr.value}"`;
        }
        return String(expr.value);

      case 'Identifier':
        return expr.name;

      case 'BinaryExpression': {
        const left = this.generateExpression(expr.left, profile);
        const right = this.generateExpression(expr.right, profile);
        return `(${left} ${expr.operator} ${right})`;
      }

      case 'UnaryExpression': {
        const arg = this.generateExpression(expr.argument, profile);
        return `${expr.operator}(${arg})`;
      }

      case 'CallExpression': {
        const argsCode = expr.arguments
          .map((arg) => this.generateExpression(arg, profile))
          .join(', ');
        return this.emitAstCallExpression(expr.callee, argsCode);
      }

      default:
        return '';
    }
  }

  protected emitAstCallExpression(callee: string, argsCode: string): string {
    return `${callee}(${argsCode})`;
  }
}
