'use client'

import React from 'react'
import SettingsCard from './SettingsCard'

interface SettingsSliderProps {
  title: string
  description?: string
  icon?: React.ReactNode
  badge?: string
  isModified?: boolean
  requiresRestart?: boolean
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  disabled?: boolean
  onChange: (value: number) => void
}

export default function SettingsSlider({
  title,
  description,
  icon,
  badge,
  isModified = false,
  requiresRestart = false,
  value,
  min,
  max,
  step = 1,
  unit = '',
  disabled = false,
  onChange,
}: SettingsSliderProps) {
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
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          className="ui-range"
          style={{ width: 120 }}
        />
        <span
          className="font-mono tabular-nums"
          style={{
            fontSize: 11,
            fontWeight: 500,
            color: 'var(--color-text-bright)',
            minWidth: 48,
            textAlign: 'right',
            background: 'var(--color-bg-input)',
            border: '1px solid var(--color-border)',
            padding: '2px 7px',
            borderRadius: 4,
          }}
        >
          {value}{unit}
        </span>
      </div>
    </SettingsCard>
  )
}
