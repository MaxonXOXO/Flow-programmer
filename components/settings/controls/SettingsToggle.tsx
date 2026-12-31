'use client'

import React from 'react'
import SettingsCard from './SettingsCard'

interface SettingsToggleProps {
  title: string
  description?: string
  icon?: React.ReactNode
  badge?: string
  isModified?: boolean
  requiresRestart?: boolean
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}

export default function SettingsToggle({
  title,
  description,
  icon,
  badge,
  isModified = false,
  requiresRestart = false,
  checked,
  disabled = false,
  onChange,
}: SettingsToggleProps) {
  return (
    <SettingsCard
      title={title}
      description={description}
      icon={icon}
      badge={badge}
      isModified={isModified}
      requiresRestart={requiresRestart}
      disabled={disabled}
    >
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => !disabled && onChange(!checked)}
        style={{
          width: 34,
          height: 20,
          borderRadius: 999,
          background: checked ? 'var(--color-accent)' : 'var(--color-border)',
          border: 'none',
          padding: 2,
          cursor: disabled ? 'not-allowed' : 'pointer',
          position: 'relative',
          transition: 'background-color 140ms ease',
          display: 'flex',
          alignItems: 'center',
        }}
      >
        <div
          style={{
            width: 16,
            height: 16,
            borderRadius: '50%',
            background: '#ffffff',
            transform: checked ? 'translateX(14px)' : 'translateX(0px)',
            transition: 'transform 140ms ease',
          }}
        />
      </button>
    </SettingsCard>
  )
}
