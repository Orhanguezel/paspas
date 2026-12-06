export function parseReceteMiktar(value: string): number {
  const input = value.trim();
  if (!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(input)) return 0;

  const miktar = Number(input.replace(",", "."));
  return Number.isFinite(miktar) ? miktar : 0;
}
