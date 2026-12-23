import { expect, test } from 'bun:test';

import { emirGranulKg, granulIhtiyacOzeti, kgCarpani } from '../ekstruzyon-hesap';

test('621b2520 | allocate once in plan order and include the remaining demand', () => {
  const jobs = [
    { emirNo: 'B', tarih: null, siraZamani: null, kg: 80 },
    { emirNo: 'A', tarih: '2026-01-02', siraZamani: '2026-01-02', kg: 300 },
  ];
  expect(granulIhtiyacOzeti(jobs, 80)).toMatchObject({
    toplamIhtiyacKg: 380, netAcikKg: 300, ilkAcik: { emirNo: 'A', acikKg: 220 },
  });
  expect(granulIhtiyacOzeti(jobs, 310).ilkAcik).toMatchObject({ emirNo: 'B', acikKg: 70 });
  expect(granulIhtiyacOzeti(jobs, 400)).toMatchObject({ ilkAcik: null, netAcikKg: 0 });
  expect(kgCarpani('gr')).toBe(0.001);
  expect(kgCarpani('çuval')).toBeNull();
});

const recipe = (urun: string, hedef = 1) => ({ id: `r-${urun}`, urun_id: urun, hedef_miktar: hedef });
const line = (urun: string, granul: string, miktar: number, birim: string | null = 'kg') =>
  ({ receteId: `r-${urun}`, urunId: granul, miktar, birim, kgDonusum: null });
const granuller = new Map([['siyah', true], ['pasif', false]]);
const parts = (sag = 1000, sol = 1000) => [
  { urunId: 'sag', ad: 'Sağ', kalan: sag }, { urunId: 'sol', ad: 'Sol', kalan: sol },
];
const order = { urunId: 'mamul', receteId: 'r-mamul', kalan: 1000 };
const recipes = ['mamul', 'sag', 'sol'].map((urun) => recipe(urun));
const partLines = [line('sag', 'siyah', 2.367), line('sol', 'siyah', 2.367)];

test('cb8aaf1d | mamul reçetesinde granül yoksa sağ ve sol parça reçeteleri sayılır', () => {
  const lines = [line('mamul', 'koli', 0.2, 'adet'), ...partLines];
  const full = emirGranulKg(order, parts(), recipes, lines, granuller);
  expect(full.kg.get('siyah')).toBeCloseTo(4734, 6);
  expect(full.nedenler).toEqual([]);
  // Yalnız basılmamış parça ihtiyaçtır. Mamul miktarı henüz sıfır olsa da biten taraf yeniden sayılmaz.
  expect(emirGranulKg(order, parts(0, 1000), recipes, lines, granuller).kg.get('siyah')).toBeCloseTo(2367, 6);
  expect(emirGranulKg(order, parts(0, 0), recipes, lines, granuller)).toEqual({ kg: new Map(), nedenler: [] });
});

test('cb8aaf1d | iki reçetede de yazılı granül bir kez sayılır', () => {
  const lines = [line('mamul', 'siyah', 5), ...partLines];
  expect(emirGranulKg(order, parts(), recipes, lines, granuller).kg.get('siyah')).toBe(5000);
  expect(emirGranulKg(order, [], recipes, lines, granuller).kg.get('siyah')).toBe(5000);
});

test('cb8aaf1d | eksik ve çelişkili reçete uyarısı korunur', () => {
  expect(emirGranulKg(order, [], recipes, [line('mamul', 'koli', 1)], granuller).nedenler)
    .toEqual(['Üretim reçetesinde aktif granül sarfı yok']);
  // Mamulde pasif granül yazılıysa parça reçetesine sessizce geçilmez.
  expect(emirGranulKg(order, parts(), recipes, [line('mamul', 'pasif', 1), ...partLines], granuller))
    .toEqual({ kg: new Map(), nedenler: ['Üretim reçetesinde aktif granül sarfı yok'] });
  const missing = emirGranulKg(order, parts(), recipes, [line('mamul', 'koli', 1), partLines[0]], granuller);
  expect(missing.kg.get('siyah')).toBeCloseTo(2367, 6);
  expect(missing.nedenler).toEqual(['Sol: Üretim birimine uygun geçerli reçete yok']);
});
