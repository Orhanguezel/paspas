import { describe, it } from 'vitest';
import { deepStrictEqual, strictEqual } from 'node:assert';
import { baslamadi, isBitisi, musteriEtiketi, netKalanSaat, urunBasligi, yukOrani } from '../is-yuku-karti';

const adlar = { operasyonAdi: null, urunAd: null, mamulAd: null, taraf: null };

describe('İş yükü kartı', () => {
  it('ürün adını tekrarlamaz ve sağ/sol ayrımını korur', () => {
    deepStrictEqual(urunBasligi({ ...adlar, operasyonAdi: 'Kurgusal Paspas Siyah - Sağ', urunAd: 'Kurgusal Paspas Siyah Sağ', mamulAd: 'Kurgusal Paspas Siyah' }),
      { baslik: 'Kurgusal Paspas Siyah - Sağ', altBaslik: null });
    deepStrictEqual(urunBasligi({ ...adlar, urunAd: 'Kurgusal Paspas', mamulAd: 'Kurgusal Paspas', taraf: 'sol' }),
      { baslik: 'Kurgusal Paspas - Sol', altBaslik: null });
    deepStrictEqual(urunBasligi({ ...adlar, operasyonAdi: 'Kurgusal Paspas SAĞ', taraf: 'sag' }),
      { baslik: 'Kurgusal Paspas SAĞ', altBaslik: null });
    deepStrictEqual(urunBasligi({ ...adlar, operasyonAdi: 'Kesim', mamulAd: 'Kurgusal Paspas' }),
      { baslik: 'Kesim', altBaslik: 'Kurgusal Paspas' });
    deepStrictEqual(urunBasligi(adlar), { baslik: '—', altBaslik: null });
  });

  it('müşterisi olmayan üretimi stoğa üretim olarak gösterir', () => {
    strictEqual(musteriEtiketi('Kurgusal Müşteri'), 'Kurgusal Müşteri');
    strictEqual(musteriEtiketi(null), 'Stoğa Üretim');
    strictEqual(musteriEtiketi('  '), 'Stoğa Üretim');
    strictEqual(musteriEtiketi('Manuel üretim'), 'Stoğa Üretim');
  });

  it('başlamamış işi yalnız bekleyen ve üretimi olmayan iş sayar', () => {
    strictEqual(baslamadi({ durum: 'bekliyor', uretilenMiktar: 0 }), true);
    strictEqual(baslamadi({ durum: 'bekliyor', uretilenMiktar: 5 }), false);
    strictEqual(baslamadi({ durum: 'calisiyor', uretilenMiktar: 0 }), false);
    strictEqual(baslamadi({ durum: 'duraklatildi', uretilenMiktar: 0 }), false);
  });

  it('net kalan süreyi ve bitişi başlıktaki kuralla hesaplar', () => {
    strictEqual(netKalanSaat({ planlananMiktar: 100, uretilenMiktar: 25, planlananSureDk: 120 }), 1.5);
    strictEqual(netKalanSaat({ planlananMiktar: 100, uretilenMiktar: 0, planlananSureDk: 60, miktarHesabi: {
      baskiCarpani: 2, hedefTakim: 50, uretilenTakim: 0, kalanTakim: 50, hedefBaski: 100, uretilenBaski: 0,
      kalanBaski: 100, saniyeBaski: 36, kalanSureSaniye: 3600, hesaplanabilir: true, kaynak: 'test',
    } }), 1);
    strictEqual(isBitisi({ tahminAciklama: 'Tahmin', tahminiBitis: '2026-12-02T12:15:00Z', planlananBitis: '2026-12-02T12:00:00Z' }), '2026-12-02T12:15:00Z');
    strictEqual(isBitisi({ planlananBitis: '2026-12-02T12:00:00Z' }), '2026-12-02T12:00:00Z');
    strictEqual(isBitisi({ tahminAciklama: 'Tahmin', tahminiBitis: null, planlananBitis: '2026-12-02T12:00:00Z' }), null);
  });

  it('makine yükünü en yüklü makineye göre oranlar', () => {
    strictEqual(yukOrani(5, 10), 50);
    strictEqual(yukOrani(10, 10), 100);
    strictEqual(yukOrani(0, 10), 0);
    strictEqual(yukOrani(3, 0), 0);
  });
});
