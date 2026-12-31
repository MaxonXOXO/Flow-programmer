'use client'

import { useFlowStore } from '@/store/userFlowStore'
import { useState, useCallback, useMemo } from 'react'
import { 
  Search, ChevronDown, ChevronRight, GripVertical, 
  Lightbulb, Square, StopCircle, Thermometer, Radio, Eye, Sun, 
  Settings, Wrench, Volume2, Zap, Tv, Monitor, Wifi, 
  PlayCircle, HelpCircle, RotateCw, Timer, Binary, 
  Braces, Printer, Type, Activity, Network,
  Flame, Droplets, Waves, Wind, Cpu
} from 'lucide-react'

import { getAllComponents } from '@/lib/registry/components'
import { getComponentPackageIcon } from '@/lib/registry/components/componentIcon'
import { FLOW_NODE_CATALOG } from '@/lib/registry/nodeCatalog'
import ProjectExplorer from '@/components/editor/ProjectExplorer'
import CodePanel from '@/components/editor/CodePanel'
import SimulationPanel from '@/components/editor/SimulationPanel'
import ReverseParsePanel from '@/components/editor/ReverseParsePanel'

// Render clean vector icon instead of emojis
export function getLucideIcon(emoji: string, color: string = 'currentColor') {
  const iconProps = { className: 'w-4 h-4', style: { color } }
  
  switch(emoji) {
    case '💡': return <Lightbulb {...iconProps} style={{ color: '#ffb13d' }} />
    case '⬛': return <Square {...iconProps} />
    case '🌡': return <Thermometer {...iconProps} style={{ color: '#ff5f9e' }} />
    case '📡': return <Radio {...iconProps} style={{ color: '#5fa3ff' }} />
    case '👁': return <Eye {...iconProps} style={{ color: '#2fd18b' }} />
    case '☀': return <Sun {...iconProps} style={{ color: '#ffb13d' }} />
    case '⚙': return <Settings {...iconProps} />
    case '🔧': return <Wrench {...iconProps} style={{ color: '#a5b3cd' }} />
    case '🔔': return <Volume2 {...iconProps} style={{ color: '#ffb13d' }} />
    case '⚡': return <Zap {...iconProps} style={{ color: '#ffb13d' }} />
    case '📺': return <Tv {...iconProps} style={{ color: '#ff5f9e' }} />
    case '🖥': return <Monitor {...iconProps} style={{ color: '#5fa3ff' }} />
    case '📶': return <Wifi {...iconProps} style={{ color: '#2fd18b' }} />
    case '🔥': return <Flame {...iconProps} style={{ color: '#ff5f9e' }} />
    case '🌱': return <Droplets {...iconProps} style={{ color: '#2fd18b' }} />
    case '💧': return <Waves {...iconProps} style={{ color: '#5fa3ff' }} />
    case '💨': return <Wind {...iconProps} style={{ color: '#a5b3cd' }} />
    case '📳': return <Activity {...iconProps} style={{ color: '#ffb13d' }} />
    case '🔌': return <Cpu {...iconProps} style={{ color: '#a5b3cd' }} />
    
    // logic flows
    case '↩': return <StopCircle {...iconProps} style={{ color: '#ff5f9e' }} />
    case '▶': return <PlayCircle {...iconProps} style={{ color: '#2fd18b' }} />
    case '◇': return <HelpCircle {...iconProps} style={{ color: '#ffb13d' }} />
    case '↻': return <RotateCw {...iconProps} style={{ color: '#ff5f9e' }} />
    case '⏱': return <Timer {...iconProps} style={{ color: '#a5b3cd' }} />
    case 'x=': return <Binary {...iconProps} style={{ color: '#5fa3ff' }} />
    case 'ƒ()': return <Braces {...iconProps} style={{ color: '#ff5f9e' }} />
    case 'call()': return <PlayCircle {...iconProps} style={{ color: '#5fa3ff' }} />
    case '»': return <Printer {...iconProps} style={{ color: '#2fd18b' }} />
    case '←': return <Type {...iconProps} style={{ color: '#5fa3ff' }} />
    case '≋': return <Activity {...iconProps} style={{ color: '#2fd18b' }} />
    case '⇌': return <Network {...iconProps} style={{ color: '#ff5f9e' }} />
    
    default: return <GripVertical {...iconProps} />
  }
}

export const SCHEMA_CATEGORY_COLORS: Record<string, string> = {
  sensor: '#10b981',
  actuator: '#14b8a6',
  motor_driver: '#f97316',
  display: '#a855f7',
  communication: '#38bdf8',
  comms: '#38bdf8',
  power: '#f59e0b',
}

export default function Sidebar() {
  const { activeCanvas, activeSidebarPanel } = useFlowStore()
  const [search, setSearch] = useState('')
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({})

  // Dynamically load components from registry
  const schemaComponents = useMemo(() => {
    const components = getAllComponents()
    const categoriesMap: Record<string, { section: string, nodes: any[] }> = {
      sensor: { section: 'Sensors', nodes: [] },
      actuator: { section: 'Actuators', nodes: [] },
      motor_driver: { section: 'Motor Drivers', nodes: [] },
      display: { section: 'Display', nodes: [] },
      communication: { section: 'Comms', nodes: [] }
    }

    components.forEach(comp => {
      const cat = categoriesMap[comp.category] || { section: comp.category, nodes: [] }
      cat.nodes.push({
        id: comp.id,
        packageId: comp.id,
        label: comp.name,
        icon: comp.icon || '🔌',
        componentType: comp.category,
        pins: comp.pins,
        definition: comp
      })
    })

    return [
      categoriesMap.sensor,
      categoriesMap.actuator,
      categoriesMap.motor_driver,
      categoriesMap.display,
      categoriesMap.communication
    ].filter(Boolean).filter(section => section.nodes.length > 0)
  }, [])

  const rawList = activeCanvas === 'schema' ? schemaComponents : FLOW_NODE_CATALOG

  // Filter list by search query
  const filteredList = useMemo(() => {
    if (!search.trim()) return rawList
    const query = search.toLowerCase()
    return rawList.map(section => {
      const matchingNodes = section.nodes.filter(
        (node: any) => node.label.toLowerCase().includes(query) || 
                (node.nodeType && node.nodeType.toLowerCase().includes(query)) ||
                (node.componentType && node.componentType.toLowerCase().includes(query))
      )
      return { ...section, nodes: matchingNodes }
    }).filter(section => section.nodes.length > 0)
  }, [search, rawList])

  const toggleSection = (sectionName: string) => {
    setCollapsedSections(prev => ({
      ...prev,
      [sectionName]: !prev[sectionName]
    }))
  }

  const onDragStart = useCallback((e: React.DragEvent, nodeConfig: any) => {
    const type = activeCanvas === 'schema' ? 'schemaComponent' : 'flowNode'
    const canonicalPkgId =
      nodeConfig.packageId ||
      nodeConfig.params?.packageId ||
      nodeConfig.definition?.id ||
      (activeCanvas === 'schema' ? nodeConfig.id : undefined)
    const payload = JSON.stringify({
      ...nodeConfig,
      ...(canonicalPkgId ? { packageId: canonicalPkgId } : {}),
      canvasType: type,
    })
    e.dataTransfer.setData('application/schemanode', payload)
    e.dataTransfer.setData('application/flownode', payload)
    e.dataTransfer.effectAllowed = 'move'
  }, [activeCanvas])

  if (activeSidebarPanel === 'explorer') {
    return (
      <div style={{
        width: '100%',
        height: '100%',
        background: 'var(--color-bg-panel)',
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0,
        userSelect: 'none',
      }}>
        <ProjectExplorer />
      </div>
    )
  }

  if (activeSidebarPanel === 'code') {
    return (
      <div style={{ width: '100%', height: '100%', background: 'var(--color-bg-panel)', overflow: 'hidden' }}>
        <CodePanel />
      </div>
    )
  }

  if (activeSidebarPanel === 'simulation') {
    return (
      <div style={{ width: '100%', height: '100%', background: 'var(--color-bg-panel)', overflow: 'hidden' }}>
        <SimulationPanel />
      </div>
    )
  }

  if (activeSidebarPanel === 'reverse') {
    return (
      <div style={{ width: '100%', height: '100%', background: 'var(--color-bg-panel)', overflow: 'hidden' }}>
        <ReverseParsePanel />
      </div>
    )
  }

  return (
    <div style={{
      width: '100%',
      height: '100%',
      background: 'var(--color-bg-panel)',
      display: 'flex',
      flexDirection: 'column',
      flexShrink: 0,
      userSelect: 'none',
    }}>
      {/* Search Header */}
      <div style={{
        padding: '10px 12px',
        borderBottom: '1px solid var(--color-border)',
        background: 'var(--color-bg-header)',
      }}>
        <div style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
        }}>
          <Search className="w-3.5 h-3.5 absolute left-2 pointer-events-none" style={{ color: 'var(--color-text-dim)' }} />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={activeCanvas === 'schema' ? 'Search components...' : 'Search nodes...'}
            className="ui-field"
            style={{
              padding: '5px 8px 5px 26px',
              fontSize: 12,
              borderRadius: 5,
            }}
          />
          {search && (
            <button 
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="ui-icon-btn"
              style={{
                position: 'absolute',
                right: 6,
                fontSize: 10,
                padding: '2px 4px',
              }}
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Nodes list container */}
      <div style={{
        flex: 1,
        overflowY: 'auto',
        padding: '4px 0 20px',
      }}>
        {filteredList.map((section: any) => {
          const isCollapsed = collapsedSections[section.section]
          return (
            <div key={section.section} style={{ marginBottom: 6 }}>
              {/* Collapsible Section Header */}
              <button
                type="button"
                onClick={() => toggleSection(section.section)}
                className="ui-sidebar-section-header"
              >
                <span>{section.section}</span>
                {isCollapsed ? (
                  <ChevronRight className="w-3.5 h-3.5" style={{ color: 'var(--color-text-dim)' }} />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" style={{ color: 'var(--color-text-dim)' }} />
                )}
              </button>

              {/* Section Nodes */}
              {!isCollapsed && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                  {section.nodes.map((node: any) => (
                    <div
                      key={node.label}
                      draggable
                      onDragStart={(e) => onDragStart(e, node)}
                      className="ui-sidebar-node"
                    >
                      {/* Drag Grip handle */}
                      <GripVertical className="w-3.5 h-3.5 opacity-40 mr-[-2px] flex-shrink-0" style={{ color: 'var(--color-text-dim)' }} />
                      
                      {/* Icon */}
                      <div className="flex-shrink-0 flex items-center justify-center">
                        {activeCanvas === 'schema'
                          ? getComponentPackageIcon(node.definition || node.id, {
                              className: 'w-4 h-4',
                              color: SCHEMA_CATEGORY_COLORS[node.componentType] || '#10b981',
                              fallback: null,
                            })
                          : getLucideIcon(node.icon)}
                      </div>

                      {/* Node Label */}
                      <span className="truncate">{node.label}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
        {filteredList.length === 0 && (
          <div style={{
            padding: '24px 12px',
            fontSize: 11,
            color: 'var(--color-text-dim)',
            textAlign: 'center',
            fontStyle: 'italic',
          }}>
            No matches found
          </div>
        )}
      </div>
    </div>
  )
}