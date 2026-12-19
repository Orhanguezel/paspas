import { expect, it } from "vitest";
import { emptyResearchFilters, researchScope, toggleVisibleCompanies } from "@/lib/research-filters";

const rows = Array.from({ length: 21 }, (_, i) => ({
  id: String(i), kod: "T-" + i, ad: (i % 2 ? "Örnek" : "İmalat") + " " + i,
  country_label: i < 10 ? "A" : "AB", domain: i === 3 ? null : "test" + i + ".invalid",
  research_count: i % 2,
}));

it("2d974e6e | ülke tam eşleşir, hariç tutma seçimi daraltır, doğrudan seçim korunur", () => {
  const ids = ["0", "1", "10"];
  const before = structuredClone(rows);
  const filters = { ...emptyResearchFilters, include: "imalat", country: "A", exclude: "test2.invalid" };
  const subset = researchScope(rows, ids, filters);
  expect(subset.visible.map(row => row.id)).toEqual(["0", "4", "6", "8"]);
  expect(subset.selected.map(row => row.id)).toEqual(["0"]);
  expect(researchScope(rows, ids, emptyResearchFilters).selected.map(row => row.id)).toEqual(ids);
  expect(rows).toEqual(before);
});

it("2d974e6e | alan adı ve araştırma durumu birlikte uygulanır, eksik alan adı varsayılmaz", () => {
  const scope = researchScope(rows, ["1", "2", "3"], {
    ...emptyResearchFilters, domain: "INVALID", status: "known",
  });
  expect(scope.selected.map(row => row.id)).toEqual(["1"]);
  expect(researchScope(rows, [], { ...emptyResearchFilters, status: "selected" }).visible).toHaveLength(0);
});

it("2d974e6e | görünür toplu seçimi kaldırmak gizli seçimleri korur, pilot sayısı sınır olmaz", () => {
  const visible = researchScope(rows, [], { ...emptyResearchFilters, status: "new" }).visible;
  const ids = toggleVisibleCompanies(["1", "0"], visible, false);
  expect(ids).toHaveLength(12);
  expect(toggleVisibleCompanies(ids, visible, true)).toEqual(["1"]);
  expect(toggleVisibleCompanies(ids, rows, false)).toHaveLength(21);
});
