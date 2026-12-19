export type AssemblyContext = { key: string; side: 'sag' | 'sol' };

export function normalizeAssemblyContext(raw: unknown): AssemblyContext | undefined {
  if (!raw || typeof raw !== 'object' || !('key' in raw) || !('side' in raw)) return undefined;
  if (typeof raw.key !== 'string' || !raw.key || (raw.side !== 'sag' && raw.side !== 'sol')) return undefined;
  return { key: raw.key, side: raw.side };
}
