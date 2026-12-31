'use client'

import { useCallback, useState, useEffect, useMemo, useRef } from 'react'
import {
  ReactFlow,
  Background,
  Controls,
  ControlButton,
  BackgroundVariant,
  Connection,
  addEdge,
  ConnectionMode,
  ConnectionLineType,
  ReactFlowProvider,
  useReactFlow,
  useUpdateNodeInternals,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useFlowStore } from '@/store/userFlowStore'
import { usePanelStore } from '@/store/usePanelStore'
import { useSettingsStore } from '@/store/useSettingsStore'
import { useSimulationStore } from '@/store/useSimulationStore'
import { isBoardSchemaNode, generateDeterministicInstanceName } from '@/store/nodeIdentity'
import { resolveCanonicalPackageId, instantiatePackageGraph } from '@/lib/packages/packageGraphInstantiator'
import UnoNode from './UnoNode'
import BoardNode from './BoardNode'
import ComponentNode from './ComponentNode'
import QuickAddPalette from '@/components/editor/QuickAddPalette'
import { Copy, Trash2, Sliders, X, Lock, Unlock } from 'lucide-react'

interface ContextMenuState {
  nodeId: string
  x: number
  y: number
}

function SchemaCanvasInner() {
  const {
    schemaNodes,
    schemaEdges,
    onSchemaNodesChange,
    onSchemaEdgesChange,
    setSchemaEdges,
    setSelectedNode,
    addSchemaNode,
    deleteSchemaNode,
    openComponentPackage,
    openSubflowDocument,
    pushHistory
  } = useFlowStore()

  const canvasSettings = useSettingsStore((s) => s.settings.canvas)
  const liveGpioPreview = useSettingsStore((s) => s.settings.simulation.liveGpioPreview)
  const simStatus = useSimulationStore((s) => s.status)
  const pinStates = useSimulationStore((s) => s.pinStates)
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

  const { screenToFlowPosition, setViewport, fitView, getZoom, setCenter } = useReactFlow()
  const focusTarget = useFlowStore(s => s.focusTarget)
  const lastHandledFocusTargetRef = useRef<number>(0)
  const [isZoomLocked, setIsZoomLocked] = useState(false)
  const [lockedZoomLevel, setLockedZoomLevel] = useState<number | null>(null)
  const [quickAdd, setQuickAdd] = useState<{ open: boolean; x: number; y: number }>({ open: false, x: 0, y: 0 })
  const [pendingComp, setPendingComp] = useState<{ config: any; x: number; y: number } | null>(null)
  const lastCursorRef = useRef<{ x: number; y: number }>({ x: 480, y: 300 })

  useEffect(() => {
    if (!focusTarget || focusTarget.timestamp === lastHandledFocusTargetRef.current) return
    lastHandledFocusTargetRef.current = focusTarget.timestamp

    const targetNode = schemaNodes.find(n => n.id === focusTarget.id)
    if (targetNode) {
      try {
        const x = targetNode.position.x + (targetNode.width ? Number(targetNode.width) / 2 : 120)
        const y = targetNode.position.y + (targetNode.height ? Number(targetNode.height) / 2 : 60)
        const currentZoom = getZoom ? getZoom() : 1
        setCenter(x, y, { zoom: currentZoom, duration: 250 })
      } catch {}
    }
  }, [focusTarget, schemaNodes, setCenter, getZoom])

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
  const [notification, setNotification] = useState<string | null>(null)

  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => setNotification(null), 4000)
      return () => clearTimeout(timer)
    }
  }, [notification])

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

  const nodeTypes = useMemo(() => ({
    boardNode: BoardNode,
    unoNode: BoardNode,
    componentNode: ComponentNode,
  }), [])

  const defaultEdgeOptions = useMemo(() => ({
    type: mappedEdgeType,
    style: { strokeWidth: 2.5, stroke: '#5fa3ff', zIndex: 1000 },
    zIndex: 1000,
  }), [mappedEdgeType])

  const renderedEdges = useMemo(() => {
    const isSimLive = liveGpioPreview && (simStatus === 'running' || simStatus === 'paused')
    if (!isSimLive) return schemaEdges

    return schemaEdges.map((edge) => {
      const sh = edge.sourceHandle || ''
      const th = edge.targetHandle || ''
      const pinState =
        pinStates[sh] ||
        pinStates[sh.replace(/^D/i, '')] ||
        pinStates[th] ||
        pinStates[th.replace(/^D/i, '')]

      if (pinState && pinState.value > 0) {
        const strokeColor = pinState.kind === 'analog' ? '#38bdf8' : '#22c55e'
        return {
          ...edge,
          animated: true,
          style: {
            ...(edge.style || {}),
            stroke: strokeColor,
            strokeWidth: 3,
            zIndex: 1000,
          },
        }
      }
      return edge
    })
  }, [schemaEdges, pinStates, simStatus, liveGpioPreview])

  const onConnect = useCallback(
    (connection: Connection) => {
      pushHistory()
      setSchemaEdges(addEdge(connection, schemaEdges))
    },
    [schemaEdges, setSchemaEdges, pushHistory]
  )

  // Handle double clicking schematic component to open package subflow document
  const onNodeDoubleClick = useCallback((_: React.MouseEvent, node: any) => {
    const canonicalPkgId = resolveCanonicalPackageId(node)
    if (canonicalPkgId) {
      try {
        instantiatePackageGraph({ packageId: canonicalPkgId, componentInstanceId: node.id })
        openSubflowDocument({
          packageId: canonicalPkgId,
          componentInstanceId: node.id,
          activate: true,
        })
      } catch (err: any) {
        setNotification(`Cannot open subflow: ${err.message || err}`)
      }
    }
  }, [openSubflowDocument])

  // Handle right-click context menu on components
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

  // Handle local Drag and Drop logic
  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    const raw = e.dataTransfer.getData('application/schemanode') || e.dataTransfer.getData('application/flownode')
    if (!raw) return
    pushHistory()
    const nodeConfig = JSON.parse(raw)

    // Map screen drop client pixels to local Flow canvas coordinates
    const position = screenToFlowPosition({ x: e.clientX, y: e.clientY })
    const canonicalPackageId =
      nodeConfig.packageId ||
      nodeConfig.definition?.id ||
      nodeConfig.id ||
      resolveCanonicalPackageId({ data: nodeConfig })
    const existingNodes = [...schemaNodes, ...useFlowStore.getState().flowNodes]
    const instanceName = canonicalPackageId
      ? generateDeterministicInstanceName(canonicalPackageId, existingNodes)
      : undefined

    addSchemaNode({
      id: `comp-${Date.now()}`,
      type: 'componentNode',
      position,
      data: {
        label: nodeConfig.label,
        ...(canonicalPackageId ? { packageId: canonicalPackageId } : {}),
        ...(instanceName ? { instanceName } : {}),
        componentType: nodeConfig.componentType,
        pins: nodeConfig.pins,
        icon: nodeConfig.icon,
        definition: nodeConfig.definition,
      },
    })
  }, [screenToFlowPosition, addSchemaNode, pushHistory, schemaNodes])

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
  }, [])

  // Close context menu on left-clicks
  useEffect(() => {
    const handleCloseMenu = () => setMenu(null)
    window.addEventListener('click', handleCloseMenu)
    return () => window.removeEventListener('click', handleCloseMenu)
  }, [])

  const updateNodeInternals = useUpdateNodeInternals()
  const prevOrientationsRef = useRef<Map<string, boolean>>(new Map())

  const isBoardNode = useCallback((nodeId: string) => {
    const n = schemaNodes.find(item => item.id === nodeId)
    return isBoardSchemaNode(n) || nodeId === 'arduino-uno' || nodeId === 'board'
  }, [schemaNodes])

  // Global dynamic handle synchronization during drag
  const onNodeDrag = useCallback((_: React.MouseEvent, node: any) => {
    const isBoard = isBoardNode(node.id)
    if (isBoard) {
      // MCU Board is moving: check all components for orientation flips
      const boardWidth = node.measured?.width || node.width || 310
      const boardCenterX = node.position.x + boardWidth / 2
      const flippedIds: string[] = []

      schemaNodes.forEach(n => {
        if (!isBoardNode(n.id)) {
          const compWidth = n.measured?.width || n.width || 160
          const compCenterX = n.position.x + compWidth / 2
          const pinsOnRight = compCenterX < boardCenterX
          const prev = prevOrientationsRef.current.get(n.id)
          if (prev !== undefined && prev !== pinsOnRight) {
            flippedIds.push(n.id)
          }
          prevOrientationsRef.current.set(n.id, pinsOnRight)
        }
      })

      if (flippedIds.length > 0) {
        updateNodeInternals(flippedIds)
      }
    } else {
      // Component is moving: check orientation against MCU Board
      const boardNode = schemaNodes.find(n => isBoardNode(n.id))
      if (boardNode) {
        const boardWidth = boardNode.measured?.width || (boardNode as any).width || 310
        const boardCenterX = boardNode.position.x + boardWidth / 2
        const compWidth = node.measured?.width || node.width || 160
        const compCenterX = node.position.x + compWidth / 2
        const pinsOnRight = compCenterX < boardCenterX

        const prev = prevOrientationsRef.current.get(node.id)
        if (prev !== undefined && prev !== pinsOnRight) {
          updateNodeInternals(node.id)
        }
        prevOrientationsRef.current.set(node.id, pinsOnRight)
      }
    }
  }, [schemaNodes, isBoardNode, updateNodeInternals])

  const onNodeDragStop = useCallback((_: React.MouseEvent, node: any) => {
    if (isBoardNode(node.id)) {
      const compIds = schemaNodes.filter(n => !isBoardNode(n.id)).map(n => n.id)
      if (compIds.length > 0) {
        updateNodeInternals(compIds)
      }
    } else {
      updateNodeInternals(node.id)
    }
  }, [schemaNodes, isBoardNode, updateNodeInternals])

  // Duplicate schematic component
  const handleDuplicate = (nodeId: string) => {
    const original = schemaNodes.find(n => n.id === nodeId)
    if (original && !isBoardNode(original.id)) {
      pushHistory()
      const newId = `comp-${Date.now()}`
      const origData = (original.data || {}) as Record<string, any>
      const canonicalPackageId = origData.packageId || resolveCanonicalPackageId(original)
      const existingNodes = [...schemaNodes, ...useFlowStore.getState().flowNodes]
      const instanceName = canonicalPackageId
        ? generateDeterministicInstanceName(canonicalPackageId, existingNodes)
        : undefined
      const copy = {
        ...original,
        id: newId,
        position: { x: original.position.x + 45, y: original.position.y + 45 },
        data: {
          ...origData,
          ...(canonicalPackageId ? { packageId: canonicalPackageId } : {}),
          ...(instanceName ? { instanceName } : {}),
        },
        selected: false,
      }
      addSchemaNode(copy)
    }
  }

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
      if (e.key === 'Escape' && pendingComp) {
        e.preventDefault()
        setPendingComp(null)
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const key = e.key.toLowerCase()

      if (e.shiftKey && key === 'a') {
        e.preventDefault()
        setPendingComp(null)
        setQuickAdd({
          open: true,
          x: lastCursorRef.current.x || window.innerWidth / 2,
          y: lastCursorRef.current.y || window.innerHeight / 2,
        })
      } else if (!e.shiftKey && (key === 'f' || key === 'home')) {
        e.preventDefault()
        try {
          fitView({ padding: 0.2, duration: 220 })
        } catch {}
      }
    }
    window.addEventListener('keydown', handleShortcuts)
    return () => window.removeEventListener('keydown', handleShortcuts)
  }, [fitView, pendingComp])

  return (
    <div
      className="w-full h-full relative"
      onContextMenu={(e) => e.preventDefault()}
      onMouseMove={(e) => {
        lastCursorRef.current = { x: e.clientX, y: e.clientY }
        if (pendingComp) {
          setPendingComp((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY } : null))
        }
      }}
      onDrop={onDrop}
      onDragOver={onDragOver}
    >
      <ReactFlow
        nodes={schemaNodes}
        edges={renderedEdges}
        nodeTypes={nodeTypes}
        onNodesChange={onSchemaNodesChange}
        onEdgesChange={onSchemaEdgesChange}
        onConnect={onConnect}
        minZoom={isZoomLocked && lockedZoomLevel !== null ? lockedZoomLevel : 0.1}
        maxZoom={isZoomLocked && lockedZoomLevel !== null ? lockedZoomLevel : 4}
        zoomOnScroll={!isZoomLocked}
        zoomOnPinch={!isZoomLocked}
        zoomOnDoubleClick={!isZoomLocked}
        panOnDrag={true}
        onNodeDragStart={() => pushHistory()}
        onNodeDrag={onNodeDrag}
        onNodeDragStop={onNodeDragStop}
        onNodesDelete={() => pushHistory()}
        onEdgesDelete={() => pushHistory()}
        onNodeClick={(_, node) => setSelectedNode(node.id)}
        onNodeDoubleClick={onNodeDoubleClick}
        onPaneClick={() => { setSelectedNode(null); setMenu(null) }}
        onNodeContextMenu={onNodeContextMenu}
        connectionMode={ConnectionMode.Loose}
        elevateEdgesOnSelect={true}
        defaultEdgeOptions={defaultEdgeOptions}
        connectionLineType={mappedConnectionLineType}
        snapToGrid={canvasSettings.snapToGrid}
        snapGrid={[canvasSettings.gridDensity, canvasSettings.gridDensity]}
        proOptions={{ hideAttribution: true }}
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
              color: isZoomLocked ? '#38bdf8' : 'var(--color-text-dim)',
              background: isZoomLocked ? 'rgba(56, 189, 248, 0.15)' : 'transparent',
            }}
          >
            {isZoomLocked ? <Lock className="w-3.5 h-3.5 text-[#38bdf8]" /> : <Unlock className="w-3.5 h-3.5" />}
          </ControlButton>
        </Controls>
      </ReactFlow>

      {/* Floating Neon Context Menu */}
      {menu && (
        <div
          style={{
            position: 'fixed',
            top: menu.y,
            left: menu.x,
            background: 'var(--color-bg-panel)',
            border: '1px solid var(--color-border)',
            boxShadow: '0 8px 32px rgba(0,0,0,0.6), 0 0 10px rgba(95,163,255,0.15)',
            borderRadius: 6,
            zIndex: 10000,
            padding: '4px 0',
            minWidth: 160,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {!isBoardNode(menu.nodeId) && (
            <button
              onClick={() => { handleDuplicate(menu.nodeId); setMenu(null) }}
              style={{
                width: '100%',
                background: 'transparent',
                border: 'none',
                padding: '6px 12px',
                fontSize: 11,
                color: 'var(--color-text-bright)',
                textAlign: 'left',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
              onMouseEnter={e => e.currentTarget.style.background = '#1a2233'}
              onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
            >
              <Copy className="w-3.5 h-3.5 text-[#2fd18b]" />
              Duplicate Block
            </button>
          )}

          <button
            onClick={() => {
              setSelectedNode(menu.nodeId)
              usePanelStore.getState().showPanel('properties')
              setMenu(null)
            }}
            style={{
              width: '100%',
              background: 'transparent',
              border: 'none',
              padding: '6px 12px',
              fontSize: 11,
              color: 'var(--color-text-bright)',
              textAlign: 'left',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
            onMouseEnter={e => e.currentTarget.style.background = '#1a2233'}
            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
          >
            <Sliders className="w-3.5 h-3.5 text-[#5fa3ff]" />
            Inspect Pins
          </button>

          {!isBoardNode(menu.nodeId) && (
            <>
              <div style={{ height: 1, background: 'var(--color-border)', margin: '4px 0' }} />
              <button
                onClick={() => { deleteSchemaNode(menu.nodeId); setMenu(null) }}
                style={{
                  width: '100%',
                  background: 'transparent',
                  border: 'none',
                  padding: '6px 12px',
                  fontSize: 11,
                  color: '#ff5f9e',
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
                onMouseEnter={e => e.currentTarget.style.background = '#331a26'}
                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
              >
                <Trash2 className="w-3.5 h-3.5 text-[#ff5f9e]" />
                Delete Component
              </button>
            </>
          )}
        </div>
      )}
      {notification && (
        <div style={{
          position: 'absolute',
          bottom: 16,
          left: '50%',
          transform: 'translateX(-50%)',
          background: 'rgba(21, 23, 30, 0.95)',
          backdropFilter: 'blur(12px)',
          border: '1px solid rgba(255, 95, 158, 0.4)',
          borderRadius: 6,
          boxShadow: '0 8px 32px rgba(0,0,0,0.6)',
          padding: '10px 16px',
          zIndex: 10002,
          pointerEvents: 'auto',
          fontFamily: 'var(--font-sans)',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}>
          <span style={{ fontSize: 13, color: '#ff5f9e' }}>⚠️</span>
          <span style={{ fontSize: 11, fontWeight: 600, color: '#f0f4fc' }}>
            {notification}
          </span>
          <button
            onClick={() => setNotification(null)}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--color-text-dim)',
              cursor: 'pointer',
              marginLeft: 8,
              padding: 2,
            }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {pendingComp && (
        <>
          <div
            onClick={(e) => {
              e.stopPropagation()
              const nodeConfig = pendingComp.config
              pushHistory()
              const position = screenToFlowPosition({ x: e.clientX, y: e.clientY })
              const canonicalPackageId =
                nodeConfig.packageId ||
                nodeConfig.definition?.id ||
                nodeConfig.id ||
                resolveCanonicalPackageId({ data: nodeConfig })
              const existingNodes = [...schemaNodes, ...useFlowStore.getState().flowNodes]
              const instanceName = canonicalPackageId
                ? generateDeterministicInstanceName(canonicalPackageId, existingNodes)
                : undefined
              addSchemaNode({
                id: `comp-${Date.now()}`,
                type: 'componentNode',
                position,
                data: {
                  label: nodeConfig.label,
                  ...(canonicalPackageId ? { packageId: canonicalPackageId } : {}),
                  ...(instanceName ? { instanceName } : {}),
                  componentType: nodeConfig.componentType,
                  pins: nodeConfig.pins,
                  icon: nodeConfig.icon,
                  definition: nodeConfig.definition,
                },
              })
              setPendingComp(null)
            }}
            onContextMenu={(e) => {
              e.preventDefault()
              e.stopPropagation()
              setPendingComp(null)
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
              left: pendingComp.x - 12,
              top: pendingComp.y - 12,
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
              {pendingComp.config.label}
            </div>
            <div style={{ padding: '5px 10px', fontSize: 10, color: 'var(--color-text-dim)' }}>
              Click to place · Esc to cancel
            </div>
          </div>
        </>
      )}
      <QuickAddPalette
        open={quickAdd.open}
        x={quickAdd.x}
        y={quickAdd.y}
        mode="schema"
        onSelect={(nodeConfig) => {
          setPendingComp({
            config: nodeConfig,
            x: lastCursorRef.current.x || quickAdd.x,
            y: lastCursorRef.current.y || quickAdd.y,
          })
        }}
        onClose={() => setQuickAdd((prev) => ({ ...prev, open: false }))}
      />
    </div>
  )
}

export default function SchemaCanvas() {
  return (
    <ReactFlowProvider>
      <SchemaCanvasInner />
    </ReactFlowProvider>
  )
}