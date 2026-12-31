import { NextRequest, NextResponse } from 'next/server'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const runtime = 'nodejs'

const FQBN_REGEX = /^[a-zA-Z0-9_:-]+$/
const PORT_REGEX = /^[a-zA-Z0-9_./:-]+$/

interface UploadRequestBody {
  fqbn: string
  port: string
  sketch: string
  files?: Record<string, string>
  sketchYaml?: string
}

export interface DetectedSerialPort {
  address: string
  protocol: string
  boardName?: string
  fqbn?: string
}

function hasArduinoCli(): boolean {
  const probe = spawnSync('arduino-cli', ['version'], {
    encoding: 'utf8',
    timeout: 5_000,
    windowsHide: true,
  })
  return !probe.error && probe.status === 0
}

export async function GET() {
  if (!hasArduinoCli()) {
    return NextResponse.json({
      available: false,
      ports: [],
      reason: 'arduino-cli is not installed on the server host.',
    })
  }

  const list = spawnSync('arduino-cli', ['board', 'list', '--format', 'json'], {
    encoding: 'utf8',
    timeout: 10_000,
    windowsHide: true,
  })

  if (list.error || list.status !== 0) {
    return NextResponse.json({
      available: true,
      ports: [],
      reason: list.stderr || list.error?.message || 'Failed to enumerate serial ports.',
    })
  }

  try {
    const parsed = JSON.parse(list.stdout || '{}')
    const rawPorts: any[] = Array.isArray(parsed) ? parsed : parsed.detected_ports || []
    const ports: DetectedSerialPort[] = rawPorts
      .map((entry) => {
        const portInfo = entry?.port || entry
        const address = portInfo?.address
        if (!address || typeof address !== 'string') return null
        const matchingBoard = Array.isArray(entry?.matching_boards)
          ? entry.matching_boards[0]
          : undefined
        return {
          address,
          protocol: String(portInfo?.protocol || 'serial'),
          ...(matchingBoard?.name ? { boardName: String(matchingBoard.name) } : {}),
          ...(matchingBoard?.fqbn ? { fqbn: String(matchingBoard.fqbn) } : {}),
        }
      })
      .filter((p): p is DetectedSerialPort => p !== null)

    return NextResponse.json({
      available: true,
      ports,
    })
  } catch {
    return NextResponse.json({
      available: true,
      ports: [],
      reason: 'Could not parse arduino-cli board list output.',
    })
  }
}

export async function POST(req: NextRequest) {
  let body: UploadRequestBody
  try {
    body = await req.json()
  } catch {
    return NextResponse.json(
      { available: false, success: false, reason: 'Invalid JSON request body.' },
      { status: 400 }
    )
  }

  if (!body || typeof body.sketch !== 'string' || !body.sketch.trim()) {
    return NextResponse.json(
      { available: false, success: false, reason: 'Missing sketch source code.' },
      { status: 400 }
    )
  }

  if (!body.fqbn || typeof body.fqbn !== 'string' || !FQBN_REGEX.test(body.fqbn)) {
    return NextResponse.json(
      { available: false, success: false, reason: 'Invalid or missing FQBN.' },
      { status: 400 }
    )
  }

  if (!body.port || typeof body.port !== 'string' || !PORT_REGEX.test(body.port)) {
    return NextResponse.json(
      { available: false, success: false, reason: 'Invalid or missing serial port.' },
      { status: 400 }
    )
  }

  if (!hasArduinoCli()) {
    return NextResponse.json({
      available: false,
      success: false,
      reason: 'arduino-cli is not installed on the server host.',
    })
  }

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-ide-api-upload-'))
  const sketchDir = path.join(tmpRoot, 'sketch')
  try {
    fs.mkdirSync(sketchDir, { recursive: true })
    fs.writeFileSync(path.join(sketchDir, 'sketch.ino'), body.sketch, 'utf8')

    if (body.files && typeof body.files === 'object') {
      for (const [relPath, content] of Object.entries(body.files)) {
        if (typeof content !== 'string') continue
        const safeName = path.basename(relPath)
        if (!safeName) continue
        fs.writeFileSync(path.join(sketchDir, safeName), content, 'utf8')
      }
    }

    if (typeof body.sketchYaml === 'string' && body.sketchYaml.trim()) {
      fs.writeFileSync(path.join(sketchDir, 'sketch.yaml'), body.sketchYaml, 'utf8')
    }

    const result = spawnSync(
      'arduino-cli',
      ['compile', '--upload', '-p', body.port, '--fqbn', body.fqbn, sketchDir],
      {
        encoding: 'utf8',
        timeout: 60_000,
        windowsHide: true,
      }
    )

    return NextResponse.json({
      available: true,
      success: result.status === 0,
      exitCode: result.status ?? -1,
      stdout: result.stdout || '',
      stderr: result.stderr || '',
    })
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true })
  }
}
