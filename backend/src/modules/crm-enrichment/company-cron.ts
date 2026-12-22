import { randomUUID } from 'node:crypto';
import type { FastifyBaseLogger } from 'fastify';
import type { PoolConnection } from 'mysql2/promise';
import { pool } from '@/db/client';
import { writeCrmAudit } from '@/modules/crm/audit';
import { applyJob, applySchema } from './apply';
import { companyScraperConfigured, makeCompanyReader } from './cron-reader';
import { domainOf, parseJson, textValue } from './identity';
import { publicWebResearch } from './public-web';
import { createJob, failJob, finishJob, getJob, snapshot, type Row } from './repository';
import { addProposal } from './research';
import { getSerperApiKey } from './serper';
import { getApifyApiToken } from './apify';
import type { CompanyItem, JobResult } from './types';

const kind = 'company_cron';
const setting = 'firma_arastirma_cron_paused';
const lockName = 'paspas.company-research-cron';
const fields = ['website_url', 'email', 'telefon'] as const;
const schedule = '*/15 * * * *';
const batchSize = 3;
const eligible = `m.tur IN ('musteri','tedarikci') AND (
  NULLIF(TRIM(m.website_url),'') IS NULL OR NULLIF(TRIM(m.email),'') IS NULL OR NULLIF(TRIM(m.telefon),'') IS NULL
)`;
const enabled = () => process.env.PASPAS_COMPANY_CRON_ENABLED === '1';

async function releaseCronLock(connection: PoolConnection) {
  try {
    await connection.query('SELECT RELEASE_LOCK(?)', [lockName]);
    connection.release();
  } catch {
    connection.destroy();
  }
}

async function isPaused() {
  const [[row]] = await pool.query<Row[]>('SELECT value FROM site_settings WHERE `key`=?', [setting]);
  return row?.value === 'true';
}

export async function setCompanyCronPaused(actor: string, paused: boolean) {
  await pool.execute(
    'INSERT INTO site_settings (id,`key`,value) VALUES (?,?,?) ON DUPLICATE KEY UPDATE value=VALUES(value)',
    [randomUUID(), setting, JSON.stringify(paused)],
  );
  await writeCrmAudit({ actorUserId: actor, action: 'CRM_COMPANY_CRON_SETTINGS', resource: 'firma-arastirma', resourceId: kind, meta: { paused } });
}

export async function companyCronStatus() {
  const [paused, [[eligibility]], [ids], [[activity]]] = await Promise.all([
    isPaused(),
    pool.query<Row[]>(`SELECT COUNT(*) eligible,
      COALESCE(SUM(q.next_attempt_at IS NULL OR q.next_attempt_at <= NOW(3)),0) due
      FROM musteriler m LEFT JOIN crm_company_cron_queue q ON q.customer_id=m.id WHERE ${eligible}`),
    pool.query<Row[]>('SELECT id FROM crm_research_jobs WHERE kind=? ORDER BY created_at DESC,id DESC LIMIT 25', [kind]),
    pool.query<Row[]>('SELECT IS_USED_LOCK(?) IS NOT NULL running', [lockName]),
  ]);
  let jobs: Record<string, unknown>[] = [];
  if (ids.length) {
    const [rows] = await pool.query<Row[]>(
      `SELECT id,label,status,step,error_message,created_at,updated_at,input_json,result_json FROM crm_research_jobs
       WHERE id IN (${ids.map(() => '?').join(',')}) ORDER BY created_at DESC,id DESC`, ids.map(row => row.id),
    );
    jobs = rows.map(row => {
      const result = parseJson<JobResult | null>(row.result_json, null);
      const input = parseJson<{ companyId?: string; code?: string }>(row.input_json, {});
      const item = result?.items?.[0];
      return {
        id: row.id, name: item?.name ?? row.label, code: item?.code ?? input.code, companyId: item?.customerId ?? input.companyId,
        status: row.status, step: row.step, error: row.error_message, startedAt: row.created_at, updatedAt: row.updated_at,
        note: item?.steps[0]?.detail, sourcePages: item?.sourceHighlights?.map(source => ({ url: source.sourceRef, provider: source.label })),
        facts: item?.proposals.map(proposal => ({
          field: proposal.field, value: proposal.value, url: proposal.source.url,
          written: row.status === 'applied' && proposal.selectedByDefault,
        })),
        writtenFields: result?.applied?.fields ?? 0,
      };
    });
  }
  const apifyReady = Boolean(await getApifyApiToken());
  const sourcesList = [
    ...(companyScraperConfigured() ? ['Müşteri Bulma scraperı'] : []),
    ...(apifyReady ? ['Apify'] : []),
    'Resmî web sayfaları',
  ];
  return {
    enabled: enabled(), paused, running: Boolean(activity.running), schedule, timezone: 'UTC', batchSize,
    sources: sourcesList,
    eligible: Number(eligibility.eligible), due: Number(eligibility.due), jobs,
  };
}

async function researchCompany(actor: string, company: Row, serperKey: string, apifyToken: string) {
  const job = await createJob(actor, kind, company.ad, { companyId: company.id, code: company.kod });
  let days = 30;
  try {
    await pool.execute("UPDATE crm_research_jobs SET status='running',step='web' WHERE id=?", [job.id]);
    const state = await snapshot(company.id);
    const knownSite = textValue(state.company.website_url) ?? state.identity.domain;
    const domain = state.identity.domain ?? domainOf(state.company.website_url);
    const sources = new Map<string, string>();
    const readPage = makeCompanyReader((url, provider) => sources.set(
      url,
      provider === 'shared' ? 'Müşteri Bulma scraperı' : provider === 'apify' ? 'Apify' : 'Resmî web sayfası',
    ), apifyToken);
    const fetchPage: typeof readPage = async (url, maxBytes) => {
      try {
        return await readPage(url, maxBytes);
      } catch (error) {
        sources.set(url, 'Okunamadı');
        throw error;
      }
    };
    const missing = fields.filter(field => !textValue(state.company[field]));
    const found = missing.length && (knownSite || serperKey)
      ? await publicWebResearch(state.identity.legal_name, state.identity.country_code, knownSite, '', fetchPage, serperKey, missing)
      : null;
    const item: CompanyItem = {
      customerId: company.id, code: company.kod, name: company.ad, country: state.identity.country_code,
      revision: state.revision, identityStatus: found?.website ? 'review' : 'unresolved',
      proposals: [], candidates: [],
      sourceHighlights: Array.from(sources, ([url, label]) => ({ id: url, label, value: url, sourceRef: url })),
      steps: [{ name: 'web', status: found?.unavailable ? 'error' : found?.facts.length ? 'done' : 'not_found',
        detail: found?.note ?? (missing.length ? 'Firma web adresi ve arama sağlayıcısı bulunamadı.' : 'İzlenen alanlar zaten dolu.') }],
    };
    for (const fact of found?.facts ?? []) {
      if (missing.includes(fact.field as (typeof fields)[number])) {
        addProposal(item, fact.field, fact.value, state.company[fact.field], fact.source);
      }
    }
    const selected = item.proposals.filter(proposal => {
      if (!domain || found?.unavailable || !proposal.source.url || domainOf(proposal.source.url) !== domain ||
        item.proposals.filter(other => other.field === proposal.field).length !== 1) return false;
      proposal.selectedByDefault = true;
      proposal.confidence = 'source';
      return true;
    });
    const result = { items: [item], summary: { firms: 1, proposals: item.proposals.length, sources: sources.size } };
    if (found?.unavailable) days = 1;
    await finishJob(job.id, result, item.proposals.length ? 'review' : found?.unavailable ? 'error' : 'done');
    if (selected.length) {
      const ready = await getJob(job.id, actor);
      await applyJob(job.id, actor, applySchema.parse({
        revision: ready.revision, proposalIds: selected.map(proposal => proposal.id), overwrite: false, confirm: true,
      }));
    }
  } catch (error) {
    days = 1;
    await failJob(job.id, error instanceof Error ? error.message : 'Firma araştırması sırasında hata oluştu.');
  } finally {
    await pool.execute(
      `INSERT INTO crm_company_cron_queue(customer_id,next_attempt_at)
       VALUES (?,DATE_ADD(NOW(3), INTERVAL ? DAY))
       ON DUPLICATE KEY UPDATE next_attempt_at=VALUES(next_attempt_at)`,
      [company.id, days],
    );
  }
}

export async function startCompanyCron(actor: string, log: FastifyBaseLogger) {
  if (!enabled()) return { started: false, reason: 'disabled' };
  const connection = await pool.getConnection();
  let active = false;
  try {
    const [[row]] = await connection.query<Row[]>('SELECT GET_LOCK(?,0) acquired', [lockName]);
    if (Number(row.acquired) !== 1) return { started: false, reason: 'running' };
    if (await isPaused()) return { started: false, reason: 'paused' };
    active = true;
    void (async () => {
      try {
        await pool.execute(
          "UPDATE crm_research_jobs SET status='error',step='error',error_message='Önceki tarama kesildi; firma tekrar sıraya alınacak.' WHERE kind=? AND status IN ('queued','running')",
          [kind],
        );
        const [searchKey, apifyToken] = await Promise.all([getSerperApiKey(), getApifyApiToken()]);
        const [companies] = await pool.query<Row[]>(
          `SELECT m.id,m.kod,m.ad FROM musteriler m
            LEFT JOIN crm_company_cron_queue q ON q.customer_id=m.id
            LEFT JOIN crm_company_identity i ON i.customer_id=m.id
            WHERE ${eligible} AND (q.next_attempt_at IS NULL OR q.next_attempt_at<=NOW(3))
            ORDER BY (COALESCE(NULLIF(TRIM(m.website_url),''),i.domain) IS NOT NULL) DESC, q.next_attempt_at, m.id LIMIT ?`,
          [batchSize],
        );
        for (const company of companies) {
          if (await isPaused()) break;
          await researchCompany(actor, company, searchKey, apifyToken);
        }
      } catch (error) {
        log.error({ error, event: 'crm_company_cron_error' }, 'crm_company_cron_error');
      } finally {
        await releaseCronLock(connection);
      }
    })();
    return { started: true };
  } finally {
    if (!active) await releaseCronLock(connection);
  }
}
