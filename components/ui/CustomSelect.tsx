'use client'

import React, { useState, useRef, useEffect } from 'react'
import { ChevronDown, Check } from 'lucide-react'

export interface CustomSelectOption {
  value: string
  label: string
}

export interface CustomSelectProps {
  value: string
  options: CustomSelectOption[]
  onChange: (value: string) => void
  onOpenChange?: (open: boolean) => void
  placeholder?: string
  style?: React.CSSProperties
  dropdownZIndex?: number
}

export default function CustomSelect({
  value,
  options,
  onChange,
  onOpenChange,
  placeholder = 'Select option...',
  style,
  dropdownZIndex = 100000,
}: CustomSelectProps) {
  const [isOpen, setIsOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  const toggleOpen = (openState: boolean) => {
    setIsOpen(openState)
    onOpenChange?.(openState)
  }

  const selectedOption = options.find((opt) => opt.value === value)

  // Close when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        toggleOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  return (
    <div
      ref={containerRef}
      style={{
        position: 'relative',
        width: '100%',
        userSelect: 'none',
        zIndex: isOpen ? 9999 : 'auto',
        ...style,
      }}
    >
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => toggleOpen(!isOpen)}
        style={{
          width: '100%',
          background: 'var(--color-bg-input)',
          border: isOpen ? '1px solid var(--color-border-focus)' : '1px solid var(--color-border)',
          borderRadius: 5,
          padding: '5px 8px',
          color: selectedOption ? 'var(--color-text-bright)' : 'var(--color-text-dim)',
          fontSize: 11.5,
          fontWeight: 500,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          cursor: 'pointer',
          transition: 'border-color 140ms ease, box-shadow 140ms ease',
          boxShadow: isOpen ? '0 0 0 1px var(--color-border-focus)' : 'none',
        }}
      >
        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className="w-3.5 h-3.5 text-[var(--color-text-dim)]"
          style={{
            transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 0.2s ease',
            flexShrink: 0,
            marginLeft: 6,
          }}
        />
      </button>

      {/* Options Dropdown */}
      {isOpen && (
        <div
          role="listbox"
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            minWidth: '100%',
            background: 'var(--color-dropdown-bg)',
            border: '1px solid var(--color-border)',
            borderRadius: 6,
            boxShadow: '0 12px 32px var(--color-shadow)',
            zIndex: dropdownZIndex,
            maxHeight: 200,
            overflowY: 'auto',
            padding: '4px',
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          {options.map((opt) => {
            const isSelected = opt.value === value
            return (
              <button
                type="button"
                role="option"
                aria-selected={isSelected}
                key={opt.value}
                onClick={() => {
                  onChange(opt.value)
                  toggleOpen(false)
                }}
                className={!isSelected ? 'ui-menu-item' : undefined}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  border: 'none',
                  padding: '6px 8px',
                  borderRadius: 4,
                  fontSize: 11.5,
                  fontWeight: isSelected ? 600 : 400,
                  color: isSelected ? 'var(--color-accent)' : 'var(--color-text-normal)',
                  background: isSelected ? 'var(--color-accent-dim)' : 'transparent',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                }}
              >
                <span>{opt.label}</span>
                {isSelected && <Check className="w-3.5 h-3.5" style={{ color: 'var(--color-accent)' }} />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
