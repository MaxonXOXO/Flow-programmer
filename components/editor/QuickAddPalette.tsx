'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Search } from 'lucide-react'
import { FLOW_NODE_CATALOG } from '@/lib/registry/nodeCatalog'
import { getAllComponents } from '@/lib/registry/components'
import { getComponentPackageIcon } from '@/lib/registry/components/componentIcon'
import { getLucideIcon, SCHEMA_CATEGORY_COLORS } from '@/components/editor/Sidebar'

interface QuickAddItem {
  key: string
  section: string
  label: string
  searchMeta: string
  icon: ReactNode
  payload: any
}

export default function QuickAddPalette({
  open,
  x,
  y,
  mode,
  onSelect,
  onClose,
}: {
  open: boolean
  x: number
  y: number
  mode: 'flow' | 'schema'
  onSelect: (item: any) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const activeRowRef = useRef<HTMLButtonElement>(null)

  const allItems = useMemo<QuickAddItem[]>(() => {
    if (mode === 'schema') {
      const categoryLabels: Record<string, string> = {
        sensor: 'Sensors',
        actuator: 'Actuators',
        motor_driver: 'Motor Drivers',
        display: 'Display',
        communication: 'Comms',
      }
      return getAllComponents().map((comp) => ({
        key: comp.id,
        section: categoryLabels[comp.category] || comp.category,
        label: comp.name,
        searchMeta: `${comp.id} ${comp.category}`,
        icon: getComponentPackageIcon(comp, {
          className: 'w-4 h-4',
          color: SCHEMA_CATEGORY_COLORS[comp.category] || '#10b981',
          fallback: null,
        }),
        payload: {
          id: comp.id,
          packageId: comp.id,
          label: comp.name,
          icon: comp.icon || '🔌',
          componentType: comp.category,
          pins: comp.pins,
          definition: comp,
        },
      }))
    }

    return FLOW_NODE_CATALOG.flatMap((section) =>
      section.nodes.map((node) => ({
        key: `${section.section}:${node.type}:${node.label}`,
        section: section.section,
        label: node.label,
        searchMeta: `${node.type} ${node.nodeType} ${node.packageId || ''}`,
        icon: getLucideIcon(node.icon),
        payload: node,
      }))
    )
  }, [mode])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return allItems
    return allItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.section.toLowerCase().includes(q) ||
        item.searchMeta.toLowerCase().includes(q)
    )
  }, [allItems, query])

  useEffect(() => {
    if (open) {
      setQuery('')
      setActiveIndex(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  useEffect(() => {
    activeRowRef.current?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  useEffect(() => {
    if (!open) return
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onClose()
      }
    }
    window.addEventListener('mousedown', handleOutside)
    return () => window.removeEventListener('mousedown', handleOutside)
  }, [open, onClose])

  if (!open) return null

  const paletteWidth = 248
  const paletteMaxHeight = 340
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720
  const left = Math.max(8, Math.min(x, vw - paletteWidth - 8))
  const top = Math.max(8, Math.min(y, vh - paletteMaxHeight - 8))

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-label={mode === 'schema' ? 'Add component' : 'Add node'}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          onClose()
        } else if (e.key === 'ArrowDown') {
          e.preventDefault()
          setActiveIndex((i) => Math.min(filtered.length - 1, i + 1))
        } else if (e.key === 'ArrowUp') {
          e.preventDefault()
          setActiveIndex((i) => Math.max(0, i - 1))
        } else if (e.key === 'Enter' && filtered[activeIndex]) {
          e.preventDefault()
          onSelect(filtered[activeIndex].payload)
          onClose()
        }
      }}
      style={{
        position: 'fixed',
        left,
        top,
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
      {/* Header */}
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
        <span>{mode === 'schema' ? 'Add component' : 'Add node'}</span>
        <span className="font-mono" style={{ fontSize: 9.5, color: 'var(--color-text-muted)' }}>
          Shift+A
        </span>
      </div>

      {/* Search input */}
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
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={mode === 'schema' ? 'Search components...' : 'Search nodes...'}
          className="ui-field"
          style={{
            height: 26,
            padding: '0 8px 0 26px',
            fontSize: 11.5,
            borderRadius: 4,
          }}
        />
      </div>

      {/* Results */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '4px 0' }}>
        {filtered.length === 0 ? (
          <div style={{ padding: '14px 12px', fontSize: 11, color: 'var(--color-text-muted)' }}>
            No matches
          </div>
        ) : (
          filtered.map((item, idx) => {
            const isActive = idx === activeIndex
            const showSection = idx === 0 || filtered[idx - 1].section !== item.section
            return (
              <div key={item.key}>
                {showSection && (
                  <div
                    style={{
                      padding: '6px 10px 3px',
                      fontSize: 10,
                      fontWeight: 600,
                      color: 'var(--color-text-muted)',
                    }}
                  >
                    {item.section}
                  </div>
                )}
                <button
                  ref={isActive ? activeRowRef : undefined}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    onSelect(item.payload)
                    onClose()
                  }}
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
                    gap: 8,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    {item.icon}
                  </span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.label}
                  </span>
                </button>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
