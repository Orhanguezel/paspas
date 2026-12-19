import type { Candidate } from "@/integrations/endpoints/admin/erp/crm_enrichment.endpoints";

export type ResearchRow = Pick<Candidate, "id" | "kod" | "ad" | "country_label" | "domain" | "research_count">;
export const emptyResearchFilters = { include: "", exclude: "", country: "", domain: "", status: "all" };
export type ResearchFilters = typeof emptyResearchFilters;

const normalized = (value: string) => value.trim().toLocaleLowerCase("tr-TR").replaceAll("ı", "i");

export function researchScope(rows: readonly ResearchRow[], ids: readonly string[], filters: ResearchFilters) {
  const selectedIds = new Set(ids);
  const include = normalized(filters.include);
  const exclude = normalized(filters.exclude);
  const domain = normalized(filters.domain);
  const visible = rows.filter(row => {
    if (filters.country && row.country_label?.trim() !== filters.country) return false;
    if (domain && !normalized(row.domain ?? "").includes(domain)) return false;
    if (filters.status === "selected" && !selectedIds.has(row.id)) return false;
    if (filters.status === "known" && !(row.research_count > 0)) return false;
    if (filters.status === "new" && row.research_count !== 0) return false;
    const term = normalized([row.ad, row.kod, row.country_label, row.domain].join(" "));
    return term.includes(include) && (!exclude || !term.includes(exclude));
  });
  const selected = visible.filter(row => selectedIds.has(row.id));
  const all = visible.length > 0 && selected.length === visible.length;
  return { visible, selected, all, selectedIds };
}

export function toggleVisibleCompanies(ids: string[], rows: ResearchRow[], remove: boolean) {
  const visible = new Set(rows.map(row => row.id));
  return remove ? ids.filter(id => !visible.has(id)) : [...new Set([...ids, ...visible])];
}
