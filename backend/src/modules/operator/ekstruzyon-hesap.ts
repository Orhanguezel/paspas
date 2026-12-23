export type GranulIhtiyaci = {
  emirNo: string;
  tarih: string | null;
  siraZamani: string | null;
  kg: number;
};

export const kgYuvarla = (kg: number) => Number(kg.toFixed(4));

export function kgCarpani(birim: string | null | undefined, tanimli?: number): number | null {
  switch (birim?.trim().toLowerCase()) {
    case 'kg': return 1;
    case 'g': case 'gr': return 0.001;
    case 't': case 'ton': return 1_000;
    default: return tanimli && Number.isFinite(tanimli) && tanimli > 0 ? tanimli : null;
  }
}

export function granulIhtiyacOzeti(ihtiyaclar: GranulIhtiyaci[], kullanilabilirStokKg: number) {
  const sirali = [...ihtiyaclar].sort((a, b) =>
    (a.siraZamani ?? '9999-12-31').localeCompare(b.siraZamani ?? '9999-12-31') || a.emirNo.localeCompare(b.emirNo));
  let kalanStok = Math.max(0, kullanilabilirStokKg);
  let ilkAcik: (GranulIhtiyaci & { acikKg: number }) | null = null;
  for (const is of sirali) {
    const ayrilan = Math.min(kalanStok, is.kg);
    kalanStok -= ayrilan;
    const acikKg = kgYuvarla(is.kg - ayrilan);
    if (!ilkAcik && acikKg > 0) ilkAcik = { ...is, acikKg };
  }
  const toplamIhtiyacKg = kgYuvarla(sirali.reduce((total, is) => total + is.kg, 0));
  return {
    toplamIhtiyacKg,
    kullanilabilirStokKg,
    netAcikKg: kgYuvarla(Math.max(0, toplamIhtiyacKg - kullanilabilirStokKg)),
    ilkAcik,
  };
}

export type GranulRecetesi = { id: string; urun_id: string | null; hedef_miktar: string | number };
export type GranulReceteKalemi = {
  receteId: string; urunId: string; miktar: string | number; birim: string | null; kgDonusum: string | number | null;
};
type EmirIhtiyaci = { urunId: string; receteId: string | null; kalan: number };
type ParcaIhtiyaci = { urunId: string; ad: string; kalan: number };

/**
 * Bir emrin kalan granül ihtiyacı. Emrin kendi reçetesinde granül yazılıysa yalnız o sayılır.
 * Yazılı değilse emrin operasyonlarında basılan parçaların reçeteleri sayılır. İki kaynak
 * hiçbir zaman toplanmaz, çünkü birçok mamulde aynı sarf iki reçetede de yazılıdır.
 */
export function emirGranulKg(
  emir: EmirIhtiyaci, parcalar: ParcaIhtiyaci[], receteler: GranulRecetesi[], kalemler: GranulReceteKalemi[],
  granuller: ReadonlyMap<string, boolean>,
): { kg: Map<string, number>; nedenler: string[] } {
  const kg = new Map<string, number>();
  const nedenler: string[] = [];
  function gecerliRecete(urunId: string, receteId: string | null) {
    const options = receteler.filter((recipe) => recipe.urun_id === urunId);
    const recipe = options.find((option) => option.id === receteId) ?? (options.length === 1 ? options[0] : null);
    const lines = recipe && Number(recipe.hedef_miktar) > 0 ? kalemler.filter((line) => line.receteId === recipe.id) : [];
    return recipe && lines.length ? { hedef: Number(recipe.hedef_miktar), lines } : null;
  }
  function ekle(recipe: ReturnType<typeof gecerliRecete>, kalan: number, onEk = '') {
    if (!recipe) { nedenler.push(`${onEk}Üretim birimine uygun geçerli reçete yok`); return; }
    const active = recipe.lines.filter((line) => granuller.get(line.urunId));
    if (!active.length) { nedenler.push(`${onEk}Üretim reçetesinde aktif granül sarfı yok`); return; }
    for (const line of active) {
      const factor = kgCarpani(line.birim, Number(line.kgDonusum));
      const quantity = Number(line.miktar);
      if (!factor || !(quantity > 0)) { nedenler.push(`${onEk}Granülün kg karşılığı eksik`); continue; }
      kg.set(line.urunId, (kg.get(line.urunId) ?? 0) + kalan * quantity * factor / recipe.hedef);
    }
  }

  const own = gecerliRecete(emir.urunId, emir.receteId);
  if (!parcalar.length || own?.lines.some((line) => granuller.has(line.urunId))) ekle(own, emir.kalan);
  else for (const parca of parcalar) if (parca.kalan > 0) ekle(gecerliRecete(parca.urunId, null), parca.kalan, `${parca.ad}: `);
  return { kg, nedenler: [...new Set(nedenler)] };
}
