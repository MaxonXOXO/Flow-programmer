'use client'

import React, { useState } from 'react'
import { useSettingsStore } from '@/store/useSettingsStore'
import SettingsSection from '../controls/SettingsSection'
import SettingsCard from '../controls/SettingsCard'
import { Package, CheckCircle2, ShoppingBag } from 'lucide-react'

export default function ExtensionsSettings() {
  const { settings } = useSettingsStore()
  const extensions = settings.extensions
  const [statusNote, setStatusNote] = useState<string | null>(null)

  return (
    <div>
      <SettingsSection
        title="Installed plugins and extensions"
        description="Manage hardware support packs, toolchains, and extensions."
      >
        {extensions.map((ext) => (
          <SettingsCard
            key={ext.id}
            title={ext.name}
            description={ext.description}
            icon={<Package className="w-4 h-4" />}
            badge={`v${ext.version}`}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {ext.installed ? (
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 500,
                    color: 'var(--color-success)',
                    background: 'var(--color-success-bg)',
                    border: '1px solid var(--color-success-border)',
                    padding: '2px 7px',
                    borderRadius: 4,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <CheckCircle2 className="w-3 h-3" />
                  Installed
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setStatusNote(`Extension installs are not available in this build (${ext.name}).`)}
                  className="ui-topbar-btn"
                  style={{
                    height: 24,
                    padding: '0 9px',
                    borderColor: 'var(--color-border)',
                    fontSize: 11,
                  }}
                >
                  Install
                </button>
              )}
            </div>
          </SettingsCard>
        ))}

        <SettingsCard
          title="Extension marketplace"
          description="Browse community toolchains, custom node packs, and themes."
          icon={<ShoppingBag className="w-4 h-4" />}
          badge="Planned"
          disabled
        />
      </SettingsSection>

      {statusNote && (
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
          {statusNote}
        </div>
      )}
    </div>
  )
}
