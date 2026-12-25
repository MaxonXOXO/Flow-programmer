'use client'

import React from 'react'

export interface ModuleIconProps {
  className?: string
  style?: React.CSSProperties
}

const BASE_SVG_PROPS = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

/** DHT11 / DHT22 perforated temperature & humidity sensor module */
export function DhtSensorIcon({ className = 'w-4 h-4', style }: ModuleIconProps) {
  return (
    <svg {...BASE_SVG_PROPS} className={className} style={style}>
      <rect x="5" y="3" width="14" height="14" rx="2" />
      <line x1="9" y1="7" x2="15" y2="7" />
      <line x1="9" y1="10" x2="15" y2="10" />
      <line x1="9" y1="13" x2="15" y2="13" />
      <line x1="12" y1="7" x2="12" y2="13" />
      <line x1="8" y1="17" x2="8" y2="21" />
      <line x1="12" y1="17" x2="12" y2="21" />
      <line x1="16" y1="17" x2="16" y2="21" />
    </svg>
  )
}

/** HC-SR501 PIR motion sensor with Fresnel dome, PCB base, and motion arcs */
export function PirMotionIcon({ className = 'w-4 h-4', style }: ModuleIconProps) {
  return (
    <svg {...BASE_SVG_PROPS} className={className} style={style}>
      <path d="M7.5 14a4.5 4.5 0 0 1 9 0" />
      <rect x="4" y="14" width="16" height="3.5" rx="1" />
      <path d="M8.5 6.8a5.5 5.5 0 0 1 7 0" />
      <path d="M6.2 4.5a9 9 0 0 1 11.6 0" />
      <line x1="8" y1="17.5" x2="8" y2="21" />
      <line x1="12" y1="17.5" x2="12" y2="21" />
      <line x1="16" y1="17.5" x2="16" y2="21" />
    </svg>
  )
}

/** IR obstacle avoidance sensor with twin LEDs, trimpot, and 3 rear pins */
export function IrObstacleIcon({ className = 'w-4 h-4', style }: ModuleIconProps) {
  return (
    <svg {...BASE_SVG_PROPS} className={className} style={style}>
      <rect x="4" y="8" width="16" height="9" rx="1.5" />
      <path d="M7.5 8V5.5a1.5 1.5 0 0 1 3 0V8" />
      <path d="M13.5 8V5.5a1.5 1.5 0 0 1 3 0V8" />
      <circle cx="12" cy="12.5" r="2" />
      <line x1="11.2" y1="11.7" x2="12.8" y2="13.3" />
      <line x1="8" y1="17" x2="8" y2="21" />
      <line x1="12" y1="17" x2="12" y2="21" />
      <line x1="16" y1="17" x2="16" y2="21" />
    </svg>
  )
}

/** 4-pin tactile push button switch */
export function PushButtonIcon({ className = 'w-4 h-4', style }: ModuleIconProps) {
  return (
    <svg {...BASE_SVG_PROPS} className={className} style={style}>
      <rect x="6" y="6" width="12" height="12" rx="2" />
      <circle cx="12" cy="12" r="3" />
      <line x1="3" y1="9" x2="6" y2="9" />
      <line x1="3" y1="15" x2="6" y2="15" />
      <line x1="18" y1="9" x2="21" y2="9" />
      <line x1="18" y1="15" x2="21" y2="15" />
    </svg>
  )
}

/** Brushed DC motor cylinder with output shaft and terminal leads */
export function DcMotorIcon({ className = 'w-4 h-4', style }: ModuleIconProps) {
  return (
    <svg {...BASE_SVG_PROPS} className={className} style={style}>
      <circle cx="12" cy="12" r="7" />
      <path d="M9.2 15V9.2l2.8 3.2 2.8-3.2V15" />
      <line x1="19" y1="12" x2="22" y2="12" />
      <line x1="2" y1="10" x2="5.2" y2="10" />
      <line x1="2" y1="14" x2="5.2" y2="14" />
    </svg>
  )
}

/** L298N dual H-bridge motor driver module with finned heatsink and terminals */
export function L298NIcon({ className = 'w-4 h-4', style }: ModuleIconProps) {
  return (
    <svg {...BASE_SVG_PROPS} className={className} style={style}>
      <rect x="5" y="7" width="14" height="11" rx="1.5" />
      <path d="M7.5 7V4.5h9V7" />
      <line x1="10" y1="4.5" x2="10" y2="7" />
      <line x1="12" y1="4.5" x2="12" y2="7" />
      <line x1="14" y1="4.5" x2="14" y2="7" />
      <line x1="2.5" y1="10.5" x2="5" y2="10.5" />
      <line x1="2.5" y1="14" x2="5" y2="14" />
      <line x1="19" y1="10.5" x2="21.5" y2="10.5" />
      <line x1="19" y1="14" x2="21.5" y2="14" />
      <line x1="8.5" y1="18" x2="8.5" y2="21" />
      <line x1="12" y1="18" x2="12" y2="21" />
      <line x1="15.5" y1="18" x2="15.5" y2="21" />
    </svg>
  )
}

/** L293D DIP-16 motor driver IC with orientation notch and side pins */
export function L293DIcon({ className = 'w-4 h-4', style }: ModuleIconProps) {
  return (
    <svg {...BASE_SVG_PROPS} className={className} style={style}>
      <rect x="7" y="4" width="10" height="16" rx="1.5" />
      <path d="M10.2 4a1.8 1.8 0 0 0 3.6 0" />
      <line x1="3.5" y1="7" x2="7" y2="7" />
      <line x1="3.5" y1="10.3" x2="7" y2="10.3" />
      <line x1="3.5" y1="13.7" x2="7" y2="13.7" />
      <line x1="3.5" y1="17" x2="7" y2="17" />
      <line x1="17" y1="7" x2="20.5" y2="7" />
      <line x1="17" y1="10.3" x2="20.5" y2="10.3" />
      <line x1="17" y1="13.7" x2="20.5" y2="13.7" />
      <line x1="17" y1="17" x2="20.5" y2="17" />
    </svg>
  )
}

/** 0.96" I2C OLED display module with 4 top header pins and screen bezel */
export function OledDisplayIcon({ className = 'w-4 h-4', style }: ModuleIconProps) {
  return (
    <svg {...BASE_SVG_PROPS} className={className} style={style}>
      <rect x="3" y="6" width="18" height="14" rx="1.5" />
      <rect x="5.5" y="9" width="13" height="8.5" rx="1" />
      <line x1="7.5" y1="3" x2="7.5" y2="6" />
      <line x1="10.5" y1="3" x2="10.5" y2="6" />
      <line x1="13.5" y1="3" x2="13.5" y2="6" />
      <line x1="16.5" y1="3" x2="16.5" y2="6" />
      <line x1="8" y1="12" x2="13.5" y2="12" />
      <line x1="8" y1="14.8" x2="11.5" y2="14.8" />
    </svg>
  )
}
