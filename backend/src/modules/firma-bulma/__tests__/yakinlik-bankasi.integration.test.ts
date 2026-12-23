import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { randomUUID } from 'node:crypto';
import jwt from '@fastify/jwt';
import Fastify from 'fastify';
import type { RowDataPacket } from 'mysql2';
import { env } from '@/core/env';
import { pool } from '@/db/client';
import { registerYakinlikBankasi } from '../yakinlik-bankasi.routes';
import { addEvidence, kanitEkleSchema } from '../yakinlik-bankasi';

const suite = process.env.RUN_DB_INTEGRATION === '1' ? describe : describe.skip;

suite('Yakınlık bankası uçları', () => {
  const app = Fastify();
  const actorId = randomUUID();
  const marker = `Kurgusal ${randomUUID().slice(0, 8)}`;
  const family = `${marker} aile`;
  const base = '/firma-bulma/yakinlik-bankasi';
  const call = async (method: 'GET' | 'POST' | 'PATCH', url: string, payload?: object, role: 'admin' | 'operator' | null = 'admin') => {
    const response = await app.inject({ method, url: base + url, payload,
      headers: role ? { authorization: `Bearer ${app.jwt.sign({ sub: actorId, role })}` } : {} });
    return { status: response.statusCode, body: response.json() };
  };

  beforeAll(async () => {
    await app.register(jwt, { secret: env.JWT_SECRET });
    await registerYakinlikBankasi(app);
    await app.ready();
  });
  afterAll(async () => {
    await pool.execute('DELETE FROM arastirma_firma_kanitlari WHERE firma_adi LIKE ?', [`${marker}%`]);
    await pool.execute('DELETE FROM arastirma_yakinlik_iliskileri WHERE komsu_aile=?', [family]);
    await app.close();
  });

  it('öneriyi insan onayından sonra kullanır, pasife alınca geri çeker', async () => {
    const relation = { urunGrubu: 'Promats', komsuAile: family, yakinlik: 'guclu', gerekce: 'Aynı satış kanalı hipotezi' };
    expect((await call('GET', '', undefined, null)).status).toBe(401);
    expect((await call('POST', '/iliskiler', relation, 'operator')).status).toBe(403);
    expect((await call('POST', '/iliskiler', { ...relation, urunGrubu: 'Olmayan Grup' })).status).toBe(400);
    const created = await call('POST', '/iliskiler', relation);
    expect(created).toMatchObject({ status: 201, body: { durum: 'oneri' } });
    expect((await call('POST', '/iliskiler', relation)).status).toBe(409);

    const proof = { firmaAdi: `${marker} Dağıtım`, ulke: 'Almanya', aileTuru: 'komsu', aileAdi: family, kanitTuru: 'satis', rol: 'distributor',
      kaynakUrl: 'https://example.invalid/katalog', kanitMetni: 'Katalog satırı', incelemeTarihi: '2026-12-20' };
    expect((await call('POST', '/kanitlar', { ...proof, aileAdi: `${marker} bilinmeyen` })).status).toBe(400);
    const proposed = await addEvidence(kanitEkleSchema.parse(proof), 'oneri', actorId);
    expect(proposed.yeni).toBe(true);
    expect(await addEvidence(kanitEkleSchema.parse(proof), 'oneri', actorId)).toEqual({ id: proposed.id, yeni: false });

    const report = async () => (await call('GET', '/firmalar?urunGrubu=Promats')).body.items.find((item: { firmaAdi: string }) => item.firmaAdi === proof.firmaAdi);
    const coverage = async () => (await call('GET', '')).body.iliskiler.find((item: { id: string }) => item.id === created.body.id).kapsam;
    expect(await report()).toMatchObject({ sinif: 'arastirilmali', gerekce: 'Onay bekleyen kanıt var.' });
    expect((await coverage()).komsuFirma).toBe(0);

    expect((await call('PATCH', `/kanitlar/${proposed.id}/karar`, { durum: 'onayli' })).status).toBe(200);
    expect((await report()).sinif).toBe('arastirilmali');
    expect((await call('PATCH', `/iliskiler/${created.body.id}/karar`, { durum: 'onayli' })).body).toMatchObject({ durum: 'onayli' });
    expect(await report()).toMatchObject({ sinif: 'guclu_komsu', etiket: 'capraz_satis_firsati', hedefUrun: 'dogrulanmadi' });
    expect((await coverage()).komsuFirma).toBe(1);
    expect((await call('GET', '/firmalar?urunGrubu=Promats&uygunluk=dogrudan')).body.items.some((item: { firmaAdi: string }) => item.firmaAdi === proof.firmaAdi)).toBe(false);

    const [[row]] = await pool.execute<RowDataPacket[]>('SELECT karar_veren FROM arastirma_yakinlik_iliskileri WHERE id=?', [created.body.id]);
    expect(row.karar_veren).toBe(actorId);
    const edited = await call('PATCH', `/iliskiler/${created.body.id}`, { yakinlik: 'orta', gerekce: 'Gerekçe yeniden yazıldı' });
    expect(edited.body).toMatchObject({ durum: 'oneri', yakinlik: 'orta' });
    expect((await call('PATCH', `/iliskiler/${created.body.id}/karar`, { durum: 'pasif' })).body).toMatchObject({ durum: 'pasif' });
    expect(await report()).toBeUndefined();
    expect((await call('PATCH', `/iliskiler/${randomUUID()}/karar`, { durum: 'onayli' })).status).toBe(404);
  });
});
