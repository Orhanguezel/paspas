type RecipeLine = { urun_id: string; miktar: number | string; kategori: string };
type Stock = { stok: string | number; stokTakipAktif: number; ad: string; birim: string };

export function recipeComponents<T extends RecipeLine>(rows: T[], target: number) {
  if (!Number.isFinite(target) || target <= 0) throw new Error('montaj_recete_orani_gecersiz');
  const components = new Map<string, T & { ratio: number }>();
  for (const row of rows) {
    const ratio = Number(row.miktar) / target;
    if (!Number.isFinite(ratio) || ratio <= 0) throw new Error('montaj_recete_orani_gecersiz');
    components.set(row.urun_id, { ...row, ratio: (components.get(row.urun_id)?.ratio ?? 0) + ratio });
  }
  return [...components.values()];
}

export function remainingSets(planned: number, posted: number) {
  if (!Number.isFinite(posted) || posted < 0) throw new Error('montaj_gecmisi_tutarsiz');
  return Math.max(0, planned - posted);
}

// Informational preview only. Packaging is consumed, but does not limit actual production.
export function assemblyShortages(rows: (RecipeLine & Stock)[], target: number, own: string, planned: number, posted: number) {
  const parts = recipeComponents(rows, target);
  const ownRatio = parts.find(row => row.urun_id === own)?.ratio;
  if (!ownRatio) return [];
  const remaining = remainingSets(Math.floor(planned / ownRatio + 1e-9), posted);
  const hasOperations = parts.some(row => row.kategori === 'operasyonel_ym');
  return parts.flatMap(row => {
    if (!row.stokTakipAktif || !['operasyonel_ym', 'yarimamul', 'hammadde'].includes(row.kategori)) return [];
    const gerekliMiktar = Number((remaining * row.ratio).toFixed(4));
    const eksikMiktar = Number((gerekliMiktar - Math.max(0, Number(row.stok))).toFixed(4));
    if (eksikMiktar <= 0) return [];
    return [{
      stage: hasOperations && row.kategori === 'yarimamul' ? 'Paketleme' : 'Montaj',
      urunId: row.urun_id, urunAd: row.ad, birim: row.birim, gerekliMiktar, eksikMiktar,
    }];
  });
}
