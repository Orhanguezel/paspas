import { describe, expect, it } from 'bun:test';

import { dayOf, deliverOfficeLists, listText, productionContent, salesContent, shiftContent, stockContent, type OfficeList } from '../office-data';

const today = '2026-12-24';
const target = { url: 'https://ofis.test/api/office/inbox/1', secret: 'k'.repeat(43) };

describe('ofis liste metni', () => {
  it('gün Türkiye saatine göre okunur, tarih alanı kaymaz', () => {
    expect(dayOf('2026-12-23T21:30:00.000Z')).toBe('2026-12-24');
    expect(dayOf('2026-12-24')).toBe('2026-12-24');
    expect([dayOf(null), dayOf('yok')]).toEqual([null, null]);
  });
  it('sınırı aşan liste kesilir ve kalan sayı yazılır, iletişim bilgisi maskelenir', () => {
    const text = listText({ intro: 'Deneme.', lines: Array.from({ length: 50 }, (_, i) => `kayıt ${i} a@b.com 0532 111 22 33\nikinci satır`) }, 1000);
    expect(text.length).toBeLessThanOrEqual(1000);
    expect(text).toContain('Toplam 50 kayıt.');
    const shown = text.split('\n').filter((line) => line.startsWith('- ')).length;
    expect(text).toContain(`Sığmayan ${50 - shown} kayıt daha var`);
    expect(text).not.toMatch(/a@b\.com|0532/);
    expect(listText({ intro: 'Boş.', lines: [] })).toBe('Boş.\nToplam 0 kayıt.');
  });
});

describe('üretim ve vardiya listesi', () => {
  it('işlem ilerlemesi, makine ve tahmini bitiş yazılır', () => {
    const { intro, lines } = productionContent([{ orderNo: 'UE-1', product: 'Paspas', status: 'uretimde', salesOrder: null, due: '2026-12-22', atRisk: true,
      operations: [{ name: 'Sol', machine: null, planned: 18000, produced: 15105, status: 'calisiyor', estimatedEnd: '2026-12-26' }] }], today);
    expect(intro).toContain('üretimde 1');
    expect(lines).toEqual(['UE-1 · Paspas · üretimde · siparişe bağlı değil · termin 22.12.2026 (2 gün geçti) · termin riski var · Sol: 15.105 / 18.000, çalışıyor, makine atanmadı, tahmini bitiş 26.12.2026']);
  });
  it('adet ve takım ayrı toplanır, aynı vardiyanın kayıtları birleşir, boş kayıt yazılmaz', () => {
    const row = { day: '2026-12-23', shift: 'gunduz', machine: '900 T', operation: 'Sol', unit: 'adet', net: 100, scrap: 5 };
    const { intro, lines } = shiftContent([row, { ...row, net: 50, scrap: 0 }, { ...row, unit: 'takim', net: 1200, scrap: 12 }, { ...row, day: today, net: 0, scrap: 0 }],
      [{ machine: '900 T', reason: 'Kalıp değişimi', minutes: 602, open: false }, { machine: '900 T', reason: 'Arıza', minutes: 0, open: true }], today);
    expect(intro).toContain('Dün (23.12.2026): 150 adet net, 5 fire ve 1.200 takim net, 12 fire.');
    expect(intro).toContain('Bugün (24.12.2026), şu ana kadar girilen: kayıt yok.');
    expect(lines).toEqual(['23.12.2026 · gündüz vardiyası · 900 T · Sol · 150 adet net, 5 fire ve 1.200 takim net, 12 fire',
      'Duruş · 900 T · Kalıp değişimi · 602 dakika', 'Duruş · 900 T · Arıza · sürüyor']);
  });
});

describe('sipariş ve stok listesi', () => {
  it('termini yakın sipariş üstte, fazla sevk kalanı eksiye düşürmez', () => {
    const order = { customer: 'Örnek', status: 'onaylandi', estimatedEnd: null, estimateComplete: true };
    const { intro, lines } = salesContent([
      { ...order, orderNo: 'SS-1', due: null, items: [{ product: 'A', quantity: 10, shipped: 12 }] },
      { ...order, orderNo: 'SS-2', due: '2026-12-23', estimatedEnd: '2026-12-28', estimateComplete: false, items: [{ product: 'A', quantity: 10, shipped: 4 }, { product: 'B', quantity: 5, shipped: 9 }] }], today);
    expect(intro).toContain('Termini geçen 1, termini girilmemiş 1.');
    expect(lines).toEqual([
      'SS-2 · Örnek · onaylandı · termin 23.12.2026 (1 gün geçti) · üretim tahmini bitişi 28.12.2026, bazı emirlerin süresi belirsiz · kalan 6 · A: 4 / 10 · B: 9 / 5',
      'SS-1 · Örnek · onaylandı · termin girilmemiş · kalan 0 · A: 12 / 10']);
  });
  it('yalnız sorunlu stok yazılır, kritik seviye yoksa bunu söyler', () => {
    const item = { code: 'H1', name: 'Granül', unit: 'kg', stock: 100, reserved: 0, critical: 0, demand: 0 };
    const { intro, lines } = stockContent([item, { ...item, code: 'H2', demand: 150 }, { ...item, code: 'H3', stock: -5 }, { ...item, code: 'H4', stock: 0 }], 0);
    expect(intro).toContain('Hiçbir üründe kritik seviye girilmemiş');
    expect(lines.map((line) => line.slice(0, 2))).toEqual(['H3', 'H2']);
    expect(lines[1]).toBe('H2 · Granül · stok 100 kg · açık üretim için gereken 150, eksik 50');
    expect(stockContent([{ ...item, critical: 100 }], 1).lines[0]).toContain('kritik seviye 100');
  });
});

describe('ofise aktarım', () => {
  const read = async (anahtar: string): Promise<OfficeList> => {
    if (anahtar === 'gunluk_uretim') throw new Error('okunamadi');
    return { anahtar, ad: anahtar, olcum: '2026-12-24T00:00:00.000Z', metin: 'x' };
  };
  it('bir liste okunamazsa ötekiler yine yazılır ve hata bildirilir', async () => {
    const sent: string[] = [];
    const request = async (url: string, init: RequestInit): Promise<Response> => {
      expect([url, init.method, new Headers(init.headers).get('authorization')]).toEqual([target.url, 'PUT', `Bearer ${target.secret}`]);
      sent.push(...(JSON.parse(String(init.body)) as { veriler: OfficeList[] }).veriler.map((list) => list.anahtar));
      return new Response('{}', { status: 200 });
    };
    await expect(deliverOfficeLists(target, request, read)).rejects.toThrow('gunluk_uretim: okunamadi');
    expect(sent).toEqual(['uretim_emirleri', 'acik_siparisler', 'stok_uyarilari']);
  });
  it('ofis kabul etmezse başarı sayılmaz', async () => {
    const list = async (anahtar: string): Promise<OfficeList> => ({ anahtar, ad: anahtar, olcum: '', metin: 'x' });
    await expect(deliverOfficeLists(target, async () => new Response(null, { status: 422 }), list)).rejects.toThrow('office_list_rejected_422');
    await expect(deliverOfficeLists(target, async () => new Response('{}', { status: 200 }), list)).resolves.toBe(4);
  });
});
