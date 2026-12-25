import type { IsYukuDto, IsYukuGunlukDilim, IsYukuGunlukPlan } from '@/integrations/shared/erp/is_yukler.types';

export const PANO_GUN_SECENEKLERI = [7, 14, 30] as const;

export type PanoKarti =
  | { tur: 'aktif'; item: IsYukuDto }
  | { tur: 'plan'; item: IsYukuDto; dilim: IsYukuGunlukDilim }
  | { tur: 'belirsiz'; item: IsYukuDto };

const FABRIKA_SAAT_DILIMI = 'Europe/Istanbul';

/** Fabrika saatine göre bugünün tarihi (YYYY-AA-GG). */
export function fabrikaBugunu(now = new Date()) {
  return now.toLocaleDateString('sv-SE', { timeZone: FABRIKA_SAAT_DILIMI });
}

export function gunEkle(tarih: string, gun: number) {
  const d = new Date(`${tarih}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + gun);
  return d.toISOString().slice(0, 10);
}

export function gunEtiketi(tarih: string) {
  const d = new Date(`${tarih}T12:00:00Z`);
  return {
    tarih: d.toLocaleDateString('tr-TR', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' }),
    gun: d.toLocaleDateString('tr-TR', { timeZone: 'UTC', weekday: 'long' }),
  };
}

/** Kalan miktarın o güne düşen payı; günler toplandığında kalan miktara eşit olur. */
export function gunlukMiktar(kalan: number, dilim: Pick<IsYukuGunlukDilim, 'oranBaslangic' | 'oranBitis'>) {
  if (!(kalan > 0)) return 0;
  return Math.round(kalan * dilim.oranBitis) - Math.round(kalan * dilim.oranBaslangic);
}

export function ilerlemeYuzdesi(uretilen: number, hedef: number) {
  if (!(hedef > 0)) return 0;
  return Math.min(100, Math.max(0, Math.round(uretilen / hedef * 100)));
}

export function dilimSaati(dilim: Pick<IsYukuGunlukDilim, 'baslangic' | 'bitis' | 'oncekiGundenDevam' | 'sonrakiGuneDevam'>) {
  const saat = `${dilim.baslangic}–${dilim.bitis}`;
  if (dilim.oncekiGundenDevam && dilim.sonrakiGuneDevam) return `${saat} · Devam ediyor`;
  if (dilim.oncekiGundenDevam) return `${saat} · Önceki günden devam`;
  if (dilim.sonrakiGuneDevam) return `${saat} · Sonraki güne devam`;
  return saat;
}

const BEKLEYEN_DURUMLAR = new Set(['bekliyor', 'duraklatildi']);
const turSirasi: Record<PanoKarti['tur'], number> = { aktif: 0, plan: 1, belirsiz: 2 };

/**
 * Makine ve gün hücrelerine düşen kartlar. Çalışan işin bugünkü kartı aktif karttır,
 * sonraki günlere düşen kısmı planlanan kart olarak gösterilir. Tarihi hesaplanamayan
 * bekleyen işler bugünün satırında belirsiz olarak listelenir.
 */
export function panoKartlari(items: IsYukuDto[], plan: IsYukuGunlukPlan | undefined, bugun: string) {
  const cells = new Map<string, PanoKarti[]>();
  const add = (makineId: string, tarih: string, kart: PanoKarti) => {
    const key = `${makineId}|${tarih}`;
    cells.set(key, [...(cells.get(key) ?? []), kart]);
  };
  const byId = new Map(items.map((item) => [item.kuyrukId, item]));
  const gunler = new Set(plan?.makineler[0]?.gunler.map((g) => g.tarih) ?? []);
  const planli = new Set<string>();
  for (const machine of plan?.makineler ?? []) {
    for (const dilim of machine.dilimler) {
      const item = byId.get(dilim.kuyrukId);
      if (!item) continue;
      planli.add(item.kuyrukId);
      if (item.durum === 'calisiyor' && dilim.tarih === bugun) continue;
      add(item.makineId, dilim.tarih, { tur: 'plan', item, dilim });
    }
  }
  if (gunler.has(bugun)) {
    for (const item of items) {
      if (item.durum === 'calisiyor') add(item.makineId, bugun, { tur: 'aktif', item });
      else if (BEKLEYEN_DURUMLAR.has(item.durum) && !planli.has(item.kuyrukId) && !item.tahminiBitis) add(item.makineId, bugun, { tur: 'belirsiz', item });
    }
  }
  for (const list of cells.values()) {
    list.sort((a, b) => turSirasi[a.tur] - turSirasi[b.tur]
      || (a.tur === 'plan' && b.tur === 'plan' ? a.dilim.baslangic.localeCompare(b.dilim.baslangic) : 0)
      || a.item.sira - b.item.sira);
  }
  return (makineId: string, tarih: string) => cells.get(`${makineId}|${tarih}`) ?? [];
}
