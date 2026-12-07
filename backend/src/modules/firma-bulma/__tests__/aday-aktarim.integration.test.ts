import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { randomBytes, randomUUID } from 'node:crypto';
import jwt from '@fastify/jwt';
import Fastify from 'fastify';
import type { RowDataPacket } from 'mysql2';
import { env } from '@/core/env';
import { pool } from '@/db/client';
import { registerFirmaBulma } from '../routes';

const isolated = env.NODE_ENV === 'test' && process.env.RUN_DB_INTEGRATION === '1' &&
  env.DB.host === '127.0.0.1' && env.DB.port > 3308 && env.DB.name === 'paspas_d694888e_test' &&
  process.env.CUSTOMS_DB_HOST === '127.0.0.1' && Number(process.env.CUSTOMS_DB_PORT) === env.DB.port &&
  process.env.CUSTOMS_DB_NAME === 'paspas_d694888e_customs_test';
const suite = isolated ? describe : describe.skip;

suite('Gümrükten CRM aktarımı', () => {
  const existingName = 'Kurgusal Mevcut Firma Ltd';
  const newName = 'Kurgusal Yeni Firma Ltd';
  const concurrentName = 'Kurgusal Eşzamanlı Firma Ltd';
  const failedName = 'Kurgusal Geri Alma Firması';
  const selectedName = 'Kurgusal Seçili Firma';
  const eliminatedName = 'Kurgusal Elenen Firma';
  const deniedName = 'Kurgusal Yetki Firması';
  const selectedId = randomUUID();
  const eliminatedId = randomUUID();
  const actorId = randomUUID();
  const existingCustomerId = randomUUID();
  const app = Fastify();
  let address: string;

  async function candidates(name: string) {
    const [rows] = await pool.execute<(RowDataPacket & { id: string; crm_musteri_id: string | null; durum: string })[]>(
      'SELECT id,crm_musteri_id,durum FROM firma_bulma_adaylari WHERE firma_adi=?', [name]);
    return rows;
  }

  async function customers(name: string) {
    const [rows] = await pool.execute<(RowDataPacket & { id: string })[]>('SELECT id FROM musteriler WHERE ad=?', [name]);
    return rows.map(({ id }) => id);
  }

  function authorization(role: 'admin' | 'operator' | null) {
    return role ? { authorization: `Bearer ${app.jwt.sign({ sub: actorId, role })}` } : {};
  }

  async function post(path: string, role: 'admin' | 'operator' | null, payload?: object) {
    const response = await fetch(new URL(path, address), {
      method: 'POST',
      headers: { ...authorization(role), ...(payload ? { 'content-type': 'application/json' } : {}) },
      body: payload ? JSON.stringify(payload) : undefined,
    });
    const data = await response.json();
    return { statusCode: response.status, json: () => data };
  }

  async function transfer(buyerName: string, country = 'POLAND', role: 'admin' | 'operator' | null = 'admin') {
    return post('/api/admin/firma-bulma/adaylar', role, { buyerName, country, hsCode: '870899', role: 'alici' });
  }

  async function transferSelected(id: string) {
    return post(`/api/admin/firma-bulma/potansiyeller/${id}/crm`, 'admin');
  }

  beforeAll(async () => {
    await app.register(jwt, { secret: randomBytes(32).toString('hex') });
    await app.register(registerFirmaBulma, { prefix: '/api/admin' });
    address = await app.listen({ host: '127.0.0.1', port: 0 });
    await pool.execute('INSERT INTO musteriler (id,kod,ad) VALUES (?,?,?)', [existingCustomerId, 'FIXTURE-D694888E', existingName]);
    await pool.execute(`INSERT INTO firma_bulma_adaylari
      (id,kimlik_anahtari,firma_adi,durum,hs_kodlari_json,uygunluk_nedenleri_json,kaynak_json)
      VALUES (?,?,?,'nitelikli',JSON_ARRAY(),JSON_ARRAY(),JSON_ARRAY()),
             (?,?,?,'elenmis',JSON_ARRAY(),JSON_ARRAY(),JSON_ARRAY())`,
      [selectedId, selectedId, selectedName, eliminatedId, eliminatedId, eliminatedName]);
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  test('aynı unvan 409 döner ve gümrükten aday satırı bırakmaz', async () => {
    expect(await candidates(existingName)).toHaveLength(0);
    const conflict = await transfer(existingName);
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().error.message).toMatch(/Aynı ünvanlı CRM kaydı/);
    expect(await customers(existingName)).toEqual([existingCustomerId]);
    const [existing] = await pool.execute<RowDataPacket[]>('SELECT kod,musteri_durumu FROM musteriler WHERE id=?', [existingCustomerId]);
    expect(existing).toEqual([{ kod: 'FIXTURE-D694888E', musteri_durumu: 'aktif' }]);
    expect((await candidates(existingName)).map(({ durum }) => durum)).toEqual([]);
  });

  test('başarılı aktarım tekrarlandığında aynı adaya ve CRM kaydına döner', async () => {
    const first = await transfer(newName);
    const second = await transfer(newName);
    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    const customerId = first.json().musteriId;
    expect(first.json().zatenVardi).toBe(false);
    expect(second.json()).toEqual({ ok: true, musteriId: customerId, zatenVardi: true });
    expect(await customers(newName)).toEqual([customerId]);
    const rows = await candidates(newName);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ durum: 'crm_aktarildi', crm_musteri_id: customerId });
    const [audit] = await pool.execute<RowDataPacket[]>(
      'SELECT resource_id FROM admin_audit_logs WHERE actor_user_id=? AND action=? AND resource_id=?',
      [actorId, 'CRM_RESEARCH_CANDIDATE_TRANSFERRED', rows[0].id]);
    expect(audit).toHaveLength(1);
  });

  test('aynı gümrük adayında çift tıklama aynı CRM kartına döner', async () => {
    const name = 'Kurgusal Çift Tıklama Firması';
    const [first, second] = await Promise.all([transfer(name), transfer(name)]);
    expect([first.statusCode, second.statusCode]).toEqual([200, 200]);
    expect([first.json().zatenVardi, second.json().zatenVardi].sort()).toEqual([false, true]);
    const customerId = first.json().musteriId;
    expect(second.json().musteriId).toBe(customerId);
    expect(await customers(name)).toEqual([customerId]);
    expect(await candidates(name)).toEqual([
      expect.objectContaining({ crm_musteri_id: customerId, durum: 'crm_aktarildi' }),
    ]);
  });

  test('ERP bağlantı güncellemesi başarısız olursa iki kaydı da geri alır', async () => {
    expect((await transfer(failedName)).statusCode).toBe(500);
    expect(await candidates(failedName)).toEqual([]);
    expect(await customers(failedName)).toEqual([]);
  });

  test('mevcut seçili aktarım, eşleşmeyen kaynak ve izin kapıları korunur', async () => {
    expect((await transfer(deniedName, 'POLAND', null)).statusCode).toBe(401);
    expect((await transfer(deniedName, 'POLAND', 'operator')).statusCode).toBe(403);
    expect((await transfer(deniedName, 'FRANCE')).statusCode).toBe(404);
    expect(await candidates(deniedName)).toEqual([]);
    expect(await customers(deniedName)).toEqual([]);
    expect((await transferSelected(eliminatedId)).statusCode).toBe(409);
    expect(await candidates(eliminatedName)).toEqual([
      expect.objectContaining({ id: eliminatedId, durum: 'elenmis', crm_musteri_id: null }),
    ]);
    const result = await transferSelected(selectedId);
    expect(result.statusCode).toBe(200);
    const customerId = result.json().musteriId;
    expect((await transferSelected(selectedId)).json()).toEqual({ ok: true, musteriId: customerId, zatenVardi: true });
    expect(await customers(selectedName)).toEqual([customerId]);
    expect(await candidates(selectedName)).toEqual([
      expect.objectContaining({ id: selectedId, durum: 'crm_aktarildi', crm_musteri_id: customerId }),
    ]);
  });

  test('eşzamanlı farklı ülke istekleri yalnız bir aday ve CRM kaydı bırakır', async () => {
    const responses = await Promise.all([transfer(concurrentName), transfer(concurrentName, 'GERMANY')]);
    expect(responses.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
    const customerId = responses.find(({ statusCode }) => statusCode === 200)!.json().musteriId;
    expect(await customers(concurrentName)).toEqual([customerId]);
    expect((await candidates(concurrentName)).map(({ crm_musteri_id }) => crm_musteri_id)).toEqual([customerId]);
  });
});
