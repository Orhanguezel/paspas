import { applyContacts, contactMode } from "./contact-jobs";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { pool } from "@/db/client";
import {
  companies,
  createJob,
  getJob,
  saveEvidence,
  snapshot,
  type Conn,
  type Row,
} from "./repository";
import {
  countryCode,
  domainOf,
  emailValue,
  hash,
  normalizeName,
  textValue,
  websiteUrl,
} from "./identity";
import { distinguishImport, isCombinedContact } from "./import-file";
import { applyCompanyFindings, companyFindingsMode } from "./company-findings";
import { structuredCompanyFields, structuredCompanyMode, writeStructuredCompany } from "@/modules/crm/structured-profile";
import { customsTransferMode, requireCustomsTransferPolicy } from "./customs-transfer";
import type { Evidence, Field, JobResult } from "./types";
export const applySchema = z
  .object({
    revision: z.string().length(64),
    proposalIds: z.array(z.string().length(64)).max(3000).default([]),
    rows: z.array(z.number().int().min(2).max(1050)).max(1000).default([]),
    contactRows: z.array(z.number().int().min(2).max(1050)).max(1000).optional(),
    overwrite: z.boolean().default(false),
    confirm: z.literal(true),
  })
  .strict();
export type ApplyInput = z.infer<typeof applySchema>;
const mainFields = new Set<string>([
  "email",
  "telefon",
  "website_url",
  "adres",
  "ilgili_kisi",
]);
const identityFields = new Set<string>([
  "country_code",
  "country_label",
  "legal_name",
  "domain",
]);
async function writeField(conn: Conn, id: string, field: Field, value: string) {
  if (mainFields.has(field)) {
    await conn.execute(`UPDATE musteriler SET ${field}=? WHERE id=?`, [
      value,
      id,
    ]);
    return;
  }
  if (!identityFields.has(field)) throw Error("Alan desteklenmiyor.");
  await conn.execute(
    `INSERT INTO crm_company_identity(customer_id,${field}) VALUES (?,?) ON DUPLICATE KEY UPDATE ${field}=VALUES(${field})`,
    [id, value],
  );
}
async function addContact(
  conn: Conn,
  id: string,
  c: {
    name: string;
    email?: string | null;
    phone?: string | null;
    title?: string | null;
    note?: string | null;
  },
  source: Evidence,
) {
  if (!c.name) return;
  const [rows] = await conn.execute<Row[]>(
    "SELECT id FROM crm_company_contacts WHERE customer_id=? AND LOWER(TRIM(name))=LOWER(TRIM(?)) AND COALESCE(LOWER(email),'')=? AND COALESCE(phone,'')=?",
    [id, c.name, c.email?.toLowerCase() ?? "", c.phone ?? ""],
  );
  if (rows.length) return;
  await conn.execute(
    "INSERT INTO crm_company_contacts(id,customer_id,source_ref,name,title,email,phone,note) VALUES (?,?,?,?,?,?,?,?)",
    [
      randomUUID(),
      id,
      "enrichment:" + hash([c.name, c.email, c.phone]),
      c.name,
      c.title ?? null,
      c.email ?? null,
      c.phone ?? null,
      c.note ?? source.label,
    ],
  );
}
async function researchEvidence(
  conn: Conn,
  id: string,
  jobId: string,
  field: string,
  value: string,
  source: Evidence,
) {
  const ref =
    "enrichment:" +
    hash([field, value, source.url ?? source.record ?? source.label]);
  const text = `${field}: ${value}. Kaynak: ${source.label}. Bilgi tamamlama işi: ${jobId}.`;
  await conn.execute(
    "INSERT IGNORE INTO crm_company_research(id,customer_id,source_ref,finding,information_type,source_url,source_label,observed_at,verification_status) VALUES (?,?,?,?,'research',?,?,?,'unverified')",
    [
      randomUUID(),
      id,
      ref,
      text,
      source.url ?? null,
      source.label,
      source.observedAt.slice(0, 10),
    ],
  );
}
export async function applyJob(id: string, actor: string, input: ApplyInput) {
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    await c.execute("SELECT id FROM crm_import_lock WHERE id=1 FOR UPDATE");
    const job = await getJob(id, actor, c, true);
    if (job.status === "applied") {
      await c.rollback();
      return { alreadyApplied: true, ...job.result?.applied };
    }
    if (
      job.status !== "review" ||
      job.expired ||
      job.revision !== input.revision ||
      !job.result
    )
      throw Error("Önizleme değişti veya süresi doldu. Yeniden hazırlayın.");
    const result = job.result as JobResult;
    const stats: NonNullable<JobResult["applied"]> = {
      customerIds: [],
      fields: 0,
      created: 0,
      existing: 0,
      skipped: 0,
    };
    if (job.kind === "finding" && job.input.mode === contactMode) {
      if (input.rows.length || input.contactRows?.length) throw Error("Yetkili önizlemesi için öneri kimliği gereklidir.");
      Object.assign(stats, await applyContacts(c, result, input.proposalIds, input.overwrite));
    } else if (job.kind === "finding" && job.input.mode === companyFindingsMode) {
      if (input.rows.length || input.contactRows?.length) throw Error("Bu önizleme Excel satırı içermez.");
      const results = await applyCompanyFindings(c, result.items ?? [], input.proposalIds, input.overwrite);
      stats.companyResults = results;
      stats.fields = results.reduce((count, company) => count + company.updated.length, 0);
      stats.skipped = results.reduce((count, company) => count + company.skipped.length, 0);
      stats.customerIds = results.filter((company) => company.added.length || company.updated.length)
        .map(({ customerId }) => customerId);
      stats.existing = results.length;
      stats.changed = stats.customerIds.length > 0;
    } else if (job.kind === "finding" && job.input.mode === structuredCompanyMode) {
      const item = result.items?.[0];
      const selected = item?.companyFields?.filter(({ id }) => input.proposalIds.includes(id)) ?? [];
      if (!item || !selected.length || selected.length !== new Set(input.proposalIds).size || input.rows.length) {
        throw Error("Önizlemedeki ERP firma alanlarını seçin.");
      }
      const fields = structuredCompanyFields.parse(Object.fromEntries(selected.map(({ field, after }) => [field, after])));
      const applied = await writeStructuredCompany(c, item.customerId, item.revision, fields);
      stats.profileChanges = applied;
      stats.fields = applied.changes.length;
      stats.customerIds = stats.fields ? [item.customerId] : [];
      stats.existing = 1;
      stats.changed = stats.fields > 0;
    } else if (job.kind === "import") {
      const customsTransfer = job.input.mode === customsTransferMode;
      if (customsTransfer) requireCustomsTransferPolicy(job.input.declarations);
      const rows = (result.rows ?? []).filter((r) =>
        input.rows.includes(r.row),
      );
      if (!rows.length || rows.length !== new Set(input.rows).size)
        throw Error("Aktarılacak satırları seçin.");
      const contactRows = new Set(input.contactRows ?? []);
      if ([...contactRows].some((number) => !rows.some((row) => row.row === number && row.contactReview?.people.length
        && (row.choice?.type !== "same" || row.choice.fields?.includes("contact"))))) {
        throw Error("Yalnız seçili ve önizlemede onaylanan satırlardaki kişiler aktarılabilir.");
      }
      const fresh = await companies("", false, c, true);
      const resolved = new Map<number, string>();
      for (const row of rows.sort((a, b) => a.row - b.row)) {
        if (["invalid", "conflict", "skipped"].includes(row.action) || row.errors.length)
          throw Error("Hatalı veya çelişkili satır uygulanamaz.");
        const v = row.values;
        const canAddContact = row.choice?.type !== "same" || row.choice.fields?.includes("contact");
        const combined = Boolean(row.contactReview) || isCombinedContact(v.contact, result.mapping?.contact);
        if (combined && !row.contactReview && canAddContact)
          throw Error("Birleşik kişi bilgilerini görmek için Excel önizlemesini yenileyin.");
        let customerId = row.targetId;
        if (row.duplicateOf) {
          customerId = resolved.get(row.duplicateOf) ?? null;
          if (!customerId) throw Error("Bağlı ilk firma satırı da seçilmeli.");
        }
        if (customerId) {
          const s = await snapshot(customerId, c, true);
          if (row.targetRevision && s.revision !== row.targetRevision)
            throw Error(`${v.name}: firma önizlemeden sonra değişti.`);
          stats.existing++;
        } else {
          const uploadedDomain = domainOf(v.website);
          const normalized = normalizeName(v.name);
          const candidates = fresh.filter((company) => normalizeName(company.ad) === normalized ||
            normalizeName(company.legal_name ?? "") === normalized || Boolean(uploadedDomain && company.domain === uploadedDomain) ||
            Boolean(v.code && company.kod === v.code));
          if (row.choice?.type === "different" ? !distinguishImport(row, candidates.map((company) => ({
            code: company.kod, country: company.country_code, domain: company.domain,
          }))) : candidates.length) {
            throw Error(`${v.name}: firma kimliği değişti; önizlemeyi yenileyin.`);
          }
          customerId = randomUUID();
          await c.execute(
            "INSERT INTO musteriler(id,tur,musteri_durumu,kod,ad) VALUES (?,'musteri','aday',?,?)",
            [
              customerId,
              "POT-" + customerId.replace(/-/g, "").slice(0, 12).toUpperCase(),
              v.name,
            ],
          );
          fresh.push({
            id: customerId,
            ad: v.name,
            domain: domainOf(v.website),
            country_code: countryCode(v.country),
          } as Row);
          stats.created++;
        }
        resolved.set(row.row, customerId);
        stats.customerIds.push(customerId);
        const current = await snapshot(customerId, c);
        const source: Evidence = {
          kind: customsTransfer ? "customs" : "excel",
          label: customsTransfer ? v.source : job.input.sourceLabel || job.label,
          record: customsTransfer ? `customs:${v.source}:${v.recordId}` : `sha256:${job.input.sha256};sheet:${row.sheet};row:${row.row}`,
          observedAt: new Date().toISOString(),
          note: [v.source, v.note, row.choice?.reason].filter(Boolean).join(" · ") || undefined,
        };
        const fields: [Field, string | null][] = [
          ["country_code", countryCode(v.country)],
          ["country_label", v.country],
          ["legal_name", v.name],
          ["domain", domainOf(v.website)],
          ["email", emailValue(v.email)],
          ["telefon", v.phone],
          ["website_url", websiteUrl(v.website)],
          ["adres", v.address],
          ["ilgili_kisi", combined ? null : v.contact],
        ];
        for (const [field, value] of fields) {
          if (!value || (row.choice?.type === "same" && !row.choice.fields?.includes(field))) continue;
          const previous = mainFields.has(field)
            ? current.company[field]
            : current.rawIdentity?.[field];
          if (textValue(previous) === value) continue;
          if (textValue(previous) && row.choice?.type !== "same") {
            stats.skipped++;
            continue;
          }
          await writeField(c, customerId, field, value);
          await saveEvidence(c, {
            customerId,
            jobId: id,
            field,
            before: textValue(previous) || null,
            value,
            source,
            actor,
          });
          stats.fields++;
        }
        if (contactRows.has(row.row)) {
          for (const person of row.contactReview?.people ?? []) {
            await addContact(c, customerId, person, source);
          }
        } else if (v.contact && !combined && canAddContact)
          await addContact(
            c,
            customerId,
            {
              name: v.contact,
              title: v.title,
              email: emailValue(v.email),
              phone: v.phone || null,
            },
            source,
          );
        await researchEvidence(
          c,
          customerId,
          id,
          customsTransfer ? "Gümrük kaydı" : "Dosya kaydı",
          customsTransfer ? v.note : `Sayfa ${row.sheet}, satır ${row.row}${v.note ? " · " + v.note : ""}`,
          source,
        );
      }
    } else {
      const all = (result.items ?? []).flatMap((item) =>
        item.proposals.map((p) => ({ item, p })),
      );
      const selected = all.filter((x) => input.proposalIds.includes(x.p.id));
      if (
        !selected.length ||
        selected.length !== new Set(input.proposalIds).size
      )
        throw Error("Uygulanacak alanları seçin.");
      const unique = new Set<string>();
      for (const { item, p } of selected) {
        const key = item.customerId + ":" + p.field;
        if (unique.has(key)) throw Error("Aynı alan için tek öneri seçin.");
        unique.add(key);
        if (p.conflict && !input.overwrite)
          throw Error("Dolu alanların değiştirilmesi ayrıca onaylanmalı.");
      }
      for (const customerId of [
        ...new Set(selected.map((s) => s.item.customerId)),
      ].sort()) {
        const before = await snapshot(customerId, c, true);
        const item = result.items!.find((i) => i.customerId === customerId)!;
        if (before.revision !== item.revision)
          throw Error(
            `${item.name}: firma önizlemeden sonra değişti. Yeniden kontrol edin.`,
          );
        for (const { p } of selected.filter(
          (s) => s.item.customerId === customerId,
        )) {
          const current = mainFields.has(p.field)
            ? before.company[p.field]
            : before.rawIdentity?.[p.field];
          if ((textValue(current) || null) !== p.before)
            throw Error("Alan değeri değişti. Yeniden önizleyin.");
          await writeField(c, customerId, p.field, p.value);
          await saveEvidence(c, {
            customerId,
            jobId: id,
            field: p.field,
            before: p.before,
            value: p.value,
            source: p.source,
            actor,
          });
          await researchEvidence(c, customerId, id, p.field, p.value, p.source);
          stats.fields++;
          if (p.field === "ilgili_kisi") {
            const person = item.contacts?.find(
              (person) => person.name === p.value,
            );
            if (person)
              await addContact(
                c,
                customerId,
                {
                  name: person.name,
                  email: person.email,
                  phone: person.phone,
                  title: person.title,
                },
                person.source,
              );
            else if (
              !before.contacts.some(
                (person) =>
                  normalizeName(person.name) === normalizeName(p.value),
              )
            )
              await addContact(c, customerId, { name: p.value }, p.source);
          }
        }
        stats.customerIds.push(customerId);
      }
    }
    stats.customerIds = [...new Set(stats.customerIds)];
    result.applied = stats;
    await c.execute(
      "UPDATE crm_research_jobs SET status='applied',step='applied',applied_at=NOW(3),result_json=? WHERE id=?",
      [JSON.stringify(result), id],
    );
    await c.execute(
      "INSERT INTO admin_audit_logs(id,actor_user_id,action,resource,resource_id,method,path,status_code,payload) VALUES (?,?,?,?,?,'POST','/admin/crm/veri-tamamlama/uygula',200,?)",
      [
        randomUUID(),
        actor,
        "CRM_ENRICHMENT_APPLIED",
        "crm_research_jobs",
        id,
      JSON.stringify({ ...stats, sourceNote: job.input.sourceNote ?? null }),
      ],
    );
    if (job.input.mode !== contactMode && job.input.origin === "assistant" && (stats.changed || stats.created) && stats.customerIds.length) {
      for (let offset = 0; offset < stats.customerIds.length; offset += 10) {
        await createJob(actor, "customs_company_search", "Firma gümrük sorgusu",
          { ids: stats.customerIds.slice(offset, offset + 10) }, null, c);
      }
    }
    await c.commit();
    return { alreadyApplied: false, ...stats };
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
}
