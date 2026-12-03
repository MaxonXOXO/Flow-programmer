import type { Node } from '@xyflow/react'
import { resolveCanonicalPackageId } from '@/lib/packages/packageGraphInstantiator'

/**
 * Identifies whether a schema node represents the target MCU board.
 */
export function isBoardSchemaNode(node: any): boolean {
  if (!node) return false
  return (
    node.type === 'boardNode' ||
    node.type === 'unoNode' ||
    node.id === 'board' ||
    node.id === 'arduino-uno'
  )
}

/**
 * Sanitizes a raw identifier into a deterministic C++-safe symbol.
 */
export function sanitizeInstanceSymbol(raw: string): string {
  let s = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (!s) return 'component'
  if (/^[0-9]/.test(s)) {
    s = `_${s}`
  }
  return s
}

/**
 * Collects existing canonical instance names across node collections.
 */
export function collectExistingInstanceNames(
  nodes: Array<{ id?: string; data?: any; instanceName?: string }>,
  excludeNodeId?: string
): Set<string> {
  const used = new Set<string>()
  for (const node of nodes) {
    if (!node || (excludeNodeId && node.id === excludeNodeId)) continue
    const data = (node.data || {}) as Record<string, any>
    const candidates = [
      data.instanceName,
      data.params?.instanceName,
      node.instanceName,
    ]
    for (const candidate of candidates) {
      if (typeof candidate === 'string' && candidate.trim()) {
        used.add(candidate.trim())
      }
    }
  }
  return used
}

/**
 * Generates a deterministic compiler-safe instanceName from canonical packageId,
 * appending a numeric suffix (_2, _3, ...) on collision. Never derived from data.label.
 */
export function generateDeterministicInstanceName(
  packageId: string,
  existingNodes: Array<{ id?: string; data?: any; instanceName?: string }>,
  excludeNodeId?: string
): string {
  const base = sanitizeInstanceSymbol(packageId)
  const used = collectExistingInstanceNames(existingNodes, excludeNodeId)
  if (!used.has(base)) {
    return base
  }
  let suffix = 2
  while (used.has(`${base}_${suffix}`)) {
    suffix++
  }
  return `${base}_${suffix}`
}

/**
 * Stamps canonical packageId and deterministic instanceName onto a node's payload
 * without overwriting an existing non-colliding instanceName (unless forceNew=true).
 */
export function ensureCanonicalNodeIdentity<T extends Node>(
  node: T,
  existingNodes: Array<{ id?: string; data?: any; instanceName?: string }>,
  options?: { forceNewInstanceName?: boolean }
): T {
  const data = ((node.data || {}) as Record<string, any>)
  const resolvedPkgId = resolveCanonicalPackageId(node)
  if (!resolvedPkgId) {
    return node
  }

  const existingName =
    typeof data.instanceName === 'string' && data.instanceName.trim()
      ? data.instanceName.trim()
      : typeof (node as any).instanceName === 'string' && (node as any).instanceName.trim()
        ? (node as any).instanceName.trim()
        : undefined

  const instanceName =
    !options?.forceNewInstanceName && existingName
      ? sanitizeInstanceSymbol(existingName)
      : generateDeterministicInstanceName(resolvedPkgId, existingNodes, node.id)

  return {
    ...node,
    data: {
      ...data,
      packageId: resolvedPkgId,
      instanceName,
      ...(data.params && typeof data.params === 'object'
        ? {
            params: {
              ...data.params,
              packageId: resolvedPkgId,
            },
          }
        : {}),
    },
  }
}
