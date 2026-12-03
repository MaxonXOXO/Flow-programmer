'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import SplashScreen from '@/components/editor/SplashScreen'
import { useSettingsStore } from '@/store/useSettingsStore'
import { getBoard } from '@/lib/registry/boards'
import { getDefaultTargetForBoard } from '@/lib/project/hardwareValidator'

export default function WelcomePage() {
  const router = useRouter()
  const { settings, initSettings } = useSettingsStore()
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    initSettings()
    setMounted(true)
  }, [initSettings])

  useEffect(() => {
    if (mounted && settings.general.startupWorkspace === 'editor') {
      const savedProject = localStorage.getItem('fp_project')
      if (!savedProject) {
        const configuredBoardId = settings.compiler.defaultBoard
        const boardDef = configuredBoardId ? getBoard(configuredBoardId) : undefined
        if (!boardDef) {
          // No valid default hardware configured; remain on SplashScreen for explicit selection
          return
        }
        const targetId = getDefaultTargetForBoard(boardDef.id)
        const defaultProject = {
          id: 'default_project',
          name: 'Untitled Flow Project',
          platform: boardDef.id,
          hardware: {
            boardId: boardDef.id,
            targetId,
          },
          createdAt: Date.now(),
        }
        localStorage.setItem('fp_project', JSON.stringify(defaultProject))
      }
      router.push('/editor')
    }
  }, [mounted, settings.general.startupWorkspace, settings.compiler.defaultBoard, router])

  if (!mounted) return null
  if (settings.general.startupWorkspace === 'editor' && (typeof window !== 'undefined' && Boolean(localStorage.getItem('fp_project')))) return null

  return <SplashScreen />
}