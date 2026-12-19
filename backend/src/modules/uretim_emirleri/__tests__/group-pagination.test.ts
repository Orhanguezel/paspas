import { expect, it } from 'bun:test';
import { productionPage } from '../group-pagination';
import { listQuerySchema } from '../validation';

const row = (id: string, label: string | null, partiNo: string | null = null) =>
  ({ id, label, partiNo, mamulUrunId: 'P' });

it('3155aca3 | tek alt grup sayfa boyutunu geçse de ayrılmaz, eksiksiz ve tekil kalır', () => {
  const rows = [row('a',' DÜZ '), row('b','Kare'), row('c','Du\u0308z'), row('d','düz')];
  expect(productionPage(rows, 2, 0)).toEqual({ids:['a','c','d'], offset:0, total:4, page:0, pageCount:2});
  expect(productionPage(rows, 2, 1)).toEqual({ids:['b'], offset:3, total:4, page:1, pageCount:2});
});

it('a0665542 | başlık yoksa yalnız parti ve mamulü aynı emirler bir arada kalır', () => {
  const rows = [row('a',null), row('r',null,'1'), row('b',''), row('l',' ','1'), {...row('q',null,'1'),mamulUrunId:'Q'}];
  expect(productionPage(rows, 2, 0).ids).toEqual(['a']);
  expect(productionPage(rows, 2, 1).ids).toEqual(['r','l']);
  expect(productionPage(rows, 2, 2).ids).toEqual(['b','q']);
  expect(productionPage([], 25, 4)).toEqual({ids:[],offset:0,total:0,page:0,pageCount:1});
  expect(listQuerySchema.parse({groupPage:'0'}).groupPage).toBe(0);
  expect(listQuerySchema.parse({offset:25}).groupPage).toBeUndefined();
});
