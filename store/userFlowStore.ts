'use client'

import { create } from 'zustand'
import { 
  Node, Edge, applyNodeChanges, applyEdgeChanges, 
  OnNodesChange, OnEdgesChange 
} from '@xyflow/react'
import { PackageGraphInstance } from '../lib/registry/components/types'
import { getComponentPackage } from '../lib/registry/components'
import { instantiatePackageGraph } from '../lib/packages/packageGraphInstantiator'
import { usePanelStore } from './usePanelStore'
import { ProjectHardwareConfig } from '../lib/project/types'
import { getBoard } from '../lib/registry/boards'
import { getDefaultTargetForBoard } from '../lib/project/hardwareValidator'
import { ensureCanonicalNodeIdentity, isBoardSchemaNode } from './nodeIdentity'

function validatePackage(pkg: {
  packagePins?: Record<string, { signal: string }>
  outputs?: Record<string, { type: string }>
  nodes?: Node[]
}): Array<{ rule: string; message: string; nodeId?: string }> {
  const errors: Array<{ rule: string; message: string; nodeId?: string }> = []
  const packagePins = pkg.packagePins || {}
  const outputs = pkg.outputs || {}
  const nodes = pkg.nodes || []
  const mappedOutputs = new Set<string>()

  nodes.forEach((node: any) => {
    const nodeType = node.data?.nodeType || node.type
    const params = node.data?.params || {}

    if (nodeType === 'return' && (!params.value || String(params.value).trim() === '')) {
      errors.push({
        rule: 'RETURN_WITHOUT_VALUE',
        message: 'Return node must specify a return value.',
        nodeId: node.id,
      })
    }

    if (
      nodeType === 'end' &&
      (params.returnValue !== undefined ||
        params.returnExpression !== undefined ||
        params.outputValue !== undefined)
    ) {
      errors.push({
        rule: 'END_WITH_RETURN_DATA',
        message: 'End node represents flow termination and must not contain return data.',
        nodeId: node.id,
      })
    }

    Object.values(params).forEach((paramValue) => {
      if (typeof paramValue === 'string' && paramValue.startsWith('$')) {
        const pinName = paramValue.substring(1)
        if (!packagePins[pinName]) {
          errors.push({
            rule: 'UNDECLARED_PIN_REFERENCE',
            message: `Reference to undeclared package pin "${pinName}".`,
            nodeId: node.id,
          })
        }
      }
    })

    if (nodeType === 'return' && params.value && outputs[params.value]) {
      mappedOutputs.add(params.value)
    }
    if (nodeType === 'assignment' && params.target && outputs[params.target]) {
      mappedOutputs.add(params.target)
    }
  })

  Object.keys(outputs).forEach((outName) => {
    if (!mappedOutputs.has(outName)) {
      errors.push({
        rule: 'UNMAPPED_PACKAGE_OUTPUT',
        message: `Package output "${outName}" is not mapped/assigned inside the flow.`,
      })
    }
  })

  return errors
}

export interface ProjectConfig {
  name: string
  platform: string
  hardware?: ProjectHardwareConfig
  createdAt: number
}

interface SimState {
  running: boolean
  step: number
  variables: Record<string, unknown>
  currentNodeId: string | null
}

// Sub-flow data: each expandable node (like function) stores its own flow
interface SubFlowData {
  nodes: Node[]
  edges: Edge[]
}

// Component Package data: each component package encapsulates its own internal flow
interface ComponentPackageData {
  id: string
  name: string
  version: string
  packagePins?: Record<string, { signal: string }>
  outputs?: Record<string, { type: string }>
  nodes: Node[]
  edges: Edge[]
  validationErrors?: Array<{ rule: string; message: string; nodeId?: string }>
}

export type DocumentType = 'schema' | 'flow' | 'function' | 'subflow' | 'code' | 'simulator'

export interface BaseWorkspaceDocument {
  id: string
  title: string
  type: DocumentType
  icon?: string
  closable?: boolean
  dirty?: boolean
  targetId?: string
}

export interface SubflowDocument {
  id: string
  title: string
  type: 'subflow'
  packageId: string
  componentInstanceId?: string
  readOnly: boolean
  unlocked?: boolean
  icon?: string
  closable?: boolean
  dirty?: boolean
  targetId?: string
}

export type WorkspaceDocument = BaseWorkspaceDocument | SubflowDocument

interface FlowStore {
  updateFlowNodeData: (id: string, data: Record<string, unknown>) => void
  updateSchemaNodeData: (id: string, data: Record<string, unknown>) => void
  
  // Workspace Documents (Phase 5 Workspace Document & Tab System)
  documents: WorkspaceDocument[]
  activeDocumentId: string
  openDocument: (doc: Partial<WorkspaceDocument> & { id: string; title: string; type: DocumentType }, activate?: boolean) => void
  closeDocument: (id: string) => void
  setActiveDocument: (id: string) => void
  setDocumentDirty: (id: string, dirty: boolean) => void
  createFunctionNode: (preferredName?: string) => string

  // Subflow Document Infrastructure (Phase 5A, 5B, 5D, 5F)
  openSubflowDocument: (params: {
    packageId: string
    title?: string
    componentInstanceId?: string
    readOnly?: boolean
    activate?: boolean
  }) => string
  closeSubflowDocument: (idOrPackageId: string) => void
  isSubflowDocumentOpen: (packageId: string, componentInstanceId?: string) => boolean
  getSubflowDocument: (packageId: string, componentInstanceId?: string) => SubflowDocument | undefined
  unlockSubflowDocument: (docIdOrPackageId: string, componentInstanceId?: string) => void
  saveSubflowOverride: (docIdOrPackageId: string, componentInstanceId?: string) => void
  revertSubflowOverride: (docIdOrPackageId: string, componentInstanceId?: string) => void
  
  // Subflow Graph Instances (Phase 5B, 5D, 5F)
  subflowInstances: Record<string, PackageGraphInstance>
  getSubflowInstance: (packageIdOrDocId: string, componentInstanceId?: string) => PackageGraphInstance | undefined

  // Schema canvas
  schemaNodes: Node[]
  schemaEdges: Edge[]

  // Flow canvas (main flow)
  flowNodes: Node[]
  flowEdges: Edge[]

  // Sub-flow system
  subFlows: Record<string, SubFlowData>
  subFlowStack: string[]  // Stack of node IDs we've navigated into

  // Component Packages
  componentPackages: Record<string, ComponentPackageData>
  activePackageId: string | null

  simState: SimState
  selectedNodeId: string | null
  focusTarget: { id: string; timestamp: number } | null
  project: ProjectConfig | null
  activeCanvas: 'schema' | 'flow'

  // Schema actions
  setSchemaNodes: (nodes: Node[]) => void
  setSchemaEdges: (edges: Edge[]) => void
  addSchemaNode: (node: Node) => void
  deleteSchemaNode: (id: string) => void

  // Flow actions
  setFlowNodes: (nodes: Node[]) => void
  setFlowEdges: (edges: Edge[]) => void
  addFlowNode: (node: Node) => void
  deleteFlowNode: (id: string) => void

  // XYFlow standard change actions
  onFlowNodesChange: OnNodesChange<Node>
  onFlowEdgesChange: OnEdgesChange<Edge>
  onSchemaNodesChange: OnNodesChange<Node>
  onSchemaEdgesChange: OnEdgesChange<Edge>

  // Sub-flow navigation & management
  enterSubFlow: (nodeId: string) => void
  exitSubFlow: () => void
  exitToMainFlow: () => void

  // Component Package navigation & management
  openComponentPackage: (packageId: string) => void
  exitComponentPackage: () => void

  // Get the currently active flow data (respects sub-flow stack)
  getActiveFlowNodes: () => Node[]
  getActiveFlowEdges: () => Edge[]

  // Set active flow data (works on current sub-flow level)
  setActiveFlowNodes: (nodes: Node[]) => void
  setActiveFlowEdges: (edges: Edge[]) => void
  addActiveFlowNode: (node: Node) => void
  deleteActiveFlowNode: (id: string) => void
  onActiveFlowNodesChange: OnNodesChange<Node>
  onActiveFlowEdgesChange: OnEdgesChange<Edge>
  updateActiveFlowNodeData: (id: string, data: Record<string, unknown>) => void
  updateAnyFlowNodeData: (id: string, data: Record<string, unknown>) => void

  // Shared actions
  setSelectedNode: (id: string | null) => void
  focusNodeOnCanvas: (id: string) => void
  setSimState: (state: Partial<SimState>) => void
  setVariable: (name: string, value: unknown) => void
  resetSim: () => void
  setProject: (project: ProjectConfig) => void
  setProjectHardware: (hardware: ProjectHardwareConfig | { boardId: string; targetId?: string }) => void
  setActiveCanvas: (canvas: 'schema' | 'flow') => void
  loadProjectState: (state: {
    project: ProjectConfig
    flowNodes: Node[]
    flowEdges: Edge[]
    schemaNodes: Node[]
    schemaEdges: Edge[]
    subFlows?: Record<string, SubFlowData>
    componentPackages?: Record<string, ComponentPackageData>
    subflowInstances?: Record<string, PackageGraphInstance>
  }) => void

  // Layout states
  showSidebar: boolean
  activeSidebarPanel: 'explorer' | 'components' | 'code' | 'simulation' | 'reverse'
  showGrid: boolean
  showMinimap: boolean
  showProperties: boolean

  toggleSidebar: () => void
  setActiveSidebarPanel: (panel: 'explorer' | 'components' | 'code' | 'simulation' | 'reverse') => void
  toggleSidebarPanel: (panel: 'explorer' | 'components' | 'code' | 'simulation' | 'reverse') => void
  toggleGrid: () => void
  toggleMinimap: () => void
  toggleProperties: () => void

  // Edit actions (Undo, Redo, Copy, Cut, Paste, Delete)
  historyPast: Array<{ nodes: Node[]; edges: Edge[]; canvas: 'schema' | 'flow' }>
  historyFuture: Array<{ nodes: Node[]; edges: Edge[]; canvas: 'schema' | 'flow' }>
  clipboardNode: Node | null
  pushHistory: () => void
  undo: () => void
  redo: () => void
  copySelectedNode: () => void
  cutSelectedNode: () => void
  pasteNode: () => void
  deleteSelectedNode: () => void
}

// Helper: get the current sub-flow key from top of stack
function getCurrentSubFlowId(stack: string[]): string | null {
  return stack.length > 0 ? stack[stack.length - 1] : null
}

const DEFAULT_DOCUMENTS: WorkspaceDocument[] = [
  {
    id: 'schema',
    title: 'Schema Designer',
    type: 'schema',
    icon: '○',
    closable: false,
    dirty: false,
  },
  {
    id: 'main_flow',
    title: 'Main Flow',
    type: 'flow',
    icon: '⚡',
    closable: false,
    dirty: false,
  },
]

export const useFlowStore = create<FlowStore>((set, get) => ({
  documents: DEFAULT_DOCUMENTS,
  activeDocumentId: 'schema',
  schemaNodes: [],
  schemaEdges: [],
  flowNodes: [],
  flowEdges: [],
  subflowInstances: {},
  subFlows: {},
  subFlowStack: [],
  componentPackages: {},
  activePackageId: null,
  selectedNodeId: null,
  focusTarget: null,
  project: null,
  activeCanvas: 'schema',

  setActiveDocument: (id: string) => {
    const s = get()
    const doc = s.documents.find(d => d.id === id) || s.documents[0]
    if (!doc) return

    const canvas = doc.type === 'schema' ? 'schema' : 'flow'

    if (doc.type === 'function' || doc.type === 'subflow') {
      if (doc.targetId) {
        if (s.subFlows[doc.targetId]) {
          if (s.subFlowStack[s.subFlowStack.length - 1] !== doc.targetId) {
            set({ subFlowStack: [doc.targetId], activePackageId: null })
          }
        } else if (s.componentPackages[doc.targetId]) {
          set({ activePackageId: doc.targetId, subFlowStack: [] })
        }
      }
    } else if (doc.type === 'flow') {
      if (s.subFlowStack.length > 0 || s.activePackageId) {
        set({ subFlowStack: [], activePackageId: null })
      }
    }

    set({
      activeDocumentId: doc.id,
      activeCanvas: canvas,
    })
  },

  openDocument: (docInput, activate = true) => {
    const s = get()
    const existing = s.documents.find(d => d.id === docInput.id)
    let newDocs = s.documents

    if (!existing) {
      const newDoc: WorkspaceDocument = {
        id: docInput.id,
        title: docInput.title,
        type: docInput.type,
        icon: docInput.icon,
        closable: docInput.closable !== undefined ? docInput.closable : true,
        dirty: docInput.dirty || false,
        targetId: docInput.targetId,
      }
      newDocs = [...s.documents, newDoc]
    }

    set({ documents: newDocs })
    if (activate) {
      get().setActiveDocument(docInput.id)
    }
  },

  closeDocument: (id: string) => {
    const s = get()
    const targetDoc = s.documents.find(d => d.id === id)
    if (!targetDoc || targetDoc.closable === false) return

    const targetIdx = s.documents.findIndex(d => d.id === id)
    const newDocs = s.documents.filter(d => d.id !== id)

    const newSubflowInstances = { ...s.subflowInstances }
    const instance = s.subflowInstances[id]
    // If instance is NOT unlocked (i.e. pristine viewer graph), clean it up.
    // If it IS unlocked (customized or committed override), preserve it in session state so compiler and future reopens retain it.
    if (instance && !instance.unlocked) {
      delete newSubflowInstances[id]
    }

    let nextActiveId = s.activeDocumentId
    if (s.activeDocumentId === id) {
      const nextDoc = newDocs[Math.max(0, targetIdx - 1)]
      nextActiveId = nextDoc ? nextDoc.id : 'schema'
    }

    set({ 
      documents: newDocs,
      subflowInstances: newSubflowInstances,
    })
    get().setActiveDocument(nextActiveId)
  },

  // ===== SUBFLOW DOCUMENT ACTIONS (PHASE 5A, 5B, 5D, 5F) =====
  openSubflowDocument: (params) => {
    const s = get()
    const { packageId, componentInstanceId, title, readOnly = true, activate = true } = params
    
    // Generate deterministic document ID based on packageId and optional componentInstanceId
    const docId = componentInstanceId 
      ? `subflow_${packageId}_${componentInstanceId}` 
      : `subflow_${packageId}`

    // Check if subflow document already exists
    const existing = s.documents.find(d => d.id === docId)
    
    if (existing) {
      // Document already open: activate if requested, without creating duplicates
      if (activate) {
        get().setActiveDocument(docId)
      }
      return docId
    }

    // Check if an instance override already exists in session state (subflowInstances)
    let graphInstance = s.subflowInstances[docId]
    let isUnlocked = false

    if (!graphInstance) {
      try {
        graphInstance = instantiatePackageGraph({ packageId, componentInstanceId })
      } catch {
        // Package has no internal subflow graph or does not exist — document remains metadata-only
      }
    } else {
      isUnlocked = Boolean(graphInstance.unlocked)
    }

    const pkg = getComponentPackage(packageId)
    const defaultDisplayName = pkg?.metadata?.name || pkg?.name || packageId
    const formattedDefaultTitle = `${defaultDisplayName.replace(/^Ultrasonic\s+/i, '')} Subflow`
    const cleanTitle = (title || formattedDefaultTitle).replace(/^(📦|🔓)\s*/, '')

    // Create new first-class SubflowDocument
    const newDoc: SubflowDocument = {
      id: docId,
      title: cleanTitle,
      type: 'subflow',
      packageId,
      componentInstanceId,
      readOnly: isUnlocked ? false : readOnly,
      unlocked: isUnlocked,
      closable: true,
      dirty: graphInstance?.dirty || false,
      targetId: packageId,
    }

    const nextSubflowInstances = { ...s.subflowInstances }
    if (graphInstance) {
      nextSubflowInstances[docId] = graphInstance
    }

    set({ 
      documents: [...s.documents, newDoc],
      subflowInstances: nextSubflowInstances,
    })

    if (activate) {
      get().setActiveDocument(docId)
    }

    return docId
  },

  closeSubflowDocument: (idOrPackageId) => {
    const s = get()
    const targetDoc = s.documents.find(
      d => d.id === idOrPackageId || (d.type === 'subflow' && (d as SubflowDocument).packageId === idOrPackageId)
    )
    if (targetDoc) {
      get().closeDocument(targetDoc.id)
    }
  },

  isSubflowDocumentOpen: (packageId, componentInstanceId) => {
    const s = get()
    return s.documents.some(d => {
      if (d.type !== 'subflow') return false
      const subDoc = d as SubflowDocument
      if (subDoc.packageId !== packageId) return false
      if (componentInstanceId !== undefined && subDoc.componentInstanceId !== componentInstanceId) return false
      return true
    })
  },

  getSubflowDocument: (packageId, componentInstanceId) => {
    const s = get()
    const found = s.documents.find(d => {
      if (d.type !== 'subflow') return false
      const subDoc = d as SubflowDocument
      if (subDoc.packageId !== packageId) return false
      if (componentInstanceId !== undefined && subDoc.componentInstanceId !== componentInstanceId) return false
      return true
    })
    return found as SubflowDocument | undefined
  },

  getSubflowInstance: (packageIdOrDocId, componentInstanceId) => {
    const s = get()
    let docId = packageIdOrDocId
    if (!docId.startsWith('subflow_')) {
      docId = componentInstanceId
        ? `subflow_${packageIdOrDocId}_${componentInstanceId}`
        : `subflow_${packageIdOrDocId}`
    }
    return s.subflowInstances[docId]
  },

  unlockSubflowDocument: (docIdOrPackageId, componentInstanceId) => {
    const s = get()
    let targetDoc = s.documents.find(d => d.id === docIdOrPackageId && d.type === 'subflow') as SubflowDocument | undefined
    if (!targetDoc) {
      targetDoc = s.documents.find(d => {
        if (d.type !== 'subflow') return false
        const subDoc = d as SubflowDocument
        if (subDoc.packageId !== docIdOrPackageId) return false
        if (componentInstanceId !== undefined && subDoc.componentInstanceId !== componentInstanceId) return false
        return true
      }) as SubflowDocument | undefined
    }
    if (!targetDoc) return

    const docId = targetDoc.id
    const instance = s.subflowInstances[docId]
    if (!instance) return

    const cleanTitle = targetDoc.title.replace(/^(📦|🔓)\s*/, '')
    const updatedDoc: SubflowDocument = {
      ...targetDoc,
      readOnly: false,
      unlocked: true,
      title: cleanTitle,
      icon: 'subflow',
    }

    const updatedInstance: PackageGraphInstance = {
      ...instance,
      unlocked: true,
    }

    set({
      documents: s.documents.map(d => d.id === docId ? updatedDoc : d),
      subflowInstances: {
        ...s.subflowInstances,
        [docId]: updatedInstance,
      },
    })
  },

  saveSubflowOverride: (docIdOrPackageId, componentInstanceId) => {
    const s = get()
    let targetDoc = s.documents.find(d => d.id === docIdOrPackageId && d.type === 'subflow') as SubflowDocument | undefined
    if (!targetDoc) {
      targetDoc = s.documents.find(d => {
        if (d.type !== 'subflow') return false
        const subDoc = d as SubflowDocument
        if (subDoc.packageId !== docIdOrPackageId) return false
        if (componentInstanceId !== undefined && subDoc.componentInstanceId !== componentInstanceId) return false
        return true
      }) as SubflowDocument | undefined
    }

    const docId = targetDoc ? targetDoc.id : (
      docIdOrPackageId.startsWith('subflow_') ? docIdOrPackageId : (
        componentInstanceId ? `subflow_${docIdOrPackageId}_${componentInstanceId}` : `subflow_${docIdOrPackageId}`
      )
    )

    const instance = s.subflowInstances[docId]
    if (!instance) return

    const updatedInstance: PackageGraphInstance = {
      ...instance,
      dirty: false,
    }

    set({
      subflowInstances: {
        ...s.subflowInstances,
        [docId]: updatedInstance,
      },
      documents: s.documents.map(d => d.id === docId ? { ...d, dirty: false } : d),
    })
  },

  revertSubflowOverride: (docIdOrPackageId, componentInstanceId) => {
    const s = get()
    let targetDoc = s.documents.find(d => d.id === docIdOrPackageId && d.type === 'subflow') as SubflowDocument | undefined
    if (!targetDoc) {
      targetDoc = s.documents.find(d => {
        if (d.type !== 'subflow') return false
        const subDoc = d as SubflowDocument
        if (subDoc.packageId !== docIdOrPackageId) return false
        if (componentInstanceId !== undefined && subDoc.componentInstanceId !== componentInstanceId) return false
        return true
      }) as SubflowDocument | undefined
    }

    const docId = targetDoc ? targetDoc.id : (
      docIdOrPackageId.startsWith('subflow_') ? docIdOrPackageId : (
        componentInstanceId ? `subflow_${docIdOrPackageId}_${componentInstanceId}` : `subflow_${docIdOrPackageId}`
      )
    )

    const existingInstance = s.subflowInstances[docId]
    const packageId = targetDoc?.packageId || existingInstance?.packageId || (docId.startsWith('subflow_') ? docId.split('_')[1] : docIdOrPackageId)
    const instId = targetDoc?.componentInstanceId || existingInstance?.componentInstanceId || componentInstanceId

    // Instantiate fresh pristine clone from package template in registry
    let freshInstance: PackageGraphInstance | undefined = undefined
    try {
      freshInstance = instantiatePackageGraph({ packageId, componentInstanceId: instId })
    } catch {
      // Package has no internal subflow graph or does not exist
    }

    const nextSubflowInstances = { ...s.subflowInstances }
    if (freshInstance) {
      freshInstance.unlocked = false
      freshInstance.dirty = false
      nextSubflowInstances[docId] = freshInstance
    } else {
      delete nextSubflowInstances[docId]
    }

    const nextDocs = s.documents.map(d => {
      if (d.id === docId) {
        const cleanTitle = d.title.replace(/^(📦|🔓)\s*/, '')
        const revertedDoc: SubflowDocument = {
          ...(d as SubflowDocument),
          readOnly: true,
          unlocked: false,
          dirty: false,
          title: cleanTitle,
          icon: 'subflow',
        }
        return revertedDoc
      }
      return d
    })

    set({
      subflowInstances: nextSubflowInstances,
      documents: nextDocs,
    })
  },

  setDocumentDirty: (id: string, dirty: boolean) => set((s) => ({
    documents: s.documents.map(d => d.id === id ? { ...d, dirty } : d)
  })),

  createFunctionNode: (preferredName?: string) => {
    get().pushHistory()
    const s = get()
    const existingFnCount = s.flowNodes.filter(n => (n.data as any)?.nodeType === 'function').length
    const fnName = preferredName || `myFunction_${existingFnCount + 1}`
    const fnNodeId = `node_fn_${Date.now()}`

    const newFnNode: Node = {
      id: fnNodeId,
      type: 'baseNode',
      position: {
        x: 250 + (existingFnCount % 5) * 40,
        y: 150 + (existingFnCount % 5) * 60,
      },
      data: {
        label: `${fnName}()`,
        nodeType: 'function',
        icon: '{}',
        params: {
          name: fnName,
          returnType: 'int',
          inputs: [],
          outputs: [{ name: 'return', type: 'int' }],
          parameters: [],
        },
      },
    }

    const subFlows = {
      ...s.subFlows,
      [fnNodeId]: {
        nodes: [
          {
            id: `${fnNodeId}-start`,
            type: 'baseNode',
            position: { x: 100, y: 200 },
            data: { label: `${fnName}() Start`, nodeType: 'start', icon: '▶', params: {} },
          },
          {
            id: `${fnNodeId}-end`,
            type: 'baseNode',
            position: { x: 600, y: 200 },
            data: { label: `Return`, nodeType: 'end', icon: '⬛', params: {} },
          },
        ],
        edges: [],
      },
    }

    set({
      flowNodes: [...s.flowNodes, newFnNode],
      subFlows,
    })

    get().openDocument({
      id: `subflow_${fnNodeId}`,
      title: `${fnName}()`,
      type: 'function',
      targetId: fnNodeId,
    }, false)

    return fnNodeId
  },
  simState: {
    running: false,
    step: 0,
    variables: {},
    currentNodeId: null,
  },
  showSidebar: true,
  activeSidebarPanel: 'explorer',
  showGrid: true,
  showMinimap: true,
  showProperties: true,

  toggleSidebar: () => {
    usePanelStore.getState().togglePanel('sidebar')
    const isVisible = usePanelStore.getState().panels.sidebar.isVisible
    return set({ showSidebar: isVisible })
  },
  setActiveSidebarPanel: (panel) => {
    usePanelStore.getState().showPanel('sidebar')
    return set({ activeSidebarPanel: panel, showSidebar: true })
  },
  toggleSidebarPanel: (panel) => set((s) => {
    const isVisible = usePanelStore.getState().panels.sidebar.isVisible
    if (isVisible && s.activeSidebarPanel === panel) {
      usePanelStore.getState().hidePanel('sidebar')
      return { showSidebar: false }
    }
    usePanelStore.getState().showPanel('sidebar')
    return { showSidebar: true, activeSidebarPanel: panel }
  }),
  toggleGrid: () => set((s) => ({ showGrid: !s.showGrid })),
  toggleMinimap: () => set((s) => ({ showMinimap: !s.showMinimap })),
  toggleProperties: () => {
    usePanelStore.getState().togglePanel('properties')
    const isVisible = usePanelStore.getState().panels.properties.isVisible
    return set({ showProperties: isVisible })
  },

  updateFlowNodeData: (id, data) => set((s) => {
    const fnName = (data.params as any)?.name || (data as any)?.label
    const cleanFnName = fnName ? String(fnName).replace(/\(\)$/, '') : null
    const newDocs = cleanFnName ? s.documents.map(d => {
      if (d.targetId === id || d.id === `subflow_${id}`) {
        return { ...d, title: `ƒ ${cleanFnName}` }
      }
      return d
    }) : s.documents

    return {
      flowNodes: s.flowNodes.map(n => n.id === id ? { ...n, data } : n),
      documents: newDocs,
    }
  }),
  updateSchemaNodeData: (id, data) => set((s) => ({
    schemaNodes: s.schemaNodes.map(n => n.id === id ? { ...n, data } : n)
  })),

  setSchemaNodes: (schemaNodes) => set({ schemaNodes }),
  setSchemaEdges: (schemaEdges) => set({ schemaEdges }),
  addSchemaNode: (node) => {
    get().pushHistory();
    set((s) => {
      const normalizedNode = isBoardSchemaNode(node)
        ? node
        : ensureCanonicalNodeIdentity(node, s.schemaNodes)
      return { schemaNodes: [...s.schemaNodes, normalizedNode] }
    });
  },
  deleteSchemaNode: (id) => {
    get().pushHistory();
    set((s) => ({
      schemaNodes: s.schemaNodes.filter(n => n.id !== id),
      schemaEdges: s.schemaEdges.filter(e => e.source !== id && e.target !== id),
    }));
  },

  setFlowNodes: (flowNodes) => set({ flowNodes }),
  setFlowEdges: (flowEdges) => set({ flowEdges }),
  addFlowNode: (node) => {
    get().pushHistory();
    set((s) => {
      const normalizedNode = ensureCanonicalNodeIdentity(node, s.flowNodes)
      return { flowNodes: [...s.flowNodes, normalizedNode] }
    });
  },
  deleteFlowNode: (id) => {
    get().pushHistory();
    set((s) => ({
      flowNodes: s.flowNodes.filter(n => n.id !== id),
      flowEdges: s.flowEdges.filter(e => e.source !== id && e.target !== id),
      subFlows: (() => {
        const copy = { ...s.subFlows }
        delete copy[id]
        return copy
      })(),
    }));
  },

  // Apply change handlers directly in the store, avoiding stale closure references
  onFlowNodesChange: (changes) => set((s) => ({
    flowNodes: applyNodeChanges(changes, s.flowNodes)
  })),
  onFlowEdgesChange: (changes) => set((s) => ({
    flowEdges: applyEdgeChanges(changes, s.flowEdges)
  })),
  onSchemaNodesChange: (changes) => set((s) => ({
    schemaNodes: applyNodeChanges(changes, s.schemaNodes)
  })),
  onSchemaEdgesChange: (changes) => set((s) => ({
    schemaEdges: applyEdgeChanges(changes, s.schemaEdges)
  })),

  // ===== SUB-FLOW NAVIGATION =====
  enterSubFlow: (nodeId: string) => {
    const s = get()
    let parentNode = s.flowNodes.find(n => n.id === nodeId)
    if (!parentNode) {
      for (const sfId of Object.keys(s.subFlows)) {
        const found = s.subFlows[sfId].nodes.find(n => n.id === nodeId)
        if (found) {
          parentNode = found
          break
        }
      }
    }
    const isSimpleLoop = (parentNode?.data as any)?.nodeType === 'simple_loop'
    const fnName = (parentNode?.data as any)?.params?.name || (isSimpleLoop ? 'myLoop' : 'myFn')

    const existing = s.subFlows[nodeId]
    if (!existing) {
      const subFlows = {
        ...s.subFlows,
        [nodeId]: {
          nodes: [
            {
              id: `${nodeId}-start`,
              type: 'baseNode',
              position: { x: 100, y: 200 },
              data: {
                label: isSimpleLoop ? `${fnName} Start` : `${fnName}() Start`,
                nodeType: 'start',
                icon: '▶',
                params: {},
              },
            },
            {
              id: `${nodeId}-end`,
              type: 'baseNode',
              position: { x: 600, y: 200 },
              data: {
                label: isSimpleLoop ? 'Loop End' : 'Return',
                nodeType: 'end',
                icon: '⬛',
                params: {},
              },
            },
          ],
          edges: [],
        }
      }
      set({
        subFlows,
        subFlowStack: [...s.subFlowStack, nodeId],
        selectedNodeId: null,
      })
    } else {
      set({
        subFlowStack: [...s.subFlowStack, nodeId],
        selectedNodeId: null,
      })
    }

    get().openDocument({
      id: `subflow_${nodeId}`,
      title: `ƒ ${fnName}`,
      type: 'function',
      targetId: nodeId,
    })
  },

  exitSubFlow: () => set((s) => {
    if (s.subFlowStack.length === 0) return s
    return {
      subFlowStack: s.subFlowStack.slice(0, -1),
      selectedNodeId: null,
    }
  }),

  exitToMainFlow: () => set({
    subFlowStack: [],
    selectedNodeId: null,
  }),

  // ===== COMPONENT PACKAGE NAVIGATION =====
  openComponentPackage: (packageId: string) => {
    const s = get()
    let pkg = s.componentPackages[packageId]
    if (!pkg) {
      const canonical = getComponentPackage(packageId)
      if (canonical) {
        const packagePins: Record<string, { signal: string }> = {}
        if (Array.isArray(canonical.pins)) {
          for (const p of canonical.pins) {
            if (p?.id) packagePins[p.id] = { signal: p.signal }
          }
        }
        const outputs: Record<string, { type: string }> = {}
        if (Array.isArray(canonical.outputs)) {
          for (const o of canonical.outputs) {
            if (o?.id) outputs[o.id] = { type: o.type }
          }
        }
        let nodes: Node[] = []
        let edges: Edge[] = []
        try {
          const inst = instantiatePackageGraph({ packageId })
          nodes = inst.nodes as Node[]
          edges = inst.edges as Edge[]
        } catch {
          nodes = []
          edges = []
        }
        pkg = {
          id: canonical.metadata?.id || canonical.id || packageId,
          name: canonical.metadata?.name || canonical.name || packageId,
          version: (canonical.metadata as { version?: string } | undefined)?.version || '2.0',
          packagePins,
          outputs,
          nodes,
          edges,
          validationErrors: [],
        }
        pkg.validationErrors = validatePackage(pkg)
      } else {
        pkg = {
          id: packageId,
          name: packageId,
          version: '2.0',
          packagePins: {},
          outputs: {},
          nodes: [],
          edges: [],
          validationErrors: [],
        }
      }
    }

    set({
      componentPackages: {
        ...s.componentPackages,
        [packageId]: pkg,
      },
      activePackageId: packageId,
      subFlowStack: [],
      selectedNodeId: null,
    })

    get().openDocument({
      id: `pkg_${packageId}`,
      title: `📦 ${packageId}`,
      type: 'subflow',
      targetId: packageId,
    })
  },

  exitComponentPackage: () => set({
    activePackageId: null,
    activeCanvas: 'schema',
    selectedNodeId: null,
  }),

  // ===== ACTIVE FLOW RESOLUTION =====
  // These getters resolve the currently visible flow based on workspace document, sub-flow stack, and package context
  getActiveFlowNodes: () => {
    const s = get()
    const activeDoc = s.documents.find(d => d.id === s.activeDocumentId)
    if (activeDoc?.type === 'subflow') {
      const subInstance = s.subflowInstances[activeDoc.id]
      if (subInstance) {
        return subInstance.nodes
      }
    }
    if (s.activePackageId && s.componentPackages[s.activePackageId]) {
      return s.componentPackages[s.activePackageId].nodes
    }
    const currentId = getCurrentSubFlowId(s.subFlowStack)
    if (currentId && s.subFlows[currentId]) {
      return s.subFlows[currentId].nodes
    }
    return s.flowNodes
  },

  getActiveFlowEdges: () => {
    const s = get()
    const activeDoc = s.documents.find(d => d.id === s.activeDocumentId)
    if (activeDoc?.type === 'subflow') {
      const subInstance = s.subflowInstances[activeDoc.id]
      if (subInstance) {
        return subInstance.edges
      }
    }
    if (s.activePackageId && s.componentPackages[s.activePackageId]) {
      return s.componentPackages[s.activePackageId].edges
    }
    const currentId = getCurrentSubFlowId(s.subFlowStack)
    if (currentId && s.subFlows[currentId]) {
      return s.subFlows[currentId].edges
    }
    return s.flowEdges
  },

  // Set/modify the currently active flow (auto-routes to unlocked subflow, sub-flow, or package if active)
  setActiveFlowNodes: (nodes) => set((s) => {
    const activeDoc = s.documents.find(d => d.id === s.activeDocumentId)
    if (activeDoc?.type === 'subflow') {
      const subInstance = s.subflowInstances[activeDoc.id]
      if (subInstance && subInstance.unlocked) {
        return {
          subflowInstances: {
            ...s.subflowInstances,
            [activeDoc.id]: { ...subInstance, nodes, dirty: true }
          },
          documents: s.documents.map(d => d.id === activeDoc.id ? { ...d, dirty: true } : d)
        }
      }
      return s
    }
    if (s.activePackageId && s.componentPackages[s.activePackageId]) {
      const activePkg = s.componentPackages[s.activePackageId]
      const updatedPkg = { ...activePkg, nodes }
      updatedPkg.validationErrors = validatePackage(updatedPkg)
      return {
        componentPackages: {
          ...s.componentPackages,
          [s.activePackageId]: updatedPkg
        }
      }
    }
    const currentId = getCurrentSubFlowId(s.subFlowStack)
    if (currentId) {
      return {
        subFlows: {
          ...s.subFlows,
          [currentId]: { ...s.subFlows[currentId], nodes },
        }
      }
    }
    return { flowNodes: nodes }
  }),

  setActiveFlowEdges: (edges) => set((s) => {
    const activeDoc = s.documents.find(d => d.id === s.activeDocumentId)
    if (activeDoc?.type === 'subflow') {
      const subInstance = s.subflowInstances[activeDoc.id]
      if (subInstance && subInstance.unlocked) {
        return {
          subflowInstances: {
            ...s.subflowInstances,
            [activeDoc.id]: { ...subInstance, edges, dirty: true }
          },
          documents: s.documents.map(d => d.id === activeDoc.id ? { ...d, dirty: true } : d)
        }
      }
      return s
    }
    if (s.activePackageId && s.componentPackages[s.activePackageId]) {
      const activePkg = s.componentPackages[s.activePackageId]
      const updatedPkg = { ...activePkg, edges }
      updatedPkg.validationErrors = validatePackage(updatedPkg)
      return {
        componentPackages: {
          ...s.componentPackages,
          [s.activePackageId]: updatedPkg
        }
      }
    }
    const currentId = getCurrentSubFlowId(s.subFlowStack)
    if (currentId) {
      return {
        subFlows: {
          ...s.subFlows,
          [currentId]: { ...s.subFlows[currentId], edges },
        }
      }
    }
    return { flowEdges: edges }
  }),

  addActiveFlowNode: (node) => set((s) => {
    const activeDoc = s.documents.find(d => d.id === s.activeDocumentId)
    if (activeDoc?.type === 'subflow') {
      const subInstance = s.subflowInstances[activeDoc.id]
      if (subInstance && subInstance.unlocked) {
        const normalizedNode = ensureCanonicalNodeIdentity(node, subInstance.nodes)
        return {
          subflowInstances: {
            ...s.subflowInstances,
            [activeDoc.id]: { ...subInstance, nodes: [...subInstance.nodes, normalizedNode], dirty: true }
          },
          documents: s.documents.map(d => d.id === activeDoc.id ? { ...d, dirty: true } : d)
        }
      }
      return s
    }
    if (s.activePackageId && s.componentPackages[s.activePackageId]) {
      const activePkg = s.componentPackages[s.activePackageId]
      const normalizedNode = ensureCanonicalNodeIdentity(node, activePkg.nodes)
      const updatedPkg = { ...activePkg, nodes: [...activePkg.nodes, normalizedNode] }
      updatedPkg.validationErrors = validatePackage(updatedPkg)
      return {
        componentPackages: {
          ...s.componentPackages,
          [s.activePackageId]: updatedPkg
        }
      }
    }
    const currentId = getCurrentSubFlowId(s.subFlowStack)
    if (currentId) {
      const sf = s.subFlows[currentId] || { nodes: [], edges: [] }
      const normalizedNode = ensureCanonicalNodeIdentity(node, sf.nodes)
      return {
        subFlows: {
          ...s.subFlows,
          [currentId]: { ...sf, nodes: [...sf.nodes, normalizedNode] },
        }
      }
    }
    const normalizedNode = ensureCanonicalNodeIdentity(node, s.flowNodes)
    return { flowNodes: [...s.flowNodes, normalizedNode] }
  }),

  deleteActiveFlowNode: (id) => set((s) => {
    const activeDoc = s.documents.find(d => d.id === s.activeDocumentId)
    if (activeDoc?.type === 'subflow') {
      const subInstance = s.subflowInstances[activeDoc.id]
      if (subInstance && subInstance.unlocked) {
        return {
          subflowInstances: {
            ...s.subflowInstances,
            [activeDoc.id]: {
              ...subInstance,
              nodes: subInstance.nodes.filter(n => n.id !== id),
              edges: subInstance.edges.filter(e => e.source !== id && e.target !== id),
              dirty: true,
            }
          },
          documents: s.documents.map(d => d.id === activeDoc.id ? { ...d, dirty: true } : d)
        }
      }
      return s
    }
    if (s.activePackageId && s.componentPackages[s.activePackageId]) {
      const activePkg = s.componentPackages[s.activePackageId]
      const updatedPkg = {
        ...activePkg,
        nodes: activePkg.nodes.filter(n => n.id !== id),
        edges: activePkg.edges.filter(e => e.source !== id && e.target !== id),
      }
      updatedPkg.validationErrors = validatePackage(updatedPkg)
      return {
        componentPackages: {
          ...s.componentPackages,
          [s.activePackageId]: updatedPkg
        }
      }
    }
    const currentId = getCurrentSubFlowId(s.subFlowStack)
    if (currentId) {
      const sf = s.subFlows[currentId] || { nodes: [], edges: [] }
      return {
        subFlows: {
          ...s.subFlows,
          [currentId]: {
            nodes: sf.nodes.filter(n => n.id !== id),
            edges: sf.edges.filter(e => e.source !== id && e.target !== id),
          },
        }
      }
    }
    return {
      flowNodes: s.flowNodes.filter(n => n.id !== id),
      flowEdges: s.flowEdges.filter(e => e.source !== id && e.target !== id),
    }
  }),

  onActiveFlowNodesChange: (changes) => set((s) => {
    const activeDoc = s.documents.find(d => d.id === s.activeDocumentId)
    if (activeDoc?.type === 'subflow') {
      const subInstance = s.subflowInstances[activeDoc.id]
      if (subInstance) {
        if (subInstance.unlocked) {
          const hasMutatingChanges = changes.some(c => c.type !== 'select')
          return {
            subflowInstances: {
              ...s.subflowInstances,
              [activeDoc.id]: {
                ...subInstance,
                nodes: applyNodeChanges(changes, subInstance.nodes),
                dirty: subInstance.dirty || hasMutatingChanges,
              }
            },
            documents: hasMutatingChanges 
              ? s.documents.map(d => d.id === activeDoc.id ? { ...d, dirty: true } : d)
              : s.documents
          }
        } else {
          // Read-only subflow: allow selection changes only, discard mutations
          const selectionChanges = changes.filter(c => c.type === 'select')
          if (selectionChanges.length > 0) {
            return {
              subflowInstances: {
                ...s.subflowInstances,
                [activeDoc.id]: {
                  ...subInstance,
                  nodes: applyNodeChanges(selectionChanges, subInstance.nodes),
                }
              }
            }
          }
        }
      }
      return s
    }
    if (s.activePackageId && s.componentPackages[s.activePackageId]) {
      const activePkg = s.componentPackages[s.activePackageId]
      const updatedPkg = { ...activePkg, nodes: applyNodeChanges(changes, activePkg.nodes) }
      updatedPkg.validationErrors = validatePackage(updatedPkg)
      return {
        componentPackages: {
          ...s.componentPackages,
          [s.activePackageId]: updatedPkg
        }
      }
    }
    const currentId = getCurrentSubFlowId(s.subFlowStack)
    if (currentId) {
      const sf = s.subFlows[currentId] || { nodes: [], edges: [] }
      return {
        subFlows: {
          ...s.subFlows,
          [currentId]: { ...sf, nodes: applyNodeChanges(changes, sf.nodes) },
        }
      }
    }
    return { flowNodes: applyNodeChanges(changes, s.flowNodes) }
  }),

  onActiveFlowEdgesChange: (changes) => set((s) => {
    const activeDoc = s.documents.find(d => d.id === s.activeDocumentId)
    if (activeDoc?.type === 'subflow') {
      const subInstance = s.subflowInstances[activeDoc.id]
      if (subInstance) {
        if (subInstance.unlocked) {
          const hasMutatingChanges = changes.some(c => c.type !== 'select')
          return {
            subflowInstances: {
              ...s.subflowInstances,
              [activeDoc.id]: {
                ...subInstance,
                edges: applyEdgeChanges(changes, subInstance.edges),
                dirty: subInstance.dirty || hasMutatingChanges,
              }
            },
            documents: hasMutatingChanges 
              ? s.documents.map(d => d.id === activeDoc.id ? { ...d, dirty: true } : d)
              : s.documents
          }
        } else {
          // Read-only subflow: allow selection changes only
          const selectionChanges = changes.filter(c => c.type === 'select')
          if (selectionChanges.length > 0) {
            return {
              subflowInstances: {
                ...s.subflowInstances,
                [activeDoc.id]: {
                  ...subInstance,
                  edges: applyEdgeChanges(selectionChanges, subInstance.edges),
                }
              }
            }
          }
        }
      }
      return s
    }
    if (s.activePackageId && s.componentPackages[s.activePackageId]) {
      const activePkg = s.componentPackages[s.activePackageId]
      const updatedPkg = { ...activePkg, edges: applyEdgeChanges(changes, activePkg.edges) }
      updatedPkg.validationErrors = validatePackage(updatedPkg)
      return {
        componentPackages: {
          ...s.componentPackages,
          [s.activePackageId]: updatedPkg
        }
      }
    }
    const currentId = getCurrentSubFlowId(s.subFlowStack)
    if (currentId) {
      const sf = s.subFlows[currentId] || { nodes: [], edges: [] }
      return {
        subFlows: {
          ...s.subFlows,
          [currentId]: { ...sf, edges: applyEdgeChanges(changes, sf.edges) },
        }
      }
    }
    return { flowEdges: applyEdgeChanges(changes, s.flowEdges) }
  }),

  updateActiveFlowNodeData: (id, data) => set((s) => {
    const activeDoc = s.documents.find(d => d.id === s.activeDocumentId)
    if (activeDoc?.type === 'subflow') {
      const subInstance = s.subflowInstances[activeDoc.id]
      if (subInstance && subInstance.unlocked) {
        return {
          subflowInstances: {
            ...s.subflowInstances,
            [activeDoc.id]: {
              ...subInstance,
              nodes: subInstance.nodes.map(n => n.id === id ? { ...n, data } : n),
              dirty: true,
            }
          },
          documents: s.documents.map(d => d.id === activeDoc.id ? { ...d, dirty: true } : d)
        }
      }
      return s
    }
    if (s.activePackageId && s.componentPackages[s.activePackageId]) {
      const activePkg = s.componentPackages[s.activePackageId]
      const updatedPkg = {
        ...activePkg,
        nodes: activePkg.nodes.map(n => n.id === id ? { ...n, data } : n),
      }
      updatedPkg.validationErrors = validatePackage(updatedPkg)
      return {
        componentPackages: {
          ...s.componentPackages,
          [s.activePackageId]: updatedPkg
        }
      }
    }
    const currentId = getCurrentSubFlowId(s.subFlowStack)
    if (currentId) {
      const sf = s.subFlows[currentId] || { nodes: [], edges: [] }
      return {
        subFlows: {
          ...s.subFlows,
          [currentId]: {
            ...sf,
            nodes: sf.nodes.map(n => n.id === id ? { ...n, data } : n),
          },
        }
      }
    }
    return {
      flowNodes: s.flowNodes.map(n => n.id === id ? { ...n, data } : n)
    }
  }),

  updateAnyFlowNodeData: (id, data) => set((s) => {
    const fnName = (data.params as any)?.name || (data as any)?.label
    const cleanFnName = fnName ? String(fnName).replace(/\(\)$/, '') : null
    const newDocs = cleanFnName ? s.documents.map(d => {
      if (d.targetId === id || d.id === `subflow_${id}`) {
        return { ...d, title: `ƒ ${cleanFnName}` }
      }
      return d
    }) : s.documents

    let updated = false
    const nextFlowNodes = s.flowNodes.map(n => {
      if (n.id === id) { updated = true; return { ...n, data } }
      return n
    })

    if (updated) {
      return { flowNodes: nextFlowNodes, documents: newDocs }
    }

    const nextSubFlows = { ...s.subFlows }
    let subFlowUpdated = false
    for (const sfId of Object.keys(nextSubFlows)) {
      const sf = nextSubFlows[sfId]
      const nextNodes = sf.nodes.map(n => {
        if (n.id === id) { subFlowUpdated = true; return { ...n, data } }
        return n
      })
      if (subFlowUpdated) {
        nextSubFlows[sfId] = { ...sf, nodes: nextNodes }
        break
      }
    }

    if (subFlowUpdated) {
      return { subFlows: nextSubFlows, documents: newDocs }
    }

    const nextPackages = { ...s.componentPackages }
    let packageUpdated = false
    for (const pkgId of Object.keys(nextPackages)) {
      const pkg = nextPackages[pkgId]
      const nextNodes = pkg.nodes.map(n => {
        if (n.id === id) { packageUpdated = true; return { ...n, data } }
        return n
      })
      if (packageUpdated) {
        nextPackages[pkgId] = { ...pkg, nodes: nextNodes }
        nextPackages[pkgId].validationErrors = validatePackage(nextPackages[pkgId])
        break
      }
    }

    if (packageUpdated) {
      return { componentPackages: nextPackages, documents: newDocs }
    }

    const nextSubflowInstances = { ...s.subflowInstances }
    let subflowInstUpdated = false
    for (const docId of Object.keys(nextSubflowInstances)) {
      const inst = nextSubflowInstances[docId]
      if (inst.unlocked) {
        const nextNodes = inst.nodes.map(n => {
          if (n.id === id) { subflowInstUpdated = true; return { ...n, data } }
          return n
        })
        if (subflowInstUpdated) {
          nextSubflowInstances[docId] = { ...inst, nodes: nextNodes, dirty: true }
          return {
            subflowInstances: nextSubflowInstances,
            documents: s.documents.map(d => d.id === docId ? { ...d, dirty: true } : d)
          }
        }
      }
    }

    return s
  }),

  setSelectedNode: (id) => set({ selectedNodeId: id }),
  focusNodeOnCanvas: (id) => set({
    selectedNodeId: id,
    focusTarget: { id, timestamp: Date.now() },
  }),
  setSimState: (state) => set((s) => ({ simState: { ...s.simState, ...state } })),
  setVariable: (name, value) => set((s) => ({
    simState: { ...s.simState, variables: { ...s.simState.variables, [name]: value } }
  })),
  resetSim: () => set((s) => ({
    simState: { ...s.simState, running: false, step: 0, variables: {}, currentNodeId: null }
  })),
  setProject: (rawProject) => set((s) => {
    if (!rawProject) return { project: null }
    const rawAny = rawProject as unknown as Record<string, any>
    const rawBoardId =
      rawAny.hardware?.boardId ||
      rawAny.platform ||
      (typeof rawAny.board === 'string' ? rawAny.board : rawAny.board?.id) ||
      s.project?.hardware?.boardId ||
      s.project?.platform ||
      ''
    const boardDef = rawBoardId ? getBoard(rawBoardId) : undefined
    const resolvedBoardId = boardDef?.id || rawBoardId
    let resolvedTargetId: string | undefined =
      rawAny.hardware?.targetId || s.project?.hardware?.targetId
    if (!resolvedTargetId && boardDef) {
      try {
        resolvedTargetId = getDefaultTargetForBoard(boardDef.id)
      } catch {
        resolvedTargetId = undefined
      }
    }

    const normalizedProject: ProjectConfig = {
      name: rawProject.name || s.project?.name || 'Untitled Project',
      platform: resolvedBoardId,
      ...(resolvedBoardId && resolvedTargetId
        ? {
            hardware: {
              boardId: resolvedBoardId,
              targetId: resolvedTargetId,
              ...(rawAny.hardware?.customOptions ? { customOptions: rawAny.hardware.customOptions } : {}),
            },
          }
        : rawAny.hardware
          ? { hardware: rawAny.hardware }
          : {}),
      createdAt: rawProject.createdAt || s.project?.createdAt || Date.now(),
    }

    let nextSchemaNodes = s.schemaNodes
    const hasBoardNode = s.schemaNodes.some(isBoardSchemaNode)
    if (!hasBoardNode && boardDef && resolvedTargetId) {
      nextSchemaNodes = [
        {
          id: 'board',
          type: 'boardNode',
          position: { x: 300, y: 80 },
          data: {
            label: boardDef.name,
            boardId: boardDef.id,
            targetId: resolvedTargetId,
          },
          draggable: true,
        },
        ...s.schemaNodes,
      ]
    } else if (hasBoardNode && boardDef && resolvedTargetId) {
      nextSchemaNodes = s.schemaNodes.map(n =>
        isBoardSchemaNode(n)
          ? {
              ...n,
              data: {
                ...(n.data || {}),
                boardId: (n.data as any)?.boardId || boardDef.id,
                targetId: (n.data as any)?.targetId || resolvedTargetId,
              },
            }
          : n
      )
    }

    return {
      project: normalizedProject,
      schemaNodes: nextSchemaNodes,
    }
  }),
  setProjectHardware: (hw) => set((s) => {
    if (!s.project) return s
    const requestedBoardId = hw.boardId || s.project.hardware?.boardId || s.project.platform
    if (!requestedBoardId) return s
    const boardDef = getBoard(requestedBoardId)
    const resolvedBoardId = boardDef ? boardDef.id : requestedBoardId
    let targetId = hw.targetId || s.project.hardware?.targetId
    if (!targetId && boardDef) {
      try {
        targetId = getDefaultTargetForBoard(resolvedBoardId)
      } catch {
        targetId = undefined
      }
    }
    if (!targetId) return s

    const nextSchemaNodes = s.schemaNodes.map(n =>
      isBoardSchemaNode(n)
        ? {
            ...n,
            type: 'boardNode',
            data: {
              ...(n.data || {}),
              label: boardDef?.name || resolvedBoardId,
              boardId: resolvedBoardId,
              targetId,
            },
          }
        : n
    )

    return {
      project: {
        ...s.project,
        platform: resolvedBoardId,
        hardware: {
          boardId: resolvedBoardId,
          targetId,
          ...((hw as any).customOptions ? { customOptions: (hw as any).customOptions } : {}),
        }
      },
      schemaNodes: nextSchemaNodes,
    }
  }),
  setActiveCanvas: (canvas) => set({ activeCanvas: canvas }),

  // Edit actions implementation
  historyPast: [],
  historyFuture: [],
  clipboardNode: null,

  pushHistory: () => set((s) => {
    const newSnapshot = {
      flowNodes: JSON.parse(JSON.stringify(s.flowNodes)),
      flowEdges: JSON.parse(JSON.stringify(s.flowEdges)),
      schemaNodes: JSON.parse(JSON.stringify(s.schemaNodes)),
      schemaEdges: JSON.parse(JSON.stringify(s.schemaEdges)),
      subFlows: JSON.parse(JSON.stringify(s.subFlows)),
      componentPackages: JSON.parse(JSON.stringify(s.componentPackages)),
      activeCanvas: s.activeCanvas
    };

    const past = [...s.historyPast, newSnapshot as any].slice(-40);
    return { historyPast: past, historyFuture: [] };
  }),

  undo: () => set((s) => {
    if (s.historyPast.length === 0) return s;
    const past = [...s.historyPast];
    const previous: any = past.pop()!;

    const currentSnapshot = {
      flowNodes: JSON.parse(JSON.stringify(s.flowNodes)),
      flowEdges: JSON.parse(JSON.stringify(s.flowEdges)),
      schemaNodes: JSON.parse(JSON.stringify(s.schemaNodes)),
      schemaEdges: JSON.parse(JSON.stringify(s.schemaEdges)),
      subFlows: JSON.parse(JSON.stringify(s.subFlows)),
      componentPackages: JSON.parse(JSON.stringify(s.componentPackages)),
      activeCanvas: s.activeCanvas
    };

    const future = [currentSnapshot as any, ...s.historyFuture];

    return {
      flowNodes: previous.flowNodes || s.flowNodes,
      flowEdges: previous.flowEdges || s.flowEdges,
      schemaNodes: previous.schemaNodes || s.schemaNodes,
      schemaEdges: previous.schemaEdges || s.schemaEdges,
      subFlows: previous.subFlows || s.subFlows,
      componentPackages: previous.componentPackages || s.componentPackages,
      historyPast: past,
      historyFuture: future,
    };
  }),

  redo: () => set((s) => {
    if (s.historyFuture.length === 0) return s;
    const future = [...s.historyFuture];
    const next: any = future.shift()!;

    const currentSnapshot = {
      flowNodes: JSON.parse(JSON.stringify(s.flowNodes)),
      flowEdges: JSON.parse(JSON.stringify(s.flowEdges)),
      schemaNodes: JSON.parse(JSON.stringify(s.schemaNodes)),
      schemaEdges: JSON.parse(JSON.stringify(s.schemaEdges)),
      subFlows: JSON.parse(JSON.stringify(s.subFlows)),
      componentPackages: JSON.parse(JSON.stringify(s.componentPackages)),
      activeCanvas: s.activeCanvas
    };

    const past = [...s.historyPast, currentSnapshot as any];

    return {
      flowNodes: next.flowNodes || s.flowNodes,
      flowEdges: next.flowEdges || s.flowEdges,
      schemaNodes: next.schemaNodes || s.schemaNodes,
      schemaEdges: next.schemaEdges || s.schemaEdges,
      subFlows: next.subFlows || s.subFlows,
      componentPackages: next.componentPackages || s.componentPackages,
      historyPast: past,
      historyFuture: future,
    };
  }),

  copySelectedNode: () => {
    const s = get();
    if (!s.selectedNodeId) return;
    const nodes = s.activeCanvas === 'flow' ? s.getActiveFlowNodes() : s.schemaNodes;
    const nodeToCopy = nodes.find(n => n.id === s.selectedNodeId);
    if (nodeToCopy) {
      set({ clipboardNode: JSON.parse(JSON.stringify(nodeToCopy)) });
    }
  },

  cutSelectedNode: () => {
    const s = get();
    if (!s.selectedNodeId) return;
    get().copySelectedNode();
    get().deleteSelectedNode();
  },

  pasteNode: () => {
    const s = get();
    if (!s.clipboardNode) return;
    get().pushHistory();

    const timestamp = Date.now();
    const newNodeId = `node_${timestamp}`;
    const rawPastedNode: Node = {
      ...JSON.parse(JSON.stringify(s.clipboardNode)),
      id: newNodeId,
      position: {
        x: s.clipboardNode.position.x + 40,
        y: s.clipboardNode.position.y + 40
      },
      selected: true
    };
    const existingCollection = s.activeCanvas === 'flow' ? s.getActiveFlowNodes() : s.schemaNodes;
    const pastedNode = ensureCanonicalNodeIdentity(
      rawPastedNode,
      existingCollection,
      { forceNewInstanceName: s.activeCanvas !== 'flow' }
    );

    if (s.activeCanvas === 'flow') {
      get().addActiveFlowNode(pastedNode);
    } else {
      get().addSchemaNode(pastedNode);
    }
    set({ selectedNodeId: newNodeId });
  },

  deleteSelectedNode: () => {
    const s = get();
    if (!s.selectedNodeId) return;
    get().pushHistory();

    const targetId = s.selectedNodeId;
    if (s.activeCanvas === 'flow') {
      get().deleteActiveFlowNode(targetId);
    } else {
      get().deleteSchemaNode(targetId);
    }
    set({ selectedNodeId: null });
  },

  loadProjectState: (state) => set({
    project: state.project,
    flowNodes: state.flowNodes,
    flowEdges: state.flowEdges,
    schemaNodes: state.schemaNodes,
    schemaEdges: state.schemaEdges,
    subFlows: state.subFlows || {},
    componentPackages: state.componentPackages || {},
    subflowInstances: state.subflowInstances || {},
    subFlowStack: [],
    activePackageId: null,
    documents: DEFAULT_DOCUMENTS,
    activeDocumentId: 'schema',
  }),
}))