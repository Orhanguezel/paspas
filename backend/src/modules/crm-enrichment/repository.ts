import { randomUUID } from "node:crypto";
import type {
  RowDataPacket,
  PoolConnection,
  ResultSetHeader,
} from "mysql2/promise";
import { pool } from "@/db/client";
import {
  countryCode,
  countryFromNote,
  domainOf,
  hash,
  parseJson,
  textValue,
} from "./identity";
import type { JobResult } from "./types";
export type Row = RowDataPacket & Record<string, any>;
export type Conn = Pick<PoolConnection, "execute" | "query">;
export async function companies(
  q = "",
  onlyResearch = false,
  conn: Conn = pool,
  includeAll = false,
) {
  const [rows] = await conn.execute<Row[]>(
    `SELECT m.id,m.kod,m.ad,m.musteri_durumu,m.email,m.telefon,m.website_url,m.adres,m.ilgili_kisi,m.updated_at,
 i.legal_name,i.country_code,i.country_label,i.domain,i.aliases,i.verification_status,i.updated_at identity_updated_at,p.company_note,
 (SELECT COUNT(*) FROM crm_company_research r WHERE r.customer_id=m.id) research_count
 FROM musteriler m LEFT JOIN crm_company_identity i ON i.customer_id=m.id LEFT JOIN crm_company_profiles p ON p.customer_id=m.id
 WHERE m.tur='musteri' AND (?=1 OR m.musteri_durumu='aday' OR EXISTS(SELECT 1 FROM crm_company_research r WHERE r.customer_id=m.id))
 AND (?=0 OR EXISTS(SELECT 1 FROM crm_company_research r WHERE r.customer_id=m.id))
 AND (?='' OR m.ad LIKE CONCAT('%',?,'%') OR m.kod LIKE CONCAT('%',?,'%')) ORDER BY m.kod LIMIT 20000`,
    [includeAll ? 1 : 0, onlyResearch ? 1 : 0, q, q, q],
  );
  return rows.map(
    (r): Row => ({
      ...r,
      country_label: r.country_label ?? countryFromNote(r.company_note),
      country_code:
        r.country_code ?? countryCode(countryFromNote(r.company_note)),
      domain: r.domain ?? domainOf(r.website_url),
      aliases: parseJson<string[]>(r.aliases, []),
      missing: [
        "email",
        "telefon",
        "website_url",
        "adres",
        "ilgili_kisi",
      ].filter((k) => !textValue(r[k])),
    }),
  );
}
export async function snapshot(id: string, conn: Conn = pool, lock = false) {
  const [rows] = await conn.execute<Row[]>(
    `SELECT * FROM musteriler WHERE id=? AND tur='musteri'${lock ? " FOR UPDATE" : ""}`,
    [id],
  );
  if (!rows[0]) throw Error("Firma bulunamadı.");
  const [[identities], [profiles], [contacts]] = await Promise.all([
    conn.execute<Row[]>(
      "SELECT * FROM crm_company_identity WHERE customer_id=?",
      [id],
    ),
    conn.execute<Row[]>(
      "SELECT * FROM crm_company_profiles WHERE customer_id=?",
      [id],
    ),
    conn.execute<Row[]>(
      "SELECT * FROM crm_company_contacts WHERE customer_id=? ORDER BY id",
      [id],
    ),
  ]);
  const rawIdentity = identities[0] ?? null;
  const label =
    rawIdentity?.country_label ??
    countryFromNote(profiles[0]?.company_note ?? null);
  const identity = {
    legal_name: rawIdentity?.legal_name ?? rows[0].ad,
    country_code: rawIdentity?.country_code ?? countryCode(label),
    country_label: label,
    domain: rawIdentity?.domain ?? domainOf(rows[0].website_url),
    aliases: parseJson<string[]>(rawIdentity?.aliases, []),
    verification_status: rawIdentity?.verification_status ?? "unverified",
  };
  return {
    company: rows[0],
    identity,
    rawIdentity,
    rawProfile: profiles[0] ?? null,
    contacts,
    revision: hash({
      company: rows[0],
      identity: rawIdentity,
      profile: profiles[0] ?? null,
      contacts,
    }),
  };
}
export async function createJob(
  actor: string,
  kind: string,
  label: string,
  input: unknown,
  result: JobResult | null = null,
  conn: Conn = pool,
) {
  const id = randomUUID(),
    revision = result ? hash(result) : null;
  await conn.execute(
    "INSERT INTO crm_research_jobs(id,actor_id,kind,label,input_json,status,step,result_json,revision) VALUES (?,?,?,?,?,?,?,?,?)",
    [
      id,
      actor,
      kind,
      label,
      JSON.stringify(input),
      result ? "review" : "queued",
      result ? "review" : "queued",
      result ? JSON.stringify(result) : null,
      revision,
    ],
  );
  return getJob(id, actor, conn);
}
export async function getJob(
  id: string,
  actor: string,
  conn: Conn = pool,
  lock = false,
) {
  const [rows] = await conn.execute<Row[]>(
    `SELECT *,(kind <> 'import' AND TIMESTAMPDIFF(HOUR,created_at,NOW())>=48) expired FROM crm_research_jobs WHERE id=? AND actor_id=?${lock ? " FOR UPDATE" : ""}`,
    [id, actor],
  );
  const row = rows[0];
  if (!row) throw Error("İş bulunamadı veya bu kullanıcıya ait değil.");
  const { input_json, result_json, ...metadata } = row;
  return {
    ...metadata,
    input: parseJson<any>(input_json, {}),
    result: parseJson<JobResult | null>(result_json, null),
  } as Row & { input: any; result: JobResult | null };
}
export async function listJobs(actor: string) {
  const [rows] = await pool.execute<Row[]>(
    `SELECT id,kind,label,status,step,error_message,created_at,updated_at,applied_at,revision,
      JSON_EXTRACT(input_json, '$.ids') AS input_ids
      FROM crm_research_jobs WHERE actor_id=? AND kind<>'customs_company_search' ORDER BY created_at DESC,id DESC LIMIT 30`,
    [actor],
  );
  return rows.map(({ input_ids, ...job }) => ({ ...job, input: { ids: parseJson<string[]>(input_ids, []) } }));
}
export async function finishJob(
  id: string,
  result: JobResult,
  status = "review",
) {
  await pool.execute(
    "UPDATE crm_research_jobs SET status=?,step=?,result_json=?,revision=?,lease_until=NULL WHERE id=?",
    [status, status, JSON.stringify(result), hash(result), id],
  );
}
export async function jobStep(id: string, step: string, result: JobResult) {
  await pool.execute(
    "UPDATE crm_research_jobs SET step=?,result_json=?,lease_until=DATE_ADD(NOW(3),INTERVAL 5 MINUTE) WHERE id=?",
    [step, JSON.stringify(result), id],
  );
}
export async function claimJob() {
  await pool.execute(
    "UPDATE crm_research_jobs SET status='error',step='error',error_message='İş üç kez kesildi; yeni bir araştırma başlatın.' WHERE status='running' AND lease_until<NOW(3) AND attempts>=3",
  );
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const [rows] = await c.query<Row[]>(
      `SELECT id FROM crm_research_jobs WHERE kind IN ('research','customs_company_search') AND (status='queued' OR status='running' AND lease_until<NOW(3)) AND attempts<3 ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED`,
    );
    if (!rows[0]) {
      await c.rollback();
      return null;
    }
    // Sort only narrow IDs. Sorting result_json can exhaust MySQL's sort buffer
    // when a large, partially completed research job needs to be resumed.
    const [[job]] = await c.execute<Row[]>(
      "SELECT * FROM crm_research_jobs WHERE id=?",
      [rows[0].id],
    );
    await c.execute(
      "UPDATE crm_research_jobs SET status='running',attempts=attempts+1,lease_until=DATE_ADD(NOW(3),INTERVAL 5 MINUTE) WHERE id=?",
      [rows[0].id],
    );
    await c.commit();
    return {
      ...job,
      input: parseJson<any>(job.input_json, {}),
      result: parseJson<JobResult | null>(job.result_json, null),
    } as Row & { input: any; result: JobResult | null };
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
}
export async function failJob(id: string, message: string) {
  await pool.execute(
    "UPDATE crm_research_jobs SET status='error',step='error',error_message=?,lease_until=NULL WHERE id=?",
    [message.slice(0, 500), id],
  );
}
export async function saveEvidence(
  conn: Conn,
  input: {
    customerId: string;
    jobId: string;
    field: string;
    before: string | null;
    value: string;
    source: unknown;
    actor: string;
  },
) {
  await conn.execute(
    "INSERT INTO crm_company_field_evidence(id,customer_id,job_id,field_name,before_value,after_value,source_json,actor_id) VALUES (?,?,?,?,?,?,?,?)",
    [
      randomUUID(),
      input.customerId,
      input.jobId,
      input.field,
      input.before,
      input.value,
      JSON.stringify(input.source),
      input.actor,
    ],
  );
}
export async function fieldHistory(id: string) {
  const [rows] = await pool.execute<Row[]>(
    "SELECT id,job_id,field_name,before_value,after_value,source_json,created_at FROM crm_company_field_evidence WHERE customer_id=? ORDER BY created_at DESC LIMIT 100",
    [id],
  );
  return rows.map((r) => ({ ...r, source: parseJson(r.source_json, {}) }));
}
