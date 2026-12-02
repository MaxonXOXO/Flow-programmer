import type { GraphNodeData, GraphEdgeData } from '../compiler/api/types';
import { PackageGraphInstance } from '../registry/components/types';
import { getComponentPackage } from '../registry/components';
import { resolvePackageImplementation } from '../compiler/packages/packageResolver';
import { normalizePackageId } from '../compiler/parser/nodeNormalizer';

export interface InstantiatePackageGraphParams {
  packageId: string;
  componentInstanceId?: string;
  targetId?: string;
  instanceName?: string;
}

function sanitizeInstanceSymbol(id: string): string {
  let s = id.replace(/[^a-zA-Z0-9_]/g, '_');
  if (/^[0-9]/.test(s)) {
    s = '_' + s;
  }
  return s;
}

/**
 * Derives a deterministic compiler-safe instance symbol from canonical packageId and componentInstanceId.
 * Preserves an explicit instanceName when already provided; never falls back to display label.
 */
export function deriveComponentInstanceName(
  packageId: string,
  componentInstanceId: string,
  explicitInstanceName?: string
): string {
  if (typeof explicitInstanceName === 'string' && explicitInstanceName.trim() !== '') {
    return sanitizeInstanceSymbol(explicitInstanceName.trim());
  }
  return sanitizeInstanceSymbol(`${packageId}_${componentInstanceId}`);
}

/**
 * Safely extracts and resolves the canonical package ID for any node object
 * from Flow Canvas or Schema Canvas without using display label heuristics.
 * Authoritative source for `data.packageId`.
 */
export function resolveCanonicalPackageId(node: GraphNodeData | any): string | undefined {
  if (!node) return undefined;
  const data = node.data || {};
  const candidate =
    data.params?.packageId ||
    data.definition?.packageId ||
    data.definition?.metadata?.id ||
    data.definition?.id ||
    data.packageId ||
    node.packageId ||
    data.nodeType;

  if (!candidate || typeof candidate !== 'string') return undefined;

  const trimmed = candidate.trim();
  if (!trimmed) return undefined;
  if (getComponentPackage(trimmed)) {
    return trimmed;
  }

  const normalized = normalizePackageId(trimmed);
  try {
    const resolved = resolvePackageImplementation(normalized);
    if (resolved && resolved.packageId && resolved.packageId !== 'unknown') {
      const pkg = getComponentPackage(resolved.packageId);
      if (pkg) {
        return resolved.packageId;
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/**
 * Deep clones any JavaScript value (objects, arrays, primitives) recursively.
 * Ensures complete reference isolation for instantiated graph components.
 */
export function deepCloneData<T>(obj: T): T {
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.map(item => deepCloneData(item)) as unknown as T;
  }
  const cloned: Record<string, any> = {};
  for (const key of Object.keys(obj)) {
    cloned[key] = deepCloneData((obj as Record<string, any>)[key]);
  }
  return cloned as T;
}

/**
 * Instantiates an independent, isolated PackageGraphInstance from a package's internal template graph.
 *
 * Checks explicit entry/exit criteria and performs deep-cloning to ensure that neither
 * the original package graph template nor other instances are mutated when this instance changes.
 */
export function instantiatePackageGraph(
  params: InstantiatePackageGraphParams
): PackageGraphInstance {
  const { packageId, componentInstanceId, targetId = 'generic', instanceName: explicitInstanceName } = params;

  // 1. Resolve package
  const pkg = getComponentPackage(packageId);
  if (!pkg) {
    throw new Error(`Package "${packageId}" does not exist`);
  }

  // 2. Verify implementation exists (either implementations map or single implementation)
  if (!pkg.implementation && !pkg.implementations) {
    throw new Error(`Package "${packageId}" has no implementation`);
  }

  // 3. Verify implementation contains a graph for the target
  const resolved = resolvePackageImplementation(pkg, targetId);
  const rawGraph = resolved.graph || resolved.subflow;

  if (!rawGraph || !Array.isArray(rawGraph.nodes) || !Array.isArray(rawGraph.edges)) {
    throw new Error(`Package "${packageId}" implementation has no graph for target "${targetId}"`);
  }

  // 4 & 5. Verify entry & exit declarations
  const entry = resolved.entry;
  const exit = resolved.exit;

  if (!entry) {
    throw new Error(`Package "${packageId}" graph has no entry`);
  }
  if (!exit) {
    throw new Error(`Package "${packageId}" graph has no exit`);
  }

  // 6. Verify entry references an existing node
  const entryNode = rawGraph.nodes.find((n: any) => n.id === entry);
  if (!entryNode) {
    throw new Error(`Package "${packageId}" entry references a nonexistent node "${entry}"`);
  }

  // 7. Verify exit references an existing node
  const exitNode = rawGraph.nodes.find((n: any) => n.id === exit);
  if (!exitNode) {
    throw new Error(`Package "${packageId}" exit references a nonexistent node "${exit}"`);
  }

  // Perform deep cloning of nodes & edges
  const clonedNodes: PackageGraphInstance['nodes'] = deepCloneData(rawGraph.nodes);
  const clonedEdges: PackageGraphInstance['edges'] = deepCloneData(rawGraph.edges);
  const resolvedInstanceName = deriveComponentInstanceName(
    packageId,
    componentInstanceId || packageId,
    explicitInstanceName
  );

  return {
    packageId,
    componentInstanceId,
    instanceName: resolvedInstanceName,
    nodes: clonedNodes,
    edges: clonedEdges,
    entry,
    exit,
    unlocked: false,
    dirty: false,
    targetId: resolved.targetId,
  };
}
