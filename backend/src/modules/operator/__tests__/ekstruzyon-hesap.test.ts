import { expect, test } from 'bun:test';

import { emirGranulKg, granulIhtiyacOzeti, kgCarpani } from '../ekstruzyon-hesap';
import type { GranuleRecipe } from '../press-granule';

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

const recipe = (urun: string, granul?: [string, number], parcalar: string[] = []): GranuleRecipe => ({
  id: `r-${urun}`, urunId: urun, aktif: true, hedefMiktar: 1,
  granuller: granul ? [{ urunId: granul[0], miktar: granul[1] }] : [],
  parcalar: parcalar.map((urunId) => ({ urunId, miktar: 1 })),
});
const granuller = new Map([
  ['siyah', { aktif: true, kgCarpani: 1 }], ['pasif', { aktif: false, kgCarpani: 1 }], ['cuval', { aktif: true, kgCarpani: null }],
]);
const parts = (sag = 1000, sol = 1000) => [
  { urunId: 'sag', ad: 'Sağ', kalan: sag }, { urunId: 'sol', ad: 'Sol', kalan: sol },
];
const order = { urunId: 'mamul', mamulUrunId: 'mamul', receteId: 'r-mamul', stokHedefUrunId: null, kalan: 1000 };
const partRecipes = [recipe('sag', ['siyah', 2.367]), recipe('sol', ['siyah', 2.367])];

test('cb8aaf1d | mamul reçetesinde granül yoksa sağ ve sol parça reçeteleri sayılır', () => {
  const recipes = [recipe('mamul', undefined, ['sag', 'sol']), ...partRecipes];
  const full = emirGranulKg(order, parts(), recipes, granuller);
  expect(full.kg.get('siyah')).toBeCloseTo(4734, 6);
  expect(full.nedenler).toEqual([]);
  // Yalnız basılmamış parça ihtiyaçtır. Mamul miktarı henüz sıfır olsa da biten taraf yeniden sayılmaz.
  expect(emirGranulKg(order, parts(0, 1000), recipes, granuller).kg.get('siyah')).toBeCloseTo(2367, 6);
  expect(emirGranulKg(order, parts(0, 0), recipes, granuller)).toEqual({ kg: new Map(), nedenler: [] });
});

test('cb8aaf1d | iki reçetede de yazılı granül bir kez ve kalan parça kadar sayılır', () => {
  const recipes = [recipe('mamul', ['siyah', 5], ['sag', 'sol']), ...partRecipes];
  expect(emirGranulKg(order, parts(), recipes, granuller).kg.get('siyah')).toBeCloseTo(5000, 6);
  expect(emirGranulKg(order, parts(0, 1000), recipes, granuller).kg.get('siyah')).toBeCloseTo(2500, 6);
  expect(emirGranulKg(order, [], recipes, granuller).kg.get('siyah')).toBe(5000);
  // Ayrı açılmış sol parça emri de mamul reçetesindeki payı kadar ister.
  expect(emirGranulKg({ ...order, urunId: 'sol', receteId: null, kalan: 4095 }, [], recipes, granuller).kg.get('siyah'))
    .toBeCloseTo(10237.5, 6);
});

test('cb8aaf1d | eksik ve çelişkili reçete uyarısı korunur', () => {
  expect(emirGranulKg(order, [], [recipe('mamul')], granuller).nedenler).toEqual(['Üretim reçetesinde aktif granül sarfı yok']);
  expect(emirGranulKg(order, [], partRecipes, granuller).nedenler).toEqual(['Üretim birimine uygun geçerli reçete yok']);
  // Mamulde pasif granül yazılıysa parça reçetesine sessizce geçilmez.
  expect(emirGranulKg(order, parts(1000, 0), [recipe('mamul', ['pasif', 1], ['sag', 'sol']), ...partRecipes], granuller))
    .toEqual({ kg: new Map(), nedenler: ['Sağ: Üretim reçetesinde aktif granül sarfı yok'] });
  const missing = emirGranulKg(order, parts(), [recipe('mamul', undefined, ['sag', 'sol']), partRecipes[0]], granuller);
  expect(missing.kg.get('siyah')).toBeCloseTo(2367, 6);
  expect(missing.nedenler).toEqual(['Sol: Üretim reçetesinde aktif granül sarfı yok']);
  expect(emirGranulKg(order, [], [recipe('mamul', ['cuval', 1])], granuller).nedenler).toEqual(['Granülün kg karşılığı eksik']);
});
