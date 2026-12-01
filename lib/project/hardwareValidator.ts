import {
  getBoard,
  resolveHardwareContractDetailed,
  CanonicalBoardDefinition,
  TargetDefinition,
  MCUDefinition,
} from '../registry/boards';
import type { CompilerDiagnostic } from '../compiler/diagnostics/types';
import { ProjectHardwareConfig } from './types';

export interface HardwareValidationResult {
  valid: boolean;
  board?: CanonicalBoardDefinition;
  target?: TargetDefinition;
  boardMcu?: MCUDefinition;
  targetMcu?: MCUDefinition;
  errors: string[];
  warnings: string[];
  diagnostics: CompilerDiagnostic[];
}

/**
 * Returns the default targetId for an explicit, known boardId.
 * Throws when boardId is missing or unrecognized (no silent Arduino Uno fallback).
 */
export function getDefaultTargetForBoard(boardId: string): string {
  if (!boardId || typeof boardId !== 'string' || !boardId.trim()) {
    throw new Error('Cannot resolve default target: explicit boardId is required.');
  }

  const board = getBoard(boardId);
  if (board && board.targetId) {
    return board.targetId;
  }

  const normalized = boardId.toLowerCase().replace(/-/g, '_');
  if (normalized === 'arduino_uno' || normalized === 'uno') return 'arduino_uno';
  if (normalized.includes('esp32')) return 'esp32_arduino';
  if (normalized.includes('esp8266') || normalized.includes('nodemcu')) return 'esp8266_arduino';
  if (normalized.includes('stm32') || normalized.includes('bluepill')) return 'stm32_arduino';
  if (normalized.includes('pico') || normalized.includes('rp2040')) return 'pico_sdk';
  if (normalized.includes('mega')) return 'arduino_mega';

  throw new Error(`Cannot resolve default target for unrecognized board "${boardId}".`);
}

/**
 * Validates a ProjectHardwareConfig object for consistency, board existence, target existence,
 * and MCU compatibility between the selected Board and Target.
 */
export function validateProjectHardware(hardware: ProjectHardwareConfig): HardwareValidationResult {
  if (!hardware || typeof hardware !== 'object') {
    const message = 'Hardware configuration is missing or invalid.';
    return {
      valid: false,
      errors: [message],
      warnings: [],
      diagnostics: [
        {
          code: 'HARDWARE_CONFIG_MISSING',
          severity: 'error',
          stage: 'hardware',
          message,
        },
      ],
    };
  }

  const resolution = resolveHardwareContractDetailed(hardware.boardId, hardware.targetId);
  const errors = resolution.diagnostics
    .filter(d => d.severity === 'error')
    .map(d => d.message);
  const warnings = resolution.diagnostics
    .filter(d => d.severity === 'warning')
    .map(d => d.message);

  return {
    valid: resolution.success,
    board: resolution.board,
    target: resolution.target,
    boardMcu: resolution.boardMcu,
    targetMcu: resolution.targetMcu,
    errors,
    warnings,
    diagnostics: resolution.diagnostics,
  };
}
