import { resolveHardwareContractDetailed } from '../../registry/boards';
import { PackageGraphInstance, TargetId } from '../../registry/components/types';
import {
  buildProgramRelationshipModel,
  relationshipDiagnosticsToCompilerDiagnostics,
} from '../analysis';
import { ProgramNode } from '../ast/ast';
import { getBackend } from '../backend';
import { generateBuildManifest } from '../build';
import { resolveDependencies } from '../dependencies';
import {
  CompilerDiagnostic,
  errorDiagnostic,
  fromBackendDiagnostic,
  fromFlowControlDiagnostic,
  fromPackageDiagnostic,
  fromUnknownError,
  hasErrors,
  warningDiagnostic,
} from '../diagnostics';
import { buildIR, lowerIRForTarget } from '../ir';
import { ComponentExpanderError, expandComponentGraphs } from '../packages/componentExpander';
import { PackageResolverError } from '../packages/packageResolver';
import { FlowControlError, GraphToASTCompiler } from '../parser/graphParser';
import { normalizeFlowGraph } from '../parser/nodeNormalizer';
import { CompilerValidator } from '../validators/compilerValidator';
import {
  CompileRequest,
  CompileResult,
  GraphEdgeData,
  GraphNodeData,
} from './types';

function cloneGraphNode(node: GraphNodeData): GraphNodeData {
  const nestedData =
    node.data && typeof node.data === 'object' ? { ...node.data } : {};
  const rawParams =
    nestedData.params && typeof nestedData.params === 'object'
      ? { ...(nestedData.params as Record<string, unknown>) }
      : node.params && typeof node.params === 'object'
        ? { ...node.params }
        : undefined;

  const data: Record<string, unknown> = {
    ...nestedData,
    ...(node.nodeType !== undefined && nestedData.nodeType === undefined
      ? { nodeType: node.nodeType }
      : {}),
    ...(node.packageId !== undefined && nestedData.packageId === undefined
      ? { packageId: node.packageId }
      : {}),
    ...(node.componentInstanceId !== undefined &&
    nestedData.componentInstanceId === undefined
      ? { componentInstanceId: node.componentInstanceId }
      : {}),
    ...(node.instanceName !== undefined && nestedData.instanceName === undefined
      ? { instanceName: node.instanceName }
      : {}),
    ...(node.label !== undefined && nestedData.label === undefined
      ? { label: node.label }
      : {}),
    ...(rawParams !== undefined ? { params: rawParams } : {}),
  };

  return {
    ...node,
    id: node.id,
    ...(node.type !== undefined ? { type: node.type } : {}),
    position: node.position ? { ...node.position } : { x: 0, y: 0 },
    data,
  };
}

function cloneGraphEdge(edge: GraphEdgeData): GraphEdgeData {
  return {
    ...edge,
    id: edge.id,
    source: edge.source,
    target: edge.target,
    ...(edge.sourceHandle !== undefined ? { sourceHandle: edge.sourceHandle } : {}),
    ...(edge.targetHandle !== undefined ? { targetHandle: edge.targetHandle } : {}),
    ...(edge.data ? { data: { ...edge.data } } : {}),
  };
}

function cloneSubFlows(
  subFlows?: Record<string, { nodes: GraphNodeData[]; edges: GraphEdgeData[] }>
): Record<string, { nodes: GraphNodeData[]; edges: GraphEdgeData[] }> {
  const result: Record<string, { nodes: GraphNodeData[]; edges: GraphEdgeData[] }> = {};
  if (!subFlows) return result;
  for (const [id, sf] of Object.entries(subFlows)) {
    result[id] = {
      nodes: (sf?.nodes || []).map(cloneGraphNode),
      edges: (sf?.edges || []).map(cloneGraphEdge),
    };
  }
  return result;
}

function adaptSubflowOverrides(
  overrides?: Record<string, unknown>
): Record<string, PackageGraphInstance> | undefined {
  if (!overrides) return undefined;
  return overrides as Record<string, PackageGraphInstance>;
}

function expandForRelationshipAnalysis(
  flowNodes: GraphNodeData[],
  flowEdges: GraphEdgeData[],
  schemaNodes: GraphNodeData[],
  schemaEdges: GraphEdgeData[],
  targetId: string,
  subflowOverrides?: Record<string, PackageGraphInstance>
): { nodes: GraphNodeData[]; edges: GraphEdgeData[] } {
  const normalized = normalizeFlowGraph(
    flowNodes.map(cloneGraphNode),
    flowEdges.map(cloneGraphEdge)
  );
  const inputNodes = normalized.nodes.map(cloneGraphNode);
  const inputEdges = normalized.edges.map(cloneGraphEdge);

  const stashedPeripheralPkgIds = new Map<
    string,
    { dataPkg?: unknown; paramPkg?: unknown }
  >();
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

  const expanded = expandComponentGraphs(
    inputNodes,
    inputEdges,
    schemaNodes.map(cloneGraphNode),
    schemaEdges.map(cloneGraphEdge),
    {
      targetId: targetId as TargetId,
      subflowOverrides,
    }
  );

  const nodes = expanded.nodes.map(n => {
    const stashed = stashedPeripheralPkgIds.get(n.id);
    const nData = n.data as Record<string, any> | undefined;
    if (stashed && nData) {
      if (stashed.dataPkg !== undefined) nData.packageId = stashed.dataPkg;
      if (stashed.paramPkg !== undefined) {
        nData.params = (nData.params || {}) as Record<string, unknown>;
        nData.params.packageId = stashed.paramPkg;
      }
    }
    return n;
  });

  return { nodes, edges: expanded.edges };
}

/**
 * Stateless, deterministic ADR 001 compiler entrypoint.
 * Orchestrates:
 *   1. Explicit Hardware Contract resolution
 *   2. Normalization, Component Expansion, Flow Control, & Universal AST synthesis
 *   3. Program Relationship Model analysis
 *   4. Target-aware Semantic & Schematic validation
 *   5. Explicit IR construction (`buildIR`)
 *   6. Target-specific IR lowering (`lowerIRForTarget`)
 *   7. Central Dependency Resolution (`resolveDependencies`)
 *   8. Modular Backend Codegen (`backend.generateFromIR`)
 *   9. Project Build Manifest generation (`generateBuildManifest`)
 */
export function compile(request: CompileRequest): CompileResult {
  const diagnostics: CompilerDiagnostic[] = [];

  if (!request || typeof request !== 'object') {
    return {
      success: false,
      diagnostics: [
        errorDiagnostic(
          'hardware',
          'COMPILE_REQUEST_INVALID',
          'Compile request must be a non-null object.'
        ),
      ],
    };
  }

  const includeAst = request.options?.includeAst !== false;
  const includeIr = request.options?.includeIr !== false;
  const emitBuildManifest = request.options?.emitBuildManifest !== false;

  // 1. Hardware Contract Resolution (strict, zero silent fallback)
  const hwResolution = resolveHardwareContractDetailed(
    request.project?.hardware?.boardId,
    request.project?.hardware?.targetId
  );
  diagnostics.push(...hwResolution.diagnostics);

  if (!hwResolution.success || !hwResolution.hardware) {
    return {
      success: false,
      diagnostics,
    };
  }

  const hardware = hwResolution.hardware;
  const targetDef = hwResolution.target;

  if (typeof request.project.version !== 'number' || request.project.version < 2) {
    diagnostics.push(
      warningDiagnostic(
        'hardware',
        'PROJECT_VERSION_LEGACY',
        `Compiling project version ${String(request.project.version)} using explicit hardware contract (${hardware.boardId} / ${hardware.targetId}).`
      )
    );
  }

  const flowNodes = (request.graph?.flow?.nodes || []).map(cloneGraphNode);
  const flowEdges = (request.graph?.flow?.edges || []).map(cloneGraphEdge);
  const schemaNodes = (request.graph?.schema?.nodes || []).map(cloneGraphNode);
  const schemaEdges = (request.graph?.schema?.edges || []).map(cloneGraphEdge);
  const subFlows = cloneSubFlows(request.graph?.subFlows);
  const subflowOverrides = adaptSubflowOverrides(request.graph?.subflowOverrides);

  // 2. Normalization, Component Expansion, Flow Control Validation, & Universal AST
  let ast: ProgramNode;
  try {
    const astCompiler = new GraphToASTCompiler(
      flowNodes,
      flowEdges,
      subFlows,
      {},
      schemaNodes,
      schemaEdges,
      {
        targetId: hardware.targetId as TargetId,
        subflowOverrides,
      }
    );
    ast = astCompiler.compile();
  } catch (err) {
    if (err instanceof FlowControlError) {
      if (err.diagnostics.length > 0) {
        diagnostics.push(...err.diagnostics.map(fromFlowControlDiagnostic));
      } else {
        diagnostics.push(
          errorDiagnostic(
            'flow',
            err.code,
            err.message,
            err.nodeId ? { nodeId: err.nodeId } : undefined
          )
        );
      }
    } else if (err instanceof ComponentExpanderError) {
      if (err.diagnostics.length > 0) {
        diagnostics.push(...err.diagnostics.map(d => fromPackageDiagnostic(d, 'expansion')));
      }
      diagnostics.push(
        errorDiagnostic('expansion', err.code, err.message, {
          componentId: err.componentId,
          packageId: err.packageId,
        })
      );
    } else if (err instanceof PackageResolverError) {
      diagnostics.push(
        errorDiagnostic('expansion', err.code, err.message, {
          packageId: err.packageId,
        })
      );
    } else {
      diagnostics.push(fromUnknownError(err, 'ast', 'AST_COMPILATION_FAILED'));
    }

    return {
      success: false,
      hardware,
      diagnostics,
    };
  }

  // 3. Program Relationship Model Analysis
  try {
    const expandedForAnalysis = expandForRelationshipAnalysis(
      flowNodes,
      flowEdges,
      schemaNodes,
      schemaEdges,
      hardware.targetId,
      subflowOverrides
    );
    const normalizedSubFlows: Record<
      string,
      { nodes: GraphNodeData[]; edges: GraphEdgeData[] }
    > = {};
    for (const [sfId, sf] of Object.entries(subFlows)) {
      normalizedSubFlows[sfId] = normalizeFlowGraph(sf.nodes, sf.edges);
    }
    const relationshipModel = buildProgramRelationshipModel(
      expandedForAnalysis.nodes,
      expandedForAnalysis.edges,
      {
        program: ast,
        subFlows: normalizedSubFlows,
      }
    );
    diagnostics.push(...relationshipDiagnosticsToCompilerDiagnostics(relationshipModel));
  } catch (err) {
    diagnostics.push(
      fromUnknownError(err, 'analysis', 'RELATIONSHIP_ANALYSIS_FAILED')
    );
  }

  // 4. Target-Aware Semantic & Schematic Validation
  const validator = new CompilerValidator();
  const validationDiagnostics = validator.validateDiagnostics(
    ast,
    schemaNodes,
    schemaEdges,
    hardware
  );
  diagnostics.push(...validationDiagnostics);

  // 5. Explicit IR Construction
  const ir = buildIR(ast, hardware, schemaNodes, schemaEdges);
  if (ir.diagnostics && ir.diagnostics.length > 0) {
    diagnostics.push(...ir.diagnostics);
  }

  // 6. Target Lowering
  const loweredIr = lowerIRForTarget(ir, targetDef);
  diagnostics.push(...loweredIr.diagnostics);

  // 7. Central Dependency Resolution
  const dependencies = resolveDependencies(loweredIr, targetDef);
  diagnostics.push(...dependencies.diagnostics);

  // 8. Backend Resolution & Validation
  const backend = getBackend(hardware.targetId);
  if (!backend) {
    diagnostics.push(
      errorDiagnostic(
        'backend',
        'BACKEND_UNAVAILABLE',
        `No compiler backend is registered for target "${hardware.targetId}".`
      )
    );
    return {
      success: false,
      hardware,
      diagnostics,
      ...(includeAst ? { ast } : {}),
      ...(includeIr ? { ir, loweredIr } : {}),
      dependencies,
    };
  }

  if (backend.validate) {
    const backendDiags = backend.validate(ast, {
      targetId: hardware.targetId,
      boardId: hardware.boardId,
      schemaNodes,
      schemaEdges,
    });
    diagnostics.push(
      ...backendDiags.map(d => fromBackendDiagnostic(d, 'BACKEND_VALIDATION_ERROR'))
    );
  }

  if (hasErrors(diagnostics)) {
    return {
      success: false,
      hardware,
      diagnostics,
      ...(includeAst ? { ast } : {}),
      ...(includeIr ? { ir, loweredIr } : {}),
      dependencies,
    };
  }

  // 9. Target Code Generation & Project Build Manifest
  try {
    const generatedCode = backend.generateFromIR(loweredIr, dependencies, {
      targetId: hardware.targetId,
      boardId: hardware.boardId,
      schemaNodes,
      schemaEdges,
      options: request.project.hardware.customOptions,
    });

    const buildManifest = emitBuildManifest
      ? generateBuildManifest(
          loweredIr,
          generatedCode,
          dependencies,
          hardware,
          request.project.name
        )
      : undefined;

    return {
      success: true,
      hardware,
      diagnostics,
      ...(includeAst ? { ast } : {}),
      ...(includeIr ? { ir, loweredIr } : {}),
      dependencies,
      generatedCode,
      generated: generatedCode,
      ...(buildManifest ? { buildManifest } : {}),
    };
  } catch (err) {
    diagnostics.push(fromUnknownError(err, 'backend', 'BACKEND_GENERATION_FAILED'));
    return {
      success: false,
      hardware,
      diagnostics,
      ...(includeAst ? { ast } : {}),
      ...(includeIr ? { ir, loweredIr } : {}),
      dependencies,
    };
  }
}
