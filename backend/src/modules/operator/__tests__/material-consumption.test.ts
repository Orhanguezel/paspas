import { describe, expect, it } from 'bun:test';

import { drizzle } from 'drizzle-orm/mysql-proxy';

import { consumePressedPartGranule, pressedPartGranules, pressedPartId, type PartOrder, type RecipeWithGranule } from '../material-consumption';

const recipe = (id: string, urunId: string, miktar?: number, over: Partial<RecipeWithGranule> = {}): RecipeWithGranule => ({
  id, urunId, aktif: true, hedefMiktar: 1,
  granuller: miktar === undefined ? [] : [{ urunId: 'granul', miktar, stokTakipAktif: 1 }], ...over,
});
const inline: PartOrder = { urunId: 'mamul', mamulUrunId: 'mamul', receteId: 'r-mamul', stokHedefUrunId: null };
const parcaEmri: PartOrder = { urunId: 'sol', mamulUrunId: 'mamul', receteId: null, stokHedefUrunId: null };

describe('basılan parça', () => {
  it('operasyonun bağlı olduğu parçadır', () => {
    const ops = [{ id: '1', montaj: 0, uretilenUrunId: 'sag' }, { id: '2', montaj: 1, uretilenUrunId: 'sol' }];
    expect(pressedPartId(inline, ops, '1')).toBe('sag');
    expect(pressedPartId(inline, ops, '2')).toBe('sol');
    expect(pressedPartId(inline, [ops[0], { id: '3', montaj: 1, uretilenUrunId: null }], '3')).toBeNull();
  });
  it('ayrı parça emrinde emrin ürünüdür ve çok operasyonda bir kez sayılır', () => {
    const op = { id: '1', montaj: 0, uretilenUrunId: null };
    expect(pressedPartId(parcaEmri, [op], '1')).toBe('sol');
    expect(pressedPartId(parcaEmri, [], null)).toBe('sol');
    expect(pressedPartId(parcaEmri, [op, { ...op, id: '2', montaj: 1 }], '1')).toBeNull();
    expect(pressedPartId(parcaEmri, [op, { ...op, id: '2', montaj: 1 }], '2')).toBe('sol');
  });
  it('mamul emrinde parça bağı yoksa tahmin edilmez', () => {
    expect(pressedPartId(inline, [{ id: '1', montaj: 1, uretilenUrunId: null }], '1')).toBeNull();
  });
});

describe('basılan parçanın granülü', () => {
  it('mamul reçetesinde granül yoksa parça reçetesinden düşer', () => {
    const recipes = [recipe('r-mamul', 'mamul'), recipe('r-sag', 'sag', 4.85, { hedefMiktar: 2 })];
    expect(pressedPartGranules(inline, 'sag', recipes)).toEqual([{ urunId: 'granul', perUnit: 2.425, stokTakipAktif: 1 }]);
  });
  it('emrin ya da mamulün reçetesinde granül yazılıysa ikinci kez düşmez', () => {
    const recipes = [recipe('r-mamul', 'mamul', 5), recipe('r-sol', 'sol', 2.425)];
    expect(pressedPartGranules(inline, 'sol', recipes)).toEqual([]);
    expect(pressedPartGranules(parcaEmri, 'sol', recipes)).toEqual([]);
  });
  it('ayrı parça emrinde mamul reçetesinde granül yoksa parçadan düşer', () => {
    expect(pressedPartGranules(parcaEmri, 'sol', [recipe('r-mamul', 'mamul'), recipe('r-sol', 'sol', 2.65)]))
      .toMatchObject([{ perUnit: 2.65 }]);
  });
  it('montaj yapılmayan doğrudan stok emrinde mamul reçetesi tüketilmez, parça sayılır', () => {
    expect(pressedPartGranules({ ...parcaEmri, stokHedefUrunId: 'mamul' }, 'sol',
      [recipe('r-mamul', 'mamul', 5), recipe('r-sol', 'sol', 2)])).toMatchObject([{ perUnit: 2 }]);
  });
  it('parça reçetesi yoksa, pasifse ya da birden fazlaysa tahmin yapmaz', () => {
    expect(pressedPartGranules(inline, 'sag', [])).toEqual([]);
    expect(pressedPartGranules(inline, 'sag', [recipe('a', 'sag', 2, { aktif: false })])).toEqual([]);
    expect(pressedPartGranules(inline, 'sag', [recipe('a', 'sag', 2), recipe('b', 'sag', 3)])).toEqual([]);
  });
});

describe('stok kaydı', () => {
  async function run(netMiktar: number, consumedNet: string) {
    const reads: unknown[][][] = [
      [['mamul', 'mamul', 'r-mamul', null]],
      [['op', 0, 'sag']],
      [['r-mamul', 'mamul', 1, '1.0000', null, '1.0000', null], ['r-sag', 'sag', 1, '1.0000', 'granul', '2.5000', 1]],
      [[consumedNet]],
    ];
    const writes: unknown[][] = [];
    const conn = drizzle(async (query, params) => {
      if (/^select/i.test(query)) return { rows: reads.shift() ?? [] };
      writes.push(params);
      return { rows: [{ affectedRows: 1 }] };
    });
    await consumePressedPartGranule(conn as unknown as Parameters<typeof consumePressedPartGranule>[0],
      { uretimEmriId: 'emir', emirOperasyonId: 'op', netMiktar, operatorUserId: null });
    return writes.map((params) => params.filter((value) => ['cikis', 'giris'].includes(String(value)) || /^-?\d+\.\d{4}$/.test(String(value))));
  }
  it('üretimi stoktan ve hareketten birlikte düşer', async () => {
    expect(await run(10, '0')).toEqual([['25.0000'], ['cikis', '25.0000']]);
  });
  it('azaltmada geri verir ama emirde düşülenden fazlasını vermez', async () => {
    expect(await run(-4, '25.0000')).toEqual([['-10.0000'], ['giris', '10.0000']]);
    expect(await run(-20, '25.0000')).toEqual([['-25.0000'], ['giris', '25.0000']]);
    expect(await run(-4, '0')).toEqual([]);
  });
});
