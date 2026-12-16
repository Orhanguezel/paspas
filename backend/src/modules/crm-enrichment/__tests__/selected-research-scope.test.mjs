import { test } from "node:test";
import assert from "node:assert/strict";
import { planSelectedResearch } from "../selected-research-scope.ts";

const items = Array.from({ length: 20 }, (_, i) => ({
  customerId: String(i + 1), code: String(i + 1), name: `Firma ${i + 1}`,
  revision: "v1", country: i < 10 ? "AA" : null,
  identityStatus: i === 18 ? "review" : i === 19 ? "unresolved" : "matched",
  proposals: [], steps: [], candidates: [],
}));
const lists = [{ id: "A", items }, { id: "B", items: [items[0]] }];
const base = {
  lists, mode: "company", fields: ["email", "telefon"], strategy: "reuse",
  selectedIds: ["1", "1", "11", "19", "20", "21"],
};
const plan = overrides => planSelectedResearch({ ...base, ...overrides });
const ids = result => result.preview.map(row => row.customerId);
const source = { kind: "manual", label: "S1", observedAt: "2026-01-01" };
const prior = {
  ...items[0],
  proposals: [{
    id: "p", field: "email", before: null, value: "E1", source,
    confidence: "source", conflict: false, selectedByDefault: true,
  }],
};
const history = [{ items: [prior], summary: {} }];

test("20 firmada yalnız açık seçim ve doğrulanmış kimlik geçer", () => {
  const result = plan({});
  assert.deepEqual(ids(result), ["1", "11"]);
  assert.deepEqual(result.preview[0].listIds, ["A", "B"]);
  assert.deepEqual(result.preview[0].fields, base.fields);
  assert.deepEqual(ids(plan({ selectedIds: [], text: "Tümünü araştır" })), []);
  assert.deepEqual(ids(plan({ selectedIds: undefined, includeIds: ["1"] })), []);
  assert.deepEqual(ids(plan({ fields: [] })), []);
});

test("dahil ve hariç seçimi daraltır, temizleme listeyi ve kaynakları korur", () => {
  const before = structuredClone(lists);
  const filtered = plan({ includeIds: ["1", "2", "11"], excludeIds: ["11"] });
  assert.deepEqual(ids(filtered), ["1"]);
  assert.deepEqual(filtered.lists, before);
  assert.deepEqual(ids(plan({ includeIds: ["11"] })), ["11"]);
  const cleared = plan({ lists: filtered.lists, includeIds: [], excludeIds: [] });
  assert.deepEqual(ids(cleared), ["1", "11"]);
  assert.deepEqual(cleared.preview[0].listIds, ["A", "B"]);
  assert.deepEqual(lists, before);
});

test("çelişen kimlik veya revizyon filtreyle aşılmaz", () => {
  for (const change of [{ identityStatus: "review" }, { revision: "v2" }]) {
    const other = { id: "C", items: [{ ...items[0], ...change }] };
    assert.deepEqual(ids(plan({ lists: [...lists, other] })), ["11"]);
  }
});

test("önceki sonuç kaynağıyla kullanılır, geçmiş seçimi genişletmez", () => {
  const result = plan({ history });
  assert.deepEqual(ids(result), ["11"]);
  assert.deepEqual(result.reused[0].items, [prior]);
  assert.deepEqual(plan({ history, selectedIds: ["11"] }).reused, []);
  const stale = [{ items: [{ ...prior, revision: "v0" }], summary: {} }];
  assert.deepEqual(ids(plan({ history: stale })), ["1", "11"]);
});

test("yalnız eksikler açık boşluğu işler, bilinen ve belirsiz alanları atlar", () => {
  const result = plan({
    history, strategy: "missing", fields: ["email", "telefon", "domain", "adres"],
    current: [{ customerId: "1", revision: "v1", values: {
      email: null, telefon: " ", domain: "D1",
    } }],
  });
  assert.deepEqual(ids(result), ["1"]);
  assert.deepEqual(result.preview[0].fields, ["telefon"]);
  assert.deepEqual(ids(plan({ strategy: "missing" })), []);
});

test("yeniden araştırma sadece istenen alanları tek kez planlar", () => {
  const result = plan({ history, strategy: "refresh", fields: ["telefon", "telefon"] });
  assert.deepEqual(ids(result), ["1", "11"]);
  assert.deepEqual(result.preview[0].fields, ["telefon"]);
  assert.deepEqual(result.preview[0].mode, "company");
});

test("yetkili modu firma iletişimini yetkili verisi saymaz", () => {
  const options = { mode: "people", fields: ["ilgiLi", "ilgili_kisi", "website_url", "email"], history };
  const result = plan(options);
  assert.deepEqual(ids(result), ["1", "11"]);
  assert.deepEqual(result.preview[0].fields, ["ilgili_kisi", "email"]);
  assert.equal(result.preview[0].mode, "people");
  const people = { ...prior, contacts: [{ name: "K1", source }] };
  assert.deepEqual(ids(plan({ ...options, history: [{ items: [people], summary: {} }] })), ["11"]);
  assert.deepEqual(ids(plan({ fields: ["ilgili_kisi"] })), []);
});
