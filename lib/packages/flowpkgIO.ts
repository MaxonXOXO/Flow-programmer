export interface FlowPkgInput {
  name: string
  type: string
}

export interface FlowPkgDocument {
  schemaVersion: 'flowpkg@1'
  id: string
  name: string
  description?: string
  createdAt: number
  functionParams: {
    name: string
    returnType: string
    inputs: FlowPkgInput[]
  }
  graph: {
    nodes: any[]
    edges: any[]
  }
}

function sanitizeSlug(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'custom_pkg'
  )
}

export function exportFunctionAsFlowPkg({
  fnNode,
  subflowNodes,
  subflowEdges,
}: {
  fnNode: { id: string; data?: Record<string, any> }
  subflowNodes: any[]
  subflowEdges: any[]
}): { filename: string; content: string; pkg: FlowPkgDocument } {
  const params = (fnNode.data as any)?.params || {}
  const fnName = String(params.name || (fnNode.data as any)?.label || 'custom_fn').replace(/\(\)$/, '')
  const returnType = String(params.returnType || 'void')
  const rawInputs = params.inputs || params.parameters || []
  let inputs: FlowPkgInput[] = []
  if (Array.isArray(rawInputs)) {
    inputs = rawInputs
  } else if (typeof rawInputs === 'string' && rawInputs.trim()) {
    try {
      const parsed = JSON.parse(rawInputs)
      if (Array.isArray(parsed)) inputs = parsed
    } catch {}
  }

  const slug = sanitizeSlug(fnName)
  const pkg: FlowPkgDocument = {
    schemaVersion: 'flowpkg@1',
    id: `local_${slug}_${Date.now()}`,
    name: fnName,
    createdAt: Date.now(),
    functionParams: {
      name: fnName,
      returnType,
      inputs: inputs.map((p) => ({
        name: String(p.name || 'arg'),
        type: String(p.type || 'int'),
      })),
    },
    graph: {
      nodes: Array.isArray(subflowNodes) ? subflowNodes : [],
      edges: Array.isArray(subflowEdges) ? subflowEdges : [],
    },
  }

  return {
    filename: `${slug}.flowpkg.json`,
    content: JSON.stringify(pkg, null, 2),
    pkg,
  }
}

export function importFlowPkg(
  rawText: string
): { success: true; pkg: FlowPkgDocument } | { success: false; error: string } {
  let parsed: any
  try {
    parsed = JSON.parse(rawText)
  } catch {
    return { success: false, error: 'File is not valid JSON.' }
  }

  if (!parsed || typeof parsed !== 'object') {
    return { success: false, error: 'Invalid .flowpkg payload.' }
  }
  if (parsed.schemaVersion !== 'flowpkg@1') {
    return {
      success: false,
      error: `Unsupported schemaVersion "${String(parsed.schemaVersion ?? '')}". Expected "flowpkg@1".`,
    }
  }
  if (typeof parsed.name !== 'string' || !parsed.name.trim()) {
    return { success: false, error: 'Package is missing a valid name.' }
  }
  if (!parsed.graph || !Array.isArray(parsed.graph.nodes) || !Array.isArray(parsed.graph.edges)) {
    return { success: false, error: 'Package graph must include nodes and edges arrays.' }
  }

  const fnParams = parsed.functionParams || {}
  const inputs: FlowPkgInput[] = Array.isArray(fnParams.inputs)
    ? fnParams.inputs.map((p: any) => ({
        name: String(p?.name || 'arg'),
        type: String(p?.type || 'int'),
      }))
    : []

  return {
    success: true,
    pkg: {
      schemaVersion: 'flowpkg@1',
      id: typeof parsed.id === 'string' && parsed.id.trim() ? parsed.id : `local_${sanitizeSlug(parsed.name)}`,
      name: parsed.name.trim(),
      description: typeof parsed.description === 'string' ? parsed.description : undefined,
      createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
      functionParams: {
        name: typeof fnParams.name === 'string' && fnParams.name.trim() ? fnParams.name.trim() : parsed.name.trim(),
        returnType: typeof fnParams.returnType === 'string' && fnParams.returnType.trim() ? fnParams.returnType : 'void',
        inputs,
      },
      graph: {
        nodes: parsed.graph.nodes,
        edges: parsed.graph.edges,
      },
    },
  }
}
