import { randomUUID } from "node:crypto";
import { z } from "zod";
import { pool } from "@/db/client";
import { internationalPhone } from "@/modules/crm/whatsapp";
import { hash, websiteUrl } from "./identity";
import { createJob, snapshot, type Conn, type Row } from "./repository";

const sourceUrl = z.string().trim().url().max(1000).refine(
  (value) => websiteUrl(value)?.startsWith("https://"),
  "HTTPS kaynak bağlantısı gerekli.",
);
const source = {
  sourceUrl,
  sourceLabel: z.string().trim().min(1).max(255),
  observedAt: z.string().date().optional(),
};
const finding = z.discriminatedUnion("kind", [
  z.object({ ...source, kind: z.literal("research"), value: z.string().trim().min(3).max(4000) }).strict(),
  z.object({ ...source, kind: z.literal("secondary_website"), value: sourceUrl }).strict(),
  z.object({
    ...source, kind: z.literal("whatsapp"),
    value: z.string().trim().max(64).refine((value) => internationalPhone(value), "Uluslararası WhatsApp numarası gerekli."),
  }).strict(),
]);
export const companyFindingsSchema = z.object({
  companies: z.array(z.object({
    customerId: z.string().uuid(),
    findings: z.array(finding).min(1).max(15),
  }).strict()).min(1).max(10),
}).strict();

export type CompanyFinding = z.infer<typeof finding>;
export type FindingProposal = CompanyFinding & {
  id: string;
  before: string | null;
  alreadyRecorded: boolean;
};
export type CompanyFindingResult = {
  customerId: string;
  code: string;
  name: string;
  added: { id: string; kind: CompanyFinding["kind"] }[];
  updated: { id: string; kind: CompanyFinding["kind"] }[];
  skipped: { id: string; kind: CompanyFinding["kind"]; reason: string }[];
};

function reference(proposal: CompanyFinding) {
  return "mcp-finding:" + hash([proposal.kind, proposal.value, proposal.sourceUrl, proposal.observedAt ?? null]);
}

function currentValue(kind: CompanyFinding["kind"], state: Awaited<ReturnType<typeof snapshot>>) {
  if (kind === "whatsapp") return state.rawProfile?.whatsapp_phone ?? null;
  if (kind === "secondary_website") return websiteUrl(state.company.website_url);
  return null;
}

export const companyFindingsMode = "existing_company_findings";

export async function previewCompanyFindings(actor: string, input: z.infer<typeof companyFindingsSchema>) {
  if (new Set(input.companies.map(({ customerId }) => customerId)).size !== input.companies.length) {
    throw Error("Her firma için tek bir giriş verin.");
  }
  const items = await Promise.all(input.companies.map(async ({ customerId, findings }) => {
    const state = await snapshot(customerId);
    if (findings.filter(({ kind }) => kind === "whatsapp").length > 1) {
      throw Error("Firma başına tek WhatsApp numarası verin.");
    }
    const proposals = findings.map((entry) => {
      const value = entry.kind === "whatsapp" ? internationalPhone(entry.value)!
        : entry.kind === "secondary_website" ? websiteUrl(entry.value)! : entry.value;
      const normalized = { ...entry, value, sourceUrl: websiteUrl(entry.sourceUrl)! };
      return {
        ...normalized,
        id: hash([customerId, reference(normalized)]),
        before: currentValue(entry.kind, state),
      };
    });
    if (new Set(proposals.map(({ id }) => id)).size !== proposals.length) {
      throw Error(`${state.company.ad}: aynı bulgu bir kez girilebilir.`);
    }
    const refs = proposals.map(reference);
    const [existing] = await pool.execute<Row[]>(
      `SELECT source_ref FROM crm_company_research WHERE customer_id=? AND source_ref IN (${refs.map(() => "?").join(",")})`,
      [customerId, ...refs],
    );
    const savedRefs = new Set(existing.map(({ source_ref }) => source_ref));
    return {
      customerId, code: String(state.company.kod), name: String(state.company.ad), revision: state.revision,
      country: state.identity.country_code, identityStatus: "review" as const, proposals: [],
      candidates: [], steps: [], companyFindings: proposals.map((proposal) => ({
        ...proposal, alreadyRecorded: savedRefs.has(reference(proposal)),
      })),
    };
  }));
  return createJob(actor, "finding", "Mevcut firma kartlarına kaynaklı bulgular", {
    origin: "assistant", mode: companyFindingsMode,
  }, {
    items, summary: { companies: items.length, findings: items.reduce((total, item) => total + item.companyFindings.length, 0) },
  });
}

async function appendEvidence(conn: Conn, customerId: string, proposal: FindingProposal) {
  const ref = reference(proposal);
  const [[existing]] = await conn.execute<Row[]>(
    "SELECT id FROM crm_company_research WHERE customer_id=? AND source_ref=?",
    [customerId, ref],
  );
  if (existing) return false;
  const title = proposal.kind === "secondary_website" ? "İkincil web sitesi: "
    : proposal.kind === "whatsapp" ? "Şirket WhatsApp: " : "";
  await conn.execute(
    `INSERT INTO crm_company_research(id,customer_id,source_ref,finding,information_type,source_url,source_label,observed_at,verification_status)
     VALUES (?,?,?,?,'research',?,?,?,'unverified')`,
    [randomUUID(), customerId, ref, title + proposal.value, proposal.sourceUrl, proposal.sourceLabel, proposal.observedAt ?? null],
  );
  return true;
}

export async function applyCompanyFindings(
  conn: Conn,
  items: readonly { customerId: string; code: string; name: string; revision: string; companyFindings?: FindingProposal[] }[],
  ids: readonly string[],
  overwrite: boolean,
) {
  const selectedIds = new Set(ids);
  const availableCount = items.reduce((count, item) =>
    count + (item.companyFindings?.filter(({ id }) => selectedIds.has(id)).length ?? 0), 0);
  if (!availableCount || availableCount !== selectedIds.size) throw Error("Önizlemedeki uygulanacak bulguları seçin.");
  const results: CompanyFindingResult[] = [];
  for (const item of [...items].sort((a, b) => a.customerId.localeCompare(b.customerId))) {
    const selected = item.companyFindings?.filter(({ id }) => selectedIds.has(id)) ?? [];
    if (!selected.length) continue;
    const { customerId, code, name } = item;
    const state = await snapshot(customerId, conn, true);
    if (state.revision !== item.revision) {
      throw Error(`${name}: firma önizlemeden sonra değişti. Yeniden kontrol edin.`);
    }
    const report: CompanyFindingResult = { customerId, code, name, added: [], updated: [], skipped: [] };
    for (const proposal of selected) {
      const { id, kind, value } = proposal;
      const current = currentValue(kind, state);
      if (kind === "secondary_website" && current === value) {
        report.skipped.push({ id, kind, reason: "Adres zaten ana web sitesi." });
        continue;
      }
      if (kind === "whatsapp" && current && current !== value && !overwrite) {
        report.skipped.push({ id, kind, reason: "Mevcut WhatsApp numarası korundu." });
        continue;
      }
      const added = await appendEvidence(conn, customerId, proposal);
      if (added) report.added.push({ id, kind });
      if (kind === "whatsapp" && (current !== value || Number(state.rawProfile?.whatsapp_enabled) !== 1)) {
        await conn.execute(
          `INSERT INTO crm_company_profiles (customer_id,whatsapp_enabled,whatsapp_phone) VALUES (?,1,?)
           ON DUPLICATE KEY UPDATE whatsapp_enabled=1,whatsapp_phone=VALUES(whatsapp_phone)`,
          [customerId, value],
        );
        report.updated.push({ id, kind });
      } else if (!added) {
        report.skipped.push({ id, kind, reason: "Bu bulgu kartta zaten kayıtlı." });
      }
    }
    results.push(report);
  }
  return results;
}
