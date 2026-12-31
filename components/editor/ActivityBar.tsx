'use client'

import { useFlowStore } from '@/store/userFlowStore'
import { useSettingsStore } from '@/store/useSettingsStore'
import { 
  LayoutGrid, 
  Network, 
  Code2, 
  LineChart, 
  FileCode2,
  Settings
} from 'lucide-react'

export default function ActivityBar() {
  const { activeSidebarPanel, toggleSidebarPanel, showSidebar } = useFlowStore()
  const openPreferences = useSettingsStore((s) => s.openPreferences)

  const topItems = [
    {
      id: 'explorer' as const,
      label: 'Explorer',
      icon: LayoutGrid,
      active: showSidebar && activeSidebarPanel === 'explorer',
      onClick: () => toggleSidebarPanel('explorer'),
    },
    {
      id: 'components' as const,
      label: 'Components',
      icon: Network,
      active: showSidebar && activeSidebarPanel === 'components',
      onClick: () => toggleSidebarPanel('components'),
    },
    {
      id: 'code' as const,
      label: 'Code & Build',
      icon: Code2,
      active: showSidebar && activeSidebarPanel === 'code',
      onClick: () => toggleSidebarPanel('code'),
    },
    {
      id: 'simulation' as const,
      label: 'Simulation',
      icon: LineChart,
      active: showSidebar && activeSidebarPanel === 'simulation',
      onClick: () => toggleSidebarPanel('simulation'),
    },
    {
      id: 'reverse' as const,
      label: 'Code → Flow',
      icon: FileCode2,
      active: showSidebar && activeSidebarPanel === 'reverse',
      onClick: () => toggleSidebarPanel('reverse'),
    },
  ]

  return (
    <nav
      aria-label="Primary workspace navigation"
      style={{
        width: 48,
        height: '100%',
        background: 'var(--color-bg-header)',
        borderRight: '1px solid var(--color-border)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingTop: 8,
        paddingBottom: 10,
        userSelect: 'none',
        zIndex: 20,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%' }}>
        {topItems.map((item) => {
          const Icon = item.icon
          return (
            <button
              type="button"
              key={item.id}
              title={item.label}
              aria-label={item.label}
              aria-pressed={item.active}
              data-active={item.active ? 'true' : 'false'}
              onClick={item.onClick}
              className="ui-activity-item"
            >
              {item.active && (
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: 6,
                    bottom: 6,
                    width: 2,
                    background: 'var(--color-accent-blue)',
                    borderRadius: '0 2px 2px 0',
                  }}
                />
              )}
              <Icon className="w-5 h-5" />
            </button>
          )
        })}
      </div>

      <button
        type="button"
        title="Settings"
        aria-label="Settings"
        onClick={() => openPreferences()}
        className="ui-activity-item"
      >
        <Settings className="w-5 h-5" />
      </button>
    </nav>
  )
}
