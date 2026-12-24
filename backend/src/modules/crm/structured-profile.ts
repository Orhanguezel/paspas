import { z } from 'zod';
import { pool } from '@/db/client';
import { createJob, snapshot, type Conn, type Row } from '@/modules/crm-enrichment/repository';
import { countryCode, hash, normalizeName, parseJson } from '@/modules/crm-enrichment/identity';
import { internationalPhone } from './whatsapp';

const description = z.string().trim().min(1).max(500);
const interest = z.enum(['unknown', 'possible', 'confirmed', 'not_interested']);
const importStatus = z.enum(['yes', 'no', 'unknown']);
export const structuredCompanyFields = z.object({
  country: z.string().trim().min(2).max(120).refine(value => countryCode(value)).optional(),
  source: description.nullable().optional(),
  profile: description.max(100).nullable().optional(),
  scale: description.nullable().optional(),
  productRange: z.object({ activity: description, coverage: description.optional(),
    groups: z.array(description).max(16), sale: z.enum(['yes', 'no', 'unknown']).optional() }).strict().nullable().optional(),
  salesChannels: z.array(description).max(15).optional(),
  worldImport: importStatus.optional(),
  turkeyImport: importStatus.optional(),
  priority: z.number().int().min(0).max(100).nullable().optional(),
  primaryContactId: z.string().guid().nullable().optional(),
  whatsapp: z.string().trim().max(64).refine(value => internationalPhone(value)).nullable().optional(),
  promatsInterest: interest.optional(),
  leadDeskRef: z.string().regex(/^PRM-C\d{5,12}$/).optional(),
}).strict();

export type CompanyFields = z.infer<typeof structuredCompanyFields>;
type Field = keyof CompanyFields;
export type CompanyFieldChange = { id: string; field: Field; before: unknown; after: unknown };
const coreFields = new Set<Field>(['country', 'profile', 'whatsapp', 'promatsInterest', 'leadDeskRef']);
const displayCountries = new Intl.DisplayNames(['tr'], { type: 'region' });
export const structuredCompanyMode = 'structured_company_profile';

function storedDetails(state: Awaited<ReturnType<typeof snapshot>>) {
  const parsed = structuredCompanyFields.safeParse(parseJson(state.rawProfile?.commercial_details, {}));
  return parsed.success ? parsed.data : {};
}

export async function structuredCompanyState(id: string, conn: Conn = pool, lock = false) {
  const state = await snapshot(id, conn, lock);
  const [[interestRow]] = await conn.execute<Row[]>(
    'SELECT interest_status FROM crm_company_product_interest WHERE customer_id=? AND product_group=?', [id, 'PROMATS']);
  const details = {
    ...storedDetails(state), profile: state.rawProfile?.buyer_type ?? null,
    country: state.identity.country_code ?? null, whatsapp: state.rawProfile?.whatsapp_phone ?? null,
    promatsInterest: interestRow?.interest_status ?? 'unknown',
    leadDeskRef: String(state.rawProfile?.source_ref ?? '').replace(/^promats-lead-desk:/, '') || null,
  };
  return { state, details, revision: hash([state.revision, details]) };
}

export const structuredCompanyPreview = z.object({
  customerId: z.string().guid(), fields: structuredCompanyFields,
  sourceNote: z.string().trim().min(3).max(500),
}).strict();

function normalizeFields(fields: CompanyFields): CompanyFields {
  return {
    ...fields,
    ...(fields.country === undefined ? {} : { country: countryCode(fields.country)! }),
    ...(fields.whatsapp === undefined ? {} : { whatsapp: internationalPhone(fields.whatsapp) }),
  };
}

function fieldChanges(fields: CompanyFields, details: Record<string, unknown>, customerId: string): CompanyFieldChange[] {
  return (Object.entries(normalizeFields(fields)) as [Field, unknown][]).flatMap(([field, after]) => {
    const before = details[field] ?? null;
    return hash(before) === hash(after) ? [] : [{ field, before, after, id: hash([customerId, field, before, after]) }];
  });
}

export async function previewStructuredCompany(actor: string, input: z.infer<typeof structuredCompanyPreview>) {
  const { state, details, revision } = await structuredCompanyState(input.customerId);
  const companyFields = fieldChanges(input.fields, details, input.customerId);
  if (!companyFields.length) throw Error('Firma alanlarında değişiklik bulunmuyor.');
  return createJob(actor, 'finding', 'ERP firma alanları · ' + state.company.kod,
    { origin: 'assistant', mode: structuredCompanyMode, sourceNote: input.sourceNote },
    { summary: { fields: companyFields.length }, items: [{
      customerId: input.customerId, code: state.company.kod, name: state.company.ad, revision,
      country: details.country, identityStatus: 'review', proposals: [], steps: [], candidates: [], companyFields,
    }] });
}

export async function writeStructuredCompany(conn: Conn, id: string, revision: string, fields: CompanyFields) {
  const { state, details, revision: currentRevision } = await structuredCompanyState(id, conn, true);
  if (currentRevision !== revision) throw Error('Firma önizlemeden sonra değişti. Yeniden kontrol edin.');
  const changes = fieldChanges(fields, details, id);
  const next = Object.fromEntries(changes.map(({ field, after }) => [field, after])) as CompanyFields;
  const merged = { ...storedDetails(state) };
  for (const { field, after } of changes) {
    if (!coreFields.has(field)) Object.assign(merged, { [field]: after });
  }
  if (next.primaryContactId !== undefined) {
    const person = state.contacts.find(contact => contact.id === next.primaryContactId);
    if (next.primaryContactId && !person) throw Error('Ana yetkili bu firmaya bağlı olmalı.');
    await conn.execute('UPDATE musteriler SET ilgili_kisi=? WHERE id=?', [person?.name ?? null, id]);
  }
  let leadDeskRef: string | null = null;
  if (next.leadDeskRef) {
    const [[source]] = await conn.execute<Row[]>(
      `SELECT customer_id,label,batch_id FROM crm_source_items WHERE source_system='crm'
       AND kind='company' AND source_ref=? ORDER BY created_at DESC LIMIT 1 FOR UPDATE`, [next.leadDeskRef]);
    if (!source || (source.customer_id && source.customer_id !== id) ||
      normalizeName(source.label) !== normalizeName(state.identity.legal_name)) {
      throw Error('Araştırma Masası kaynağı bu ERP firması için doğrulanamadı.');
    }
    leadDeskRef = 'promats-lead-desk:' + next.leadDeskRef;
    const [[link]] = await conn.execute<Row[]>(
      "SELECT customer_id FROM crm_source_links WHERE source_system='crm' AND source_ref=? FOR UPDATE", [next.leadDeskRef]);
    if (link && link.customer_id !== id) throw Error('Araştırma Masası kaydı başka ERP firmasına bağlı.');
    if (!link) await conn.execute(
      "INSERT INTO crm_source_links(source_system,source_ref,customer_id,batch_id) VALUES ('crm',?,?,?)",
      [next.leadDeskRef, id, source.batch_id]);
    if (!source.customer_id) await conn.execute(
      "UPDATE crm_source_items SET customer_id=? WHERE source_system='crm' AND kind='company' AND source_ref=? AND batch_id=? AND customer_id IS NULL",
      [id, next.leadDeskRef, source.batch_id]);
  }
  if (next.country) await conn.execute(
    `INSERT INTO crm_company_identity(customer_id,country_code,country_label) VALUES (?,?,?)
     ON DUPLICATE KEY UPDATE country_code=VALUES(country_code),country_label=VALUES(country_label)`,
    [id, next.country, displayCountries.of(next.country) ?? next.country]);
  if (next.promatsInterest) await conn.execute(
    `INSERT INTO crm_company_product_interest(id,customer_id,product_group,interest_status)
     VALUES (UUID(),?,'PROMATS',?) ON DUPLICATE KEY UPDATE interest_status=VALUES(interest_status)`, [id, next.promatsInterest]);
  if (changes.length) await conn.execute(
    `INSERT INTO crm_company_profiles(customer_id,commercial_details,buyer_type,source_ref,whatsapp_phone,whatsapp_enabled)
     VALUES (?,?,?,?,?,?) ON DUPLICATE KEY UPDATE commercial_details=VALUES(commercial_details),
       buyer_type=IF(?,VALUES(buyer_type),buyer_type), source_ref=COALESCE(VALUES(source_ref),source_ref),
       whatsapp_phone=IF(?,VALUES(whatsapp_phone),whatsapp_phone),
       whatsapp_enabled=IF(?,VALUES(whatsapp_enabled),whatsapp_enabled)`,
    [id, JSON.stringify(merged), next.profile ?? null, leadDeskRef, next.whatsapp ?? null,
      next.whatsapp === undefined ? null : Number(Boolean(next.whatsapp)),
      next.profile !== undefined, next.whatsapp !== undefined, next.whatsapp !== undefined]);
  return { customerId: id, code: state.company.kod as string, name: state.company.ad as string, changes };
}
