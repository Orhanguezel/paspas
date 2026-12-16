import type { CompanyItem, Field, ImportCandidate, JobResult } from "./types";

type Mode = "company" | "people";
type LoadedList = { id: string; items: readonly CompanyItem[] };
type CurrentValues = {
  customerId: string;
  revision: string;
  mode?: Mode;
  values: Readonly<ImportCandidate["current"]>;
};

export type SelectedResearchScope = {
  lists: readonly LoadedList[];
  selectedIds?: readonly string[];
  includeIds?: readonly string[];
  excludeIds?: readonly string[];
  mode: Mode;
  fields: readonly Field[];
  strategy: "reuse" | "missing" | "refresh";
  history?: readonly JobResult[];
  current?: readonly CurrentValues[];
};

type Target = {
  customerId: string;
  revision: string;
  listIds: string[];
  mode: Mode;
};

const allowedFields: Record<Mode, readonly Field[]> = {
  company: ["email", "telefon", "website_url", "adres", "country_code",
    "country_label", "legal_name", "domain"],
  people: ["ilgili_kisi", "email", "telefon"],
};

function knownFields(item: CompanyItem, mode: Mode): Set<Field> {
  const known = new Set<Field>();
  for (const proposal of item.proposals) {
    // Company email and phone proposals do not identify a particular person.
    if ((proposal.field === "ilgili_kisi") === (mode === "people") &&
        proposal.value.trim()) known.add(proposal.field);
  }
  if (mode === "people") {
    for (const contact of item.contacts ?? []) {
      if (!contact.name.trim()) continue;
      known.add("ilgili_kisi");
      if (contact.email?.trim()) known.add("email");
      if (contact.phone?.trim()) known.add("telefon");
    }
  }
  if (mode === "company" && item.country?.trim()) known.add("country_label");
  return known;
}

// Absence of a proposal is not evidence that the stored field is blank.
function explicitlyBlank(rows: CurrentValues[], field: Field): boolean {
  return rows.length > 0 && rows.every(({ values }) => {
    const value = values[field];
    return value === null || (typeof value === "string" && !value.trim());
  });
}

export function planSelectedResearch(scope: SelectedResearchScope) {
  const { lists, mode, strategy } = scope;
  const preview: (Target & { fields: Field[] })[] = [];
  const reused: (Target & { items: CompanyItem[] })[] = [];
  const result = { lists, preview, reused };
  if ((mode !== "company" && mode !== "people") ||
      !["reuse", "missing", "refresh"].includes(strategy) ||
      !Array.isArray(scope.selectedIds)) return result;

  const fields = [...new Set(scope.fields)].filter(field => allowedFields[mode].includes(field));
  if (!fields.length) return result;

  const include = new Set(scope.includeIds);
  const exclude = new Set(scope.excludeIds);
  const selected = new Set(scope.selectedIds);
  const grouped = new Map<string, { sources: Set<string>; rows: CompanyItem[] }>();
  for (const list of lists) {
    for (const item of list.items) {
      const id = item.customerId;
      if (!id.trim() || !selected.has(id) || exclude.has(id) ||
          (include.size && !include.has(id))) continue;
      const group = grouped.get(id) ?? { sources: new Set<string>(), rows: [] as CompanyItem[] };
      group.sources.add(list.id);
      group.rows.push(item);
      grouped.set(id, group);
    }
  }

  const previous = new Map<string, CompanyItem[]>();
  for (const job of scope.history ?? []) {
    for (const item of job.items ?? []) {
      if (!grouped.has(item.customerId) || item.identityStatus !== "matched") continue;
      const records = previous.get(item.customerId) ?? [];
      records.push(item);
      previous.set(item.customerId, records);
    }
  }

  for (const [customerId, { sources, rows }] of grouped) {
    const revision = rows[0].revision;
    if (!revision.trim() || rows.some(row =>
      row.identityStatus !== "matched" || row.revision !== revision)) continue;

    const target = { customerId, revision, listIds: [...sources], mode };
    const records = (previous.get(customerId) ?? []).filter(item => item.revision === revision);
    const relevant = [...new Set([...records, ...rows])].filter(item => mode === "people"
      ? item.contacts !== undefined || knownFields(item, mode).size > 0
      : item.proposals.some(p => p.field !== "ilgili_kisi") ||
        !!item.research?.length || !!item.companyFields?.length ||
        !!item.companyFindings?.length || item.webChecked === true);

    if (strategy !== "refresh" && relevant.length) {
      reused.push({ ...target, items: relevant });
      if (strategy === "reuse") continue;
    }

    let requested = fields;
    if (strategy === "missing") {
      const current = (scope.current ?? []).filter(row =>
        row.customerId === customerId && row.revision === revision &&
        (row.mode ?? "company") === mode);
      const known = new Set([...rows, ...records].flatMap(item => [...knownFields(item, mode)]));
      requested = fields.filter(field => !known.has(field) && explicitlyBlank(current, field));
    }
    if (requested.length) preview.push({ ...target, fields: [...requested] });
  }
  return result;
}
