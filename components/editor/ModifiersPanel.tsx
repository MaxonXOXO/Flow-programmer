'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeftRight,
  Box,
  Repeat,
  Eye,
  EyeOff,
  Plus,
  Trash2,
  ChevronDown,
  ChevronRight,
  Undo2,
  Search,
} from 'lucide-react'
import { useFlowStore } from '@/store/userFlowStore'

export type NodeModifierType =
  | 'debounce'
  | 'delay_before'
  | 'delay_after'
  | 'rate_limit'
  | 'invert'
  | 'clamp'
  | 'map_range'
  | 'safety_guard'

export interface NodeModifier {
  id: string
  type: NodeModifierType
  enabled: boolean
  params: Record<string, number | boolean>
}

interface ModifierTemplate {
  type: NodeModifierType
  label: string
  group: 'Timing' | 'Signal' | 'Safety'
  defaultParams: Record<string, number | boolean>
  fields: Array<{ key: string; label: string; unit?: string; min?: number; max?: number }>
}

const MODIFIER_TEMPLATES: ModifierTemplate[] = [
  {
    type: 'debounce',
    label: 'Debounce',
    group: 'Timing',
    defaultParams: { ms: 50 },
    fields: [{ key: 'ms', label: 'Window', unit: 'ms', min: 1 }],
  },
  {
    type: 'delay_before',
    label: 'Delay Before',
    group: 'Timing',
    defaultParams: { ms: 100 },
    fields: [{ key: 'ms', label: 'Duration', unit: 'ms', min: 0 }],
  },
  {
    type: 'delay_after',
    label: 'Delay After',
    group: 'Timing',
    defaultParams: { ms: 100 },
    fields: [{ key: 'ms', label: 'Duration', unit: 'ms', min: 0 }],
  },
  {
    type: 'rate_limit',
    label: 'Rate Limit',
    group: 'Timing',
    defaultParams: { hz: 10 },
    fields: [{ key: 'hz', label: 'Max freq', unit: 'Hz', min: 1 }],
  },
  {
    type: 'invert',
    label: 'Invert Signal',
    group: 'Signal',
    defaultParams: { active: true },
    fields: [],
  },
  {
    type: 'clamp',
    label: 'Clamp Range',
    group: 'Signal',
    defaultParams: { min: 0, max: 1023 },
    fields: [
      { key: 'min', label: 'Min' },
      { key: 'max', label: 'Max' },
    ],
  },
  {
    type: 'map_range',
    label: 'Map Range',
    group: 'Signal',
    defaultParams: { inMin: 0, inMax: 1023, outMin: 0, outMax: 255 },
    fields: [
      { key: 'inMin', label: 'In min' },
      { key: 'inMax', label: 'In max' },
      { key: 'outMin', label: 'Out min' },
      { key: 'outMax', label: 'Out max' },
    ],
  },
  {
    type: 'safety_guard',
    label: 'Safety Guard',
    group: 'Safety',
    defaultParams: { maxDurationMs: 5000 },
    fields: [{ key: 'maxDurationMs', label: 'Timeout', unit: 'ms', min: 100 }],
  },
]

function getTemplate(type: NodeModifierType) {
  return MODIFIER_TEMPLATES.find((t) => t.type === type) || MODIFIER_TEMPLATES[0]
}

export default function ModifiersPanel() {
  const flowNodes = useFlowStore((s) => s.flowNodes)
  const selectedNodeId = useFlowStore((s) => s.selectedNodeId)
  const updateActiveFlowNodeData = useFlowStore((s) => s.updateActiveFlowNodeData)
  const pushHistory = useFlowStore((s) => s.pushHistory)
  const undo = useFlowStore((s) => s.undo)
  const canUndo = useFlowStore((s) => s.historyPast.length > 0)

  const [palette, setPalette] = useState<{ open: boolean; x: number; y: number }>({
    open: false,
    x: 0,
    y: 0,
  })
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})

  const paletteRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const activeRowRef = useRef<HTMLButtonElement>(null)
  const addBtnRef = useRef<HTMLButtonElement>(null)

  const selectedNodes = useMemo(
    () => flowNodes.filter((n: any) => n.selected),
    [flowNodes]
  )

  const activeNode = useMemo(() => {
    if (selectedNodes.length === 1) return selectedNodes[0]
    if (selectedNodeId) return flowNodes.find((n: any) => n.id === selectedNodeId) || null
    return selectedNodes[0] || null
  }, [flowNodes, selectedNodes, selectedNodeId])

  const modifiers: NodeModifier[] = useMemo(() => {
    const raw = (activeNode?.data as any)?.modifiers
    return Array.isArray(raw) ? raw : []
  }, [activeNode])

  const filteredTemplates = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return MODIFIER_TEMPLATES
    return MODIFIER_TEMPLATES.filter(
      (t) =>
        t.label.toLowerCase().includes(q) ||
        t.group.toLowerCase().includes(q) ||
        t.type.toLowerCase().includes(q)
    )
  }, [query])

  const openPaletteAt = (x: number, y: number) => {
    setQuery('')
    setActiveIndex(0)
    setPalette({ open: true, x, y })
    requestAnimationFrame(() => searchRef.current?.focus())
  }

  const openPaletteFromButton = () => {
    if (addBtnRef.current) {
      const rect = addBtnRef.current.getBoundingClientRect()
      openPaletteAt(rect.left - 140, rect.bottom + 4)
    } else {
      openPaletteAt(window.innerWidth / 2 - 120, window.innerHeight / 2 - 140)
    }
  }

  useEffect(() => {
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent<{ x?: number; y?: number } | undefined>).detail
      const x = typeof detail?.x === 'number' ? detail.x : window.innerWidth / 2 - 120
      const y = typeof detail?.y === 'number' ? detail.y : window.innerHeight / 2 - 140
      openPaletteAt(x, y)
    }
    window.addEventListener('flow:open-add-modifier', onOpen)
    return () => window.removeEventListener('flow:open-add-modifier', onOpen)
  }, [])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  useEffect(() => {
    activeRowRef.current?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  useEffect(() => {
    if (!palette.open) return
    const handleOutside = (e: MouseEvent) => {
      if (paletteRef.current && !paletteRef.current.contains(e.target as Node)) {
        setPalette((p) => ({ ...p, open: false }))
      }
    }
    window.addEventListener('mousedown', handleOutside)
    return () => window.removeEventListener('mousedown', handleOutside)
  }, [palette.open])

  const saveModifiers = (next: NodeModifier[]) => {
    if (!activeNode) return
    pushHistory()
    updateActiveFlowNodeData(activeNode.id, {
      ...(activeNode.data as any),
      modifiers: next,
    })
  }

  const handleAddModifier = (tpl: ModifierTemplate) => {
    setPalette((p) => ({ ...p, open: false }))
    if (!activeNode) return
    const item: NodeModifier = {
      id: `mod-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      type: tpl.type,
      enabled: true,
      params: { ...tpl.defaultParams },
    }
    saveModifiers([...modifiers, item])
  }

  const handleToggleEnabled = (modId: string) => {
    saveModifiers(modifiers.map((m) => (m.id === modId ? { ...m, enabled: !m.enabled } : m)))
  }

  const handleDelete = (modId: string) => {
    saveModifiers(modifiers.filter((m) => m.id !== modId))
  }

  const handleParamChange = (modId: string, key: string, rawVal: string) => {
    const num = Number(rawVal)
    if (Number.isNaN(num)) return
    saveModifiers(
      modifiers.map((m) =>
        m.id === modId ? { ...m, params: { ...m.params, [key]: num } } : m
      )
    )
  }

  const operators = [
    {
      label: 'Reverse flow',
      hint: 'Alt+R',
      icon: ArrowLeftRight,
      action: () => window.dispatchEvent(new CustomEvent('flow:reverse-selection')),
    },
    {
      label: 'Extract to function',
      hint: 'Ctrl+G',
      icon: Box,
      action: () => window.dispatchEvent(new CustomEvent('flow:extract-function')),
    },
    {
      label: 'Wrap in loop',
      hint: 'Shift+W',
      icon: Repeat,
      action: () => window.dispatchEvent(new CustomEvent('flow:wrap-loop')),
    },
    {
      label: 'Mute / bypass',
      hint: 'M',
      icon: EyeOff,
      action: () => window.dispatchEvent(new CustomEvent('flow:toggle-mute')),
    },
  ]

  const paletteWidth = 244
  const paletteMaxHeight = 320
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720
  const paletteLeft = Math.max(8, Math.min(palette.x, vw - paletteWidth - 8))
  const paletteTop = Math.max(8, Math.min(palette.y, vh - paletteMaxHeight - 8))

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        background: 'var(--color-bg-panel)',
        color: 'var(--color-text-normal)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        userSelect: 'none',
      }}
    >
      <div style={{ flex: 1, overflow: 'auto', padding: '10px 8px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Flow Operators — flat IDE rows (no individual boxes) */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 4px 4px',
              borderBottom: '1px solid var(--color-border-subtle)',
              marginBottom: 2,
            }}
          >
            <div style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Flow operators
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {operators.map((op) => {
              const Icon = op.icon
              return (
                <div
                  key={op.label}
                  className="ui-hover-surface"
                  style={{
                    width: '100%',
                    height: 27,
                    borderRadius: 4,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingRight: 2,
                  }}
                >
                  <button
                    type="button"
                    onClick={op.action}
                    style={{
                      flex: 1,
                      height: '100%',
                      padding: '0 6px',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--color-text-normal)',
                      fontSize: 12,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Icon className="w-3.5 h-3.5" style={{ color: 'var(--color-text-dim)' }} />
                      {op.label}
                    </span>
                    <span className="font-mono" style={{ fontSize: 10, color: 'var(--color-text-muted)' }}>
                      {op.hint}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={undo}
                    disabled={!canUndo}
                    title={`Undo ${op.label.toLowerCase()} (Ctrl+Z)`}
                    aria-label={`Undo ${op.label.toLowerCase()}`}
                    className="ui-icon-btn"
                    style={{
                      width: 22,
                      height: 22,
                      flexShrink: 0,
                      color: canUndo ? 'var(--color-text-dim)' : 'var(--color-text-muted)',
                      opacity: canUndo ? 1 : 0.35,
                      cursor: canUndo ? 'pointer' : 'not-allowed',
                    }}
                  >
                    <Undo2 className="w-3 h-3" />
                  </button>
                </div>
              )
            })}
          </div>
        </section>

        {/* Blender-style Modifier Stack */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 4px 4px',
              borderBottom: '1px solid var(--color-border-subtle)',
            }}
          >
            <div style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Modifier stack
            </div>
            <button
              ref={addBtnRef}
              type="button"
              onClick={openPaletteFromButton}
              disabled={!activeNode}
              title="Add modifier (Shift+M)"
              style={{
                height: 22,
                padding: '0 6px',
                borderRadius: 4,
                border: 'none',
                background: activeNode ? 'var(--color-bg-subtle)' : 'transparent',
                color: activeNode ? 'var(--color-text-bright)' : 'var(--color-text-muted)',
                fontSize: 11,
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                cursor: activeNode ? 'pointer' : 'not-allowed',
                opacity: activeNode ? 1 : 0.45,
              }}
            >
              <Plus className="w-3 h-3" /> Add
            </button>
          </div>

          {!activeNode ? (
            <div style={{ padding: '12px 6px', color: 'var(--color-text-muted)', fontSize: 11 }}>
              Select a node to add non-destructive modifiers.
            </div>
          ) : modifiers.length === 0 ? (
            <div style={{ padding: '10px 6px', color: 'var(--color-text-muted)', fontSize: 11 }}>
              No modifiers on{' '}
              <span style={{ color: 'var(--color-text-normal)' }}>
                {(activeNode.data as any)?.label || activeNode.id}
              </span>
              <span className="font-mono" style={{ marginLeft: 6, fontSize: 9.5, opacity: 0.7 }}>
                (Shift+M)
              </span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {modifiers.map((mod) => {
                const tpl = getTemplate(mod.type)
                const isCollapsed = Boolean(collapsed[mod.id])
                return (
                  <div
                    key={mod.id}
                    style={{
                      borderBottom: '1px solid var(--color-border-subtle)',
                      opacity: mod.enabled ? 1 : 0.5,
                      paddingBottom: 4,
                    }}
                  >
                    <div
                      style={{
                        height: 26,
                        padding: '0 4px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setCollapsed((p) => ({ ...p, [mod.id]: !p[mod.id] }))}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                          border: 'none',
                          background: 'transparent',
                          color: 'var(--color-text-bright)',
                          fontSize: 11.5,
                          fontWeight: 500,
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      >
                        {tpl.fields.length > 0 ? (
                          isCollapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />
                        ) : null}
                        {tpl.label}
                      </button>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                        <button
                          type="button"
                          onClick={() => handleToggleEnabled(mod.id)}
                          title={mod.enabled ? 'Disable modifier' : 'Enable modifier'}
                          className="ui-icon-btn"
                          style={{ width: 20, height: 20 }}
                        >
                          {mod.enabled ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(mod.id)}
                          title="Remove modifier"
                          className="ui-icon-btn"
                          style={{ width: 20, height: 20 }}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {!isCollapsed && tpl.fields.length > 0 && (
                      <div style={{ padding: '4px 8px 2px 16px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {tpl.fields.map((field) => (
                          <div key={field.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                            <label style={{ fontSize: 10.5, color: 'var(--color-text-dim)' }}>{field.label}</label>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                              <input
                                type="number"
                                min={field.min}
                                max={field.max}
                                value={String(mod.params[field.key] ?? 0)}
                                onChange={(e) => handleParamChange(mod.id, field.key, e.target.value)}
                                className="font-mono ui-field"
                                style={{
                                  width: 68,
                                  height: 22,
                                  padding: '0 6px',
                                  fontSize: 11,
                                  textAlign: 'right',
                                }}
                              />
                              {field.unit && (
                                <span className="font-mono" style={{ fontSize: 9.5, color: 'var(--color-text-muted)', width: 18 }}>
                                  {field.unit}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>

      {/* Quick Searchable Add Modifier Modal (Shift+M, mirrors Shift+A QuickAddPalette) */}
      {palette.open && (
        <div
          ref={paletteRef}
          role="dialog"
          aria-label="Add modifier"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              e.stopPropagation()
              setPalette((p) => ({ ...p, open: false }))
            } else if (e.key === 'ArrowDown') {
              e.preventDefault()
              setActiveIndex((i) => Math.min(filteredTemplates.length - 1, i + 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActiveIndex((i) => Math.max(0, i - 1))
            } else if (e.key === 'Enter' && filteredTemplates[activeIndex]) {
              e.preventDefault()
              handleAddModifier(filteredTemplates[activeIndex])
            }
          }}
          style={{
            position: 'fixed',
            left: paletteLeft,
            top: paletteTop,
            width: paletteWidth,
            maxHeight: paletteMaxHeight,
            display: 'flex',
            flexDirection: 'column',
            background: 'var(--color-bg-panel)',
            border: '1px solid var(--color-border)',
            borderRadius: 7,
            boxShadow: '0 12px 32px var(--color-shadow)',
            zIndex: 10020,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              height: 28,
              padding: '0 10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              background: 'var(--color-bg-header)',
              borderBottom: '1px solid var(--color-border-subtle)',
              fontSize: 11,
              color: 'var(--color-text-normal)',
              fontWeight: 600,
            }}
          >
            <span>Add modifier</span>
            <span className="font-mono" style={{ fontSize: 9.5, color: 'var(--color-text-muted)' }}>
              Shift+M
            </span>
          </div>

          <div
            style={{
              position: 'relative',
              padding: '6px 8px',
              borderBottom: '1px solid var(--color-border)',
            }}
          >
            <Search
              className="w-3.5 h-3.5 pointer-events-none"
              style={{
                position: 'absolute',
                left: 15,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--color-text-dim)',
              }}
            />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search modifiers..."
              className="ui-field"
              style={{
                height: 26,
                padding: '0 8px 0 26px',
                fontSize: 11.5,
                borderRadius: 4,
              }}
            />
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: '4px 0' }}>
            {filteredTemplates.length === 0 ? (
              <div style={{ padding: '14px 12px', fontSize: 11, color: 'var(--color-text-muted)' }}>
                No matches
              </div>
            ) : (
              filteredTemplates.map((tpl, idx) => {
                const isActive = idx === activeIndex
                const showGroup = idx === 0 || filteredTemplates[idx - 1].group !== tpl.group
                return (
                  <div key={tpl.type}>
                    {showGroup && (
                      <div
                        style={{
                          padding: '6px 10px 3px',
                          fontSize: 10,
                          fontWeight: 600,
                          color: 'var(--color-text-muted)',
                        }}
                      >
                        {tpl.group}
                      </div>
                    )}
                    <button
                      ref={isActive ? activeRowRef : undefined}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => handleAddModifier(tpl)}
                      style={{
                        width: '100%',
                        height: 28,
                        padding: '0 10px',
                        border: 'none',
                        background: isActive ? 'var(--color-accent-dim)' : 'transparent',
                        color: isActive ? 'var(--color-text-bright)' : 'var(--color-text-normal)',
                        fontSize: 12,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <span>{tpl.label}</span>
                    </button>
                  </div>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}
