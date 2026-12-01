import { FlowProject, ProjectValidationResult } from './types'
import { validateProjectHardware } from './hardwareValidator'
import { getBoard } from '../registry/boards'
import type { CompilerDiagnostic } from '../compiler/diagnostics/types'
import { errorDiagnostic, infoDiagnostic, warningDiagnostic } from '../compiler/diagnostics'

export const CURRENT_PROJECT_VERSION = 2
export const PROJECT_FILE_FORMAT = 'flow'
export const FILE_EXTENSION = '.flow'

export interface LegacyUpgradeResult {
  project: FlowProject
  diagnostics: CompilerDiagnostic[]
}

/**
 * Validates a parsed object against the FlowProject schema specification.
 */
export function validateProjectSchema(data: any): ProjectValidationResult {
  const errors: string[] = []
  const warnings: string[] = []
  const diagnostics: CompilerDiagnostic[] = []

  const pushError = (code: string, message: string) => {
    errors.push(message)
    diagnostics.push(errorDiagnostic('hardware', code, message))
  }

  const pushWarning = (code: string, message: string) => {
    warnings.push(message)
    diagnostics.push(warningDiagnostic('hardware', code, message))
  }

  if (!data || typeof data !== 'object') {
    const message = 'Project data must be a valid non-null object.'
    return {
      valid: false,
      errors: [message],
      warnings: [],
      diagnostics: [errorDiagnostic('hardware', 'PROJECT_INVALID_ROOT', message)],
    }
  }

  // Check format identifier
  if (data.format !== PROJECT_FILE_FORMAT) {
    pushError(
      'PROJECT_INVALID_FORMAT',
      `Invalid format identifier: expected "${PROJECT_FILE_FORMAT}", received "${data.format}".`
    )
  }

  // Check version number
  if (typeof data.version !== 'number') {
    pushError('PROJECT_INVALID_VERSION', 'Project version is missing or not a number.')
  } else if (data.version > CURRENT_PROJECT_VERSION) {
    pushWarning(
      'PROJECT_FUTURE_VERSION',
      `Project version ${data.version} is newer than current IDE version ${CURRENT_PROJECT_VERSION}. Some features may not be supported.`
    )
  }

  // Check metadata section
  if (!data.metadata || typeof data.metadata !== 'object') {
    pushError('PROJECT_METADATA_MISSING', 'Missing metadata section.')
  } else if (!data.metadata.name || typeof data.metadata.name !== 'string') {
    pushError('PROJECT_NAME_MISSING', 'Metadata must include a valid project name.')
  }

  // Check hardware section (Version 2 specification requires explicit hardware; no silent fallbacks)
  const isLegacyV1 = typeof data.version === 'number' && data.version < CURRENT_PROJECT_VERSION
  if (data.hardware && typeof data.hardware === 'object') {
    const hwResult = validateProjectHardware(data.hardware)
    errors.push(...hwResult.errors)
    warnings.push(...hwResult.warnings)
    diagnostics.push(...hwResult.diagnostics)
  } else if (isLegacyV1 && data.board && typeof data.board === 'object' && data.board.id) {
    pushWarning(
      'PROJECT_LEGACY_BOARD_DECLARATION',
      'Project uses legacy v1 "board" declaration instead of explicit "hardware" config. Please upgrade to format v2.'
    )
  } else {
    pushError(
      'PROJECT_HARDWARE_MISSING',
      'Missing hardware configuration section ("hardware: { boardId, targetId }").'
    )
  }

  // Check optional dependencies & build metadata sections
  if (data.dependencies !== undefined) {
    if (typeof data.dependencies !== 'object' || data.dependencies === null || Array.isArray(data.dependencies)) {
      pushError('PROJECT_INVALID_DEPENDENCIES', 'Project "dependencies" metadata must be a valid object.')
    }
  }
  if (data.build !== undefined) {
    if (typeof data.build !== 'object' || data.build === null || Array.isArray(data.build)) {
      pushError('PROJECT_INVALID_BUILD', 'Project "build" metadata must be a valid object.')
    }
  }

  // Check canvas data sections
  if (!data.schema || typeof data.schema !== 'object' || !Array.isArray(data.schema.nodes)) {
    pushError('PROJECT_SCHEMA_INVALID', 'Schema section missing or invalid nodes array.')
  }
  if (!data.flow || typeof data.flow !== 'object' || !Array.isArray(data.flow.nodes)) {
    pushError('PROJECT_FLOW_INVALID', 'Flow section missing or invalid nodes array.')
  }

  // Check functions collection
  if (!data.functions || typeof data.functions !== 'object') {
    pushError('PROJECT_FUNCTIONS_MISSING', 'Missing functions section.')
  }

  // Check componentOverrides if present
  if (data.componentOverrides !== undefined) {
    if (typeof data.componentOverrides !== 'object' || data.componentOverrides === null) {
      pushError('PROJECT_OVERRIDES_INVALID', 'componentOverrides section must be a valid object or map.')
    } else {
      const overridesList = Array.isArray(data.componentOverrides)
        ? data.componentOverrides
        : Object.values(data.componentOverrides)

      overridesList.forEach((ov: any, idx: number) => {
        if (!ov || typeof ov !== 'object') {
          pushError('PROJECT_OVERRIDE_INVALID', `componentOverrides[${idx}] must be a valid object.`)
          return
        }
        if (!ov.packageId || typeof ov.packageId !== 'string') {
          pushError('PROJECT_OVERRIDE_PACKAGE_MISSING', `componentOverrides[${idx}] missing valid packageId.`)
        }
        if (!ov.componentInstanceId || typeof ov.componentInstanceId !== 'string') {
          pushError('PROJECT_OVERRIDE_INSTANCE_MISSING', `componentOverrides[${idx}] missing valid componentInstanceId.`)
        }
        if (!Array.isArray(ov.nodes)) {
          pushError('PROJECT_OVERRIDE_NODES_INVALID', `componentOverrides[${idx}] missing valid nodes array.`)
        }
        if (!Array.isArray(ov.edges)) {
          pushError('PROJECT_OVERRIDE_EDGES_INVALID', `componentOverrides[${idx}] missing valid edges array.`)
        }
        if (!ov.entry || typeof ov.entry !== 'string') {
          pushError('PROJECT_OVERRIDE_ENTRY_MISSING', `componentOverrides[${idx}] missing explicit entry node declaration.`)
        } else if (Array.isArray(ov.nodes) && !ov.nodes.some((n: any) => n.id === ov.entry)) {
          pushError(
            'PROJECT_OVERRIDE_ENTRY_NOT_FOUND',
            `componentOverrides[${idx}] entry node "${ov.entry}" does not exist in nodes.`
          )
        }
        if (!ov.exit || typeof ov.exit !== 'string') {
          pushError('PROJECT_OVERRIDE_EXIT_MISSING', `componentOverrides[${idx}] missing explicit exit node declaration.`)
        } else if (Array.isArray(ov.nodes) && !ov.nodes.some((n: any) => n.id === ov.exit)) {
          pushError(
            'PROJECT_OVERRIDE_EXIT_NOT_FOUND',
            `componentOverrides[${idx}] exit node "${ov.exit}" does not exist in nodes.`
          )
        }
      })
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    diagnostics,
  }
}

/**
 * Normalizes legacy project formats (v1.0, v1.5 JSON dumps, v1 .flow) into FlowProject v2
 * while recording explicit migration diagnostics and never silently defaulting missing hardware to Arduino Uno.
 */
export function upgradeLegacyProjectWithDiagnostics(raw: any): LegacyUpgradeResult {
  const now = new Date().toISOString()
  const diagnostics: CompilerDiagnostic[] = []

  const name = raw?.metadata?.name || raw?.project?.name || raw?.name || 'Untitled Project'
  const rawBoardId: unknown =
    raw?.hardware?.boardId ||
    raw?.project?.platform ||
    raw?.board?.id ||
    raw?.platform

  let boardId = ''
  let targetId = ''

  if (typeof rawBoardId === 'string' && rawBoardId.trim()) {
    boardId = rawBoardId.trim()
    const resolvedBoard = getBoard(boardId)

    const rawTargetId: unknown = raw?.hardware?.targetId || raw?.project?.targetId
    if (typeof rawTargetId === 'string' && rawTargetId.trim()) {
      targetId = rawTargetId.trim()
      diagnostics.push(
        infoDiagnostic(
          'hardware',
          'LEGACY_MIGRATION_UPGRADED',
          `Migrated legacy project to FlowProject v${CURRENT_PROJECT_VERSION} with hardware (${boardId} / ${targetId}).`
        )
      )
    } else if (resolvedBoard?.targetId) {
      targetId = resolvedBoard.targetId
      diagnostics.push(
        warningDiagnostic(
          'hardware',
          'LEGACY_MIGRATION_TARGET_INFERRED',
          `Legacy v1 project omitted targetId; inferred "${targetId}" from board "${resolvedBoard.id}".`
        )
      )
    } else {
      diagnostics.push(
        errorDiagnostic(
          'hardware',
          'LEGACY_MIGRATION_BOARD_UNKNOWN',
          `Legacy project references unrecognized board "${boardId}" without an explicit targetId.`
        )
      )
    }
  } else {
    diagnostics.push(
      errorDiagnostic(
        'hardware',
        'LEGACY_MIGRATION_BOARD_MISSING',
        'Legacy project upgrade could not determine an explicit boardId. Explicit hardware selection is required.'
      )
    )
  }

  const schemaNodes = Array.isArray(raw?.schemaNodes)
    ? raw.schemaNodes
    : Array.isArray(raw?.schema?.nodes)
      ? raw.schema.nodes
      : []
  const schemaEdges = Array.isArray(raw?.schemaEdges)
    ? raw.schemaEdges
    : Array.isArray(raw?.schema?.edges)
      ? raw.schema.edges
      : []

  const flowNodes = Array.isArray(raw?.flowNodes)
    ? raw.flowNodes
    : Array.isArray(raw?.flow?.nodes)
      ? raw.flow.nodes
      : []
  const flowEdges = Array.isArray(raw?.flowEdges)
    ? raw.flowEdges
    : Array.isArray(raw?.flow?.edges)
      ? raw.flow.edges
      : []

  const subFlows = raw?.subFlows || raw?.functions?.subFlows || {}
  const componentPackages = raw?.componentPackages || raw?.settings?.componentPackages || {}
  const componentOverrides = raw?.componentOverrides || {}
  const resolvedBoard = boardId ? getBoard(boardId) : undefined

  const project: FlowProject = {
    format: PROJECT_FILE_FORMAT,
    version: CURRENT_PROJECT_VERSION,
    metadata: {
      name,
      author: raw?.metadata?.author || '',
      description: raw?.metadata?.description || '',
      created:
        raw?.metadata?.created ||
        (raw?.project?.createdAt ? new Date(raw.project.createdAt).toISOString() : now),
      modified: now,
    },
    hardware: {
      boardId,
      targetId,
      ...(raw?.hardware?.customOptions ? { customOptions: raw.hardware.customOptions } : {}),
    },
    ...(boardId
      ? {
          board: {
            id: boardId,
            name: resolvedBoard?.name || raw?.board?.name || boardId,
          },
        }
      : {}),
    schema: {
      nodes: schemaNodes,
      edges: schemaEdges,
    },
    flow: {
      nodes: flowNodes,
      edges: flowEdges,
    },
    functions: {
      subFlows,
    },
    ...(Object.keys(componentOverrides).length > 0 ? { componentOverrides } : {}),
    ...(raw?.dependencies ? { dependencies: raw.dependencies } : {}),
    ...(raw?.build ? { build: raw.build } : {}),
    settings: {
      componentPackages,
    },
  }

  return { project, diagnostics }
}

/**
 * Normalizes legacy project formats (v1.0, v1.5 JSON dumps, v1 .flow) into valid FlowProject v2 structure.
 */
export function upgradeLegacyProject(raw: any): FlowProject {
  return upgradeLegacyProjectWithDiagnostics(raw).project
}
