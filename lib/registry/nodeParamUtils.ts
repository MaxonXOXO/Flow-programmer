export const HIDDEN_INTERNAL_PARAMS = new Set([
  'packageId',
  'componentInstanceId',
  'subflowDocId',
  'componentId',
  'instanceId',
]);

const COMPONENT_SIGNAL_PIN_KEYS = new Set([
  'pin1',
  'trig',
  'signal',
  'data',
  'out',
  'do',
  'ao',
  'sda',
  'scl',
  'anode',
  'pos',
  'in',
  'rx',
  'tx',
  'ce',
  'csn',
  'in1',
  'ena',
]);

export function deduplicatePinsById<T extends { id: string }>(pins: readonly T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const pin of pins) {
    const key = String(pin.id || '').toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(pin);
  }
  return out;
}

export function getVisibleNodeParams(params: Record<string, any>): [string, any][] {
  const entries = Object.entries(params || {});
  const lowerKeys = new Set(entries.map(([k]) => k.toLowerCase()));
  const hasSpecificPinKey = Array.from(lowerKeys).some((k) => COMPONENT_SIGNAL_PIN_KEYS.has(k));

  const seenLower = new Set<string>();
  const result: [string, any][] = [];

  for (const [key, val] of entries) {
    if (HIDDEN_INTERNAL_PARAMS.has(key)) continue;

    const lower = key.toLowerCase();

    // Hide redundant *Pin aliases (case-insensitive) when the base key is present
    // e.g. hide 'sdaPin' when 'sda' is present, 'trigPin' when 'trig' is present
    if (lower.endsWith('pin') && lower.length > 3) {
      const baseLower = lower.slice(0, -3);
      if (lowerKeys.has(baseLower)) continue;
    }

    // Hide generic 'pin' alias when any component-specific signal pin key is present
    if (lower === 'pin' && hasSpecificPinKey) {
      continue;
    }

    // Hide redundant 'out' alias when 'pin' is already shown (legacy water_level)
    if (lower === 'out' && lowerKeys.has('pin')) {
      continue;
    }

    // Hide legacy 'var' if 'target' is present
    if (lower === 'var' && lowerKeys.has('target')) {
      continue;
    }

    // Hide legacy 'ms' if 'duration' is present
    if (lower === 'ms' && lowerKeys.has('duration')) {
      continue;
    }

    // Deduplicate keys case-insensitively (keep first canonical occurrence)
    if (seenLower.has(lower)) continue;
    seenLower.add(lower);

    result.push([key, val]);
  }

  return result;
}
