import { describe, it } from 'vitest';
import { deepStrictEqual, strictEqual } from 'node:assert';
import { normalizeIsYuku, type IsYukuGunlukDilim, type IsYukuGunlukPlan } from '@/integrations/shared/erp/is_yukler.types';
import { dilimSaati, fabrikaBugunu, gunEkle, gunEtiketi, gunlukMiktar, ilerlemeYuzdesi, panoKartlari } from '../gunluk-pano';

const is = (kuyrukId: string, durum: string, ek: Record<string, unknown> = {}) =>
  normalizeIsYuku({ kuyrukId, makineId: 'm1', uretimEmriId: `e-${kuyrukId}`, durum, planlananMiktar: 100, ...ek });
const dilim = (kuyrukId: string, tarih: string, baslangic: string, ek: Partial<IsYukuGunlukDilim> = {}): IsYukuGunlukDilim => ({
  kuyrukId, tarih, baslangic, bitis: '17:00', oranBaslangic: 0, oranBitis: 1, oncekiGundenDevam: false, sonrakiGuneDevam: false, ...ek,
});
const plan = (dilimler: IsYukuGunlukDilim[]): IsYukuGunlukPlan => ({
  baslangic: '2026-12-25', gun: 7, makineler: [{ makineId: 'm1', dilimler,
    gunler: [0, 1, 2].map((i) => ({ tarih: gunEkle('2026-12-25', i), calisir: i !== 1 })) }],
});

describe('Günlük üretim panosu', () => {
  it('fabrika saatine göre bugünü ve gün adını verir', () => {
    strictEqual(fabrikaBugunu(new Date('2026-12-25T21:30:00Z')), '2026-12-26');
    strictEqual(gunEkle('2026-12-31', 1), '2027-01-01');
    strictEqual(gunEkle('2026-12-25', -7), '2026-12-18');
    deepStrictEqual(gunEtiketi('2026-12-25'), { tarih: '25.12.2026', gun: 'Cuma' });
  });

  it('kalan miktarı günlere yuvarlama kaybı olmadan dağıtır', () => {
    const oranlar = [[0, 1 / 3], [1 / 3, 2 / 3], [2 / 3, 1]] as const;
    const gunluk = oranlar.map(([oranBaslangic, oranBitis]) => gunlukMiktar(100, { oranBaslangic, oranBitis }));
    deepStrictEqual(gunluk, [33, 34, 33]);
    strictEqual(gunluk.reduce((a, b) => a + b, 0), 100);
    strictEqual(gunlukMiktar(0, { oranBaslangic: 0, oranBitis: 1 }), 0);
  });

  it('ilerlemeyi ve gün içi saatleri gösterir', () => {
    strictEqual(ilerlemeYuzdesi(25, 100), 25);
    strictEqual(ilerlemeYuzdesi(120, 100), 100);
    strictEqual(ilerlemeYuzdesi(5, 0), 0);
    strictEqual(dilimSaati(dilim('k', '2026-12-25', '08:00')), '08:00–17:00');
    strictEqual(dilimSaati(dilim('k', '2026-12-25', '08:00', { sonrakiGuneDevam: true })), '08:00–17:00 · Sonraki güne devam');
    strictEqual(dilimSaati(dilim('k', '2026-12-25', '08:00', { oncekiGundenDevam: true })), '08:00–17:00 · Önceki günden devam');
  });

  it('aktif işin bugünkü kartını ayırır, sonraki günlerini planlanan gösterir ve saate göre sıralar', () => {
    const items = [
      is('aktif', 'calisiyor', { sira: 1 }),
      is('sonra', 'bekliyor', { sira: 2 }),
      is('once', 'bekliyor', { sira: 3 }),
      is('durdu', 'duraklatildi', { sira: 4 }),
      is('bitti', 'tamamlandi', { sira: 5 }),
    ];
    const kartlar = panoKartlari(items, plan([
      dilim('aktif', '2026-12-25', '08:00', { sonrakiGuneDevam: true }),
      dilim('aktif', '2026-12-27', '08:00', { oncekiGundenDevam: true }),
      dilim('sonra', '2026-12-25', '13:00'),
      dilim('once', '2026-12-25', '10:00'),
    ]), '2026-12-25');
    deepStrictEqual(kartlar('m1', '2026-12-25').map((k) => `${k.tur}:${k.item.kuyrukId}`),
      ['aktif:aktif', 'plan:once', 'plan:sonra', 'belirsiz:durdu']);
    deepStrictEqual(kartlar('m1', '2026-12-27').map((k) => `${k.tur}:${k.item.kuyrukId}`), ['plan:aktif']);
    deepStrictEqual(kartlar('m1', '2026-12-26'), []);
  });

  it('bugün görünümde değilse aktif ve belirsiz kart eklemez', () => {
    const kartlar = panoKartlari([is('aktif', 'calisiyor')], plan([]), '2027-01-10');
    deepStrictEqual(kartlar('m1', '2026-12-25'), []);
  });
});
