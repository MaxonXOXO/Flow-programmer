'use client'

import { useCallback, useState, useEffect, useMemo, useRef } from 'react'
import {
  ReactFlow,
  Background,
  Controls,
  ControlButton,
  MiniMap,
  addEdge,
  Connection,
  ConnectionLineType,
  BackgroundVariant,
  ReactFlowProvider,
  useReactFlow,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useFlowStore } from '@/store/userFlowStore'
import { usePanelStore } from '@/store/usePanelStore'
import { useSettingsStore } from '@/store/useSettingsStore'
import { useSimulationStore } from '@/store/useSimulationStore'
import { isBoardSchemaNode, generateDeterministicInstanceName } from '@/store/nodeIdentity'
import { resolveCanonicalPackageId, instantiatePackageGraph } from '@/lib/packages/packageGraphInstantiator'
import { getComponentPackage } from '@/lib/registry/components'
import { pinSupports } from '@/lib/registry/boards'
import BaseNode from '@/components/nodes/BaseNode'
import CustomSelect from '@/components/ui/CustomSelect'
import QuickAddPalette from '@/components/editor/QuickAddPalette'
import { Edit2, Copy, Trash2, Sliders, X, Check, Plus, Lock, Unlock } from 'lucide-react'

interface ContextMenuState {
  nodeId: string
  x: number
  y: number
}

interface QuickEditState {
  nodeId: string
  x: number
  y: number
  params: Record<string, any>
}

interface ConnectionInfo {
  componentId: string
  componentLabel: string
  componentType: string
  packageId?: string
  instanceName?: string
  pin: string
  boardPin: string
}

function parseConnections(nodes: any[], edges: any[]): ConnectionInfo[] {
  const connections: ConnectionInfo[] = []

  edges.forEach(edge => {
    const sourceNode = nodes.find(n => n.id === edge.source)
    const targetNode = nodes.find(n => n.id === edge.target)
    if (!sourceNode || !targetNode) return

    const sourceIsBoard = isBoardSchemaNode(sourceNode)
    const targetIsBoard = isBoardSchemaNode(targetNode)
    if (!sourceIsBoard && !targetIsBoard) return

    const boardPin = sourceIsBoard ? edge.sourceHandle : edge.targetHandle
    const compNode = sourceIsBoard ? targetNode : sourceNode
    const compPin = sourceIsBoard ? edge.targetHandle : edge.sourceHandle

    if (!boardPin || !compNode || !compPin) return
    const data = compNode.data as any

    connections.push({
      componentId: compNode.id,
      componentLabel: data.label,
      componentType: data.componentType || data.definition?.category || '',
      packageId: resolveCanonicalPackageId(compNode),
      instanceName: data.instanceName,
      pin: compPin,
      boardPin,
    })
  })

  return connections
}

const pinToNumber = (pin: string): string => {
  if (pin.startsWith('D')) return pin.slice(1)
  return pin
}

function isSignalPinForBoard(boardId: string | undefined, boardPin: string): boolean {
  if (boardId) {
    if (pinSupports(boardId, boardPin, 'power') || pinSupports(boardId, boardPin, 'ground')) {
      return false
    }
    return true
  }
  return !['vcc', 'gnd', '5v', '3.3v', 'vin'].includes(boardPin.toLowerCase())
}

function getConnectionPinSignal(conn: ConnectionInfo): string | undefined {
  if (!conn.packageId) return undefined
  const pkg = getComponentPackage(conn.packageId)
  return pkg?.pins?.find(p => p.id.toLowerCase() === conn.pin.toLowerCase())?.signal
}

function getConnectionCategory(conn: ConnectionInfo): string {
  if (conn.packageId) {
    const pkg = getComponentPackage(conn.packageId)
    if (pkg?.category) return pkg.category
  }
  return conn.componentType || ''
}

const getMiniMapNodeColor = (node: any) => {
  const nodeType = (node.data as any)?.nodeType || node.type
  switch (nodeType) {
    case 'start':
    case 'print':
      return '#2fd18b'
    case 'simple_loop':
      return '#10b981'
    case 'end':
    case 'return':
    case 'api':
    case 'input':
    case 'oled':
      return '#ff5f9e'
    case 'condition':
    case 'analog_read':
    case 'digital_read':
    case 'pulse_in':
    case 'sensor':
    case 'dht':
    case 'ultrasonic':
    case 'pir':
    case 'ldr':
    case 'ir':
    case 'flame':
    case 'soilMoisture':
    case 'waterLevel':
    case 'mqGas':
    case 'vibration':
      return '#ffb13d'
    case 'variable':
    case 'assignment':
    case 'function':
    case 'function_call':
    case 'digital_write':
    case 'pwm_write':
    case 'component':
    case 'gpio':
    case 'lcd':
      return '#5fa3ff'
    case 'delay':
    case 'servo':
    case 'l298n':
      return '#a5b3cd'
    case 'boardNode':
    case 'unoNode':
      return '#2fd18b'
    case 'componentNode':
      return '#5fa3ff'
    default:
      return '#5fa3ff'
  }
}

function FlowCanvasInner() {
  const {
    status: simStatus,
    currentNodeId: simCurrentNodeId,
    step: simStep,
    logs: simLogs,
    variables: simVariables,
  } = useSimulationStore()
  const { 
    flowNodes: mainFlowNodes,
    flowEdges: mainFlowEdges,
    setSelectedNode, 
    updateFlowNodeData,
    simState,
    schemaNodes,
    schemaEdges,
    project,
    // Sub-flow system
    subFlowStack,
    subFlows,
    enterSubFlow,
    exitSubFlow,
    exitToMainFlow,
    getActiveFlowNodes,
    getActiveFlowEdges,
    setActiveFlowNodes,
    setActiveFlowEdges,
    addActiveFlowNode,
    deleteActiveFlowNode,
    onActiveFlowNodesChange,
    onActiveFlowEdgesChange,
    updateActiveFlowNodeData,
    updateAnyFlowNodeData,
    pushHistory,
    // Component Packages & Workspace Documents
    activePackageId,
    componentPackages,
    exitComponentPackage,
    documents,
    activeDocumentId,
    openSubflowDocument,
    unlockSubflowDocument,
    saveSubflowOverride,
    revertSubflowOverride,
  } = useFlowStore()

  const canvasSettings = useSettingsStore((s) => s.settings.canvas)
  const showMinimap = useSettingsStore((s) => s.settings.editor.showMinimap)
  const showGrid = canvasSettings.showGrid
  const mappedEdgeType =
    canvasSettings.edgeStyle === 'smoothstep'
      ? 'smoothstep'
      : canvasSettings.edgeStyle === 'straight'
        ? 'straight'
        : 'default'
  const mappedConnectionLineType =
    canvasSettings.edgeStyle === 'smoothstep'
      ? ConnectionLineType.SmoothStep
      : canvasSettings.edgeStyle === 'straight'
        ? ConnectionLineType.Straight
        : ConnectionLineType.Bezier

  // Resolve current active document and read-only state
  const activeDoc = useMemo(() => documents.find(d => d.id === activeDocumentId), [documents, activeDocumentId])
  const isSubflowDoc = activeDoc?.type === 'subflow'
  const isReadOnly = Boolean(isSubflowDoc && (activeDoc as any).readOnly !== false)

  // Resolve current visible flow
  const flowNodes = getActiveFlowNodes()
  const flowEdges = getActiveFlowEdges()
  const isInSubFlow = subFlowStack.length > 0
  const activePackage = activePackageId ? componentPackages[activePackageId] : null

  const { screenToFlowPosition, setViewport, fitView, getViewport, getZoom, setCenter } = useReactFlow()
  const focusTarget = useFlowStore(s => s.focusTarget)
  const lastHandledFocusTargetRef = useRef<number>(0)
  const [isZoomLocked, setIsZoomLocked] = useState(false)
  const [lockedZoomLevel, setLockedZoomLevel] = useState<number | null>(null)

  useEffect(() => {
    if (!focusTarget || focusTarget.timestamp === lastHandledFocusTargetRef.current) return
    lastHandledFocusTargetRef.current = focusTarget.timestamp

    const targetNode = flowNodes.find(n => n.id === focusTarget.id)
    if (targetNode) {
      try {
        const x = targetNode.position.x + (targetNode.width ? Number(targetNode.width) / 2 : 100)
        const y = targetNode.position.y + (targetNode.height ? Number(targetNode.height) / 2 : 40)
        const currentZoom = getZoom ? getZoom() : 1
        setCenter(x, y, { zoom: currentZoom, duration: 250 })
      } catch {}
    }
  }, [focusTarget, flowNodes, setCenter, getZoom])

  const handleToggleZoomLock = useCallback(() => {
    if (!isZoomLocked) {
      try {
        const zoom = getZoom()
        setLockedZoomLevel(zoom)
      } catch {
        setLockedZoomLevel(1)
      }
      setIsZoomLocked(true)
    } else {
      setLockedZoomLevel(null)
      setIsZoomLocked(false)
    }
  }, [isZoomLocked, getZoom])

  const [menu, setMenu] = useState<ContextMenuState | null>(null)
  const [quickEdit, setQuickEdit] = useState<QuickEditState | null>(null)
  const [quickAdd, setQuickAdd] = useState<{ open: boolean; x: number; y: number }>({ open: false, x: 0, y: 0 })
  const [pendingNode, setPendingNode] = useState<{ config: any; x: number; y: number; connectFromId: string | null } | null>(null)
  const [activeTool, setActiveTool] = useState<'select' | 'knife'>('select')
  const [knifeLine, setKnifeLine] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  const [marquee, setMarquee] = useState<{ startX: number; startY: number; curX: number; curY: number } | null>(null)
  const rightDragRef = useRef<{ startX: number; startY: number; dragged: boolean } | null>(null)
  const suppressContextMenuRef = useRef(false)
  const lastCursorRef = useRef<{ x: number; y: number }>({ x: 480, y: 300 })
  const quickEditRef = useRef<HTMLDivElement>(null)
  const [notification, setNotification] = useState<string | null>(null)
  const prevDocIdRef = useRef<string>(activeDocumentId)
  const mainFlowViewportRef = useRef<{ x: number; y: number; zoom: number } | null>(null)

  useEffect(() => {
    const prevDocId = prevDocIdRef.current
    prevDocIdRef.current = activeDocumentId

    // When navigating away from main_flow, preserve its current viewport
    if (prevDocId === 'main_flow' && activeDocumentId !== 'main_flow') {
      try {
        mainFlowViewportRef.current = getViewport()
      } catch {
        // Ignored if canvas is not initialized
      }
    }

    if (activeDocumentId === 'main_flow' && mainFlowViewportRef.current) {
      // Restore preserved Main Flow viewport
      try {
        setViewport(mainFlowViewportRef.current, { duration: 200 })
      } catch {}
    } else {
      // For subflow documents or initial load, fit the graph to viewport
      try {
        fitView({ duration: 250 })
      } catch (e) {
        // Ignored if canvas is not ready yet
      }
    }
  }, [activeDocumentId, fitView, getViewport, setViewport])

  useEffect(() => {
    const handleResetZoom = () => {
      try {
        fitView({ duration: 300 });
      } catch (e) {
        setViewport({ x: 0, y: 0, zoom: 1 }, { duration: 300 });
      }
    };
    window.addEventListener('flow:reset-zoom', handleResetZoom);
    return () => window.removeEventListener('flow:reset-zoom', handleResetZoom);
  }, [fitView, setViewport])

  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => setNotification(null), 4000)
      return () => clearTimeout(timer)
    }
  }, [notification])

  const nodeTypes = useMemo(() => ({
    baseNode: BaseNode,
  }), [])

  const onConnect = useCallback(
    (connection: Connection) => {
      if (isReadOnly) return
      pushHistory()
      setActiveFlowEdges(addEdge(connection, flowEdges))
    },
    [isReadOnly, flowEdges, setActiveFlowEdges, pushHistory]
  )

  // Double-click handler: check for subflow unlock, canonical component package node, or function node
  const onNodeDoubleClick = useCallback((_: React.MouseEvent, node: any) => {
    // 0. If inside a read-only component subflow, double-clicking any node unlocks it for editing
    if (isSubflowDoc && isReadOnly && activeDoc) {
      unlockSubflowDocument(activeDoc.id, (activeDoc as any).componentInstanceId)
      setNotification('Subflow unlocked for editing. Changes will override this component instance.')
      return
    }

    // 1. Check if node resolves to a canonical component package
    const canonicalPkgId = resolveCanonicalPackageId(node)
    if (canonicalPkgId) {
      try {
        // Validate graph instantiation criteria first to avoid silently opening an empty canvas on error
        instantiatePackageGraph({ packageId: canonicalPkgId, componentInstanceId: node.id })
        openSubflowDocument({
          packageId: canonicalPkgId,
          componentInstanceId: node.id,
          activate: true,
        })
        return
      } catch (err: any) {
        setNotification(`Cannot open subflow: ${err.message || err}`)
        return
      }
    }

    // 2. Fallback: double-click a function or simple_loop node → enter its sub-flow
    const nodeType = (node.data as any)?.nodeType
    if (nodeType === 'function' || nodeType === 'simple_loop') {
      enterSubFlow(node.id)
    }
  }, [isSubflowDoc, isReadOnly, activeDoc, unlockSubflowDocument, openSubflowDocument, enterSubFlow])

  // Canvas pane double click handler: unlock subflow if clicked on empty canvas in read-only subflow
  const onPaneDoubleClick = useCallback(() => {
    if (isSubflowDoc && isReadOnly && activeDoc) {
      unlockSubflowDocument(activeDoc.id, (activeDoc as any).componentInstanceId)
      setNotification('Subflow unlocked for editing. Changes will override this component instance.')
    }
  }, [isSubflowDoc, isReadOnly, activeDoc, unlockSubflowDocument])

  // Shared node placement + auto-pin-mapping used by drag-drop and Shift+A Quick Add
  const placeFlowNodeAt = useCallback((rawConfig: any, position: { x: number; y: number }, connectFromId?: string | null) => {
    if (isReadOnly) return
    pushHistory()
    const nodeConfig = { ...rawConfig, params: { ...(rawConfig?.params || {}) } }

    const conns = parseConnections(schemaNodes, schemaEdges)
    const params = { ...nodeConfig.params }
    let msg = ''

    const activeBoardId = project?.hardware?.boardId || project?.platform || ''

    // Generic metadata-driven pin auto-mapping:
    const packageId = nodeConfig.packageId || params.packageId || resolveCanonicalPackageId({ data: nodeConfig })
    const pkg = packageId ? getComponentPackage(packageId) : undefined
    let matchedSchemaInstanceId: string | undefined
    let matchedSchemaInstanceName: string | undefined

    if (pkg && pkg.pins && pkg.pins.length > 0) {
      // Find schema nodes representing this package
      const compInstances = schemaNodes.filter(sn => resolveCanonicalPackageId(sn) === packageId)
      
      // Collect pins already assigned to existing flow nodes of this package
      const existingFlowNodes = flowNodes.filter(n => {
        const d = (n.data as any) || {}
        return d.packageId === packageId || d.params?.packageId === packageId || resolveCanonicalPackageId(n) === packageId
      })

      const usedPins = new Set(
        existingFlowNodes.flatMap(n => {
          const p = (n.data as any)?.params || {}
          return Object.entries(p)
            .filter(([k, v]) => (k.toLowerCase().includes('pin') || k === 'pin') && typeof v === 'string')
            .map(([_, v]) => pinToNumber(v as string))
        })
      )

      const signalPins = pkg.pins.filter(p => p.signal !== 'power' && p.signal !== 'ground')
      const targetCompId = compInstances.map(sn => sn.id).find(id => {
        const compConns = conns.filter(c => c.componentId === id)
        const isAnyPinUsed = compConns.some(c => usedPins.has(pinToNumber(c.boardPin)))
        return !isAnyPinUsed
      }) || (compInstances.length > 0 ? compInstances[0].id : undefined)

      if (targetCompId) {
        matchedSchemaInstanceId = targetCompId
        const targetCompNode = compInstances.find(sn => sn.id === targetCompId)
        const rawTargetInstName = (targetCompNode?.data as any)?.instanceName
        if (typeof rawTargetInstName === 'string' && rawTargetInstName.trim()) {
          matchedSchemaInstanceName = rawTargetInstName.trim()
        }
        const compConns = conns.filter(c => c.componentId === targetCompId)
        const compLabel = targetCompNode?.data?.label || pkg.metadata?.name || 'Component'
        const mappedParts: string[] = []

        for (const pin of signalPins) {
          let conn = compConns.find(c => c.pin.toLowerCase() === pin.id.toLowerCase())
          if (!conn && signalPins.length === 1 && compConns.length > 0) {
            conn = compConns.find(c => isSignalPinForBoard(activeBoardId, c.boardPin))
          }
          if (conn) {
            const pinNumber = pinToNumber(conn.boardPin)
            const lowerPinId = pin.id.toLowerCase()
            const suffixedKey = Object.keys(params).find((k) => k.toLowerCase() === `${lowerPinId}pin`)
            const exactKey = Object.keys(params).find((k) => k.toLowerCase() === lowerPinId)

            if (signalPins.length === 1 && params.pin !== undefined && !exactKey && !suffixedKey) {
              params.pin = pinNumber
            } else if (suffixedKey && !exactKey) {
              params[suffixedKey] = pinNumber
            } else if (exactKey) {
              params[exactKey] = pinNumber
              if (suffixedKey) {
                params[suffixedKey] = pinNumber
              }
            } else {
              params[pin.id] = pinNumber
            }
            mappedParts.push(`${pin.label || pin.id.toUpperCase()} = ${conn.boardPin}`)
          }
        }

        if (mappedParts.length > 0) {
          msg = `Auto-mapped ${compLabel}: ${mappedParts.join(', ')}`
        }
      }
    } else if (nodeConfig.nodeType === 'analog_read') {
      const usedPins = flowNodes
        .filter(n => (n.data as any)?.nodeType === 'analog_read')
        .map(n => pinToNumber((n.data as any)?.params?.pin || ''))
      const analogConns = conns.filter(c =>
        isSignalPinForBoard(activeBoardId, c.boardPin) &&
        (activeBoardId ? pinSupports(activeBoardId, c.boardPin, 'analog_in') : c.boardPin.toUpperCase().startsWith('A'))
      )
      const targetConn = analogConns.find(c => !usedPins.includes(pinToNumber(c.boardPin))) || (analogConns.length > 0 ? analogConns[0] : null)
      if (targetConn) {
        params.pin = pinToNumber(targetConn.boardPin)
        msg = `Auto-mapped ${targetConn.componentLabel} to Pin ${targetConn.boardPin}`
      }
    } else if (nodeConfig.nodeType === 'digital_read' || nodeConfig.nodeType === 'pulse_in') {
      const usedPins = flowNodes
        .filter(n => ['digital_read', 'pulse_in'].includes((n.data as any)?.nodeType))
        .map(n => pinToNumber((n.data as any)?.params?.pin || ''))
      const inputConns = conns.filter(c => {
        if (!isSignalPinForBoard(activeBoardId, c.boardPin)) return false
        if (activeBoardId && !pinSupports(activeBoardId, c.boardPin, 'digital_in')) return false
        const category = getConnectionCategory(c)
        const signal = getConnectionPinSignal(c)
        return category === 'sensor' || signal === 'digital_input' || signal === 'pwm_input'
      })
      const targetConn = inputConns.find(c => !usedPins.includes(pinToNumber(c.boardPin))) || (inputConns.length > 0 ? inputConns[0] : null)
      if (targetConn) {
        params.pin = pinToNumber(targetConn.boardPin)
        msg = `Auto-mapped ${targetConn.componentLabel} to Pin ${targetConn.boardPin}`
      }
    } else if (nodeConfig.nodeType === 'digital_write') {
      const usedPins = flowNodes
        .filter(n => ['digital_write', 'gpio'].includes((n.data as any)?.nodeType))
        .map(n => pinToNumber((n.data as any)?.params?.pin || ''))
      const outputConns = conns.filter(c => {
        if (!isSignalPinForBoard(activeBoardId, c.boardPin)) return false
        if (activeBoardId && !pinSupports(activeBoardId, c.boardPin, 'digital_out')) return false
        const category = getConnectionCategory(c)
        const signal = getConnectionPinSignal(c)
        return category === 'actuator' || category === 'motor_driver' || signal === 'digital_output' || signal === 'pwm_output'
      })
      const targetConn = outputConns.find(c => !usedPins.includes(pinToNumber(c.boardPin))) || (outputConns.length > 0 ? outputConns[0] : null)
      if (targetConn) {
        params.pin = pinToNumber(targetConn.boardPin)
        msg = `Auto-mapped ${targetConn.componentLabel} to Pin ${targetConn.boardPin}`
      }
    } else if (nodeConfig.nodeType === 'pwm_write') {
      const usedPins = flowNodes
        .filter(n => (n.data as any)?.nodeType === 'pwm_write')
        .map(n => pinToNumber((n.data as any)?.params?.pin || ''))
      const pwmConns = conns.filter(c => {
        if (!isSignalPinForBoard(activeBoardId, c.boardPin)) return false
        return activeBoardId ? pinSupports(activeBoardId, c.boardPin, 'pwm') : false
      })
      const targetConn = pwmConns.find(c => !usedPins.includes(pinToNumber(c.boardPin))) || (pwmConns.length > 0 ? pwmConns[0] : null)
      if (targetConn) {
        params.pin = pinToNumber(targetConn.boardPin)
        msg = `Auto-mapped PWM ${targetConn.componentLabel} to Pin ${targetConn.boardPin}`
      }
    }

    if (msg) {
      setNotification(msg)
    }

    const newNodeId = `node-${Date.now()}`
    if (nodeConfig.nodeType === 'function') {
      const existingFns = flowNodes.filter(n => (n.data as any)?.nodeType === 'function').length
      const fnName = params.name && params.name !== 'myFn' ? params.name : `myFn_${existingFns + 1}`
      params.name = fnName
      nodeConfig.label = `${fnName}()`
    }

    const instanceName = packageId
      ? matchedSchemaInstanceName || generateDeterministicInstanceName(packageId, flowNodes)
      : undefined
    if (packageId) {
      params.packageId = packageId
    }

    addActiveFlowNode({
      id: newNodeId,
      type: 'baseNode',
      position,
      data: {
        label: nodeConfig.label,
        nodeType: nodeConfig.nodeType,
        ...(packageId ? { packageId } : {}),
        ...(instanceName ? { instanceName } : {}),
        ...(matchedSchemaInstanceId ? { componentInstanceId: matchedSchemaInstanceId } : {}),
        icon: nodeConfig.icon,
        params,
      },
    })

    // Auto-connect from previously selected node OR auto-splice if dropped onto an existing wire
    if (connectFromId && nodeConfig.nodeType !== 'start') {
      const sourceNode = flowNodes.find((n: any) => n.id === connectFromId)
      const sourceType = (sourceNode?.data as any)?.nodeType
      if (sourceNode && sourceType !== 'end' && sourceType !== 'return') {
        const sourceHandle = sourceType === 'condition' ? 'true' : 'flow'
        setActiveFlowEdges(
          addEdge(
            {
              id: `e-${connectFromId}-${newNodeId}-${Date.now()}`,
              source: connectFromId,
              sourceHandle,
              target: newNodeId,
              targetHandle: 'flow',
            },
            flowEdges
          )
        )
      }
    } else if (!connectFromId && nodeConfig.nodeType !== 'start' && nodeConfig.nodeType !== 'end') {
      const px = position.x + 90
      const py = position.y + 30
      let bestEdge: any = null
      let bestDist = 56
      for (const edge of flowEdges) {
        const src = flowNodes.find((n: any) => n.id === edge.source)
        const tgt = flowNodes.find((n: any) => n.id === edge.target)
        if (!src || !tgt) continue
        const x1 = src.position.x + (Number(src.measured?.width || src.width || 180) / 2)
        const y1 = src.position.y + (Number(src.measured?.height || src.height || 64) / 2)
        const x2 = tgt.position.x + (Number(tgt.measured?.width || tgt.width || 180) / 2)
        const y2 = tgt.position.y + (Number(tgt.measured?.height || tgt.height || 64) / 2)
        const dx = x2 - x1
        const dy = y2 - y1
        const lenSq = dx * dx + dy * dy
        if (lenSq < 1) continue
        const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq))
        const projX = x1 + t * dx
        const projY = y1 + t * dy
        const dist = Math.hypot(px - projX, py - projY)
        if (dist < bestDist) {
          bestDist = dist
          bestEdge = edge
        }
      }
      if (bestEdge) {
        const outHandle = nodeConfig.nodeType === 'condition' ? 'true' : 'flow'
        const remaining = flowEdges.filter((e: any) => e.id !== bestEdge.id)
        const stamp = Date.now()
        setActiveFlowEdges([
          ...remaining,
          {
            id: `e-${bestEdge.source}-${newNodeId}-${stamp}-in`,
            source: bestEdge.source,
            sourceHandle: bestEdge.sourceHandle || 'flow',
            target: newNodeId,
            targetHandle: 'flow',
          },
          {
            id: `e-${newNodeId}-${bestEdge.target}-${stamp}-out`,
            source: newNodeId,
            sourceHandle: outHandle,
            target: bestEdge.target,
            targetHandle: bestEdge.targetHandle || 'flow',
          },
        ])
        setNotification('Spliced into wire')
      }
    }

    // Select the newly placed node so consecutive Shift+A calls chain smoothly
    setSelectedNode(newNodeId)

    if (nodeConfig.nodeType === 'function') {
      useFlowStore.getState().openDocument({
        id: `subflow_${newNodeId}`,
        title: `ƒ ${params.name}`,
        type: 'function',
        targetId: newNodeId,
      }, false)
    }
  }, [addActiveFlowNode, schemaNodes, schemaEdges, flowNodes, flowEdges, setActiveFlowEdges, setSelectedNode, project, isReadOnly, pushHistory])

  // Handle HTML5 Drag and Drop placement locally inside the provider
  const onDrop = useCallback((e: React.DragEvent) => {
    if (isReadOnly) return
    e.preventDefault()
    const raw = e.dataTransfer.getData('application/flownode')
    if (!raw) return
    const nodeConfig = JSON.parse(raw)
    const position = screenToFlowPosition({ x: e.clientX, y: e.clientY })
    placeFlowNodeAt(nodeConfig, position)
  }, [isReadOnly, screenToFlowPosition, placeFlowNodeAt])

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
  }, [])

  // Handle right-click context menu on nodes
  const onNodeContextMenu = useCallback(
    (e: React.MouseEvent, node: any) => {
      e.preventDefault()
      setMenu({
        nodeId: node.id,
        x: e.clientX,
        y: e.clientY,
      })
    },
    []
  )

  // Close context menu on left-clicks (but not quick edit)
  useEffect(() => {
    const handleCloseMenu = (e: MouseEvent) => {
      // Don't close quick edit when clicking inside it
      if (quickEditRef.current && quickEditRef.current.contains(e.target as HTMLElement)) return
      setMenu(null)
    }
    window.addEventListener('click', handleCloseMenu)
    return () => window.removeEventListener('click', handleCloseMenu)
  }, [])

  // Close quick edit on Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setQuickEdit(null)
        setMenu(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  // Duplicate selected node
  const handleDuplicate = (nodeId: string) => {
    const original = flowNodes.find(n => n.id === nodeId)
    if (original) {
      const newId = `node-${Date.now()}`
      const origData = (original.data || {}) as Record<string, any>
      const canonicalPkgId = origData.packageId || resolveCanonicalPackageId(original)
      const instanceName = canonicalPkgId
        ? generateDeterministicInstanceName(canonicalPkgId, flowNodes)
        : undefined
      const copy = {
        ...original,
        id: newId,
        position: { x: original.position.x + 40, y: original.position.y + 40 },
        data: {
          ...origData,
          ...(canonicalPkgId ? { packageId: canonicalPkgId } : {}),
          ...(instanceName ? { instanceName } : {}),
        },
        selected: false,
      }
      addActiveFlowNode(copy)
    }
  }

  // Open the inline quick edit panel
  const handleOpenQuickEdit = (nodeId: string, x: number, y: number) => {
    let node = flowNodes.find(n => n.id === nodeId)
    if (!node) {
      node = mainFlowNodes.find(n => n.id === nodeId)
    }
    if (!node) {
      for (const sfId of Object.keys(subFlows)) {
        const found = subFlows[sfId].nodes.find(n => n.id === nodeId)
        if (found) { node = found; break; }
      }
    }

    if (node) {
      const isSubFlowStart = node.data?.nodeType === 'start' && subFlowStack.length > 0
      const parentFnNode = isSubFlowStart ? (() => {
        const parentId = subFlowStack[subFlowStack.length - 1]
        let parentNode = mainFlowNodes.find(n => n.id === parentId)
        if (!parentNode) {
          for (const sfId of Object.keys(subFlows)) {
            const found = subFlows[sfId].nodes.find(n => n.id === parentId)
            if (found) { parentNode = found; break; }
          }
        }
        return parentNode
      })() : null

      const targetNode = parentFnNode || node
      const data = targetNode.data as any
      const params = data.params || {}
      
      const paramsToEdit = { ...params }
      if (!paramsToEdit.inputs && paramsToEdit.parameters) {
        paramsToEdit.inputs = paramsToEdit.parameters
      }
      delete paramsToEdit.parameters
      delete paramsToEdit.arguments
      
      if (Object.keys(paramsToEdit).length > 0) {
        setQuickEdit({ nodeId: targetNode.id, x, y, params: paramsToEdit })
      }
    }
  }

  // Save quick edit changes
  const handleSaveQuickEdit = () => {
    if (!quickEdit) return
    let targetNode = flowNodes.find(n => n.id === quickEdit.nodeId)
    if (!targetNode) {
      targetNode = mainFlowNodes.find(n => n.id === quickEdit.nodeId)
    }
    if (!targetNode) {
      for (const sfId of Object.keys(subFlows)) {
        const found = subFlows[sfId].nodes.find(n => n.id === quickEdit.nodeId)
        if (found) { targetNode = found; break; }
      }
    }
    
    if (targetNode) {
      const data = targetNode.data as any
      updateAnyFlowNodeData(quickEdit.nodeId, {
        ...data,
        params: {
          ...(data.params || {}),
          ...quickEdit.params,
        },
      })
    }
    setQuickEdit(null)
  }

  // Animate edges during simulation traversal (dotted path + active highlight)
  const isSimActive = simStatus === 'running' || simStatus === 'paused'
  const animatedEdges = flowEdges.map(edge => {
    const isActiveEdge =
      isSimActive &&
      Boolean(simCurrentNodeId) &&
      (edge.source === simCurrentNodeId || edge.target === simCurrentNodeId)
    return {
      ...edge,
      type: mappedEdgeType,
      animated: isSimActive,
      className: isActiveEdge ? 'sim-edge-active' : undefined,
    }
  })

  const activeSimNode = simCurrentNodeId
    ? flowNodes.find((n: any) => n.id === simCurrentNodeId) ||
      mainFlowNodes.find((n: any) => n.id === simCurrentNodeId)
    : undefined
  const activeSimLabel = activeSimNode
    ? (activeSimNode.data as any)?.label || (activeSimNode.data as any)?.params?.name || activeSimNode.id
    : null
  const latestSimLog = simLogs.length > 0 ? simLogs[simLogs.length - 1]?.message : null

  const setToolAndBroadcast = useCallback((tool: 'select' | 'knife') => {
    setActiveTool(tool)
    if (tool !== 'knife') setKnifeLine(null)
    window.dispatchEvent(new CustomEvent('flow:tool-changed', { detail: tool }))
  }, [])

  const handleToggleMute = useCallback(() => {
    if (isReadOnly) return
    const selectedNodes = flowNodes.filter((n: any) => n.selected)
    const fallbackId = useFlowStore.getState().selectedNodeId
    const targets = selectedNodes.length > 0
      ? selectedNodes
      : fallbackId
        ? flowNodes.filter((n: any) => n.id === fallbackId)
        : []
    if (targets.length === 0) return
    pushHistory()
    targets.forEach((n: any) => {
      const nextMuted = !Boolean(n.data?.muted)
      updateActiveFlowNodeData(n.id, { ...n.data, muted: nextMuted })
    })
    const mutedCount = targets.filter((n: any) => !Boolean(n.data?.muted)).length
    setNotification(mutedCount > 0 ? `Muted ${mutedCount} node${mutedCount === 1 ? '' : 's'}` : `Unmuted ${targets.length} node${targets.length === 1 ? '' : 's'}`)
  }, [isReadOnly, flowNodes, pushHistory, updateActiveFlowNodeData])

  const handleAutoTidy = useCallback((direction: 'LR' | 'TB' = 'LR') => {
    if (isReadOnly || flowNodes.length === 0) return
    pushHistory()

    const inDegree = new Map<string, number>()
    const adjacency = new Map<string, string[]>()
    for (const n of flowNodes) {
      inDegree.set(n.id, 0)
      adjacency.set(n.id, [])
    }
    for (const e of flowEdges) {
      if (inDegree.has(e.target) && adjacency.has(e.source)) {
        adjacency.get(e.source)!.push(e.target)
        inDegree.set(e.target, (inDegree.get(e.target) || 0) + 1)
      }
    }

    const layer = new Map<string, number>()
    const queue: string[] = []
    for (const n of flowNodes) {
      if ((n.data as any)?.nodeType === 'start' || (inDegree.get(n.id) || 0) === 0) {
        layer.set(n.id, 0)
        queue.push(n.id)
      }
    }
    if (queue.length === 0) {
      layer.set(flowNodes[0].id, 0)
      queue.push(flowNodes[0].id)
    }

    let head = 0
    while (head < queue.length) {
      const cur = queue[head++]
      const curLayer = layer.get(cur) || 0
      for (const next of adjacency.get(cur) || []) {
        const nextLayer = curLayer + 1
        if (!layer.has(next) || (layer.get(next) || 0) < nextLayer) {
          if (nextLayer < flowNodes.length + 2) {
            layer.set(next, nextLayer)
            queue.push(next)
          }
        }
      }
    }

    const byLayer = new Map<number, any[]>()
    for (const n of flowNodes) {
      const l = layer.get(n.id) ?? 0
      if (!byLayer.has(l)) byLayer.set(l, [])
      byLayer.get(l)!.push(n)
    }

    const changes: any[] = []
    for (const [l, nodesInLayer] of byLayer.entries()) {
      nodesInLayer.forEach((n, idx) => {
        changes.push({
          id: n.id,
          type: 'position',
          position: direction === 'TB'
            ? { x: 120 + idx * 250, y: 100 + l * 155 }
            : { x: 100 + l * 250, y: 120 + idx * 150 },
        })
      })
    }

    onActiveFlowNodesChange(changes)
    requestAnimationFrame(() => {
      try {
        fitView({ padding: 0.2, duration: 240 })
      } catch {}
    })
    setNotification(`Arranged ${flowNodes.length} node${flowNodes.length === 1 ? '' : 's'} (${direction === 'LR' ? 'L→R' : 'T→B'})`)
  }, [isReadOnly, flowNodes, flowEdges, pushHistory, onActiveFlowNodesChange, fitView])

  const handleReverseSelection = useCallback(() => {
    if (isReadOnly) return
    const selectedNodes = flowNodes.filter((n: any) => n.selected)
    if (selectedNodes.length < 2) {
      setNotification('Select 2 or more nodes to reverse flow')
      return
    }
    const selIds = new Set(selectedNodes.map((n: any) => n.id))
    const internalEdges = flowEdges.filter((e: any) => selIds.has(e.source) && selIds.has(e.target))
    if (internalEdges.length === 0) {
      setNotification('No connected wires inside selection')
      return
    }
    pushHistory()
    const nextEdges = flowEdges.map((e: any) => {
      if (selIds.has(e.source) && selIds.has(e.target)) {
        return {
          ...e,
          id: `e-rev-${e.target}-${e.source}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          source: e.target,
          target: e.source,
          sourceHandle: null,
          targetHandle: null,
        }
      }
      return e
    })
    const xs = selectedNodes.map((n: any) => n.position.x)
    const minX = Math.min(...xs)
    const maxX = Math.max(...xs)
    const changes = selectedNodes.map((n: any) => ({
      id: n.id,
      type: 'position' as const,
      position: { x: minX + (maxX - n.position.x), y: n.position.y },
    }))
    setActiveFlowEdges(nextEdges)
    onActiveFlowNodesChange(changes)
    setNotification(`Reversed ${internalEdges.length} wire${internalEdges.length === 1 ? '' : 's'}`)
  }, [isReadOnly, flowNodes, flowEdges, pushHistory, setActiveFlowEdges, onActiveFlowNodesChange])

  const wrapSelectionInContainer = useCallback((kind: 'function' | 'simple_loop') => {
    if (isReadOnly) return
    const selectedNodes = flowNodes.filter((n: any) => n.selected)
    if (selectedNodes.length === 0) {
      setNotification(`Select nodes first to ${kind === 'function' ? 'extract to function' : 'wrap in loop'}`)
      return
    }
    pushHistory()
    const selIds = new Set(selectedNodes.map((n: any) => n.id))
    const avgX = selectedNodes.reduce((acc: number, n: any) => acc + n.position.x, 0) / selectedNodes.length
    const avgY = selectedNodes.reduce((acc: number, n: any) => acc + n.position.y, 0) / selectedNodes.length
    const minX = Math.min(...selectedNodes.map((n: any) => n.position.x))
    const minY = Math.min(...selectedNodes.map((n: any) => n.position.y))

    const containerId = `${kind}-${Date.now()}`
    const label = kind === 'function' ? `groupFn()` : 'Simple Loop'

    const startId = `${containerId}-start`
    const endId = `${containerId}-end`
    const subNodes = [
      {
        id: startId,
        type: 'baseNode',
        position: { x: 40, y: 120 },
        data: { label: 'Start', nodeType: 'start', params: {} },
      },
      ...selectedNodes.map((n: any) => ({
        ...n,
        selected: false,
        position: {
          x: n.position.x - minX + 240,
          y: n.position.y - minY + 120,
        },
      })),
      {
        id: endId,
        type: 'baseNode',
        position: { x: 240 + (Math.max(...selectedNodes.map((n: any) => n.position.x)) - minX) + 220, y: 120 },
        data: { label: 'End', nodeType: 'end', params: {} },
      },
    ]

    const internalEdges = flowEdges.filter((e: any) => selIds.has(e.source) && selIds.has(e.target))
    const incomingEdges = flowEdges.filter((e: any) => !selIds.has(e.source) && selIds.has(e.target))
    const outgoingEdges = flowEdges.filter((e: any) => selIds.has(e.source) && !selIds.has(e.target))

    const entryTarget = incomingEdges[0]?.target || selectedNodes[0].id
    const exitSource = outgoingEdges[0]?.source || selectedNodes[selectedNodes.length - 1].id

    const subEdges = [
      { id: `e-${startId}-${entryTarget}`, source: startId, target: entryTarget, type: 'smoothstep' },
      ...internalEdges,
      { id: `e-${exitSource}-${endId}`, source: exitSource, target: endId, type: 'smoothstep' },
    ]

    const containerNode: any = {
      id: containerId,
      type: 'baseNode',
      position: { x: avgX, y: avgY },
      selected: true,
      data: kind === 'function'
        ? {
            label,
            nodeType: 'function',
            params: { name: 'groupFn', returnType: 'void', parameters: [], inputs: [] },
          }
        : {
            label,
            nodeType: 'simple_loop',
            params: { count: 10 },
          },
    }

    const remainingNodes = flowNodes.filter((n: any) => !selIds.has(n.id))
    const remainingEdges = flowEdges.filter((e: any) => !selIds.has(e.source) && !selIds.has(e.target))
    const rewiredEdges = [
      ...remainingEdges,
      ...incomingEdges.map((e: any, i: number) => ({
        ...e,
        id: `e-in-${containerId}-${i}-${Date.now()}`,
        target: containerId,
        targetHandle: null,
      })),
      ...outgoingEdges.map((e: any, i: number) => ({
        ...e,
        id: `e-out-${containerId}-${i}-${Date.now()}`,
        source: containerId,
        sourceHandle: null,
      })),
    ]

    useFlowStore.setState((s) => ({
      subFlows: {
        ...s.subFlows,
        [containerId]: { nodes: subNodes as any, edges: subEdges as any },
      },
    }))
    setActiveFlowNodes([...remainingNodes, containerNode])
    setActiveFlowEdges(rewiredEdges)
    setNotification(
      kind === 'function'
        ? `Extracted ${selectedNodes.length} node${selectedNodes.length === 1 ? '' : 's'} into function (double-click to open)`
        : `Wrapped ${selectedNodes.length} node${selectedNodes.length === 1 ? '' : 's'} in loop (double-click to open)`
    )
  }, [isReadOnly, flowNodes, flowEdges, pushHistory, setActiveFlowNodes, setActiveFlowEdges])

  useEffect(() => {
    const onSetTool = (e: Event) => {
      const tool = (e as CustomEvent<'select' | 'knife'>).detail
      if (tool === 'select' || tool === 'knife') setToolAndBroadcast(tool)
    }
    const onMute = () => handleToggleMute()
    const onTidy = (e: Event) => {
      const dir = (e as CustomEvent<'LR' | 'TB'>).detail
      handleAutoTidy(dir === 'TB' ? 'TB' : 'LR')
    }
    const onReverse = () => handleReverseSelection()
    const onExtractFn = () => wrapSelectionInContainer('function')
    const onWrapLoop = () => wrapSelectionInContainer('simple_loop')
    window.addEventListener('flow:set-tool', onSetTool)
    window.addEventListener('flow:toggle-mute', onMute)
    window.addEventListener('flow:auto-tidy', onTidy)
    window.addEventListener('flow:reverse-selection', onReverse)
    window.addEventListener('flow:extract-function', onExtractFn)
    window.addEventListener('flow:wrap-loop', onWrapLoop)
    return () => {
      window.removeEventListener('flow:set-tool', onSetTool)
      window.removeEventListener('flow:toggle-mute', onMute)
      window.removeEventListener('flow:auto-tidy', onTidy)
      window.removeEventListener('flow:reverse-selection', onReverse)
      window.removeEventListener('flow:extract-function', onExtractFn)
      window.removeEventListener('flow:wrap-loop', onWrapLoop)
    }
  }, [setToolAndBroadcast, handleToggleMute, handleAutoTidy, handleReverseSelection, wrapSelectionInContainer])

  // Windows-style right-click marquee box select
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const drag = rightDragRef.current
      if (!drag) return
      const dx = e.clientX - drag.startX
      const dy = e.clientY - drag.startY
      if (!drag.dragged && Math.hypot(dx, dy) > 6) {
        drag.dragged = true
        setMenu(null)
      }
      if (drag.dragged) {
        setMarquee({ startX: drag.startX, startY: drag.startY, curX: e.clientX, curY: e.clientY })
      }
    }

    const handleMouseUp = (e: MouseEvent) => {
      const drag = rightDragRef.current
      if (!drag) return
      rightDragRef.current = null
      if (!drag.dragged) return

      suppressContextMenuRef.current = true
      setTimeout(() => {
        suppressContextMenuRef.current = false
      }, 60)

      const p1 = screenToFlowPosition({ x: Math.min(drag.startX, e.clientX), y: Math.min(drag.startY, e.clientY) })
      const p2 = screenToFlowPosition({ x: Math.max(drag.startX, e.clientX), y: Math.max(drag.startY, e.clientY) })

      const selectChanges = flowNodes.map((n: any) => {
        const w = Number(n.measured?.width || n.width || 190)
        const h = Number(n.measured?.height || n.height || 80)
        const nx1 = n.position.x
        const ny1 = n.position.y
        const nx2 = nx1 + w
        const ny2 = ny1 + h
        const intersects = nx1 <= p2.x && nx2 >= p1.x && ny1 <= p2.y && ny2 >= p1.y
        return { id: n.id, type: 'select' as const, selected: intersects }
      })
      onActiveFlowNodesChange(selectChanges)
      setMarquee(null)
    }

    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)
    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
  }, [flowNodes, onActiveFlowNodesChange, screenToFlowPosition])

  useEffect(() => {
    const handleShortcuts = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const activeEl = document.activeElement as HTMLElement | null
      if (
        (target &&
          (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
            target.isContentEditable ||
            Boolean(target.closest?.('.monaco-editor')))) ||
        Boolean(activeEl?.closest?.('.monaco-editor'))
      ) {
        return
      }
      if (e.key === 'Escape') {
        if (pendingNode) {
          e.preventDefault()
          setPendingNode(null)
          return
        }
        if (activeTool === 'knife') {
          e.preventDefault()
          setToolAndBroadcast('select')
          return
        }
      }
      const key = e.key.toLowerCase()
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && key === 'l') {
        e.preventDefault()
        handleAutoTidy('LR')
        return
      }
      if (e.altKey && e.shiftKey && key === 'l') {
        e.preventDefault()
        handleAutoTidy('TB')
        return
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && key === 'r') {
        e.preventDefault()
        handleReverseSelection()
        return
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && key === 'g') {
        e.preventDefault()
        wrapSelectionInContainer('function')
        return
      }
      if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && key === 'w') {
        e.preventDefault()
        wrapSelectionInContainer('simple_loop')
        return
      }
      if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && key === 'm') {
        if (isReadOnly) return
        e.preventDefault()
        usePanelStore.getState().showPanel('modifiers')
        const pos = {
          x: lastCursorRef.current.x || window.innerWidth / 2 - 120,
          y: lastCursorRef.current.y || window.innerHeight / 2 - 140,
        }
        requestAnimationFrame(() => {
          window.dispatchEvent(new CustomEvent('flow:open-add-modifier', { detail: pos }))
        })
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return

      if (e.shiftKey && key === 'a') {
        if (isReadOnly) return
        e.preventDefault()
        setMenu(null)
        setQuickEdit(null)
        setPendingNode(null)
        setQuickAdd({
          open: true,
          x: lastCursorRef.current.x || window.innerWidth / 2,
          y: lastCursorRef.current.y || window.innerHeight / 2,
        })
      } else if (e.shiftKey && key === 'd') {
        if (isReadOnly) return
        const selId = useFlowStore.getState().selectedNodeId
        if (!selId) return
        e.preventDefault()
        handleDuplicate(selId)
      } else if (!e.shiftKey && key === 'v') {
        setToolAndBroadcast('select')
      } else if (!e.shiftKey && key === 'k') {
        if (isReadOnly) return
        setToolAndBroadcast('knife')
      } else if (!e.shiftKey && key === 'm') {
        e.preventDefault()
        handleToggleMute()
      } else if (!e.shiftKey && key === 'x') {
        if (isReadOnly) return
        const selId = useFlowStore.getState().selectedNodeId
        if (!selId) return
        e.preventDefault()
        deleteActiveFlowNode(selId)
      } else if (!e.shiftKey && (key === 'f' || key === 'home')) {
        e.preventDefault()
        try {
          fitView({ padding: 0.2, duration: 220 })
        } catch {}
      }
    }
    window.addEventListener('keydown', handleShortcuts)
    return () => window.removeEventListener('keydown', handleShortcuts)
  }, [isReadOnly, fitView, deleteActiveFlowNode, pendingNode, activeTool, setToolAndBroadcast, handleToggleMute, handleAutoTidy, handleReverseSelection, wrapSelectionInContainer])

  return (
    <div 
      className="w-full h-full relative" 
      onContextMenu={(e) => {
        if (suppressContextMenuRef.current) {
          e.preventDefault()
          e.stopPropagation()
          return
        }
        e.preventDefault()
      }}
      onMouseDown={(e) => {
        if (e.button === 2 && !pendingNode && activeTool === 'select') {
          const el = e.target as HTMLElement | null
          if (el && !el.closest('.react-flow__node')) {
            rightDragRef.current = { startX: e.clientX, startY: e.clientY, dragged: false }
          }
        }
      }}
      onMouseMove={(e) => {
        lastCursorRef.current = { x: e.clientX, y: e.clientY }
        if (pendingNode) {
          setPendingNode((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY } : null))
        }
      }}
      onDrop={onDrop}
      onDragOver={onDragOver}
    >
      {/* Component Package Header Bar (Hidden in favor of WorkspaceTabBar tabs) */}
      {activePackage && (
        <div style={{
          display: 'none',
          position: 'absolute',
          top: 10,
          left: '50%',
          transform: 'translateX(-50%)',
          background: 'rgba(17, 20, 28, 0.95)',
          backdropFilter: 'blur(16px)',
          border: '1px solid rgba(47, 209, 139, 0.4)', // Distinct green border for package context
          borderRadius: 8,
          boxShadow: '0 8px 32px rgba(0,0,0,0.6), 0 0 20px rgba(47,209,139,0.12)',
          padding: '8px 16px',
          zIndex: 100,
          alignItems: 'center',
          gap: 16,
          fontFamily: 'var(--font-sans)',
        }}>
          {/* Label indicating component package editor */}
          <span style={{
            background: 'rgba(47, 209, 139, 0.15)',
            color: '#2fd18b',
            fontSize: 9,
            fontWeight: 800,
            padding: '2px 6px',
            borderRadius: 4,
            letterSpacing: '0.5px',
            textTransform: 'uppercase',
            fontFamily: 'var(--font-mono)'
          }}>
            Package Editor
          </span>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ color: '#f0f4fc', fontSize: 11, fontWeight: 700 }}>
              {activePackage.name}
            </span>
            <span style={{ color: '#546484', fontSize: 10, fontFamily: 'var(--font-mono)' }}>
              ({activePackage.id})
            </span>
          </div>

          <div style={{ width: 1, height: 12, background: 'var(--color-border)' }} />

          <div style={{ display: 'flex', gap: 10, fontSize: 10, color: 'var(--color-text-dim)' }}>
            <span>Nodes: <strong style={{ color: 'var(--color-text-normal)' }}>{activePackage.nodes.length}</strong></span>
            <span>Edges: <strong style={{ color: 'var(--color-text-normal)' }}>{activePackage.edges.length}</strong></span>
          </div>

          <div style={{ width: 1, height: 12, background: 'var(--color-border)' }} />

          <button
            onClick={exitComponentPackage}
            style={{
              background: 'rgba(255,95,158,0.08)',
              border: '1px solid rgba(255,95,158,0.2)',
              color: '#ff5f9e',
              fontSize: 9.5,
              fontWeight: 700,
              cursor: 'pointer',
              padding: '2px 8px',
              borderRadius: 4,
              letterSpacing: '0.3px',
              transition: 'background 0.1s',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,95,158,0.15)' }}
            onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,95,158,0.08)' }}
          >
            ← EXIT PACKAGE
          </button>
        </div>
      )}

      {/* Sub-flow Breadcrumb Navigation Bar (Hidden in favor of WorkspaceTabBar tabs) */}
      {isInSubFlow && (
        <div style={{
          display: 'none',
          position: 'absolute',
          top: 10,
          left: '50%',
          transform: 'translateX(-50%)',
          background: 'rgba(17, 20, 28, 0.92)',
          backdropFilter: 'blur(16px)',
          border: '1px solid rgba(95, 163, 255, 0.25)',
          borderRadius: 8,
          boxShadow: '0 8px 32px rgba(0,0,0,0.5), 0 0 20px rgba(95,163,255,0.08)',
          padding: '6px 14px',
          zIndex: 100,
          alignItems: 'center',
          gap: 6,
          fontFamily: 'var(--font-sans)',
        }}>
          <button
            onClick={exitToMainFlow}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#5fa3ff',
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
              padding: '2px 4px',
              borderRadius: 3,
              transition: 'background 0.1s',
            }}
            onMouseEnter={e => e.currentTarget.style.background = 'rgba(95,163,255,0.1)'}
            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
          >
            Main Flow
          </button>
          {subFlowStack.map((nodeId, idx) => {
            const parentNode = mainFlowNodes.find(n => n.id === nodeId)
            const fnName = (parentNode?.data as any)?.params?.name || 'function'
            const isLast = idx === subFlowStack.length - 1
            return (
              <span key={nodeId} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ color: 'rgba(255,255,255,0.2)', fontSize: 10 }}>›</span>
                {isLast ? (
                  <span style={{
                    color: '#f0f4fc',
                    fontSize: 11,
                    fontWeight: 700,
                    fontFamily: 'var(--font-mono)',
                    background: 'rgba(95,163,255,0.12)',
                    padding: '2px 8px',
                    borderRadius: 4,
                    border: '1px solid rgba(95,163,255,0.2)',
                  }}>
                    {fnName}()
                  </span>
                ) : (
                  <button
                    onClick={() => {
                      // Navigate back to this level (pop everything after)
                      const depth = idx + 1
                      for (let i = subFlowStack.length; i > depth; i--) exitSubFlow()
                    }}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: '#5fa3ff',
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                      padding: '2px 4px',
                      borderRadius: 3,
                      fontFamily: 'var(--font-mono)',
                    }}
                  >
                    {fnName}()
                  </button>
                )}
              </span>
            )
          })}
          <span style={{ color: 'rgba(255,255,255,0.15)', fontSize: 10, margin: '0 2px' }}>|</span>
          <button
            onClick={exitSubFlow}
            style={{
              background: 'rgba(255,95,158,0.08)',
              border: '1px solid rgba(255,95,158,0.2)',
              color: '#ff5f9e',
              fontSize: 9.5,
              fontWeight: 700,
              cursor: 'pointer',
              padding: '2px 8px',
              borderRadius: 4,
              letterSpacing: '0.3px',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,95,158,0.15)' }}
            onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,95,158,0.08)' }}
          >
            ← BACK
          </button>
        </div>
      )}

      {/* Subflow Header Bar (Read Only / Editing Override) */}
      {isSubflowDoc && activeDoc && (
        <div
          style={{
            position: 'absolute',
            top: 12,
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'var(--color-bg-panel)',
            border: '1px solid var(--color-border)',
            borderRadius: 6,
            boxShadow: '0 6px 18px var(--color-shadow)',
            height: 30,
            padding: '0 6px 0 10px',
            zIndex: 100,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 11.5,
          }}
        >
          <span style={{ color: 'var(--color-text-bright)', fontWeight: 600 }}>
            {activeDoc.title.replace(/^(📦|🔓)\s*/, '')}
          </span>
          <div style={{ width: 1, height: 14, background: 'var(--color-border)' }} />
          {isReadOnly ? (
            <>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: 11,
                  color: 'var(--color-text-dim)',
                }}
              >
                <Lock className="w-3 h-3" />
                Read only
              </span>
              <button
                type="button"
                onClick={() => {
                  unlockSubflowDocument(activeDoc.id, (activeDoc as any).componentInstanceId)
                  setNotification('Subflow unlocked for editing.')
                }}
                title="Unlock subflow to override this component instance"
                className="ui-topbar-btn"
                style={{
                  height: 22,
                  padding: '0 8px',
                  fontSize: 11,
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-accent)',
                }}
              >
                Unlock
              </button>
            </>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: 11,
                  color: 'var(--color-success)',
                  fontWeight: 500,
                }}
              >
                <Unlock className="w-3 h-3" />
                Override
              </span>
              {activeDoc.dirty && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      saveSubflowOverride(activeDoc.id)
                      setNotification('Component override saved.')
                    }}
                    style={{
                      background: 'var(--color-accent)',
                      border: 'none',
                      color: '#ffffff',
                      fontSize: 11,
                      fontWeight: 600,
                      height: 22,
                      padding: '0 8px',
                      borderRadius: 4,
                      cursor: 'pointer',
                    }}
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      revertSubflowOverride(activeDoc.id)
                      setNotification('Reverted to package default.')
                    }}
                    className="ui-tab-close"
                    style={{
                      height: 22,
                      padding: '0 7px',
                      marginLeft: 0,
                      fontSize: 11,
                      border: '1px solid var(--color-danger-border)',
                      color: 'var(--color-danger)',
                      borderRadius: 4,
                    }}
                  >
                    Revert
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Live traversal output HUD (top-right corner) */}
      {isSimActive && (() => {
        const varEntries = Object.entries(simVariables || {}).slice(0, 6)
        return (
          <div
            style={{
              position: 'absolute',
              top: 12,
              right: 12,
              zIndex: 40,
              width: 268,
              borderRadius: 7,
              background: 'var(--color-bg-panel)',
              border: '1px solid var(--color-border)',
              boxShadow: '0 8px 24px var(--color-shadow)',
              overflow: 'hidden',
              fontSize: 11,
              color: 'var(--color-text-normal)',
              pointerEvents: 'auto',
            }}
          >
            {/* Header strip */}
            <div
              style={{
                height: 28,
                padding: '0 8px 0 10px',
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                background: 'var(--color-bg-header)',
                borderBottom: latestSimLog || varEntries.length > 0 ? '1px solid var(--color-border-subtle)' : 'none',
              }}
            >
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: simStatus === 'running' ? 'var(--color-power)' : 'var(--color-warning)',
                  flexShrink: 0,
                }}
              />
              <span className="font-mono tabular-nums" style={{ fontSize: 10.5, color: 'var(--color-text-dim)', flexShrink: 0 }}>
                Step {simStep}
              </span>
              {activeSimLabel && (
                <span
                  title={activeSimLabel}
                  style={{
                    color: 'var(--color-text-bright)',
                    fontWeight: 600,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    minWidth: 0,
                    flex: 1,
                  }}
                >
                  {activeSimLabel}
                </span>
              )}
              {!activeSimLabel && <div style={{ flex: 1 }} />}
            </div>

            {/* Latest action output */}
            {latestSimLog && (
              <div
                className="font-mono"
                title={latestSimLog}
                style={{
                  padding: '6px 10px',
                  fontSize: 10.5,
                  color: 'var(--color-text-normal)',
                  background: 'var(--color-bg-console)',
                  borderBottom: varEntries.length > 0 ? '1px solid var(--color-border-subtle)' : 'none',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {latestSimLog}
              </div>
            )}

            {/* Live variable values */}
            {varEntries.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {varEntries.map(([name, val], idx) => (
                  <div
                    key={name}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      height: 24,
                      padding: '0 10px',
                      borderTop: idx === 0 ? 'none' : '1px solid var(--color-border-subtle)',
                      fontSize: 11,
                    }}
                  >
                    <span
                      className="font-mono"
                      style={{
                        color: 'var(--color-text-dim)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {name}
                    </span>
                    <span
                      className="font-mono tabular-nums"
                      style={{
                        color: 'var(--color-text-bright)',
                        fontWeight: 500,
                        flexShrink: 0,
                      }}
                    >
                      {String(val)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      })()}

      <ReactFlow
        nodes={flowNodes}
        edges={animatedEdges}
        nodeTypes={nodeTypes}
        onNodesChange={onActiveFlowNodesChange}
        onEdgesChange={onActiveFlowEdgesChange}
        onConnect={onConnect}
        onDoubleClick={onPaneDoubleClick}
        minZoom={isZoomLocked && lockedZoomLevel !== null ? lockedZoomLevel : 0.1}
        maxZoom={isZoomLocked && lockedZoomLevel !== null ? lockedZoomLevel : 4}
        zoomOnScroll={!isZoomLocked}
        zoomOnPinch={!isZoomLocked}
        zoomOnDoubleClick={!isZoomLocked}
        panOnDrag={true}
        nodesDraggable={!isReadOnly}
        nodesConnectable={!isReadOnly}
        deleteKeyCode={isReadOnly ? null : ['Backspace', 'Delete']}
        elementsSelectable={true}
        onNodeDragStart={() => { if (!isReadOnly) pushHistory() }}
        onNodesDelete={() => { if (!isReadOnly) pushHistory() }}
        onEdgesDelete={() => { if (!isReadOnly) pushHistory() }}
        onNodeClick={(_, node) => setSelectedNode(node.id)}
        onNodeDoubleClick={onNodeDoubleClick}
        onPaneClick={() => { setSelectedNode(null); setMenu(null); setQuickEdit(null) }}
        onNodeContextMenu={onNodeContextMenu}
        proOptions={{ hideAttribution: true }}
        snapToGrid={canvasSettings.snapToGrid}
        snapGrid={[canvasSettings.gridDensity, canvasSettings.gridDensity]}
        connectionLineType={mappedConnectionLineType}
        fitView
        style={{ background: 'var(--color-bg-base)' }}
      >
        {showGrid && <Background variant={BackgroundVariant.Lines} gap={canvasSettings.gridDensity} size={1} color="var(--color-canvas-grid)" />}
        <Controls
          showInteractive={false}
          style={{ background: 'var(--color-bg-panel)', border: '1px solid var(--color-border)', color: 'var(--color-text-normal)' }}
        >
          <ControlButton
            onClick={handleToggleZoomLock}
            title={isZoomLocked ? 'Unlock Canvas Zoom (Zoom is currently locked)' : 'Lock Canvas Zoom'}
            aria-label={isZoomLocked ? 'Unlock Canvas Zoom' : 'Lock Canvas Zoom'}
            style={{
              color: isZoomLocked ? 'var(--color-accent)' : 'var(--color-text-dim)',
              background: isZoomLocked ? 'var(--color-accent-dim)' : 'transparent',
            }}
          >
            {isZoomLocked ? <Lock className="w-3.5 h-3.5" style={{ color: 'var(--color-accent)' }} /> : <Unlock className="w-3.5 h-3.5" />}
          </ControlButton>
        </Controls>
        {showMinimap && (
          <MiniMap 
            style={{
              background: 'var(--color-bg-panel)',
              border: '1px solid var(--color-border)',
              borderRadius: 8,
            }}
            maskColor="var(--color-bg-overlay)"
            nodeColor={getMiniMapNodeColor}
            nodeStrokeColor={getMiniMapNodeColor}
            nodeBorderRadius={4}
          />
        )}
      </ReactFlow>

      {/* Context Menu */}
      {menu && !quickEdit && (
        <div 
          style={{
            position: 'fixed',
            top: menu.y,
            left: menu.x,
            background: 'var(--color-dropdown-bg)',
            border: '1px solid var(--color-border)',
            boxShadow: '0 8px 24px var(--color-shadow)',
            borderRadius: 6,
            zIndex: 10000,
            padding: '4px 0',
            minWidth: 164,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Quick Edit - only show if node has params and not read-only */}
          {!isReadOnly && (() => {
            const node = flowNodes.find(n => n.id === menu.nodeId)
            if (!node) return null

            const isSubFlowStart = node.data?.nodeType === 'start' && subFlowStack.length > 0
            const parentFnNode = isSubFlowStart ? (() => {
              const parentId = subFlowStack[subFlowStack.length - 1]
              let parentNode = mainFlowNodes.find(n => n.id === parentId)
              if (!parentNode) {
                for (const sfId of Object.keys(subFlows)) {
                  const found = subFlows[sfId].nodes.find(n => n.id === parentId)
                  if (found) { parentNode = found; break; }
                }
              }
              return parentNode
            })() : null

            const targetNode = parentFnNode || node
            const data = targetNode.data as any
            const params = data?.params || {}

            const paramsToEdit = { ...params }
            delete paramsToEdit.parameters
            delete paramsToEdit.arguments

            const hasParams = Object.keys(paramsToEdit).length > 0
            return hasParams ? (
              <button
                type="button"
                onClick={() => { handleOpenQuickEdit(menu.nodeId, menu.x, menu.y); setMenu(null) }}
                className="ui-menu-item"
                style={{ justifyContent: 'flex-start', gap: 8 }}
              >
                <Edit2 className="w-3.5 h-3.5" style={{ color: 'var(--color-text-dim)' }} />
                Quick edit
              </button>
            ) : null
          })()}
          
          {!isReadOnly && (
            <button
              type="button"
              onClick={() => { handleDuplicate(menu.nodeId); setMenu(null) }}
              className="ui-menu-item"
              style={{ justifyContent: 'flex-start', gap: 8 }}
            >
              <Copy className="w-3.5 h-3.5" style={{ color: 'var(--color-text-dim)' }} />
              Duplicate
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setSelectedNode(menu.nodeId)
              usePanelStore.getState().showPanel('properties')
              setMenu(null)
            }}
            className="ui-menu-item"
            style={{ justifyContent: 'flex-start', gap: 8 }}
          >
            <Sliders className="w-3.5 h-3.5" style={{ color: 'var(--color-text-dim)' }} />
            Inspect properties
          </button>

          {!isReadOnly && (
            <>
              <div style={{ height: 1, background: 'var(--color-border-subtle)', margin: '4px 0' }} />
              <button
                type="button"
                onClick={() => { deleteActiveFlowNode(menu.nodeId); setMenu(null) }}
                className="ui-tab-close"
                style={{
                  width: '100%',
                  borderRadius: 0,
                  marginLeft: 0,
                  padding: '6px 12px',
                  fontSize: 11.5,
                  color: 'var(--color-danger)',
                  justifyContent: 'flex-start',
                  gap: 8,
                }}
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            </>
          )}
        </div>
      )}

      {/* Inline Quick Edit Floating Panel */}
      {quickEdit && (
        <div
          ref={quickEditRef}
          style={{
            position: 'fixed',
            top: quickEdit.y,
            left: quickEdit.x,
            background: 'var(--color-bg-panel)',
            border: '1px solid var(--color-border)',
            boxShadow: '0 12px 32px var(--color-shadow)',
            borderRadius: 7,
            zIndex: 10001,
            minWidth: 248,
            maxWidth: 320,
            overflow: 'visible',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div style={{
            height: 32,
            padding: '0 10px 0 12px',
            background: 'var(--color-bg-header)',
            borderBottom: '1px solid var(--color-border)',
            borderRadius: '7px 7px 0 0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}>
            <span style={{
              fontSize: 11.5,
              fontWeight: 600,
              color: 'var(--color-text-bright)',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}>
              <Edit2 className="w-3 h-3" style={{ color: 'var(--color-accent)' }} />
              Quick edit
            </span>
            <button
              type="button"
              onClick={() => setQuickEdit(null)}
              aria-label="Close quick edit"
              className="ui-icon-btn"
              style={{ padding: 3 }}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Parameter Fields */}
          <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            {Object.entries(quickEdit.params).map(([key, val]) => {
              if (key === 'parameters') return null
              if (key === 'inputs') {
                let inputsList: { name: string; type: string }[] = []
                if (Array.isArray(val)) inputsList = val
                else if (typeof val === 'string' && val.trim() !== '') {
                  try { inputsList = JSON.parse(val); } catch(e) {}
                }

                return (
                  <div key={key} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <label style={{ fontSize: 9, color: '#546484', fontWeight: 700, textTransform: 'uppercase', fontFamily: 'var(--font-mono)' }}>
                        Inputs ({inputsList.length})
                      </label>
                      <button
                        onClick={() => {
                          const newInputs = [...inputsList, { name: `input${inputsList.length + 1}`, type: 'int' }]
                          setQuickEdit(prev => prev ? {
                            ...prev,
                            params: { ...prev.params, inputs: newInputs, parameters: newInputs }
                          } : null)
                        }}
                        style={{
                          background: 'rgba(56, 189, 248, 0.15)',
                          border: '1px solid rgba(56, 189, 248, 0.3)',
                          borderRadius: 3,
                          padding: '2px 6px',
                          fontSize: 9,
                          color: '#38bdf8',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 3,
                        }}
                      >
                        <Plus className="w-2.5 h-2.5" />
                        <span>Add Input</span>
                      </button>
                    </div>

                    {inputsList.length === 0 ? (
                      <div style={{ fontSize: 10, color: '#546484', fontStyle: 'italic', fontFamily: 'var(--font-mono)' }}>
                        (No inputs defined)
                      </div>
                    ) : (
                      inputsList.map((input, idx) => (
                        <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <input
                            value={input.name}
                            placeholder="Input Name"
                            onChange={(e) => {
                              const newInputs = [...inputsList]
                              newInputs[idx] = { ...newInputs[idx], name: e.target.value }
                              setQuickEdit(prev => prev ? {
                                ...prev,
                                params: { ...prev.params, inputs: newInputs, parameters: newInputs }
                              } : null)
                            }}
                            style={{
                              flex: 1,
                              background: '#07090d',
                              border: '1px solid #1e2638',
                              borderRadius: 4,
                              padding: '4px 6px',
                              color: '#f0f4fc',
                              fontSize: 11,
                              fontFamily: 'var(--font-mono)',
                              outline: 'none',
                            }}
                          />
                          <CustomSelect
                            value={input.type || 'int'}
                            options={[
                              { value: 'int', label: 'int' },
                              { value: 'float', label: 'float' },
                              { value: 'bool', label: 'bool' },
                              { value: 'char', label: 'char' },
                              { value: 'String', label: 'String' },
                              { value: 'long', label: 'long' },
                              { value: 'void', label: 'void' },
                            ]}
                            onChange={(newVal) => {
                              const newInputs = [...inputsList]
                              newInputs[idx] = { ...newInputs[idx], type: newVal }
                              setQuickEdit(prev => prev ? {
                                ...prev,
                                params: { ...prev.params, inputs: newInputs, parameters: newInputs }
                              } : null)
                            }}
                            style={{ width: 85 }}
                          />
                          <button
                            onClick={() => {
                              const newInputs = inputsList.filter((_, i) => i !== idx)
                              setQuickEdit(prev => prev ? {
                                ...prev,
                                params: { ...prev.params, inputs: newInputs, parameters: newInputs }
                              } : null)
                            }}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: '#ef5f5f',
                              cursor: 'pointer',
                              padding: 2,
                              display: 'flex',
                              alignItems: 'center',
                            }}
                          >
                            <Trash2 className="w-3 h-3 text-[#ef5f5f]" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                )
              }

              if (key === 'returnType') {
                return (
                  <div key={key}>
                    <label style={{ fontSize: 9, color: '#546484', fontWeight: 700, textTransform: 'uppercase', marginBottom: 4, display: 'block', fontFamily: 'var(--font-mono)' }}>
                      RETURN TYPE
                    </label>
                    <CustomSelect
                      value={val || 'void'}
                      options={[
                        { value: 'void', label: 'void' },
                        { value: 'int', label: 'int' },
                        { value: 'float', label: 'float' },
                        { value: 'bool', label: 'bool' },
                        { value: 'char', label: 'char' },
                        { value: 'String', label: 'String' },
                        { value: 'long', label: 'long' },
                      ]}
                      onChange={(newVal) => {
                        setQuickEdit(prev => prev ? {
                          ...prev,
                          params: { ...prev.params, [key]: newVal }
                        } : null)
                      }}
                    />
                  </div>
                )
              }

              return (
                <div key={key}>
                  <label style={{
                    display: 'block',
                    fontSize: 9,
                    color: '#546484',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.5px',
                    marginBottom: 4,
                    fontFamily: 'var(--font-mono)',
                  }}>
                    {key}
                  </label>
                  <input
                    autoFocus={Object.keys(quickEdit.params).indexOf(key) === 0}
                    value={val}
                    onChange={(e) => {
                      setQuickEdit(prev => prev ? {
                        ...prev,
                        params: { ...prev.params, [key]: e.target.value }
                      } : null)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveQuickEdit()
                      if (e.key === 'Escape') setQuickEdit(null)
                    }}
                    style={{
                      width: '100%',
                      background: '#07090d',
                      border: '1px solid #1e2638',
                      borderRadius: 4,
                      padding: '6px 10px',
                      color: '#f0f4fc',
                      fontSize: 12,
                      fontFamily: 'var(--font-mono)',
                      outline: 'none',
                      transition: 'border-color 0.15s, box-shadow 0.15s',
                    }}
                    onFocus={e => {
                      e.target.style.borderColor = '#5fa3ff'
                      e.target.style.boxShadow = '0 0 0 2px rgba(95,163,255,0.15)'
                    }}
                    onBlur={e => {
                      e.target.style.borderColor = '#1e2638'
                      e.target.style.boxShadow = 'none'
                    }}
                  />
                </div>
              )
            })}
          </div>

          {/* Footer Buttons */}
          <div style={{
            padding: '8px 12px',
            borderTop: '1px solid #1e2638',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 6,
          }}>
            <button
              onClick={() => setQuickEdit(null)}
              style={{
                background: 'transparent',
                border: '1px solid #1e2638',
                borderRadius: 4,
                padding: '4px 12px',
                fontSize: 10,
                color: '#a5b3cd',
                cursor: 'pointer',
                fontWeight: 600,
                transition: 'all 0.1s',
              }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = '#546484'; e.currentTarget.style.color = '#f0f4fc' }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = '#1e2638'; e.currentTarget.style.color = '#a5b3cd' }}
            >
              Cancel
            </button>
            <button
              onClick={handleSaveQuickEdit}
              style={{
                background: '#2fd18b',
                border: 'none',
                borderRadius: 4,
                padding: '4px 14px',
                fontSize: 10,
                color: '#0a0b0e',
                cursor: 'pointer',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                transition: 'all 0.1s',
                boxShadow: '0 0 8px rgba(47,209,139,0.2)',
              }}
              onMouseEnter={e => { e.currentTarget.style.background = '#25b577'; e.currentTarget.style.boxShadow = '0 0 12px rgba(47,209,139,0.35)' }}
              onMouseLeave={e => { e.currentTarget.style.background = '#2fd18b'; e.currentTarget.style.boxShadow = '0 0 8px rgba(47,209,139,0.2)' }}
            >
              <Check className="w-3 h-3" />
              Apply
            </button>
          </div>
        </div>
      )}

      {notification && (
        <div
          role="status"
          style={{
            position: 'absolute',
            bottom: 14,
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'var(--color-bg-panel)',
            border: '1px solid var(--color-border)',
            borderRadius: 6,
            boxShadow: '0 6px 18px var(--color-shadow)',
            padding: '6px 10px 6px 12px',
            zIndex: 10002,
            pointerEvents: 'auto',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            maxWidth: 'calc(100% - 32px)',
          }}
        >
          <span style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--color-text-bright)' }}>
            {notification}
          </span>
          <button
            type="button"
            onClick={() => setNotification(null)}
            aria-label="Dismiss notification"
            className="ui-icon-btn"
            style={{ padding: 2, marginLeft: 2 }}
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}
      {/* Right-click Marquee Box Selection */}
      {marquee && (
        <div
          style={{
            position: 'fixed',
            left: Math.min(marquee.startX, marquee.curX),
            top: Math.min(marquee.startY, marquee.curY),
            width: Math.abs(marquee.curX - marquee.startX),
            height: Math.abs(marquee.curY - marquee.startY),
            background: 'var(--color-accent-dim)',
            border: '1px solid var(--color-accent)',
            borderRadius: 2,
            pointerEvents: 'none',
            zIndex: 10014,
          }}
        />
      )}

      {/* Knife Wire Cutter Overlay */}
      {activeTool === 'knife' && !isReadOnly && (
        <div
          onMouseDown={(e) => {
            if (e.button !== 0) return
            e.stopPropagation()
            setKnifeLine({ x1: e.clientX, y1: e.clientY, x2: e.clientX, y2: e.clientY })
          }}
          onMouseMove={(e) => {
            if (!knifeLine) return
            setKnifeLine((prev) => (prev ? { ...prev, x2: e.clientX, y2: e.clientY } : null))
          }}
          onMouseUp={(e) => {
            if (!knifeLine) return
            const a = screenToFlowPosition({ x: knifeLine.x1, y: knifeLine.y1 })
            const b = screenToFlowPosition({ x: e.clientX, y: e.clientY })
            setKnifeLine(null)

            const ccw = (p1: { x: number; y: number }, p2: { x: number; y: number }, p3: { x: number; y: number }) =>
              (p3.y - p1.y) * (p2.x - p1.x) > (p2.y - p1.y) * (p3.x - p1.x)
            const intersects = (
              p1: { x: number; y: number },
              p2: { x: number; y: number },
              p3: { x: number; y: number },
              p4: { x: number; y: number }
            ) => ccw(p1, p3, p4) !== ccw(p2, p3, p4) && ccw(p1, p2, p3) !== ccw(p1, p2, p4)

            const kept = flowEdges.filter((edge: any) => {
              const src = flowNodes.find((n: any) => n.id === edge.source)
              const tgt = flowNodes.find((n: any) => n.id === edge.target)
              if (!src || !tgt) return true
              const s = {
                x: src.position.x + Number(src.measured?.width || src.width || 180) / 2,
                y: src.position.y + Number(src.measured?.height || src.height || 64) / 2,
              }
              const t = {
                x: tgt.position.x + Number(tgt.measured?.width || tgt.width || 180) / 2,
                y: tgt.position.y + Number(tgt.measured?.height || tgt.height || 64) / 2,
              }
              return !intersects(a, b, s, t)
            })

            const cutCount = flowEdges.length - kept.length
            if (cutCount > 0) {
              pushHistory()
              setActiveFlowEdges(kept)
              setNotification(`Cut ${cutCount} wire${cutCount === 1 ? '' : 's'}`)
            }
          }}
          onContextMenu={(e) => {
            e.preventDefault()
            setToolAndBroadcast('select')
          }}
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 10012,
            cursor: 'crosshair',
          }}
        >
          {knifeLine && (
            <svg
              style={{
                position: 'fixed',
                inset: 0,
                width: '100vw',
                height: '100vh',
                pointerEvents: 'none',
              }}
            >
              <line
                x1={knifeLine.x1}
                y1={knifeLine.y1}
                x2={knifeLine.x2}
                y2={knifeLine.y2}
                stroke="var(--color-danger)"
                strokeWidth="2"
                strokeDasharray="5 4"
                strokeLinecap="round"
              />
            </svg>
          )}
        </div>
      )}

      {pendingNode && (
        <>
          <div
            onClick={(e) => {
              e.stopPropagation()
              const position = screenToFlowPosition({ x: e.clientX, y: e.clientY })
              placeFlowNodeAt(pendingNode.config, position, pendingNode.connectFromId)
              setPendingNode(null)
            }}
            onContextMenu={(e) => {
              e.preventDefault()
              e.stopPropagation()
              setPendingNode(null)
            }}
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 10015,
              cursor: 'crosshair',
            }}
          />
          <div
            style={{
              position: 'fixed',
              left: pendingNode.x - 12,
              top: pendingNode.y - 12,
              pointerEvents: 'none',
              zIndex: 10016,
              minWidth: 168,
              borderRadius: 7,
              background: 'var(--color-bg-panel)',
              border: '1px dashed var(--color-accent)',
              boxShadow: '0 8px 24px var(--color-shadow)',
              opacity: 0.92,
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                padding: '6px 10px',
                background: 'var(--color-accent-dim)',
                borderBottom: '1px solid var(--color-border-subtle)',
                fontSize: 11.5,
                fontWeight: 600,
                color: 'var(--color-text-bright)',
              }}
            >
              {pendingNode.config.label}
            </div>
            <div
              style={{
                padding: '5px 10px',
                fontSize: 10,
                color: 'var(--color-text-dim)',
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
              }}
            >
              <span>Click to place · Esc to cancel</span>
              {pendingNode.connectFromId && pendingNode.config.nodeType !== 'start' && (() => {
                const src = flowNodes.find((n: any) => n.id === pendingNode.connectFromId)
                const srcType = (src?.data as any)?.nodeType
                if (!src || srcType === 'end' || srcType === 'return') return null
                const srcLabel = (src.data as any)?.label || src.id
                return (
                  <span className="font-mono" style={{ color: 'var(--color-accent)', fontSize: 9.5 }}>
                    → Connect from {srcLabel}
                  </span>
                )
              })()}
            </div>
          </div>
        </>
      )}
      <QuickAddPalette
        open={quickAdd.open}
        x={quickAdd.x}
        y={quickAdd.y}
        mode="flow"
        onSelect={(nodeConfig) => {
          setPendingNode({
            config: nodeConfig,
            x: lastCursorRef.current.x || quickAdd.x,
            y: lastCursorRef.current.y || quickAdd.y,
            connectFromId: useFlowStore.getState().selectedNodeId,
          })
        }}
        onClose={() => setQuickAdd((prev) => ({ ...prev, open: false }))}
      />
    </div>
  )
}

export default function FlowCanvas() {
  return (
    <ReactFlowProvider>
      <FlowCanvasInner />
    </ReactFlowProvider>
  )
}