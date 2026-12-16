export function machineLabel(code: string | null | undefined, name: string | null | undefined) {
  if (!code || code === name) return name || code || 'Makine';
  if (!name) return code;
  return `${code} — ${name}`;
}
