import { granulePerPart, type GranulePerPart, type GranuleRecipe, type PressOrder } from './press-granule';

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

type EmirIhtiyaci = PressOrder & { kalan: number };
type ParcaIhtiyaci = { urunId: string; ad: string; kalan: number };
/** `kgCarpani` granülün bir stok biriminin kg karşılığıdır, bilinmiyorsa null. */
export type GranulKarti = { aktif: boolean; kgCarpani: number | null };

/**
 * Bir emrin kalan granül ihtiyacı. Stok düşümüyle aynı parça payını kullanır, böylece
 * ekranda görünen ihtiyaç, kalan parçalar basıldığında düşecek miktarla birebir aynıdır.
 */
export function emirGranulKg(
  emir: EmirIhtiyaci, parcalar: ParcaIhtiyaci[], receteler: GranuleRecipe[], granuller: ReadonlyMap<string, GranulKarti>,
): { kg: Map<string, number>; nedenler: string[] } {
  const kg = new Map<string, number>();
  const nedenler: string[] = [];
  function ekle(urunId: string, lines: GranulePerPart[], kalan: number, onEk = '') {
    if (kalan <= 0) return;
    const active = lines.filter((line) => granuller.get(line.urunId)?.aktif);
    if (!active.length) {
      const known = receteler.some((recipe) => recipe.aktif && [urunId, emir.mamulUrunId].includes(recipe.urunId ?? ''));
      nedenler.push(`${onEk}${known ? 'Üretim reçetesinde aktif granül sarfı yok' : 'Üretim birimine uygun geçerli reçete yok'}`);
      return;
    }
    for (const line of active) {
      const factor = granuller.get(line.urunId)?.kgCarpani;
      if (!factor) { nedenler.push(`${onEk}Granülün kg karşılığı eksik`); continue; }
      kg.set(line.urunId, (kg.get(line.urunId) ?? 0) + kalan * line.perPart * factor);
    }
  }

  if (parcalar.length) {
    for (const parca of parcalar) ekle(parca.urunId, granulePerPart(emir, parca.urunId, receteler), parca.kalan, `${parca.ad}: `);
  } else {
    ekle(emir.urunId, granulePerPart(emir, emir.urunId, receteler), emir.kalan);
  }
  return { kg, nedenler: [...new Set(nedenler)] };
}
