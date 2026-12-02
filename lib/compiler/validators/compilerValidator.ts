import type { GraphEdgeData, GraphNodeData, ResolvedHardwareContract } from '../api/types';
import { ProgramNode } from '../ast/ast';
import { SymbolTable } from '../symbols/symbolTable';
import { SemanticAnalyzer } from '../semantic/semanticAnalyzer';
import { getBoard, pinSupports, BoardDefinition } from '../../registry/boards';
import { getComponentPackage } from '../../registry/components';
import type { CompilerDiagnostic, DiagnosticSource } from '../diagnostics/types';
import { createDiagnostic } from '../diagnostics';
import { normalizePackageId } from '../parser/nodeNormalizer';
import { sanitizeIdentifier } from '../packages/componentExpander';

export type CompilerValidationDiagnostic = CompilerDiagnostic & {
  severity: 'error' | 'warning';
  nodeId?: string;
};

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

function resolveCanonicalPackageId(node: GraphNodeData): string {
  const data = getNodePayload(node);
  const rawPkg =
    data.params?.packageId ||
    data.packageId ||
    data.definition?.metadata?.id ||
    data.definition?.id ||
    data.componentType ||
    '';
  return normalizePackageId(typeof rawPkg === 'string' ? rawPkg : '');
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

export class CompilerValidator {
  private diagnostics: CompilerValidationDiagnostic[] = [];
  private globalScope: SymbolTable = new SymbolTable(null, 'global');

  public validate(
    program: ProgramNode,
    schemaNodes: GraphNodeData[],
    schemaEdges: GraphEdgeData[],
    boardIdOrContract?: string | ResolvedHardwareContract
  ): CompilerValidationDiagnostic[] {
    this.diagnostics = [];
    this.globalScope.clear();

    const requestedBoardId =
      typeof boardIdOrContract === 'string'
        ? boardIdOrContract.trim() || undefined
        : boardIdOrContract?.boardId?.trim() || undefined;

    let board: BoardDefinition | undefined;
    if (!requestedBoardId) {
      this.pushDiag(
        'error',
        'hardware',
        'HARDWARE_BOARD_MISSING',
        'Explicit boardId is required for compiler validation; no silent board fallback is permitted.'
      );
    } else {
      board = getBoard(requestedBoardId);
      if (!board) {
        this.pushDiag(
          'error',
          'hardware',
          'HARDWARE_BOARD_UNKNOWN',
          `Unrecognized board "${requestedBoardId}". Board is not registered in the canonical board registry.`
        );
      }
    }

    // 1. Run Hardware Schematic Validation if board resolved
    if (board) {
      this.validateHardwareSchema(schemaNodes, schemaEdges, board);
    }

    // 2. Register canonical hardware symbols in global scope (no data.label coupling)
    for (const node of schemaNodes) {
      if (isBoardNode(node)) continue;
      const packageId = resolveCanonicalPackageId(node);
      const instanceName = resolveDeterministicInstanceName(node, packageId);
      this.globalScope.define({
        kind: 'hardware',
        name: instanceName,
        dataType: packageId || 'device',
        nodeId: node.id,
      });
    }

    // 3. Run Target-Aware AST Semantic Analysis Validation
    const analyzer = new SemanticAnalyzer();
    const astErrors = analyzer.analyze(program, this.globalScope, board ? board.id : undefined);
    for (const err of astErrors) {
      const nodeId = err.nodeId || err.source?.nodeId;
      const diag = createDiagnostic(
        err.severity,
        err.stage || 'semantic',
        err.code || 'SEMANTIC_VALIDATION_ERROR',
        err.message,
        err.source || (nodeId ? { nodeId } : undefined),
        err.hint
      ) as CompilerValidationDiagnostic;
      if (nodeId) {
        diag.nodeId = nodeId;
      }
      this.diagnostics.push(diag);
    }

    return this.diagnostics;
  }

  public validateDiagnostics(
    program: ProgramNode,
    schemaNodes: GraphNodeData[],
    schemaEdges: GraphEdgeData[],
    boardIdOrContract?: string | ResolvedHardwareContract
  ): CompilerDiagnostic[] {
    return this.validate(program, schemaNodes, schemaEdges, boardIdOrContract);
  }

  private pushDiag(
    severity: 'error' | 'warning',
    stage: 'hardware' | 'semantic',
    code: string,
    message: string,
    source?: DiagnosticSource,
    hint?: string
  ) {
    const diag = createDiagnostic(severity, stage, code, message, source, hint) as CompilerValidationDiagnostic;
    if (source?.nodeId) {
      diag.nodeId = source.nodeId;
    }
    this.diagnostics.push(diag);
  }

  private validateHardwareSchema(
    schemaNodes: GraphNodeData[],
    schemaEdges: GraphEdgeData[],
    board: BoardDefinition
  ) {
    const pinAllocation: Record<string, string[]> = {};

    for (const edge of schemaEdges) {
      const sourceNode = schemaNodes.find(n => n.id === edge.source);
      const targetNode = schemaNodes.find(n => n.id === edge.target);
      if (!sourceNode || !targetNode) continue;

      const sourceIsBoard = isBoardNode(sourceNode);
      const targetIsBoard = isBoardNode(targetNode);
      if (sourceIsBoard === targetIsBoard) continue;

      const boardPin = sourceIsBoard ? edge.sourceHandle : edge.targetHandle;
      const compNode = sourceIsBoard ? targetNode : sourceNode;
      const compPin = sourceIsBoard ? edge.targetHandle : edge.sourceHandle;

      if (!boardPin || !compNode || !compPin) continue;

      const compData = getNodePayload(compNode);
      const packageId = resolveCanonicalPackageId(compNode);
      const instanceName = resolveDeterministicInstanceName(compNode, packageId);
      const diagSource: DiagnosticSource = {
        nodeId: compNode.id,
        componentId: compNode.id,
        ...(packageId ? { packageId } : {}),
        pinId: boardPin,
      };

      const pinDef = board.pins[boardPin];
      if (!pinDef) {
        this.pushDiag(
          'error',
          'hardware',
          'HARDWARE_PIN_UNKNOWN',
          `Pin "${boardPin}" does not exist on MCU "${board.name}".`,
          diagSource
        );
        continue;
      }

      if (pinDef.capabilities.includes('uart_rx') || pinDef.capabilities.includes('uart_tx')) {
        this.pushDiag(
          'warning',
          'hardware',
          'HARDWARE_UART_PIN_RESERVED',
          `Pin "${boardPin}" is reserved for Serial (RX/TX). Using it might conflict with programming / debug console logs.`,
          diagSource
        );
      }

      if (!pinAllocation[boardPin]) {
        pinAllocation[boardPin] = [];
      }
      pinAllocation[boardPin].push(compNode.id);

      const compPkg = compData.definition || (packageId ? getComponentPackage(packageId) : undefined);
      const declaredPin = compPkg?.pins?.find((p: any) => p.id?.toLowerCase() === compPin.toLowerCase());
      const declaredSignal = declaredPin?.signal?.toLowerCase() || '';

      const isAnalogCompPin =
        declaredSignal === 'analog_output' ||
        declaredSignal === 'analog_input' ||
        declaredSignal === 'analog' ||
        /^a\d+$/i.test(compPin) ||
        compPin.toLowerCase() === 'ao' ||
        compPin.toLowerCase() === 'analog' ||
        compPin.toLowerCase() === 'adc' ||
        (compPin.toLowerCase() === 'pin1' && packageId === 'ldr_light');

      const isPwmCompPin =
        declaredSignal === 'pwm_output' ||
        declaredSignal === 'pwm_input' ||
        declaredSignal === 'pwm';

      const isDigitalCompPin =
        declaredSignal === 'digital_output' ||
        declaredSignal === 'digital_input' ||
        declaredSignal === 'digital' ||
        /^d\d+$/i.test(compPin) ||
        compPin.toLowerCase() === 'do' ||
        compPin.toLowerCase() === 'digital' ||
        compPin.toLowerCase() === 'signal' ||
        compPin.toLowerCase() === 'din' ||
        compPin.toLowerCase() === 'dout';

      if (
        isAnalogCompPin &&
        !pinSupports(board.id, boardPin, 'analog') &&
        !pinSupports(board.id, boardPin, 'analog_in')
      ) {
        this.pushDiag(
          'error',
          'hardware',
          'HARDWARE_PIN_CAPABILITY_MISMATCH',
          `Analog pin "${compPin}" on component "${instanceName}" connected to non-analog pin "${boardPin}" on ${board.name}.`,
          diagSource
        );
      }

      if (isPwmCompPin && !pinSupports(board.id, boardPin, 'pwm')) {
        this.pushDiag(
          'error',
          'hardware',
          'HARDWARE_PIN_CAPABILITY_MISMATCH',
          `PWM pin "${compPin}" on component "${instanceName}" connected to non-PWM pin "${boardPin}" on ${board.name}.`,
          diagSource
        );
      }

      const requiredDigitalCap =
        declaredSignal === 'digital_output'
          ? 'digital_out'
          : declaredSignal === 'digital_input'
            ? 'digital_in'
            : 'digital';

      if (
        isDigitalCompPin &&
        !pinSupports(board.id, boardPin, requiredDigitalCap) &&
        !pinSupports(board.id, boardPin, 'analog')
      ) {
        this.pushDiag(
          'error',
          'hardware',
          'HARDWARE_PIN_CAPABILITY_MISMATCH',
          `Digital pin "${compPin}" on component "${instanceName}" connected to non-digital pin "${boardPin}" on ${board.name}.`,
          diagSource
        );
      }
    }

    for (const [pinId, componentIds] of Object.entries(pinAllocation)) {
      const uniqueComponents = Array.from(new Set(componentIds));
      if (uniqueComponents.length > 1) {
        const pinDef = board.pins[pinId];
        const canShare =
          pinDef?.capabilities.includes('power') ||
          pinDef?.capabilities.includes('power_5v') ||
          pinDef?.capabilities.includes('power_3v3') ||
          pinDef?.capabilities.includes('power_vin') ||
          pinDef?.capabilities.includes('ground') ||
          pinDef?.capabilities.includes('i2c_sda') ||
          pinDef?.capabilities.includes('i2c_scl') ||
          pinDef?.capabilities.includes('spi_mosi') ||
          pinDef?.capabilities.includes('spi_miso') ||
          pinDef?.capabilities.includes('spi_sck');
        if (!canShare) {
          this.pushDiag(
            'error',
            'hardware',
            'HARDWARE_PIN_COLLISION',
            `Pin Collision: Multiple devices are connected to pin "${pinId}".`,
            { pinId }
          );
        }
      }
    }
  }
}
