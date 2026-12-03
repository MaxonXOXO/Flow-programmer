import type { CompileRequest, GraphEdgeData, GraphNodeData } from '@/lib/compiler/api'
import type { ProjectConfig } from './userFlowStore'

export interface StoreCompileInput {
  project: ProjectConfig | null
  flowNodes: GraphNodeData[]
  flowEdges: GraphEdgeData[]
  schemaNodes: GraphNodeData[]
  schemaEdges: GraphEdgeData[]
  subFlows: Record<string, { nodes: GraphNodeData[]; edges: GraphEdgeData[] }>
  subflowInstances: Record<string, unknown>
}

/**
 * Builds a stateless ADR 001 CompileRequest directly from Zustand editor state
 * without injecting silent board or target fallbacks.
 */
export function buildCompileRequestFromState(state: StoreCompileInput): CompileRequest {
  const boardId = state.project?.hardware?.boardId || state.project?.platform || ''
  const targetId = state.project?.hardware?.targetId || ''

  return {
    project: {
      name: state.project?.name || 'untitled_project',
      version: 2,
      hardware: {
        boardId,
        targetId,
        ...(state.project?.hardware?.customOptions
          ? { customOptions: state.project.hardware.customOptions }
          : {}),
      },
    },
    graph: {
      flow: {
        nodes: state.flowNodes,
        edges: state.flowEdges,
      },
      schema: {
        nodes: state.schemaNodes,
        edges: state.schemaEdges,
      },
      subFlows: state.subFlows,
      subflowOverrides: state.subflowInstances,
    },
    options: {
      emitBuildManifest: true,
      includeIr: true,
      includeAst: true,
    },
  }
}
