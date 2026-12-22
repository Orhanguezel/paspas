import { describe, expect, it } from 'bun:test';
import { SANDBOX_GECISLERI } from '../types';
import { sandboxOlustur, sandboxSonuc, sandboxSorgu } from '../sozlesme';

describe('sandbox sozlesme ve durum gecisleri', () => {
  it('gecerli senaryo olusturma girdisini kabul eder', () => {
    const parsed = sandboxOlustur.parse({
      istekId: '11111111-1111-4111-8111-111111111111',
      baslik: 'Anahtar kelime bankasi eslesme testi',
      kapsam: 'Firma Bulma',
      adimlar: '1. Excel yukle\n2. Eslesme testini calistir',
      beklenen: 'Paspas gecer, banyo paspasi elenir.',
      notId: '0320343c-4ba0-47e9-87f6-6d5026110ddd',
    });
    expect(parsed.baslik).toBe('Anahtar kelime bankasi eslesme testi');
    expect(parsed.notId).toBe('0320343c-4ba0-47e9-87f6-6d5026110ddd');
  });

  it('gecti veya kaldi durumunda sonuc metnini zorunlu tutar', () => {
    expect(sandboxSonuc.safeParse({
      surum: 2,
      durum: 'gecti',
      sonuc: '',
      kanit: 'kanit',
      uygulamaTarihi: '2026-12-22',
    }).success).toBe(false);

    expect(sandboxSonuc.safeParse({
      surum: 1,
      durum: 'uygulaniyor',
      sonuc: '',
      kanit: '',
      uygulamaTarihi: null,
    }).success).toBe(true);
  });

  it('durum gecis matrisini korur', () => {
    expect(SANDBOX_GECISLERI.bekliyor).toEqual(['uygulaniyor', 'engelli']);
    expect(SANDBOX_GECISLERI.uygulaniyor).toEqual(['gecti', 'kaldi', 'engelli']);
    expect(SANDBOX_GECISLERI.gecti).toEqual(['uygulaniyor']);
  });

  it('sorgu varsayilanlarini uygular', () => {
    const q = sandboxSorgu.parse({});
    expect(q.limit).toBe(20);
    expect(q.offset).toBe(0);
    expect(q.siralama).toBe('guncel');
  });
});
