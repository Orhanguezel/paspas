import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import type { UretimEmriDto } from '@/integrations/shared/erp/uretim_emirleri.types';

import { mamulOzeti, mamulUyarilari, miktarMetni, uretimAmaci } from '../uretim-emri-ozet';

function emir(overrides: Partial<UretimEmriDto>): UretimEmriDto {
  return {
    id: 'ue-1', emirNo: 'UE-2026-0001', partiNo: 'P-1', operasyonlar: [], siparisKalemIds: [], siparisNo: null,
    siparisPlanlananMiktar: null, siparisUrunKod: null, siparisUrunAd: null, siparisUrunGorsel: null,
    urunId: 'u-1', mamulUrunId: 'm-1', taraf: null, urunKod: 'STK-1', urunAd: 'Kurgusal Paspas', mamulKod: null,
    mamulAd: null, mamulGorsel: null, receteId: null, receteAd: null, planlananMiktar: 100, uretilenMiktar: 0,
    baslangicTarihi: null, bitisTarihi: null, terminTarihi: null, planlananBitisTarihi: null, musteriAd: null,
    musteriDetay: null, musteriOzetTipi: 'manuel', terminRiski: false, makineAtamaSayisi: 0, makineAdlari: null,
    silinebilir: true, silmeNedeni: null, durum: 'planlandi', isActive: true,
    createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', urunGorsel: null,
    ...overrides,
  };
}

describe('Üretim amacı gösterimi', () => {
  it('varsayılan manuel üretimi Stoğa Üretim olarak gösterir, kaydı değiştirmez', () => {
    const kayit = emir({ musteriAd: 'Manuel üretim' });
    expect(uretimAmaci(kayit)).toBe('Stoğa Üretim');
    expect(uretimAmaci(emir({ musteriAd: null }))).toBe('Stoğa Üretim');
    expect(kayit.musteriAd).toBe('Manuel üretim');
  });

  it('stok dışı manuel istisnayı ve müşteri siparişlerini olduğu gibi gösterir', () => {
    expect(uretimAmaci(emir({ musteriAd: 'Kurgusal Numune' }))).toBe('Kurgusal Numune');
    expect(uretimAmaci(emir({ musteriOzetTipi: 'tekil', musteriAd: 'Kurgusal Müşteri' }))).toBe('Kurgusal Müşteri');
    expect(uretimAmaci(emir({ musteriOzetTipi: 'tekil', musteriAd: null }))).toBe('Müşteri bilgisi yok');
  });
});

describe('Mamul özeti miktarları', () => {
  it('üretim kaydı yoksa kalan ve ilerlemeyi sıfır saymaz', () => {
    const ozet = mamulOzeti([emir({ uretilenMiktar: 0 })]);
    expect(ozet.hedef).toBe(100);
    expect(ozet.uretilen).toBeNull();
    expect(ozet.kalan).toBeNull();
    expect(ozet.yuzde).toBeNull();
    expect(miktarMetni(ozet.uretilen, ozet.birim)).toBe('Kayıt yok');
  });

  it('hedef yoksa hedefi belirsiz bırakır', () => {
    const ozet = mamulOzeti([emir({ planlananMiktar: 0, uretilenMiktar: 5 })]);
    expect(ozet.hedef).toBeNull();
    expect(ozet.kalan).toBeNull();
  });

  it('bilinen miktarlarda kalan ve yüzdeyi hesaplar', () => {
    const ozet = mamulOzeti([emir({ uretilenMiktar: 40 })]);
    expect(ozet).toMatchObject({ hedef: 100, uretilen: 40, kalan: 60, yuzde: 40, birim: 'adet', stokKodu: 'STK-1' });
  });

  it('termin riskini ve taraf farkını açık metinle uyarır', () => {
    const ozet = mamulOzeti([
      emir({ id: 'a', taraf: 'sag', terminRiski: true, terminTarihi: '2026-12-20' }),
      emir({ id: 'b', taraf: 'sol', planlananMiktar: 90 }),
    ]);
    expect(mamulUyarilari(ozet)).toEqual(['Termin riski: termin 20.12.2026', 'Sağ ve sol taraf farklı miktarda planlı']);
  });
});

describe('Kompakt kart', () => {
  it('ana listede emir/plan numarası ve stok kodu göstermez', () => {
    const source = readFileSync(resolve(__dirname, '../uretim-emri-kart-listesi.tsx'), 'utf8');
    expect(source).not.toMatch(/emirNo|partiNo|stokKodu|urunKod|mamulKod/);
  });
});
