import type { CompilerDiagnostic } from '../compiler/diagnostics/types'

/**
 * Flow-IDE Native Project File Format (.flow) Types
 * Specification Version 2 (Phase 5L-A: Project Hardware Contract)
 */

export type FlowProjectFormat = "flow"

export interface ProjectMetadata {
  name: string
  author?: string
  description?: string
  created: string
  modified: string
}

export interface BoardReference {
  id: string
  name?: string
  mcu?: string
  frequency?: string
}

export interface ProjectHardwareConfig {
  boardId: string
  targetId: string
  customOptions?: Record<string, unknown>
}

export interface ProjectDependencyMetadata {
  includes?: string[]
  libraries?: Array<{ name: string; version?: string; source?: string }>
  runtimeRequirements?: string[]
}

export interface ProjectBuildMetadata {
  entrypoint?: string
  toolchain?: {
    framework: string
    compiler: string
    uploadProtocol?: string
  }
  lastManifestGeneratedAt?: string
}

export interface SchemaCanvasData {
  nodes: any[]
  edges: any[]
}

export interface FlowCanvasData {
  nodes: any[]
  edges: any[]
}

export interface FunctionCollection {
  subFlows: Record<string, { nodes: any[]; edges: any[] }>
}

export interface ProjectSettings {
  gridSize?: number
  snapToGrid?: boolean
  componentPackages?: Record<string, any>
  [key: string]: any
}

export interface ProjectComponentOverride {
  id: string
  packageId: string
  componentInstanceId: string
  packageVersion?: string
  entry: string
  exit: string
  nodes: any[]
  edges: any[]
}

export interface FlowProject {
  format: "flow"
  version: number
  metadata: ProjectMetadata
  hardware: ProjectHardwareConfig
  board?: BoardReference // Backward-compatibility shim for v1 imports only
  schema: SchemaCanvasData
  flow: FlowCanvasData
  functions: FunctionCollection
  componentOverrides?: Record<string, ProjectComponentOverride>
  dependencies?: ProjectDependencyMetadata
  build?: ProjectBuildMetadata
  settings: ProjectSettings
}

export interface ProjectValidationResult {
  valid: boolean
  errors: string[]
  warnings?: string[]
  diagnostics?: CompilerDiagnostic[]
}

export interface ImportProjectResult {
  success: boolean
  project?: FlowProject
  legacyUpgraded?: boolean
  errors?: string[]
  warnings?: string[]
  diagnostics?: CompilerDiagnostic[]
}
