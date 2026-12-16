import {
  crmFirmaAdaylari,
  crmKnownContacts,
} from "@/modules/firma-bulma/ihracat-motoru";
import {
  countryCode,
  hash,
  normalizeName,
  textValue,
  domainOf,
} from "./identity";
import { snapshot, claimJob, finishJob, failJob, jobStep } from "./repository";
import { customsBatchSearch } from "@/modules/crm/customs";
import { webResearch } from "./web-research";
import { defaultResearchGroups, type ResearchGroup } from "./types";
import { selectedFields, sourceEvidence } from "./source-evidence";
import type {
  CompanyItem,
  Evidence,
  Field,
  JobResult,
  Proposal,
} from "./types";
export function addProposal(
  item: CompanyItem,
  field: Field,
  value: string | null | undefined,
  before: unknown,
  source: Evidence,
  confidence: "source" | "review" = "review",
) {
  if (
    !value?.trim() ||
    value.length >
      {
        telefon: 32,
        ilgili_kisi: 255,
        email: 255,
        website_url: 500,
        adres: 500,
        country_code: 2,
        country_label: 120,
        domain: 255,
        legal_name: 255,
      }[field]
  )
    return;
  const old = textValue(before) || null;
  if (old === value) return;
  const id = hash([item.customerId, field, value]);
  const same = item.proposals.find((p) => p.id === id);
  if (same) {
    if (source.kind === "web") {
      same.source = source;
      same.confidence = confidence;
      same.selectedByDefault = false;
    }
    return;
  }
  item.proposals.push({
    id,
    field,
    before: old,
    value,
    source,
    confidence,
    conflict: !!old,
    selectedByDefault: !old && confidence === "source",
  });
}
export type ResearchSources = {
  customs: typeof crmFirmaAdaylari;
  contacts: typeof crmKnownContacts;
  web: typeof webResearch;
};
export async function inspectCompany(
  id: string,
  web: boolean,
  onStep?: (name: string) => Promise<void>,
  sources: ResearchSources = {
    customs: crmFirmaAdaylari,
    contacts: crmKnownContacts,
    web: webResearch,
  },
  groups: readonly ResearchGroup[] = defaultResearchGroups,
  options: { fullScan?: boolean; focus?: string; fields?: Field[] } = {},
): Promise<CompanyItem> {
  const s = await snapshot(id);
  const country = s.identity.country_code;
  const enabled = selectedFields(groups);
  const peopleOnly = groups.length===1 && groups[0]==="people";
  if (options.fields) {
    for (const field of enabled) if (!options.fields.includes(field)) enabled.delete(field);
    // Person-specific details must never turn into company email/phone proposals.
    if (peopleOnly) enabled.add("ilgili_kisi");
  }
  const item: CompanyItem = {
    customerId: id,
    code: s.company.kod,
    name: s.company.ad,
    revision: s.revision,
    country,
    identityStatus: "unresolved",
    proposals: [],
    candidates: [],
    steps: [],
  };
  const observedAt = new Date().toISOString();
  const erp: Evidence = {
    kind: "erp",
    label: "Mevcut firma/kişi kaydı",
    record: id,
    observedAt,
  };
  const linked = await sourceEvidence(id, s, groups);
  item.sourceHighlights = linked.highlights;
  if (groups.includes("people")) {
    item.contacts = linked.people.map(person => ({
      name: person.name, title: person.title, source: {
        kind: "erp", label: "Aktarılan CRM kişi kaydı", observedAt, record: person.sourceRef,
      },
    }));
  }
  for (const alternative of linked.alternatives.filter(row => row.field !== "ilgili_kisi")) {
    if (!enabled.has(alternative.field)) continue;
    addProposal(item, alternative.field, alternative.value, alternative.before, {
      kind: "erp", label: "Aktarılan CRM kaynak kaydı", observedAt, record: alternative.sourceRef,
      note: "Kaynağın kayıt tarihi ve bilginin güncelliği ayrıca değerlendirilmelidir.",
    }, "review");
  }
  if (enabled.has("country_code") && !s.rawIdentity?.country_code && country)
    addProposal(item, "country_code", country, null, erp, "review");
  if (enabled.has("country_label") && !s.rawIdentity?.country_label && s.identity.country_label)
    addProposal(item, "country_label", s.identity.country_label, null, erp, "review");
  if (!groups.includes("contact") && !groups.includes("people")) {
    item.steps.push({ name: "erp", status: "done", detail: "Seçilen profil veya ürün/tedarik kapsamı ERP ve bağlı kaynak kayıtlarından okundu." });
    return item;
  }
  await onStep?.("customs");
  let matches: Awaited<ReturnType<typeof crmFirmaAdaylari>>["matches"] = [];
  try {
    const scan = await sources.customs(s.identity.legal_name || s.company.ad, country, [s.company.ad, ...s.identity.aliases]);
    matches = scan.matches;
    item.candidates = matches;
    item.steps.push({
      name: "customs",
      status: matches.length ? "done" : "not_found",
      detail: `${matches.length}${scan.hasMore ? "+" : ""} aday; ad eşleşmesi kimlik doğrulaması değildir.`,
    });
  } catch {
    item.steps.push({
      name: "customs",
      status: "error",
      detail: "GTİP havuzuna erişilemedi.",
    });
  }
  await onStep?.("contact_pool");
  let known: Awaited<ReturnType<typeof crmKnownContacts>> = [];
  try {
    const exact = matches.filter(
      (m) =>
        m.matchType === "exact" &&
        (!m.country || countryCode(m.country) === country),
    );
    known = await sources.contacts(
      [
        s.company.ad,
        s.identity.legal_name,
        ...s.identity.aliases,
        ...exact.map((m) => m.name),
      ],
      country,
    );
    item.steps.push({
      name: "contact_pool",
      status: known.some((k) => k.website || k.emails.length || k.phones.length)
        ? "done"
        : "not_found",
      detail: "Kayıtlı iletişimler ülke/unvan ve kaynaklarıyla kontrol edildi.",
    });
  } catch {
    item.steps.push({
      name: "contact_pool",
      status: "error",
      detail: "İletişim havuzuna erişilemedi.",
    });
  }
  for (const k of known) {
    const compatible =
      !!country &&
      k.matchedCountries.includes(country) &&
      normalizeName(k.companyName).length >= 5;
    if (compatible) item.identityStatus = "matched";
    else if (k.website || k.emails.length || k.phones.length)
      item.identityStatus = "review";
    const src: Evidence = {
      kind: "contact_pool",
      label: k.sources.join(", "),
      record: k.companyName,
      ...(k.sourceUrls[0] ? { url: k.sourceUrls[0] } : {}),
      observedAt: k.enrichedAt ?? observedAt,
      note: k.sourceUrls.length
        ? "Kaynak havuzundan okundu; kaynak güncelliği ayrıca incelenebilir."
        : "Dizin kaydı; doğrudan sayfa kaynağı/tarihi eksik.",
    };
    const confidence = compatible && k.sourceUrls.length ? "source" : "review";
    for (const [field, values] of [
      ["website_url", [k.website]],
      ["email", k.emails],
      ["telefon", k.phones],
      ["adres", [k.address]],
    ] as const)
      for (const v of enabled.has(field) ? values : [])
        addProposal(item, field, v, s.company[field], src, confidence);
    item.contacts ??= [];
    for (const person of k.people)
      if (person.fullName && groups.includes("people"))
        item.contacts.push({
          name: person.fullName,
          title: person.title,
          email: person.email,
          source: src,
        });
  }
  const missing = [
    "website_url",
    "email",
    "telefon",
    "adres",
    "ilgili_kisi",
  ].filter(
    (field) =>
      enabled.has(field as Field) && !textValue(s.company[field]) &&
      !item.proposals.some(
        (p) => p.field === field && p.confidence === "source" && p.source.url,
      ),
  );
  if (web && (missing.length || options.fullScan)) {
    await onStep?.("web");
    try {
      const found = await sources.web(
        s.identity.legal_name || s.company.ad,
        country,
        s.identity.domain ?? domainOf(known.find((k) => k.website)?.website),
        undefined,
        [...enabled].filter(field => ["email", "telefon", "website_url", "adres", "ilgili_kisi"].includes(field)),
        options.focus,
      );
      item.steps.push({
        name: "web",
        status: found.unavailable ? "error" : found.facts.length ? "done" : "not_found",
        detail: found.note || "Resmî web kaynakları kontrol edildi.",
        warning: found.warning,
      });
      for (const f of found.facts)
        if (enabled.has(f.field) && (options.fullScan || !textValue(s.company[f.field])))
          addProposal(
            item,
            f.field,
            f.value,
            s.company[f.field],
            f.source,
            "review",
          );
      if (found.facts.length) {
        item.identityStatus = "review";
        item.research = [
          {
            finding: `Resmî web araştırması: ${found.note || found.companyName}. Her alan kaynaklı önizlemede ayrıca incelenir.`,
            source: found.facts[0].source,
          },
        ];
      }
    } catch (e) {
      item.steps.push({
        name: "web",
        status: "error",
        detail: (e as Error).message,
      });
    }
  } else
    item.steps.push({
      name: "web",
      status: "skipped",
      detail: web
        ? "Alanlar mevcut kaynaklarda bulundu; internet adımı gerekmedi."
        : "Bu işte internet araştırması seçilmedi.",
    });
  // Multiple alternative values must be explicitly picked; never choose an arbitrary primary phone/email.
  for (const p of item.proposals)
    if (item.proposals.filter((v) => v.field === p.field).length > 1)
      p.selectedByDefault = false;
  return item;
}
export const summarize = (items: CompanyItem[]) => ({
  firms: items.length,
  proposals: items.reduce((n, i) => n + i.proposals.length, 0),
  matched: items.filter((i) => i.identityStatus === "matched").length,
  review: items.filter((i) => i.identityStatus === "review").length,
  errors: items.filter((i) => i.steps.some((s) => s.status === "error")).length,
  notFound: items.filter((i) => !i.proposals.length).length,
});
export async function processNextResearch(
  inspector: typeof inspectCompany = inspectCompany,
) {
  const job = await claimJob();
  if (!job) return false;
  try {
    if (job.kind === "customs_company_search") {
      const { counts } = await customsBatchSearch(job.actor_id, job.input.ids as string[]);
      await finishJob(job.id, { summary: counts });
      return true;
    }
    const items = job.result?.items ?? [];
    const ids = job.input.ids as string[];
    const groups = (job.input.groups ?? defaultResearchGroups) as ResearchGroup[];
    const selections = job.input.selection as {customerId:string; fields:Field[]}[] | undefined;
    const options = (id:string) => ({
      fullScan: job.input.fullScan === true || job.input.strategy==="refresh",
      focus: typeof job.input.focus === "string" ? job.input.focus : undefined,
      fields: selections?.find(s=>s.customerId===id)?.fields
    });
    const inspect:typeof inspector = async (id,web,tick,sources,selected) => {
      const opts=options(id);
      if (selections && !opts.fields?.length) throw Error("Firma kapsamı eksik.");
      try {
        const result=await inspector(id,web,tick,sources,selected,opts);
        if (opts.fields) {
          const fields=opts.fields;
          result.proposals=result.proposals.filter(p=>fields.includes(p.field));
          if (job.input.mode==="people") result.contacts=result.contacts?.map(p=>({...p,
            email:fields.includes("email")?p.email:undefined,phone:fields.includes("telefon")?p.phone:undefined}));
        }
        return result;
      } catch(error) {
        if (!selections) throw error;
        const prior=items.find(i=>i.customerId===id);
        const item:CompanyItem=prior ?? {customerId:id,code:"",name:"",country:null,revision:"",identityStatus:"unresolved",proposals:[],steps:[],candidates:[]};
        item.steps.push({name:web?"web":"kaynak",status:"error",detail:"Bu firma araştırılamadı. Yeniden deneyebilirsiniz."});
        item.webChecked=true;
        return item;
      }
    };
    for (const id of ids) {
      if (items.some((i) => i.customerId === id)) continue;
      const item = await inspect(id, false, async (step) =>
        jobStep(job.id, step, {
          items,
          summary: { ...summarize(items), total: ids.length },
        }),
        undefined, groups,
      );
      items.push(item);
      await jobStep(job.id, "next", {
        items,
        summary: { ...summarize(items), total: ids.length },
      });
    }
    // Complete the source-database pass for every firm before starting any internet research.
    if (job.input.web && groups.some(group => group === "contact" || group === "people"))
      for (let index = 0; index < items.length; index++) {
        if (items[index].webChecked) continue;
        items[index] = {
          ...(await inspect(items[index].customerId, true, async (step) =>
            jobStep(job.id, step, {
              items,
              summary: {
                ...summarize(items),
                total: ids.length,
                webChecked: items.filter((i) => i.webChecked).length,
              },
            }),
            undefined, groups,
          )),
          webChecked: true,
        };
        await jobStep(job.id, "web", {
          items,
          summary: {
            ...summarize(items),
            total: ids.length,
            webChecked: items.filter((i) => i.webChecked).length,
          },
        });
      }
    await finishJob(job.id, {
      items,
      summary: {
        ...summarize(items),
        webChecked: items.filter((i) => i.webChecked).length,
      },
    });
    return true;
  } catch (e) {
    await failJob(job.id, (e as Error).message);
    return true;
  }
}
let timer: ReturnType<typeof setInterval> | null = null,
  busy = false;
export function startCrmResearchWorker(log: (e: unknown) => void) {
  if (process.env.NODE_ENV === "test" || process.env.CRM_RESEARCH_WORKER_ENABLED === "0" || timer) return;
  timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await processNextResearch();
    } catch (e) {
      log(e);
    } finally {
      busy = false;
    }
  }, 2000);
  timer.unref();
}
export function stopCrmResearchWorker() {
  if (timer) clearInterval(timer);
  timer = null;
}
