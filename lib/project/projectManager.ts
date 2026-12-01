import {
  FlowProject,
  ImportProjectResult,
  ProjectValidationResult,
  ProjectHardwareConfig,
  ProjectDependencyMetadata,
  ProjectBuildMetadata,
} from './types'
import {
  CURRENT_PROJECT_VERSION,
  PROJECT_FILE_FORMAT,
  validateProjectSchema,
  upgradeLegacyProjectWithDiagnostics,
} from './projectSchema'
import { getDefaultTargetForBoard } from './hardwareValidator'
import { getBoard, requireBoard } from '../registry/boards'
import type { CompilerDiagnostic } from '../compiler/diagnostics/types'

/**
 * Creates a brand new empty FlowProject v2 structure.
 * Requires an explicit boardId (no silent Arduino Uno fallback).
 */
export function createNewProject(
  name: string,
  boardId: string,
  targetId?: string,
  author: string = '',
  description: string = ''
): FlowProject {
  if (!boardId || typeof boardId !== 'string' || !boardId.trim()) {
    throw new Error('createNewProject requires an explicit boardId.')
  }

  const resolvedBoard = requireBoard(boardId)
  const now = new Date().toISOString()
  const resolvedTargetId = targetId || getDefaultTargetForBoard(boardId)

  return {
    format: PROJECT_FILE_FORMAT,
    version: CURRENT_PROJECT_VERSION,
    metadata: {
      name: (name || '').trim() || 'Untitled Project',
      author,
      description,
      created: now,
      modified: now,
    },
    hardware: {
      boardId,
      targetId: resolvedTargetId,
    },
    board: {
      id: boardId,
      name: resolvedBoard.name,
    },
    schema: {
      nodes: [],
      edges: [],
    },
    flow: {
      nodes: [],
      edges: [],
    },
    functions: {
      subFlows: {},
    },
    settings: {
      componentPackages: {},
    },
  }
}

/**
 * Builds a validated FlowProject v2 structure from active application store state.
 * Requires an explicit boardId in project.hardware.boardId or project.platform.
 */
export function exportProjectFromState(storeState: {
  project?: { name?: string; platform?: string; hardware?: ProjectHardwareConfig; createdAt?: number } | null;
  schemaNodes?: any[];
  schemaEdges?: any[];
  flowNodes?: any[];
  flowEdges?: any[];
  subFlows?: Record<string, any>;
  componentPackages?: Record<string, any>;
  subflowInstances?: Record<string, any>;
  metadata?: any;
  dependencies?: ProjectDependencyMetadata;
  build?: ProjectBuildMetadata;
}): FlowProject {
  const now = new Date().toISOString()
  const name = storeState.metadata?.name || storeState.project?.name || 'Untitled Project'
  const boardId = storeState.project?.hardware?.boardId || storeState.project?.platform
  if (!boardId || typeof boardId !== 'string' || !boardId.trim()) {
    throw new Error('Cannot export project without an explicit hardware.boardId or platform.')
  }

  const targetId = storeState.project?.hardware?.targetId || getDefaultTargetForBoard(boardId)
  const created =
    storeState.metadata?.created ||
    (storeState.project?.createdAt ? new Date(storeState.project.createdAt).toISOString() : now)

  const resolvedBoard = getBoard(boardId)

  const componentOverrides: Record<string, any> = {}
  if (storeState.subflowInstances) {
    for (const [key, inst] of Object.entries(storeState.subflowInstances)) {
      if (inst && inst.unlocked && inst.packageId && inst.componentInstanceId) {
        componentOverrides[key] = {
          id: key,
          packageId: inst.packageId,
          componentInstanceId: inst.componentInstanceId,
          packageVersion: inst.packageVersion,
          entry: inst.entry,
          exit: inst.exit,
          nodes: JSON.parse(JSON.stringify(inst.nodes || [])),
          edges: JSON.parse(JSON.stringify(inst.edges || [])),
        }
      }
    }
  }

  return {
    format: PROJECT_FILE_FORMAT,
    version: CURRENT_PROJECT_VERSION,
    metadata: {
      name,
      author: storeState.metadata?.author || '',
      description: storeState.metadata?.description || '',
      created,
      modified: now,
    },
    hardware: {
      boardId,
      targetId,
      ...(storeState.project?.hardware?.customOptions
        ? { customOptions: storeState.project.hardware.customOptions }
        : {}),
    },
    board: {
      id: boardId,
      name: resolvedBoard?.name || boardId,
    },
    schema: {
      nodes: storeState.schemaNodes || [],
      edges: storeState.schemaEdges || [],
    },
    flow: {
      nodes: storeState.flowNodes || [],
      edges: storeState.flowEdges || [],
    },
    functions: {
      subFlows: storeState.subFlows || {},
    },
    ...(Object.keys(componentOverrides).length > 0 ? { componentOverrides } : {}),
    ...(storeState.dependencies ? { dependencies: storeState.dependencies } : {}),
    ...(storeState.build ? { build: storeState.build } : {}),
    settings: {
      componentPackages: storeState.componentPackages || {},
    },
  }
}

/**
 * Serializes a FlowProject to a formatted JSON string.
 */
export function serializeProject(project: FlowProject): string {
  return JSON.stringify(project, null, 2)
}

/**
 * Validates a project object.
 */
export function validateProject(data: any): ProjectValidationResult {
  return validateProjectSchema(data)
}

function isLegacyProjectFormat(data: any): boolean {
  return (
    data.format !== PROJECT_FILE_FORMAT ||
    typeof data.version !== 'number' ||
    data.version < CURRENT_PROJECT_VERSION
  )
}

/**
 * Version migration runner for project format versions.
 * Only legacy (< v2) formats are upgraded; v2 projects keep their explicit contract intact.
 */
export function migrateProject(data: any): FlowProject {
  if (!data || typeof data !== 'object') {
    throw new Error('Cannot migrate invalid or empty project data.')
  }

  if (isLegacyProjectFormat(data)) {
    return upgradeLegacyProjectWithDiagnostics(data).project
  }

  return data as FlowProject
}

/**
 * Safely parses and imports a .flow project or legacy JSON file.
 * Upgrades legacy (< v2) projects with explicit migration diagnostics and never silently defaults v2 hardware.
 */
export function importProject(fileContentOrObject: string | object): ImportProjectResult {
  let rawData: any
  if (typeof fileContentOrObject === 'string') {
    try {
      rawData = JSON.parse(fileContentOrObject)
    } catch {
      return {
        success: false,
        errors: ['Invalid JSON format. Could not parse project file.'],
      }
    }
  } else {
    rawData = fileContentOrObject
  }

  if (!rawData || typeof rawData !== 'object') {
    return {
      success: false,
      errors: ['Project data must be a non-null object.'],
    }
  }

  let isLegacy = false
  let project: FlowProject
  const migrationDiagnostics: CompilerDiagnostic[] = []

  if (isLegacyProjectFormat(rawData)) {
    isLegacy = true
    const upgraded = upgradeLegacyProjectWithDiagnostics(rawData)
    project = upgraded.project
    migrationDiagnostics.push(...upgraded.diagnostics)
  } else {
    project = rawData as FlowProject
  }

  // Validate final upgraded/loaded project
  const validation = validateProject(project)
  const combinedDiagnostics = [
    ...migrationDiagnostics,
    ...(validation.diagnostics || []),
  ]
  const migrationErrors = migrationDiagnostics
    .filter(d => d.severity === 'error')
    .map(d => d.message)
  const migrationWarnings = migrationDiagnostics
    .filter(d => d.severity === 'warning')
    .map(d => d.message)

  const allErrors = Array.from(new Set([...migrationErrors, ...validation.errors]))
  const allWarnings = Array.from(new Set([...migrationWarnings, ...(validation.warnings || [])]))

  if (!validation.valid || migrationErrors.length > 0) {
    return {
      success: false,
      project,
      legacyUpgraded: isLegacy,
      errors: allErrors,
      ...(allWarnings.length > 0 ? { warnings: allWarnings } : {}),
      diagnostics: combinedDiagnostics,
    }
  }

  return {
    success: true,
    project,
    legacyUpgraded: isLegacy,
    ...(allWarnings.length > 0 ? { warnings: allWarnings } : {}),
    ...(combinedDiagnostics.length > 0 ? { diagnostics: combinedDiagnostics } : {}),
  }
}

/**
 * Converts a FlowProject structure into store state format for userFlowStore.loadProjectState().
 * Rejects missing hardware on v2 projects instead of silently falling back to Arduino Uno.
 */
export function extractStoreState(flowProject: FlowProject) {
  const subflowInstances: Record<string, any> = {}
  if (flowProject.componentOverrides) {
    const overridesList = Array.isArray(flowProject.componentOverrides)
      ? flowProject.componentOverrides
      : Object.values(flowProject.componentOverrides)

    for (const ov of overridesList) {
      if (!ov || !ov.packageId || !ov.componentInstanceId) continue
      const docId = ov.id || `subflow_${ov.packageId}_${ov.componentInstanceId}`
      subflowInstances[docId] = {
        packageId: ov.packageId,
        componentInstanceId: ov.componentInstanceId,
        packageVersion: ov.packageVersion,
        entry: ov.entry,
        exit: ov.exit,
        nodes: JSON.parse(JSON.stringify(ov.nodes || [])),
        edges: JSON.parse(JSON.stringify(ov.edges || [])),
        unlocked: true,
        dirty: false,
      }
    }
  }

  const isLegacyV1 = typeof flowProject.version === 'number' && flowProject.version < CURRENT_PROJECT_VERSION
  const boardId = isLegacyV1
    ? flowProject.hardware?.boardId || flowProject.board?.id
    : flowProject.hardware?.boardId

  if (!boardId || typeof boardId !== 'string' || !boardId.trim()) {
    throw new Error('Cannot extract store state: project is missing an explicit hardware.boardId.')
  }

  const targetId = isLegacyV1
    ? flowProject.hardware?.targetId || getDefaultTargetForBoard(boardId)
    : flowProject.hardware?.targetId

  if (!targetId || typeof targetId !== 'string' || !targetId.trim()) {
    throw new Error('Cannot extract store state: v2 project is missing an explicit hardware.targetId.')
  }

  return {
    project: {
      name: flowProject.metadata.name,
      platform: boardId,
      hardware: {
        boardId,
        targetId,
        ...(flowProject.hardware?.customOptions ? { customOptions: flowProject.hardware.customOptions } : {}),
      },
      createdAt: new Date(flowProject.metadata.created).getTime() || Date.now(),
    },
    metadata: flowProject.metadata,
    schemaNodes: flowProject.schema.nodes,
    schemaEdges: flowProject.schema.edges,
    flowNodes: flowProject.flow.nodes,
    flowEdges: flowProject.flow.edges,
    subFlows: flowProject.functions.subFlows,
    componentPackages: flowProject.settings?.componentPackages || {},
    subflowInstances,
    ...(flowProject.dependencies ? { dependencies: flowProject.dependencies } : {}),
    ...(flowProject.build ? { build: flowProject.build } : {}),
  }
}
