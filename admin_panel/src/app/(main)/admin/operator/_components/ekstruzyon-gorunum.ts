export function aktifGranuluOneAl<T extends { id: string }>(oneriler: readonly T[], aktifGranulId?: string): readonly T[] {
  const index = oneriler.findIndex(({ id }) => id === aktifGranulId);
  if (index <= 0) return oneriler;
  return [oneriler[index], ...oneriler.slice(0, index), ...oneriler.slice(index + 1)];
}

export function uretimToplamiKg(formulSayisi: number, formulKg: number | null | undefined): number | null {
  if (!Number.isInteger(formulSayisi) || formulSayisi < 1 || formulSayisi > 99_999_999 || !formulKg) return null;
  const toplam = Number((formulKg * formulSayisi).toFixed(4));
  return toplam > 0 && toplam <= 99_999_999.9999 ? toplam : null;
}
