'use client'

import React from 'react'
import { useSettingsStore } from '@/store/useSettingsStore'

interface SettingsSectionProps {
  title: string
  description?: string
  action?: React.ReactNode
  children: React.ReactNode
}

export default function SettingsSection({
  title,
  description,
  action,
  children,
}: SettingsSectionProps) {
  const searchQuery = useSettingsStore((s) => s.searchQuery)

  return (
    <div
      className={searchQuery.trim() ? 'settings-section-searching' : undefined}
      style={{ marginBottom: 26 }}
    >
      {/* Section Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 8,
          padding: '0 2px',
        }}
      >
        <div>
          <h3
            style={{
              fontSize: 12.5,
              fontWeight: 600,
              color: 'var(--color-text-bright)',
              letterSpacing: '-0.01em',
              margin: 0,
            }}
          >
            {title}
          </h3>
          {description && (
            <p
              style={{
                fontSize: 11,
                color: 'var(--color-text-dim)',
                margin: '2px 0 0',
                lineHeight: 1.4,
              }}
            >
              {description}
            </p>
          )}
        </div>
        {action && <div>{action}</div>}
      </div>

      {/* Grouped hairline-separated rows */}
      <div
        className="settings-row-group"
        style={{
          display: 'flex',
          flexDirection: 'column',
          border: '1px solid var(--color-border)',
          borderRadius: 7,
          background: 'var(--color-bg-panel)',
          overflow: 'hidden',
        }}
      >
        {children}
      </div>
    </div>
  )
}
