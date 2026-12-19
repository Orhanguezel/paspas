import { randomBytes, randomUUID } from 'node:crypto';
import { expect, it } from 'bun:test';
import { inArray, sql } from 'drizzle-orm';
import Fastify from 'fastify';
import { db } from '@/db/client';
import { urunler } from '@/modules/urunler/schema';
import fastifyJwt from '@fastify/jwt';
import { registerUretimEmirleri } from '../router';
import { uretimEmirleri } from '../schema';

const integration = process.env.RUN_DB_INTEGRATION === '1' ? it : it.skip;

integration('3155aca3 / a0665542 | sayfa sınırında alt grup, parti ve sağ/sol tek sayfada kalır', async () => {
  const [check] = await db.execute(sql`SELECT DATABASE() AS dbName`);
  if (!(check as unknown as {dbName:string}[])[0]?.dbName.endsWith('_test')) throw Error('Requires isolated test database');
  const app = Fastify();
  await app.register(fastifyJwt, { secret: randomBytes(32).toString('hex') });
  await app.register(registerUretimEmirleri, { prefix: '/admin' });
  const url = '/admin/uretim-emirleri';
  const authorization = 'Bearer ' + app.jwt.sign({ sub: randomUUID(), role: 'admin' });
  const marker = randomUUID().slice(0, 12);
  const products = Array.from({ length: 5 }, () => randomUUID());
  const ids = Array.from({ length: 31 }, () => randomUUID());
  const [plain, pair, sibling, right, left] = products;
  const list = (query: string) => app.inject({
    method: 'GET', headers: { authorization }, url: url + '?sort=emir_no&order=asc&limit=25&q=' + marker + '&' + query,
  });
  const page = async (index: number, extra = '') => {
    const response = await list('groupPage=' + index + extra);
    expect(response.statusCode).toBe(200);
    return response.json<{items: {id:string; partiNo:string; mamulAltGrup:string | null; planlananMiktar:number}[];
      total:number; pageCount:number; offset:number; page:number}>();
  };
  try {
    expect((await app.inject({ method:'GET', url: url + '?groupPage=0' })).statusCode).toBe(401);
    const denied = 'Bearer ' + app.jwt.sign({ sub: randomUUID() });
    expect((await app.inject({ method:'GET', url: url + '?groupPage=0', headers: { authorization: denied } })).statusCode).toBe(403);
    await db.insert(urunler).values(products.map((id, i) => ({
      id, kod: id.slice(0, 20), ad: 'Deneme ' + i,
      alt_grup: i === 1 ? 'Düz' : i === 2 ? ' DÜZ ' : null,
      kategori: i > 2 ? 'operasyonel_ym' : 'urun',
    })));
    await db.insert(uretimEmirleri).values(ids.map((id, index) => {
      const side = index === 24 ? 'sag' as const : index === 26 ? 'sol' as const : null;
      const product = side ? pair : index === 28 ? sibling : plain;
      return {
        id, emir_no: marker + '-' + String(index).padStart(2, '0'),
        parti_no: side ? marker : index === 28 ? marker + '-B' : null,
        taraf: side, urun_id: side === 'sag' ? right : side === 'sol' ? left : product,
        mamul_urun_id: product, planlanan_miktar: '20', durum: index === 30 ? 'iptal' : 'planlandi',
      };
    }));
    const legacy = await list('offset=25');
    expect(legacy.headers['x-total-count']).toBe('30');
    expect(legacy.json<{id:string}[]>().map(row => row.id)).toEqual(ids.slice(25, 30));
    const first = await page(0);
    const second = await page(1);
    expect(first).toMatchObject({total:30, page:0, pageCount:2, offset:0});
    expect(second).toMatchObject({total:30, page:1, pageCount:2, offset:24});
    expect(first.items.map(item => item.id)).toEqual(ids.slice(0, 24));
    expect(second.items.filter(item => item.mamulAltGrup).map(item => item.id)).toEqual([ids[24], ids[26], ids[28]]);
    expect(second.items.filter(item => item.partiNo === marker).map(item => item.planlananMiktar)).toEqual([20, 20]);
    expect([...first.items, ...second.items].map(item => item.id).sort()).toEqual(ids.slice(0, 30).sort());
    expect((await page(999)).items).toEqual(second.items);
    expect(await page(0, '&durum=iptal')).toMatchObject({ total:1, pageCount:1, items:[{id:ids[30]}] });
    expect((await list('groupPage=-1')).statusCode).toBe(400);
  } finally {
    await db.delete(uretimEmirleri).where(inArray(uretimEmirleri.id, ids));
    await db.delete(urunler).where(inArray(urunler.id, products));
    await app.close();
  }
});
