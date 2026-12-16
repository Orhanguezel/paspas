import { createHash } from "node:crypto";

const columns = {
  name: "name", title: "title", email: "email", phone: "phone",
  whatsapp: "whatsapp_phone", linkedin: "linkedin_url", source: "source_ref", note: "note",
} as const;
type Field = keyof typeof columns;
const fields = Object.keys(columns) as Field[];
const identities = ["name", "email", "linkedin"] as const;
type Values = Partial<Record<Field, string>>;
export type ContactInput = Values & { customerId: string; contactId?: string };
type Person = { id: string; customer_id: string; whatsapp_enabled?: number | null } &
  Partial<Record<(typeof columns)[Field], string | null>>;
export type ContactSnapshot = {
  company: { id: string; kod?: string; ad?: string; email?: string | null };
  revision: string;
  contacts: readonly Person[];
};
type Change = { field: Field; before: string | null; value: string };
export type ContactApproval = Change & { customerId: string; contactId: string; revision: string };
export type ContactProposal = {
  id: string; contactId: string | null; action: "create" | "update"; changes: Change[];
};
type Review = { row: number; reason: string; field?: Field; confirmation?: ContactApproval };
type Entry = { row: number; values: Values; matches: Set<Person>; target?: string; invalidTarget: boolean };

function validId(id: unknown): id is string {
  return typeof id === "string" && /^[\w-]{1,36}$/.test(id);
}

function profile(value: string) {
  const match = /^(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/([\p{L}\p{N}_-]+)\/?(?:[?#]\S*)?$/iu.exec(value);
  return match ? "https://www.linkedin.com/in/" + match[1].toLowerCase() : "";
}

function comparable(field: Field, raw: string) {
  const value = raw.normalize("NFC").trim().replace(/\s+/gu, " ");
  if (field === "name")
    return value.toLocaleLowerCase("tr").replace(/ı/g, "i");
  if (field === "email") return value.toLowerCase().replace(/i\u0307/g, "i");
  if (field === "linkedin") return profile(value) || value;
  if (field === "phone" || field === "whatsapp") return value.replace(/[ ()-]/g, "");
  return value;
}

function read(person: Person, field: Field) {
  if (field === "whatsapp" && !person.whatsapp_phone && Number(person.whatsapp_enabled) === 1)
    return person.phone ?? null;
  return person[columns[field]] ?? null;
}

function parseValues(input: Record<string, unknown>, companyEmail?: string | null) {
  const values: Values = {};
  if (Object.keys(input).some(k => !["customerId", "contactId", ...fields].includes(k))) return;
  for (const field of fields) {
    const raw = input[field];
    if (raw === undefined) continue;
    if (typeof raw !== "string" || !raw.trim() || raw.length > 2000) return;
    let value = raw.trim().normalize("NFC");
    if (field === "name") {
      value = value.replace(/\s+/gu, " ");
      if (!/\p{L}.*\p{L}/u.test(value) || /[@;,|]/.test(value)) return;
    }
    if (field === "email") {
      value = comparable(field, value);
      if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[a-z]{2,}$/i.test(value) ||
          /^(info|contact|office|sales|support|hello|admin|iletisim|iletişim|satis|satış|destek|genel|muhasebe)(?:[+._-].*)?@/i.test(value) ||
          (companyEmail ?? "").split(/[\s,;]+/).some(e => comparable(field, e) === value)) return;
    }
    if (field === "linkedin") {
      value = profile(value);
      if (!value) return;
    }
    if (field === "phone" || field === "whatsapp") {
      value = comparable(field, value);
      if (!/^\+?\d{7,15}$/.test(value) || (field === "whatsapp" && !/^\+[1-9]/.test(value))) return;
    }
    values[field] = value;
  }
  return values;
}

function keys(values: Values) {
  return identities.flatMap(field => values[field] ? [field + ":" + comparable(field, values[field])] : []);
}

// Link all rows before emitting anything. A later bridge between two people
// must invalidate even the earliest row in the connected group.
function groups(entries: Entry[]) {
  const owner = new Map<string, number>();
  const parents = entries.map((_, i) => i);
  function root(i: number) {
    while (parents[i] !== i) {
      parents[i] = parents[parents[i]];
      i = parents[i];
    }
    return i;
  }
  entries.forEach(({ values, matches }, i) => {
    for (const key of [...keys(values), ...Array.from(matches, p => "id:" + p.id)]) {
      const previous = owner.get(key);
      if (previous !== undefined) parents[root(i)] = root(previous);
      owner.set(key, i);
    }
  });
  const result = new Map<number, Entry[]>();
  entries.forEach((entry, i) => {
    const id = root(i);
    if (!result.has(id)) result.set(id, []);
    result.get(id)!.push(entry);
  });
  return result.values();
}

function planCompany(state: ContactSnapshot, rows: { row: number; input: ContactInput }[],
  approvals: readonly ContactApproval[], review: Review[]) {
  const { company, revision, contacts } = state;
  const customerId = company.id;
  const index = new Map<string, Person[]>();
  for (const p of contacts) {
    for (const key of ["id:" + p.id, ...keys({
      name: p.name ?? "", email: p.email ?? "", linkedin: p.linkedin_url ?? "",
    })]) {
      if (!index.has(key)) index.set(key, []);
      index.get(key)!.push(p);
    }
  }
  const entries: Entry[] = [];
  for (const { row, input } of rows) {
    const values = parseValues(input, company.email);
    const target = input.contactId;
    if (!values || (target !== undefined && !validId(target)) ||
        (!target && !keys(values).length)) {
      review.push({ row, reason: "invalid_input" });
      continue;
    }
    const explicit = target ? index.get("id:" + target) ?? [] : [];
    const matches = new Set([...explicit, ...keys(values).flatMap(k => index.get(k) ?? [])]);
    entries.push({ row, values, matches, target, invalidTarget: !!target && explicit.length !== 1 });
  }

  const contactProposals: ContactProposal[] = [];
  for (const group of groups(entries)) {
    const people = new Set(group.flatMap(e => [...e.matches]));
    const [person] = people;
    const values: Values = {};
    let conflict = people.size > 1 || group.some(e => e.invalidTarget);
    for (const entry of group) {
      for (const field of fields) {
        const value = entry.values[field];
        if (!value) continue;
        const prior = values[field];
        if (prior && comparable(field, prior) !== comparable(field, value)) conflict = true;
        values[field] = prior ?? value;
      }
    }
    const flag = (reason: string, field?: Field) => {
      for (const { row } of group) review.push({ row, reason, field });
    };
    if (conflict || (!person && !values.name)) {
      flag(conflict ? "conflicting_identity_or_values" : "missing_name");
      continue;
    }
    const changes: Change[] = [];
    let unresolved = false;
    for (const field of fields) {
      const value = values[field];
      if (!value) continue;
      const before = person ? read(person, field) : null;
      if (before && comparable(field, before) === comparable(field, value)) continue;
      if (before?.trim() && !approvals.some(a => a?.customerId === customerId &&
          a.contactId === person?.id && a.revision === revision && a.field === field &&
          a.before === before && a.value === value)) {
        for (const {row} of group) review.push({row,reason:"approval_required",field,
          confirmation:{customerId,contactId:person!.id,revision,field,before,value}});
        if (identities.some(key => key === field) &&
            group.some(entry => entry.values[field] && !entry.target)) unresolved = true;
        continue;
      }
      changes.push({ field, before, value });
    }
    if (unresolved || !changes.length) continue;
    const contactId = person?.id ?? null;
    const id = createHash("sha256").update(JSON.stringify([customerId, revision, contactId, changes])).digest("hex");
    contactProposals.push({ id, contactId, action: person ? "update" : "create", changes });
  }
  return { customerId, code: company.kod, name: company.ad, revision,
    identityStatus: "review" as const, proposals: [], candidates: [], steps: [], contactProposals };
}

function findState(states: readonly ContactSnapshot[], id: string) {
  const found = states.filter(s => s.company.id === id);
  const state = found[0];
  if (found.length !== 1 || !state.revision?.trim() ||
      state.contacts.some(p => p.customer_id !== id || !validId(p.id)) ||
      new Set(state.contacts.map(p => p.id)).size !== state.contacts.length) return;
  return state;
}

export function planContactsPreview(states: readonly ContactSnapshot[],
  input: ContactInput | readonly ContactInput[], approvals: readonly ContactApproval[] = []) {
  const review: Review[] = [];
  const batches = new Map<string, { row: number; input: ContactInput }[]>();
  const rows: readonly ContactInput[] = Array.isArray(input) ? input : [input as ContactInput];
  rows.forEach((entry, i) => {
    const row = i + 1;
    if (!validId(entry?.customerId)) {
      review.push({ row, reason: "invalid_customer" });
      return;
    }
    if (!batches.has(entry.customerId)) batches.set(entry.customerId, []);
    batches.get(entry.customerId)!.push({ row, input: entry });
  });
  const items = [];
  for (const [id, batch] of batches) {
    const state = findState(states, id);
    if (state) items.push(planCompany(state, batch, approvals, review));
    else for (const { row } of batch) review.push({ row, reason: "invalid_snapshot" });
  }
  return { items, review, summary: { companies: items.length,
    contacts: items.reduce((n, item) => n + item.contactProposals.length, 0) } };
}

export function requireFreshContacts(plan: ReturnType<typeof planContactsPreview>,
  states: readonly ContactSnapshot[]) {
  for (const item of plan.items) {
    if (!item.revision || findState(states, item.customerId)?.revision !== item.revision)
      throw Error("Firma veya yetkililer değişti. Önizlemeyi yeniden inceleyin.");
  }
}

export { columns as contactColumns };
