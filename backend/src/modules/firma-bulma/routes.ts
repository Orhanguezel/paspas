import { createHash, randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { RowDataPacket } from 'mysql2';
import type { PoolConnection } from 'mysql2/promise';
import { z } from 'zod';
import { companyCronStatus, setCompanyCronPaused, startCompanyCron } from '@/modules/crm-enrichment/company-cron';
import { pool } from '@/db/client';
import { canAccessAdminPermission, makeAdminPermissionGuard } from '@/common/middleware/permissions';
import { getErpCompanyProfile } from '@/modules/siteSettings/service';
import * as motor from './ihracat-motoru';
import { uygunlukHesapla } from './uygunluk';
import { countryCode } from '@/modules/crm-enrichment/identity';
import { marketCountries } from './hedef-ulkeler';
import { writeCrmAudit } from '@/modules/crm/audit';
import { getSerperStatus, saveSerperKey, SerperError, serperNotice, testSerperKey } from '@/modules/crm-enrichment/serper';
import { apifyNotice, ApifyError, getApifyStatus, saveApifyToken, testApifyToken } from '@/modules/crm-enrichment/apify';
import { firmaWebSchema, searchCompanyWeb } from './internet';
import { OrtakIletisimHatasi, ortakIletisimKaydet, ortakIletisimSchema } from './ortak-iletisim';
import * as kelimeBankasi from './kelime-bankasi';
import { attachFits, firmaUygunlukSorguSchema, loadAffinityData } from './yakinlik-bankasi';
import { registerYakinlikBankasi } from './yakinlik-bankasi.routes';

type Row = RowDataPacket & Record<string, unknown>;
const hs = z.string().trim().regex(/^\d{6,12}$/);
const profileSchema = z.object({ sektor: z.string().trim().max(255).nullable().default(null), hsKodlari: z.array(hs).max(20), hedefUlkeler: z.array(z.string().trim().min(2).max(100)).max(40), aynaAdlari: z.array(z.string().trim().min(2).max(200)).max(10) });
const mirrorScanSchema = z.object({ names: z.array(z.string().trim().min(2).max(200)).min(1).max(10) });
const unsignedDecimal = z.string().regex(/^\d+(?:\.\d+)?$/).max(24).optional();
const scanSchema = z.object({ limit: z.coerce.number().int().min(1).max(200).default(5) });
const json = <T>(value: unknown, fallback: T): T => { try { return typeof value === 'string' ? JSON.parse(value) as T : value as T ?? fallback; } catch { return fallback; } };
const actor = (req: FastifyRequest) => String((req as FastifyRequest & { user?: { sub?: string } }).user?.sub ?? '') || null;
const identity = (name: string, country: string | null) => createHash('sha256').update(`${name.trim().toLocaleLowerCase('tr')}|${(country ?? '').trim().toLocaleLowerCase('tr')}`).digest('hex');
const asDate = (value: unknown) => { const parsed = new Date(String(value ?? '')); return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10); };

async function profile() {
  const [rows] = await pool.execute<Row[]>('SELECT * FROM firma_bulma_profili WHERE id=1');
  const row = rows[0];
  const [mapped] = await pool.execute<Row[]>(`SELECT DISTINCT LEFT(g.gtip_kodu,6) AS code FROM promats_urun_gtip g JOIN urunler u ON u.id=g.urun_id WHERE u.kategori='urun' AND u.is_active=1`);
  const allowed = new Set(mapped.map((item) => String(item.code)));
  const company = await getErpCompanyProfile();
  const namesConfig = json<string[] | { profile: string[]; mirror?: string[] }>(row?.ayna_adlari_json, []);
  const savedNames = Array.isArray(namesConfig) ? namesConfig : namesConfig.profile ?? [];
  const mirrorNames = Array.isArray(namesConfig) ? undefined : namesConfig.mirror;
  const aynaSorguAdlari = [...new Set([company.legalName, company.companyName, ...savedNames]
    .filter((name): name is string => Boolean(name?.trim())).map((name) => name.trim()))];
  return { sektor: row?.sektor ? String(row.sektor) : 'Otomotiv paspas üretimi', hsKodlari: json<string[]>(row?.hs_kodlari_json, []).filter((code) => allowed.has(code.slice(0,6))), hedefUlkeler: json<string[]>(row?.hedef_ulkeler_json, []), aynaAdlari: savedNames, aynaSorguAdlari, mirrorNames };
}

function candidate(row: Row) {
  return { id: String(row.id), firmaAdi: String(row.firma_adi), ulke: row.ulke ? String(row.ulke) : null, hsKodlari: json<string[]>(row.hs_kodlari_json, []), sevkiyatSayisi: Number(row.sevkiyat_sayisi), tedarikciSayisi: Number(row.tedarikci_sayisi), sonSevkiyat: asDate(row.son_sevkiyat), uygunlukPuani: Number(row.uygunluk_puani), uygunlukNedenleri: json<string[]>(row.uygunluk_nedenleri_json, []), kaynak: json<string[]>(row.kaynak_json, []), durum: String(row.durum), crmMusteriId: row.crm_musteri_id ? String(row.crm_musteri_id) : null, createdAt: row.created_at, updatedAt: row.updated_at, crmEslesmeAdedi: Number(row.crm_eslesme_adedi ?? 0) };
}

async function candidatesWithContacts(rows: Row[]) {
  const candidates = rows.map(candidate);
  const items = [];
  for (let offset = 0; offset < candidates.length; offset += 200) {
    const batch = candidates.slice(offset, offset + 200);
    const contacts = await motor.firmaBilgileriToplu(batch.map(item => ({ name: item.firmaAdi, country: item.ulke })));
    items.push(...batch.map((item, index) => ({ ...item, iletisim: contacts.get(index) ?? null })));
  }
  return items;
}

type CandidateReference = string | ((connection: PoolConnection) => Promise<string>);

export async function importCandidateToCrm(candidate: CandidateReference, actorId: string | null) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.execute('SELECT id FROM crm_import_lock WHERE id=1 FOR UPDATE');
    const id = typeof candidate === 'string' ? candidate : await candidate(connection);
    const [[row]] = await connection.execute<Row[]>('SELECT * FROM firma_bulma_adaylari WHERE id=? FOR UPDATE', [id]);
    if (!row) return { kind: 'missing' as const };
    if (row.crm_musteri_id) return { kind: 'linked' as const, customerId: String(row.crm_musteri_id) };
    if (row.durum === 'elenmis') return { kind: 'eliminated' as const };
    const [existing] = await connection.execute<Row[]>('SELECT id FROM musteriler WHERE LOWER(TRIM(ad))=LOWER(TRIM(?)) LIMIT 1', [row.firma_adi]);
    if (existing.length) return { kind: 'duplicate' as const };
    const customerId = randomUUID();
    const code = `POT-${customerId.replace(/-/g, '').slice(0, 12).toUpperCase()}`;
    await connection.execute(`INSERT INTO musteriler (id,tur,musteri_durumu,kod,ad,sevkiyat_notu) VALUES (?,'musteri','aday',?,?,?)`,
      [customerId, code, row.firma_adi, `Firma Bulma · HS ${json<string[]>(row.hs_kodlari_json, []).join(', ')} · ${row.sevkiyat_sayisi} gümrük sevkiyatı. Ürün kullanımı doğrulanmadı.`]);
    await connection.execute(`UPDATE firma_bulma_adaylari SET crm_musteri_id=?,durum='crm_aktarildi',updated_by=? WHERE id=?`, [customerId, actorId, id]);
    await connection.commit();
    return { kind: 'created' as const, customerId, candidateId: id };
  } finally {
    try { await connection.rollback(); } finally { connection.release(); }
  }
}

async function transferCandidate(candidate: CandidateReference, req: FastifyRequest, reply: FastifyReply) {
  const result = await importCandidateToCrm(candidate, actor(req));
  if (result.kind === 'missing') return reply.code(404).send({ error: { message: 'aday_bulunamadi' } });
  if (result.kind === 'eliminated') return reply.code(409).send({ error: { message: 'Elenen adayı önce incelemeye geri alın.' } });
  if (result.kind === 'duplicate') return reply.code(409).send({ error: { message: 'Aynı ünvanlı CRM kaydı var; eşleştirmeyi müşteri kartından doğrulayın.' } });
  if (result.kind === 'created') await writeCrmAudit({
    actorUserId: actor(req), action: 'CRM_RESEARCH_CANDIDATE_TRANSFERRED', resource: 'research-candidates',
    resourceId: result.candidateId, after: { customerId: result.customerId, status: 'crm_aktarildi' },
  }).catch(error => req.log.warn({ error }, 'crm_research_audit_failed'));
  return { ok: true, musteriId: result.customerId, zatenVardi: result.kind === 'linked' };
}

export async function registerFirmaBulma(app: FastifyInstance) {
  const read = makeAdminPermissionGuard('admin.firma_bulma');
  const write = makeAdminPermissionGuard('admin.firma_bulma');
  const setup = makeAdminPermissionGuard('admin.app_settings');

  app.get('/firma-bulma/durum', { preHandler: read }, async () => motor.motorDurumu());
  app.get('/firma-bulma/arastirma-cron', { preHandler: read }, async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const [status, canManage] = await Promise.all([companyCronStatus(), canAccessAdminPermission(req, 'admin.app_settings', 'update')]);
    return { ...status, canManage };
  });
  app.post('/firma-bulma/arastirma-cron/calistir', { preHandler: setup }, async (req, reply) => {
    if (!await canAccessAdminPermission(req, 'admin.app_settings', 'update')) return reply.code(403).send();
    const userId = actor(req);
    if (!userId) return reply.code(403).send();
    return startCompanyCron(userId, req.log);
  });
  app.patch('/firma-bulma/arastirma-cron', { preHandler: setup }, async (req, reply) => {
    if (!await canAccessAdminPermission(req, 'admin.app_settings', 'update')) return reply.code(403).send();
    const userId = actor(req);
    const parsed = z.object({ paused: z.boolean() }).strict().safeParse(req.body);
    if (!userId) return reply.code(403).send();
    if (!parsed.success) return reply.code(400).send({ error: { message: 'Geçerli görev durumu gönderin.' } });
    await setCompanyCronPaused(userId, parsed.data.paused);
    return { paused: parsed.data.paused };
  });
  app.get('/firma-bulma/ortak-iletisim/yetki', { preHandler: read }, async (req) => ({
    canSave: await canAccessAdminPermission(req, 'admin.firma_bulma', 'update'),
  }));
  app.put('/firma-bulma/ortak-iletisim', { preHandler: write, config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    const parsed = ortakIletisimSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: { message: parsed.error.issues[0]?.message ?? 'Firma bilgilerini kontrol edin.' } });
    const actorId = actor(req);
    if (!actorId) return reply.code(403).send({ error: { message: 'Aktif kullanıcı doğrulanamadı.' } });
    try {
      return await ortakIletisimKaydet(parsed.data, actorId);
    } catch (error) {
      if (!(error instanceof OrtakIletisimHatasi)) throw error;
      return reply.code(error.statusCode).send({ error: { message: error.message } });
    }
  });
  app.get('/firma-bulma/web/durum', { preHandler: read }, async (req,reply) => {
    reply.header('Cache-Control','private, no-store');
    return { ...(await getSerperStatus()), canManage: await canAccessAdminPermission(req,'admin.app_settings') };
  });
  const providerLimit = { preHandler: setup, config: { rateLimit: { max: 6, timeWindow: '1 minute' } } };
  app.post('/firma-bulma/web/serper/test', providerLimit, async (_req,reply) => {
    reply.header('Cache-Control','private, no-store');
    return testSerperKey();
  });
  app.put('/firma-bulma/web/serper', providerLimit, async (req,reply) => {
    reply.header('Cache-Control','private, no-store');
    const input = z.object({ key: z.string().trim().min(12).max(256).regex(/^[A-Za-z0-9._-]+$/) }).safeParse(req.body);
    if (!input.success) return reply.code(400).send({ error: { message: 'Serper API anahtarının biçimini kontrol edin.' } });
    try {
      return await saveSerperKey(input.data.key);
    } catch (error) {
      if (!(error instanceof SerperError)) throw error;
      return reply.code(error.code === 'invalid' ? 422 : 503).send({ error: serperNotice(error.code) });
    }
  });
  app.get('/firma-bulma/web/apify', { preHandler: read }, async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    return { ...(await getApifyStatus()), canManage: await canAccessAdminPermission(req, 'admin.app_settings') };
  });
  app.post('/firma-bulma/web/apify/test', providerLimit, async (_req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    return testApifyToken();
  });
  app.put('/firma-bulma/web/apify', providerLimit, async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const input = z.object({ key: z.string().trim().min(12).max(256).regex(/^[A-Za-z0-9._-]+$/) }).safeParse(req.body);
    if (!input.success) return reply.code(400).send({ error: { message: 'Apify API anahtarının biçimini kontrol edin.' } });
    try {
      return await saveApifyToken(input.data.key);
    } catch (error) {
      if (!(error instanceof ApifyError)) throw error;
      return reply.code(error.code === 'invalid' ? 422 : 503).send({ error: apifyNotice(error.code) });
    }
  });
  app.post('/firma-bulma/web/ara', { preHandler: write, config: { rateLimit: { max: 8, timeWindow: '1 minute' } } }, async (req,reply) => {
    reply.header('Cache-Control','private, no-store');
    const input = firmaWebSchema.safeParse(req.body);
    if (!input.success) return reply.code(400).send({ error: { message: input.error.issues[0]?.message || 'Firma bilgilerini kontrol edin.' } });
    return searchCompanyWeb(input.data);
  });
  app.get('/firma-bulma/profil', { preHandler: read }, profile);
  app.put('/firma-bulma/profil', { preHandler: write }, async (req, reply) => {
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: { message: 'gecersiz_profil', issues: parsed.error.flatten() } });
    const input = parsed.data;
    try { marketCountries(input.hedefUlkeler); }
    catch (error) { return reply.code(400).send({ error: { message: (error as Error).message } }); }
    const [mapped] = await pool.execute<Row[]>(`SELECT DISTINCT LEFT(g.gtip_kodu,6) AS code FROM promats_urun_gtip g JOIN urunler u ON u.id=g.urun_id WHERE u.kategori='urun' AND u.is_active=1`);
    const allowed = new Set(mapped.map((item) => String(item.code)));
    if (input.hsKodlari.some((code) => !allowed.has(code.slice(0,6)))) return reply.code(400).send({ error: { message: 'Önce Firma Kurulumu içinde Promats ürününe GTİP bağlayın.' } });
    await pool.execute(`INSERT INTO firma_bulma_profili (id,sektor,hs_kodlari_json,hedef_ulkeler_json,ayna_adlari_json,updated_by)
      VALUES (1,?,?,?,?,?) ON DUPLICATE KEY UPDATE sektor=VALUES(sektor),hs_kodlari_json=VALUES(hs_kodlari_json),hedef_ulkeler_json=VALUES(hedef_ulkeler_json),ayna_adlari_json=IF(JSON_TYPE(firma_bulma_profili.ayna_adlari_json)='OBJECT',
        JSON_SET(firma_bulma_profili.ayna_adlari_json,'$.profile',CAST(VALUES(ayna_adlari_json) AS JSON)),VALUES(ayna_adlari_json)),updated_by=VALUES(updated_by)`,
      [input.sektor, JSON.stringify([...new Set(input.hsKodlari)]), JSON.stringify([...new Set(input.hedefUlkeler)]), JSON.stringify([...new Set(input.aynaAdlari)]), actor(req)]);
    return profile();
  });
  app.get('/firma-bulma/gtip-kaynaklari', { preHandler: read }, async () => {
    const [productRows] = await pool.execute<Row[]>(`SELECT u.ad,g.gtip_kodu FROM promats_urun_gtip g JOIN urunler u ON u.id=g.urun_id WHERE u.is_active=1 AND u.kategori='urun'`);
    const grouped = new Map<string, { code: string; productCount: number; productNames: string[]; ownShipments: number; observedCodes: string[]; descriptions: string[]; source: string }>();
    for (const product of productRows) {
      const code = String(product.gtip_kodu).slice(0, 6);
      const item = grouped.get(code) ?? { code, productCount: 0, productNames: [], ownShipments: 0, observedCodes: [], descriptions: [], source: 'Promats ürün kartı' };
      item.productCount += 1;
      if (item.productNames.length < 5) item.productNames.push(String(product.ad));
      grouped.set(code, item);
    }
    const saved = await profile();
    const names = saved.mirrorNames ?? saved.aynaSorguAdlari;
    const observed = names.length ? await motor.firmaAynasiUrunleri(names).catch(() => null) : [];
    for (const product of observed ?? []) {
      const current = grouped.get(product.hsCode.slice(0, 6));
      if (!current) continue;
      current.ownShipments += product.shipments;
      current.observedCodes.push(product.hsCode);
      if (product.description) current.descriptions.push(product.description);
    }
    return { observed: observed ?? [], mirrorReady: observed !== null, codes: [...grouped.values()].sort((a, b) => a.code.localeCompare(b.code)), sourceProductCount: productRows.length, source: 'promats_urun_gtip', note: 'Yalnız Promats Firma Kurulumu içinde ürünlere bağlanan GTİP kodları gösterilir.' };
  });
  app.get('/firma-bulma/urun-gtip', { preHandler: setup }, async () => {
    const [rows] = await pool.execute<Row[]>(`SELECT u.id,u.kod,u.ad,u.kategori,u.is_active,g.gtip_kodu,g.kaynak,g.updated_at FROM urunler u LEFT JOIN promats_urun_gtip g ON g.urun_id=u.id WHERE u.kategori='urun' AND u.is_active=1 ORDER BY u.ad LIMIT 2000`);
    return { items: rows.map((row) => ({ id: row.id, kod: row.kod, ad: row.ad, gtipKodu: row.gtip_kodu ?? null, kaynak: row.kaynak ?? null, updatedAt: row.updated_at ?? null })) };
  });
  app.put('/firma-bulma/urun-gtip/:id', { preHandler: setup }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z.object({ gtipKodu: z.union([hs, z.literal('')]), kaynak: z.string().trim().min(3).max(255) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: { message: 'gecersiz_gtip_kaniti' } });
    const [products] = await pool.execute<Row[]>(`SELECT id FROM urunler WHERE id=? AND kategori='urun' AND is_active=1`, [id]);
    if (!products.length) return reply.code(404).send({ error: { message: 'urun_bulunamadi' } });
    if (!parsed.data.gtipKodu) await pool.execute('DELETE FROM promats_urun_gtip WHERE urun_id=?', [id]);
    else await pool.execute(`INSERT INTO promats_urun_gtip (urun_id,gtip_kodu,kaynak,updated_by) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE gtip_kodu=VALUES(gtip_kodu),kaynak=VALUES(kaynak),updated_by=VALUES(updated_by)`, [id, parsed.data.gtipKodu, parsed.data.kaynak, actor(req)]);
    return { ok: true };
  });
  app.get('/firma-bulma/hs-ara', { preHandler: read }, async (req, reply) => {
    const parsed = z.object({ q: z.string().trim().min(2).max(60) }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: { message: 'gecersiz_sorgu' } });
    return motor.hsAra(parsed.data.q);
  });
  app.get('/firma-bulma/oneriler', { preHandler: read }, async (req, reply) => {
    const parsed = z.object({ q: z.string().trim().min(3).max(60) }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: { message: 'gecersiz_sorgu' } });
    return motor.oneriler(parsed.data.q);
  });
  app.get('/firma-bulma/ticaret-ara', { preHandler: read }, async (req, reply) => {
    const parsed = z.object({ q: z.string().trim().max(60).optional(), offset: z.coerce.number().int().min(0).default(0), role: z.enum(['all', 'alici', 'tedarikci']).default('all'), hsCodes: z.string().regex(/^\d{6,12}(,\d{6,12}){0,19}$/).optional(), hsCode: hs.optional(), exporter: z.string().max(120).optional(), buyer: z.string().max(120).optional(), origin: z.string().max(120).optional(), destination: z.string().max(120).optional(), dateFrom: z.string().date().optional(), dateTo: z.string().date().optional(), quantityMin: unsignedDecimal, quantityMax: unsignedDecimal, quantityUnit: z.string().max(120).optional(), weightMin: unsignedDecimal, weightMax: unsignedDecimal }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: { message: 'gecersiz_sorgu' } });
    const q = parsed.data.q || parsed.data.hsCode || parsed.data.hsCodes?.split(',')[0];
    if (!q || q.length < 3) return reply.code(400).send({ error: { message: 'gecersiz_sorgu' } });
    return motor.ticaretAra({ ...parsed.data, q });
  });
  app.get('/firma-bulma/ithalatcilar', { preHandler: read }, async (req, reply) => {
    const parsed = z.object({ hsCode: hs, countries: z.string().max(400).optional(), limit: z.coerce.number().int().min(1).max(200).default(50), offset: z.coerce.number().int().min(0).default(0) }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: { message: 'gecersiz_sorgu' } });
    return motor.ithalatcilar(parsed.data);
  });
  app.get('/firma-bulma/firma-detay', { preHandler: read }, async (req, reply) => {
    const parsed = z.object({ buyer: z.string().trim().min(2).max(255), country: z.string().max(120).optional(), role: z.enum(['alici', 'tedarikci']).default('alici'), shipmentsOffset: z.coerce.number().int().min(0).optional(), counterpartOffset: z.coerce.number().int().min(0).optional(), productOffset: z.coerce.number().int().min(0).optional(), counterpartSearch: z.string().max(100).optional(), productSearch: z.string().max(100).optional(), hsCode: hs.optional() }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: { message: 'gecersiz_sorgu' } });
    return motor.firmaDetayi(parsed.data);
  });
  app.get('/firma-bulma/firma-bilgileri', { preHandler: read }, async (req, reply) => {
    const parsed = z.object({ name: z.string().trim().min(2).max(255), country: z.string().trim().max(120).optional() }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: { message: 'gecersiz_firma_sorgusu' } });
    return motor.firmaBilgileri(parsed.data.name, parsed.data.country);
  });
  app.get('/firma-bulma/ayna/iz', { preHandler: read }, async () => {
    const saved = await profile();
    const names = saved.mirrorNames ?? saved.aynaSorguAdlari;
    if (!names.length) return { names: [], totals: null, spellings: [], buyers: [], timeline: [], products: [], shipments: [] };
    return motor.firmaAynasi(names);
  });
  app.post('/firma-bulma/ayna/tara', { preHandler: write }, async (req, reply) => {
    const parsed = mirrorScanSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: { message: 'Taramak için en az bir geçerli firma unvanı girin.' } });
    const names = [...new Map(parsed.data.names.map((name) => [name.toLocaleLowerCase('tr'), name])).values()];
    const result = await motor.firmaAynasi(names);
    await pool.execute(
      `INSERT INTO firma_bulma_profili (id,hs_kodlari_json,hedef_ulkeler_json,ayna_adlari_json,updated_by)
       VALUES (1,JSON_ARRAY(),JSON_ARRAY(),JSON_OBJECT('profile',JSON_ARRAY(),'mirror',CAST(? AS JSON)),?)
       ON DUPLICATE KEY UPDATE ayna_adlari_json=JSON_SET(
         IF(JSON_TYPE(firma_bulma_profili.ayna_adlari_json)='OBJECT',firma_bulma_profili.ayna_adlari_json,
            JSON_OBJECT('profile',firma_bulma_profili.ayna_adlari_json)),
         '$.mirror',JSON_EXTRACT(VALUES(ayna_adlari_json),'$.mirror')),updated_by=VALUES(updated_by)`,
      [JSON.stringify(names), actor(req)],
    );
    return result;
  });
  app.get('/firma-bulma/sektor-analizi', { preHandler: read }, async (req, reply) => {
    const parsed = z.object({ hsCode: hs, origin: z.string().trim().max(64).default('TURKEY') }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: { message: 'gecersiz_sorgu' } });
    const saved = await profile();
    return motor.sektorAnalizi(parsed.data.hsCode, parsed.data.origin, saved.aynaSorguAdlari, { sektor: saved.sektor, hedefUlkeler: saved.hedefUlkeler });
  });
  app.post('/firma-bulma/profil-tara', { preHandler: write }, async (req, reply) => {
    const parsed = scanSchema.safeParse(req.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: { message: 'gecersiz_tarama' } });
    const saved = await profile();
    if (!saved.hsKodlari.length) return reply.code(409).send({ error: { message: 'Önce doğrulanmış HS kodunu seçin.' } });
    let markets: ReturnType<typeof marketCountries>;
    try { markets = marketCountries(saved.hedefUlkeler); }
    catch (error) { return reply.code(409).send({ error: { message: (error as Error).message } }); }
    const targetCountries = new Set(markets.codes);
    const found = new Map<string, { name: string; country: string | null; hsCodes: Set<string>; shipments: number; suppliers: number; lastShipment: string | null; sources: Set<string> }>();
    let codesWithRecords = 0;
    const perCode = Math.min(100, Math.max(20, Math.ceil(parsed.data.limit / saved.hsKodlari.length) * 2));
    for (const code of saved.hsKodlari) {
      const result = await motor.ithalatcilar({ hsCode: code, countries: markets.query.join(','), limit: perCode });
      if (result.summary.records > 0) codesWithRecords += 1;
      for (const item of result.items) {
        const country = countryCode(item.country);
        if (targetCountries.size && (!country || !targetCountries.has(country))) continue;
        const key = identity(item.buyerName, item.country);
        const current = found.get(key) ?? { name: item.buyerName, country: item.country, hsCodes: new Set<string>(), shipments: 0, suppliers: 0, lastShipment: null, sources: new Set<string>() };
        current.hsCodes.add(code); current.shipments += item.shipments; current.suppliers = Math.max(current.suppliers, item.supplierCount);
        const last = asDate(item.lastShipment); if (last && (!current.lastShipment || last > current.lastShipment)) current.lastShipment = last;
        current.sources.add(item.source); found.set(key, current);
      }
    }
    const results = [...found.entries()].sort((a, b) => b[1].shipments - a[1].shipments).slice(0, parsed.data.limit);
    for (const [key, item] of results) {
      const fit = uygunlukHesapla({ hsKodlari: [...item.hsCodes], profilHsKodlari: saved.hsKodlari, ulke: item.country, hedefUlkeler: saved.hedefUlkeler, sevkiyat: item.shipments, tedarikci: item.suppliers, sonSevkiyat: item.lastShipment });
      await pool.execute(`INSERT INTO firma_bulma_adaylari (id,kimlik_anahtari,firma_adi,ulke,hs_kodlari_json,sevkiyat_sayisi,tedarikci_sayisi,son_sevkiyat,uygunluk_puani,uygunluk_nedenleri_json,kaynak_json,created_by,updated_by)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE hs_kodlari_json=VALUES(hs_kodlari_json),sevkiyat_sayisi=VALUES(sevkiyat_sayisi),tedarikci_sayisi=VALUES(tedarikci_sayisi),son_sevkiyat=VALUES(son_sevkiyat),uygunluk_puani=VALUES(uygunluk_puani),uygunluk_nedenleri_json=VALUES(uygunluk_nedenleri_json),kaynak_json=VALUES(kaynak_json),updated_by=VALUES(updated_by)`,
        [randomUUID(), key, item.name, item.country, JSON.stringify([...item.hsCodes]), item.shipments, item.suppliers, item.lastShipment, fit.puan, JSON.stringify(fit.nedenler), JSON.stringify([...item.sources]), actor(req), actor(req)]);
    }
    return { bulunan: results.length, kayitliKodSayisi: codesWithRecords, profil: saved };
  });
  app.get('/firma-bulma/potansiyeller', { preHandler: read }, async (req, reply) => {
    const parsed = firmaUygunlukSorguSchema.extend({ durum: z.enum(['tumu', 'aday', 'nitelikli', 'crm_aktarildi', 'elenmis']).default('tumu') }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: { message: 'gecersiz_sorgu' } });
    const { durum: exact, urunGrubu, uygunluk } = parsed.data;
    const [saved, affinity] = await Promise.all([profile(), loadAffinityData()]);
    const codes = new Set(saved.hedefUlkeler.map(countryCode).filter(Boolean));
    // The fit is computed here, not in SQL: a filtered list must see every company, not only the newest 2000.
    const [rows] = await pool.execute<Row[]>(`SELECT a.*,
      (SELECT COUNT(*) FROM musteriler m WHERE LOWER(TRIM(m.ad))=LOWER(TRIM(a.firma_adi))) AS crm_eslesme_adedi
      FROM firma_bulma_adaylari a ${exact === 'tumu' ? "WHERE durum IN ('aday','nitelikli')" : 'WHERE durum=?'}
      ORDER BY updated_at DESC, sevkiyat_sayisi DESC ${uygunluk ? '' : 'LIMIT 2000'}`, exact === 'tumu' ? [] : [exact]);
    const currentMarkets = exact !== 'crm_aktarildi' && exact !== 'elenmis';
    const inMarket = rows.filter((row) => !currentMarkets || !codes.size || codes.has(countryCode(row.ulke)));
    const fitted = attachFits(affinity, inMarket, (row) => ({ ad: String(row.firma_adi), ulke: row.ulke ? String(row.ulke) : null }), { urunGrubu, uygunluk }).slice(0, 500);
    const items = await candidatesWithContacts(fitted.map(({ row }) => row));
    return { items: items.map((item, index) => ({ ...item, musteriUygunlugu: fitted[index].uygunluk })) };
  });
  app.patch('/firma-bulma/potansiyeller/:id/durum', { preHandler: write }, async (req, reply) => {
    const parsed = z.object({ durum: z.enum(['aday', 'nitelikli', 'elenmis']) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: { message: 'gecersiz_durum' } });
    const id = String((req.params as { id: string }).id);
    await pool.execute('UPDATE firma_bulma_adaylari SET durum=?,updated_by=? WHERE id=? AND crm_musteri_id IS NULL', [parsed.data.durum, actor(req), id]);
    return { ok: true };
  });
  app.post('/firma-bulma/potansiyeller/:id/crm', { preHandler: write }, async (req, reply) => {
    const { id } = req.params as { id: string };
    return transferCandidate(id, req, reply);
  });
  app.post('/firma-bulma/adaylar', { preHandler: write }, async (req, reply) => {
    const parsed = z.object({
      buyerName: z.string().trim().min(2).max(255),
      country: z.string().trim().max(120).nullish(),
      hsCode: hs.nullish(),
      role: z.enum(['alici', 'tedarikci']),
    }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: { message: 'Geçerli bir gümrük firma kaydı seçin.' } });
    const { buyerName, country, hsCode, role } = parsed.data;
    const detail = await motor.firmaDetayi({ buyer: buyerName, country: country || '__unknown__', role, hsCode });
    if (!detail.totals.shipments) return reply.code(404).send({ error: { message: 'Bu firma ve filtre için kaynak kaydı bulunamadı.' } });

    const key = identity(detail.buyer.name, detail.buyer.country);
    const actorId = actor(req);
    return transferCandidate(async connection => {
      await connection.execute(`INSERT INTO firma_bulma_adaylari
        (id,kimlik_anahtari,firma_adi,ulke,hs_kodlari_json,sevkiyat_sayisi,tedarikci_sayisi,son_sevkiyat,uygunluk_puani,uygunluk_nedenleri_json,kaynak_json,created_by,updated_by)
        VALUES (?,?,?,?,?,?,?,?,0,JSON_ARRAY(),JSON_ARRAY('Gümrük veri havuzu'),?,?)
        ON DUPLICATE KEY UPDATE kimlik_anahtari=kimlik_anahtari`,
        [randomUUID(), key, detail.buyer.name, detail.buyer.country, JSON.stringify(hsCode ? [hsCode] : []),
          detail.totals.shipments, detail.totals.suppliers, asDate(detail.totals.lastDate), actorId, actorId]);
      const [[saved]] = await connection.execute<Row[]>('SELECT id FROM firma_bulma_adaylari WHERE kimlik_anahtari=?', [key]);
      return String(saved.id);
    }, req, reply);
  });
  app.get('/firma-bulma/adaylar', { preHandler: read }, async () => {
    const [rows] = await pool.execute<Row[]>('SELECT * FROM firma_bulma_adaylari WHERE crm_musteri_id IS NOT NULL ORDER BY updated_at DESC LIMIT 500');
    return { items: await candidatesWithContacts(rows) };
  });

  await registerYakinlikBankasi(app);

  // --- Anahtar Kelime ve GTİP Bankası ---
  app.get('/firma-bulma/kelime-bankasi', { preHandler: read }, async (req, reply) => {
    const parsed = kelimeBankasi.kelimeListeSorguSchema.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: { message: 'Geçersiz filtre.' } });
    return kelimeBankasi.listKeywords(parsed.data);
  });

  app.post('/firma-bulma/kelime-bankasi', { preHandler: write }, async (req, reply) => {
    const parsed = kelimeBankasi.kelimeOlusturSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: { message: parsed.error.issues[0]?.message ?? 'Geçersiz kelime kaydı.' } });
    const saved = await kelimeBankasi.createKeyword(parsed.data, actor(req));
    return reply.code(201).send(saved);
  });

  app.patch('/firma-bulma/kelime-bankasi/:id', { preHandler: write }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = kelimeBankasi.kelimeGuncelleSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: { message: parsed.error.issues[0]?.message ?? 'Geçersiz güncelleme.' } });
    const updated = await kelimeBankasi.updateKeyword(id, parsed.data, actor(req));
    if (!updated) return reply.code(404).send({ error: { message: 'Kelime kaydı bulunamadı.' } });
    return updated;
  });

  app.patch('/firma-bulma/kelime-bankasi/:id/aktif', { preHandler: write }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z.object({ aktif: z.boolean() }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: { message: 'Geçersiz aktif durumu.' } });
    const ok = await kelimeBankasi.toggleKeywordActive(id, parsed.data.aktif, actor(req));
    if (!ok) return reply.code(404).send({ error: { message: 'Kelime kaydı bulunamadı.' } });
    return { ok: true, id, aktif: parsed.data.aktif };
  });

  app.post('/firma-bulma/kelime-bankasi/excel-onizle', { preHandler: write }, async (req, reply) => {
    const file = await req.file();
    if (!file) return reply.code(400).send({ error: { message: 'Excel dosyası (.xlsx) yükleyin.' } });
    const buffer = await file.toBuffer();
    if (!buffer.length) return reply.code(400).send({ error: { message: 'Boş dosya.' } });
    return kelimeBankasi.previewKeywordExcel(buffer);
  });

  app.post('/firma-bulma/kelime-bankasi/excel-yukle', { preHandler: write }, async (req, reply) => {
    const file = await req.file();
    if (!file) return reply.code(400).send({ error: { message: 'Excel dosyası (.xlsx) yükleyin.' } });
    const buffer = await file.toBuffer();
    if (!buffer.length) return reply.code(400).send({ error: { message: 'Boş dosya.' } });
    return kelimeBankasi.importKeywordExcel(buffer, actor(req));
  });

  app.get('/firma-bulma/kelime-bankasi/disa-aktar', { preHandler: read }, async (_req, reply) => {
    const buffer = await kelimeBankasi.exportKeywordExcel();
    const filename = `promats-anahtar-kelime-gtip-bankasi-${new Date().toISOString().slice(0, 10)}.xlsx`;
    reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    reply.header('Content-Disposition', `attachment; filename="${filename}"`);
    return reply.send(buffer);
  });

  app.post('/firma-bulma/kelime-bankasi/test-eslesme', { preHandler: read }, async (req, reply) => {
    const parsed = kelimeBankasi.eslesmeTestSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: { message: 'Açıklama metni girin.' } });
    const bank = await kelimeBankasi.loadActiveResearchBank();
    const sonuc = kelimeBankasi.evaluateAgainstBank(parsed.data, bank);
    return {
      ...sonuc,
      aktifKelimeSayisi: bank.keywords.length,
      aktifStratejiSayisi: bank.strategies.length,
    };
  });

  app.get('/firma-bulma/gtip-stratejileri', { preHandler: read }, async () => {
    return { items: await kelimeBankasi.listGtipStrategies() };
  });

  app.put('/firma-bulma/gtip-stratejileri/:urunGrubu', { preHandler: write }, async (req, reply) => {
    const { urunGrubu } = req.params as { urunGrubu: string };
    const decoded = decodeURIComponent(urunGrubu).trim();
    if (!decoded || decoded.length > 100) return reply.code(400).send({ error: { message: 'Geçersiz ürün grubu.' } });
    const parsed = kelimeBankasi.gtipStratejiGuncelleSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: { message: parsed.error.issues[0]?.message ?? 'Geçersiz strateji.' } });
    return kelimeBankasi.upsertGtipStrategy(decoded, parsed.data, actor(req));
  });
}
