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
