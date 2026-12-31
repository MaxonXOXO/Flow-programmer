'use client'

import React, { useState } from 'react'
import SettingsSection from '../controls/SettingsSection'
import SettingsCard from '../controls/SettingsCard'
import SettingsButton from '../controls/SettingsButton'
import { BookOpen, ShieldCheck, RefreshCw } from 'lucide-react'

export default function AboutSettings() {
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  return (
    <div>
      <div
        style={{
          background: 'var(--color-bg-elevated)',
          border: '1px solid var(--color-border)',
          borderRadius: 8,
          padding: '18px 20px',
          marginBottom: 20,
          display: 'flex',
          alignItems: 'center',
          gap: 14,
        }}
      >
        <img
          src="/flowide.png"
          alt="Flow IDE"
          style={{ width: 32, height: 32, objectFit: 'contain', flexShrink: 0 }}
        />
        <div>
          <h2
            style={{
              fontSize: 16,
              fontWeight: 700,
              color: 'var(--color-text-bright)',
              margin: 0,
              letterSpacing: '-0.015em',
            }}
          >
            Flow IDE
          </h2>
          <div
            className="font-mono tabular-nums"
            style={{
              marginTop: 2,
              fontSize: 11,
              color: 'var(--color-text-dim)',
            }}
          >
            Build 2026.08.06
          </div>
        </div>
      </div>

      <SettingsSection
        title="Software and license"
        description="Version details, license terms, and documentation."
      >
        <SettingsCard
          title="License"
          description="MIT License. Free for personal, educational, and commercial use."
          icon={<ShieldCheck className="w-4 h-4" />}
        />

        <SettingsCard
          title="Credits"
          description="© 2026 Flow IDE Team. Built with Next.js, React Flow, and Dockview."
          icon={<ShieldCheck className="w-4 h-4" />}
        />

        <SettingsButton
          title="Updates"
          description="Check for newer IDE builds and board definitions."
          icon={<RefreshCw className="w-4 h-4" />}
          buttonText="Check for updates"
          variant="primary"
          onClick={() => setStatusMessage('Flow IDE is up to date (Build 2026.08.06).')}
        />

        <SettingsButton
          title="Documentation"
          description="Compiler guides, node references, and wiring docs."
          icon={<BookOpen className="w-4 h-4" />}
          buttonText="Open docs"
          variant="secondary"
          onClick={() => setStatusMessage('Inline documentation is not bundled in this build.')}
        />
      </SettingsSection>

      {statusMessage && (
        <div
          role="status"
          style={{
            marginTop: -12,
            padding: '8px 12px',
            borderRadius: 6,
            border: '1px solid var(--color-border)',
            background: 'var(--color-bg-elevated)',
            fontSize: 11.5,
            color: 'var(--color-text-normal)',
          }}
        >
          {statusMessage}
        </div>
      )}
    </div>
  )
}
