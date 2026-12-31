'use client'

import React from 'react'
import { useSettingsStore } from '@/store/useSettingsStore'

interface SettingsCardProps {
  title?: string
  description?: string
  icon?: React.ReactNode
  badge?: string
  isModified?: boolean
  requiresRestart?: boolean
  disabled?: boolean
  children?: React.ReactNode
  style?: React.CSSProperties
}

export default function SettingsCard({
  title,
  description,
  icon,
  badge,
  isModified = false,
  requiresRestart = false,
  disabled = false,
  children,
  style,
}: SettingsCardProps) {
  const searchQuery = useSettingsStore((s) => s.searchQuery)

  const trimmedQuery = searchQuery.trim().toLowerCase()
  if (trimmedQuery) {
    const haystack = `${title || ''} ${description || ''} ${badge || ''}`.toLowerCase()
    if (!haystack.includes(trimmedQuery)) {
      return null
    }
  }

  return (
    <div
      data-settings-card="true"
      style={{
        position: 'relative',
        background: disabled ? 'var(--color-bg-subtle)' : 'transparent',
        border: 'none',
        borderRadius: 0,
        padding: '11px 14px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 16,
        opacity: disabled ? 0.5 : 1,
        pointerEvents: disabled ? 'none' : 'auto',
        ...style,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flex: 1, minWidth: 0 }}>
        {icon && (
          <div
            style={{
              color: 'var(--color-text-dim)',
              marginTop: 2,
              display: 'flex',
              alignItems: 'center',
              flexShrink: 0,
            }}
          >
            {icon}
          </div>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
            {title && (
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 500,
                  color: disabled ? 'var(--color-text-dim)' : 'var(--color-text-bright)',
                }}
              >
                {title}
              </span>
            )}

            {isModified && !disabled && (
              <span
                title="Modified from default preference"
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: '50%',
                  background: 'var(--color-accent)',
                  display: 'inline-block',
                }}
              />
            )}

            {requiresRestart && (
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 500,
                  color: 'var(--color-warning)',
                  background: 'var(--color-warning-bg)',
                  border: '1px solid var(--color-warning-border)',
                  padding: '0 6px',
                  borderRadius: 4,
                  lineHeight: '16px',
                }}
              >
                Requires restart
              </span>
            )}

            {badge && (
              <span
                className="font-mono"
                style={{
                  fontSize: 10,
                  fontWeight: 500,
                  color: 'var(--color-text-dim)',
                  background: 'var(--color-bg-subtle)',
                  border: '1px solid var(--color-border)',
                  padding: '0 6px',
                  borderRadius: 4,
                  lineHeight: '16px',
                }}
              >
                {badge}
              </span>
            )}
          </div>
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
      </div>

      {children && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          {children}
        </div>
      )}
    </div>
  )
}
