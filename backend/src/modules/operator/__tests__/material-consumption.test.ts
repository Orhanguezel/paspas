import { describe, expect, it } from 'bun:test';

import { drizzle } from 'drizzle-orm/mysql-proxy';

import { consumePressedPartGranule } from '../material-consumption';
import {
  granuleDropsAtPress, granulePerPart, partsPerSet, pressedPart, type GranuleRecipe, type PressOrder,
} from '../press-granule';

const recipe = (urunId: string, kg?: number, parcalar: [string, number][] = [], over: Partial<GranuleRecipe> = {}): GranuleRecipe => ({
  id: `r-${urunId}`, urunId, aktif: true, hedefMiktar: 1,
  granuller: kg === undefined ? [] : [{ urunId: 'granul', miktar: kg }],
  parcalar: parcalar.map(([id, miktar]) => ({ urunId: id, miktar })), ...over,
});
const pair: [string, number][] = [['sag', 1], ['sol', 1]];
const inline: PressOrder = { urunId: 'mamul', mamulUrunId: 'mamul', receteId: 'r-mamul', stokHedefUrunId: null };
const partOrder: PressOrder = { urunId: 'sol', mamulUrunId: 'mamul', receteId: null, stokHedefUrunId: null };
const op = { id: '1', montaj: 0, uretilenUrunId: null };

describe('basılan parça', () => {
  it('operasyonun bağlı olduğu parçadır', () => {
    const ops = [{ id: '1', montaj: 0, uretilenUrunId: 'sag' }, { id: '2', montaj: 1, uretilenUrunId: 'sol' }];
    expect(pressedPart(inline, ops, '1')).toEqual({ partId: 'sag', countsSets: false });
    expect(pressedPart(inline, ops, '2')).toEqual({ partId: 'sol', countsSets: false });
    expect(pressedPart(inline, [ops[0], { ...op, id: '3', montaj: 1 }], '3')).toBeNull();
    expect(granuleDropsAtPress(inline, ops)).toBe(true);
  });
  it('ayrı parça emrinde emrin ürünüdür ve çok operasyonda bir kez sayılır', () => {
    expect(pressedPart(partOrder, [op], '1')).toEqual({ partId: 'sol', countsSets: false });
    expect(pressedPart(partOrder, [], null)).toEqual({ partId: 'sol', countsSets: false });
    expect(pressedPart(partOrder, [op, { ...op, id: '2', montaj: 1 }], '1')).toBeNull();
    expect(pressedPart(partOrder, [op, { ...op, id: '2', montaj: 1 }], '2')).toEqual({ partId: 'sol', countsSets: false });
    expect(granuleDropsAtPress(partOrder, [op])).toBe(true);
  });
  it('doğrudan mamul stoğuna yazılan montajlı emirde giriş takım sayısıdır', () => {
    const direct = { ...partOrder, stokHedefUrunId: 'mamul' };
    expect(pressedPart(direct, [{ ...op, montaj: 1 }], '1')?.countsSets).toBe(true);
    expect(pressedPart(direct, [op], '1')?.countsSets).toBe(false);
    expect(partsPerSet(direct, 'sol', [recipe('mamul', undefined, [['sol', 2]])])).toBe(2);
    expect(partsPerSet(direct, 'sol', [])).toBe(1);
  });
  it('mamul emrinde parça bağı yoksa tahmin edilmez, granül mamul reçetesinde kalır', () => {
    expect(pressedPart(inline, [{ ...op, montaj: 1 }], '1')).toBeNull();
    expect(granuleDropsAtPress(inline, [op, { ...op, id: '2' }])).toBe(false);
  });
});

describe('parça başına granül', () => {
  const kg = (order: PressOrder, part: string, recipes: GranuleRecipe[]) => granulePerPart(order, part, recipes)[0]?.perPart;
  it('mamul reçetesinde yoksa parça reçetesinden gelir', () => {
    expect(kg(inline, 'sag', [recipe('mamul', undefined, pair), recipe('sag', 4.85, [], { hedefMiktar: 2 })])).toBe(2.425);
    expect(kg(partOrder, 'sol', [recipe('mamul', undefined, pair), recipe('sol', 2.65)])).toBe(2.65);
  });
  it('mamul reçetesinde varsa o miktar parçalara paylaşılır ve takım toplamı değişmez', () => {
    const recipes = [recipe('mamul', 5, pair), recipe('sag', 2.425), recipe('sol', 2.425)];
    for (const order of [inline, partOrder]) expect(kg(order, 'sag', recipes)! + kg(order, 'sol', recipes)!).toBeCloseTo(5, 9);
    expect(kg(partOrder, 'sol', recipes)).toBeCloseTo(2.5, 9);
    expect(kg(partOrder, 'sol', [recipe('mamul', 5, pair)])).toBe(2.5);
    expect(kg(partOrder, 'sol', [recipe('mamul', 6, [['sol', 2]], { hedefMiktar: 1 })])).toBe(3);
  });
  it('parça ağırlıkları farklıysa oran parça reçetelerinden gelir', () => {
    const recipes = [recipe('mamul', 5, pair), recipe('sag', 2), recipe('sol', 3)];
    expect(kg(partOrder, 'sol', recipes)).toBeCloseTo(3, 9);
    expect(kg(partOrder, 'sag', recipes)).toBeCloseTo(2, 9);
    // Bir parçanın ağırlığı bilinmiyorsa eşit paylaşılır.
    expect(kg(partOrder, 'sol', recipes.slice(0, 2))).toBe(2.5);
  });
  it('reçete yoksa, pasifse ya da birden fazlaysa tahmin yapmaz', () => {
    expect(granulePerPart(inline, 'sag', [])).toEqual([]);
    expect(granulePerPart(inline, 'sag', [recipe('sag', 2, [], { aktif: false })])).toEqual([]);
    expect(granulePerPart(inline, 'sag', [recipe('sag', 2), recipe('sag', 3, [], { id: 'b' })])).toEqual([]);
  });
});

describe('stok kaydı', () => {
  async function run(netMiktar: number, consumedNet = '0') {
    const reads: unknown[][][] = [
      [['sol', 'mamul', null, null]],
      [['op', 1, null]],
      [
        ['r-mamul', 'mamul', 1, '1.0000', 'granul', 'Granül', '5.0000'], ['r-mamul', 'mamul', 1, '1.0000', 'sag', 'YM', '1.0000'],
        ['r-mamul', 'mamul', 1, '1.0000', 'sol', 'YM', '1.0000'], ['r-sol', 'sol', 1, '1.0000', 'granul', 'Granül', '2.4250'],
      ],
      [['r-sag', 'sag', 1, '1.0000', 'granul', 'Granül', '2.4250']],
      [['granul', 1]],
      [[consumedNet]],
    ];
    const writes: string[][] = [];
    const conn = drizzle(async (query, params) => {
      if (/^select/i.test(query)) return { rows: reads.shift() ?? [] };
      writes.push(params.map(String).filter((value) => ['cikis', 'giris'].includes(value) || /^-?\d+\.\d{4}$/.test(value)));
      return { rows: [{ affectedRows: 1 }] };
    });
    await consumePressedPartGranule(conn as unknown as Parameters<typeof consumePressedPartGranule>[0],
      { uretimEmriId: 'emir', emirOperasyonId: 'op', netMiktar, operatorUserId: null });
    return writes;
  }
  it('üretimi stoktan ve hareketten birlikte düşer', async () => {
    expect(await run(10)).toEqual([['25.0000'], ['cikis', '25.0000']]);
  });
  it('azaltmada geri verir ama emirde düşülenden fazlasını vermez', async () => {
    expect(await run(-4, '25.0000')).toEqual([['-10.0000'], ['giris', '10.0000']]);
    expect(await run(-20, '25.0000')).toEqual([['-25.0000'], ['giris', '25.0000']]);
    expect(await run(-4)).toEqual([]);
  });
});
