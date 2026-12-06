import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { normalizeReceteKalem } from "../../../../../integrations/shared/erp/receteler.types";
import { parseReceteMiktar } from "./recete-miktar";

test("reçete miktarı eski kayıtları ve virgülle girilen kesirleri sayıya dönüştürür", () => {
  for (const [stored, typed, expected] of [
    ["0.1660", "0,166", 0.166],
    ["0.3330", "0,333", 0.333],
    ["0.0001", "0,0001", 0.0001],
    [2, "2", 2],
  ] as const) {
    const row = normalizeReceteKalem({ miktar: stored });
    assert.equal(parseReceteMiktar(String(row.miktar)), expected);
    assert.equal(parseReceteMiktar(typed), expected);
  }
  for (const invalid of ["", "0,", "1,2.3", "-1", "Infinity", "0x10"]) {
    assert.equal(parseReceteMiktar(invalid), 0);
  }
});

test("düzenleme ve taslak aynı başlıkları ve oksuz miktar alanını kullanır", () => {
  const source = readFileSync(new URL("./urun-form.tsx", import.meta.url), "utf8");
  const table = source.slice(source.indexOf("function ReceteTable("), source.indexOf("function DraftReceteSection("));
  const picker = source.slice(source.indexOf("function MalzemeCombobox("), source.indexOf("function createReceteRow("));

  assert.equal(source.match(/<ReceteTable\b/g)?.length, 2);
  assert.equal(table.match(/<thead>/g)?.length, 1);
  assert.equal(table.match(/<th scope="col"/g)?.length, 5);
  assert.match(table, /overflow-x-auto/);
  assert.match(table, /type="text"\s+inputMode="decimal"/);
  assert.match(source, /activeTab === "recete" \? \{ "--panel-sheet-width"/);
  assert.match(picker, /whitespace-normal/);
  assert.match(picker, /<CommandInput\b/);
  assert.doesNotMatch(picker, /ChevronsUpDown/);
});
