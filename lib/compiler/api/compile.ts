import { resolveHardwareContractDetailed } from '../../registry/boards';
import { TargetId, PackageGraphInstance } from '../../registry/components/types';
import {
  CompilerDiagnostic,
  errorDiagnostic,
  fromBackendDiagnostic,
  fromFlowControlDiagnostic,
  fromPackageDiagnostic,
  fromUnknownError,
  fromValidationError,
  hasErrors,
  warningDiagnostic,
} from '../diagnostics';
import { GraphToASTCompiler, FlowControlError } from '../parser/graphParser';
import { ComponentExpanderError } from '../packages/componentExpander';
import { PackageResolverError } from '../packages/packageResolver';
import { CompilerValidator } from '../validators/compilerValidator';
import { getBackend, validateBackendCapabilities } from '../backend';
import { ProgramNode } from '../ast/ast';
import { CompileRequest, CompileResult, GraphEdgeData, GraphNodeData } from './types';

function adaptGraphNode(node: GraphNodeData): any {
  const nestedData =
    node.data && typeof node.data === 'object' ? { ...node.data } : {};

  const data: Record<string, unknown> = {
    ...nestedData,
    ...(node.nodeType !== undefined && nestedData.nodeType === undefined
      ? { nodeType: node.nodeType }
      : {}),
    ...(node.packageId !== undefined && nestedData.packageId === undefined
      ? { packageId: node.packageId }
      : {}),
    ...(node.componentInstanceId !== undefined && nestedData.componentInstanceId === undefined
      ? { componentInstanceId: node.componentInstanceId }
      : {}),
    ...(node.instanceName !== undefined && nestedData.instanceName === undefined
      ? { instanceName: node.instanceName }
      : {}),
    ...(node.label !== undefined && nestedData.label === undefined
      ? { label: node.label }
      : {}),
    ...(node.params !== undefined && nestedData.params === undefined
      ? { params: { ...node.params } }
      : {}),
  };

  return {
    ...node,
    id: node.id,
    type: node.type,
    position: node.position ? { ...node.position } : { x: 0, y: 0 },
    data,
  };
}

function adaptGraphEdge(edge: GraphEdgeData): any {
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

function adaptSubFlows(
  subFlows?: Record<string, { nodes: GraphNodeData[]; edges: GraphEdgeData[] }>
): Record<string, { nodes: any[]; edges: any[] }> {
  const result: Record<string, { nodes: any[]; edges: any[] }> = {};
  if (!subFlows) return result;
  for (const [id, sf] of Object.entries(subFlows)) {
    result[id] = {
      nodes: (sf?.nodes || []).map(adaptGraphNode),
      edges: (sf?.edges || []).map(adaptGraphEdge),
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

/**
 * Stateless, deterministic compiler entrypoint.
 * Orchestrates hardware resolution, graph normalization/expansion, AST construction,
 * semantic/backend validation, and target code generation without UI/store coupling.
 */
export function compile(request: CompileRequest): CompileResult {
  const diagnostics: CompilerDiagnostic[] = [];

  if (!request || typeof request !== 'object') {
    return {
      success: false,
      diagnostics: [
        errorDiagnostic('hardware', 'COMPILE_REQUEST_INVALID', 'Compile request must be a non-null object.'),
      ],
    };
  }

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

  if (typeof request.project.version !== 'number' || request.project.version < 2) {
    diagnostics.push(
      warningDiagnostic(
        'hardware',
        'PROJECT_VERSION_LEGACY',
        `Compiling project version ${String(request.project.version)} using explicit hardware contract (${hardware.boardId} / ${hardware.targetId}).`
      )
    );
  }

  const flowNodes = (request.graph?.flow?.nodes || []).map(adaptGraphNode);
  const flowEdges = (request.graph?.flow?.edges || []).map(adaptGraphEdge);
  const schemaNodes = (request.graph?.schema?.nodes || []).map(adaptGraphNode);
  const schemaEdges = (request.graph?.schema?.edges || []).map(adaptGraphEdge);
  const subFlows = adaptSubFlows(request.graph?.subFlows);
  const subflowOverrides = adaptSubflowOverrides(request.graph?.subflowOverrides);

  // 2. Normalization, Component Expansion, Flow Control Validation, & AST Synthesis
  let program: ProgramNode;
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
    program = astCompiler.compile();
  } catch (err) {
    if (err instanceof FlowControlError) {
      if (err.diagnostics.length > 0) {
        diagnostics.push(...err.diagnostics.map(fromFlowControlDiagnostic));
      } else {
        diagnostics.push(
          errorDiagnostic('flow', err.code, err.message, err.nodeId ? { nodeId: err.nodeId } : undefined)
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

  // Wave 2 Hook (Slice 2): ProgramRelationshipModel analysis pass will plug in here.

  // 3. Semantic & Schematic Validation
  const validator = new CompilerValidator();
  const validationErrors = validator.validate(program, schemaNodes, schemaEdges, hardware.boardId);
  diagnostics.push(...validationErrors.map(e => fromValidationError(e, 'semantic')));

  // Wave 2 Hook (Slice 2): buildIR() and lowerIRForTarget() will plug in here.
  // Wave 2 Hook (Slice 4): resolveDependencies() will plug in here.

  // 4. Backend Resolution, Capability Validation, & Target Code Generation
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
    };
  }

  const capErrors = validateBackendCapabilities(program, backend);
  diagnostics.push(...capErrors.map(d => fromBackendDiagnostic(d, 'BACKEND_CAPABILITY_UNSUPPORTED')));

  if (backend.validate) {
    const backendDiags = backend.validate(program, {
      targetId: hardware.targetId,
      boardId: hardware.boardId,
      schemaNodes,
      schemaEdges,
    });
    diagnostics.push(...backendDiags.map(d => fromBackendDiagnostic(d, 'BACKEND_VALIDATION_ERROR')));
  }

  if (hasErrors(diagnostics)) {
    return {
      success: false,
      hardware,
      diagnostics,
    };
  }

  try {
    const generated = backend.generate(program, {
      targetId: hardware.targetId,
      boardId: hardware.boardId,
      schemaNodes,
      schemaEdges,
    });

    // Wave 2 Hook (Slice 4): generateBuildManifest() when request.options?.emitBuildManifest is true.

    return {
      success: true,
      hardware,
      diagnostics,
      generated,
    };
  } catch (err) {
    diagnostics.push(fromUnknownError(err, 'backend', 'BACKEND_GENERATION_FAILED'));
    return {
      success: false,
      hardware,
      diagnostics,
    };
  }
}
