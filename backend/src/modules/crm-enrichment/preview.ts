import { z } from "zod";
import { sourceEvidence } from "./source-evidence";
import { snapshot, createJob } from "./repository";
import { addProposal, inspectCompany, summarize } from "./research";
import {
  countryCode,
  domainOf,
  websiteUrl,
  normalizeName,
  emailValue,
} from "./identity";
import { downloadPublic } from "./safe-download";
import { htmlText, valueOnPage } from "./web-research";
import type { CompanyItem, Evidence } from "./types";
export const identitySchema = z
  .object({
    customerId: z.string().min(1).max(36),
    legalName: z.string().trim().min(2).max(255),
    country: z.string().trim().min(2).max(120),
    website: z.string().trim().max(500).optional(),
    sourceNote: z.string().trim().min(3).max(500),
  })
  .strict();
export async function previewIdentity(
  actor: string,
  body: z.infer<typeof identitySchema>,
  origin: "panel" | "assistant" = "panel",
) {
  const s = await snapshot(body.customerId);
  const code = countryCode(body.country);
  if (!code) throw Error("Ülke tanınmadı; ISO iki harfli kodunu kullanın.");
  if (body.website && !websiteUrl(body.website))
    throw Error("Web adresi geçersiz.");
  const item: CompanyItem = {
    customerId: body.customerId,
    code: s.company.kod,
    name: s.company.ad,
    revision: s.revision,
    identityStatus: "review",
    country: code,
    proposals: [],
    candidates: [],
    steps: [],
  };
  const src: Evidence = {
    kind: "manual",
    label: "Kullanıcının kimlik düzenlemesi",
    record: actor,
    observedAt: new Date().toISOString(),
    note: body.sourceNote,
  };
  for (const [field, value] of [
    ["legal_name", body.legalName],
    ["country_code", code],
    ["country_label", body.country],
    ["domain", domainOf(body.website)],
  ] as const)
    addProposal(item, field, value, s.rawIdentity?.[field], src, "source");
  return createJob(
    actor,
    "identity",
    s.company.ad + " · Kimlik",
    { customerId: body.customerId, origin },
    { items: [item], summary: summarize([item]) },
  );
}
export const findingSchema = z
  .object({
    customerId: z.string().min(1).max(36),
    website: z.string().url(),
    country: z.string().min(2).max(120),
    findings: z
      .array(
        z.object({
          field: z.enum([
            "email",
            "telefon",
            "website_url",
            "adres",
            "ilgili_kisi",
          ]),
          value: z.string().trim().min(1).max(500),
          sourceUrl: z.string().url(),
          quote: z.string().trim().min(3).max(600),
        }),
      )
      .min(1)
      .max(15),
  })
  .strict();
export async function previewFindings(
  actor: string,
  body: z.infer<typeof findingSchema>,
  origin: "panel" | "assistant" = "panel",
) {
  const s = await snapshot(body.customerId);
  const item = await inspectCompany(body.customerId, false);
  if (item.steps.some((s) => s.status === "error"))
    throw Error("Önce GTİP ve iletişim havuzu kontrolü tamamlanmalı.");
  if (
    !s.identity.country_code ||
    countryCode(body.country) !== s.identity.country_code
  )
    throw Error("Firma ülkesi eşleşmiyor; önce kimliği düzeltin.");
  const domain = domainOf(body.website);
  if (!domain) throw Error("Resmî web sitesi gerekli.");
  const pages = new Map<string, string>();
  for (const f of body.findings) {
    const source = websiteUrl(f.sourceUrl);
    if (!source || domainOf(source) !== domain)
      throw Error("Bulgu resmî alan adından gelmeli.");
    if (!pages.has(source)) {
      const page = await downloadPublic(source, 2 * 1024 * 1024);
      pages.set(source, htmlText(page.body.toString("utf8")));
    }
    const text = pages.get(source)!;
    if (s.identity.domain && domain !== s.identity.domain)
      throw Error("Resmî alan adı mevcut firma kimliğiyle çelişiyor.");
    if (
      !s.identity.domain &&
      !normalizeName(text).includes(normalizeName(s.identity.legal_name))
    )
      throw Error("Kaynak sayfada firma unvanı doğrulanamadı.");
    const value =
      f.field === "email"
        ? emailValue(f.value)
        : f.field === "website_url"
          ? websiteUrl(f.value)
          : f.value;
    if (
      !value ||
      !valueOnPage(f.field, value, text, source) ||
      !normalizeName(text).includes(normalizeName(f.quote))
    )
      throw Error("Bilgi veya kanıt alıntısı kaynak sayfada bulunamadı.");
    addProposal(
      item,
      f.field,
      value,
      s.company[f.field],
      {
        kind: "web",
        label: "ChatGPT tarafından sunulan kaynak; sayfa kontrol edildi",
        url: source,
        observedAt: new Date().toISOString(),
        note: f.quote,
      },
      "review",
    );
  }
  return createJob(
    actor,
    "finding",
    s.company.ad + " · Araştırma bulguları",
    { customerId: body.customerId, origin },
    { items: [item], summary: summarize([item]) },
  );
}

export const reconciliationSchema = z.object({
  customerId: z.string().guid(),
  selected: z.array(z.object({
    field: z.enum(['legal_name','country_code','domain','website_url','telefon','email','adres']),
    value: z.string().trim().min(1).max(500),
    sourceRef: z.string().trim().min(1).max(160),
  })).min(1).max(30),
}).strict();

export async function readReconciliation(customerId: string) {
  const state = await snapshot(customerId);
  const found = await sourceEvidence(customerId, state, ['contact','people','profile']);
  return { ...found, revision: state.revision, currentContactName: state.company.ilgili_kisi || null,
    contacts: state.contacts.map(person => ({ id: person.id, name: person.name, title: person.title })),
    identityStatus: state.identity.verification_status };
}

export async function previewReconciliation(actor: string, body: z.infer<typeof reconciliationSchema>, origin: 'panel' | 'assistant' = 'panel') {
  const state = await snapshot(body.customerId);
  const found = await sourceEvidence(body.customerId, state, ['contact','profile']);
  const item: CompanyItem = {
    customerId: body.customerId, code: state.company.kod, name: state.company.ad,
    revision: state.revision, identityStatus: 'review', country: state.identity.country_code,
    proposals: [], candidates: [], steps: [],
  };
  for (const wanted of body.selected) {
    const value = found.alternatives.find(row => row.field === wanted.field &&
      row.sourceRef === wanted.sourceRef && row.value === wanted.value);
    if (!value) throw Error('Kaynak alanı değişmiş veya bu firmaya bağlı değil. Karşılaştırmayı yenileyin.');
    addProposal(item, value.field, value.value, value.before, {
      kind: 'erp', label: 'Aktarılan CRM kaynağı', record: value.sourceRef,
      observedAt: new Date().toISOString(), note: 'Eski CRM beyanı; güncellik ve firma kimliği ayrıca kontrol edilmelidir.',
    }, 'review');
  }
  if (!item.proposals.length) throw Error('Uygulanabilir kaynak değerleri seçin.');
  return createJob(actor, 'reconciliation', state.company.ad + ' · Kaynak karşılaştırması',
    { customerId: body.customerId, origin }, { items: [item], summary: summarize([item]) });
}
