import assert from "node:assert/strict";
import { test } from "node:test";

import { normalizeYeterlilik } from "../integrations/shared/erp/stoklar.types";
import { operasyonelYmKalemi, receteGrubunaGoreSirala } from "./recete-grup-sirasi";

test("ürün reçetesi grup sırası kayıt sırasını ve eşit grupları korur", () => {
  const groups = [
    null, "Çember", "Etiket Barkod", "Koli Etiketi", "Koli", "Kutu", "Askı",
    "Poşet", "Kartela", "Arma", "Klips", "Şaft", "Granül", " Opr_YM ",
    "GRANÜL", "Barkod Etiketi", "tanımsız", " ", undefined, "Paspas Poşeti",
  ];
  const rows = Object.freeze(groups.map((grup, sira) => Object.freeze({ grup, sira })));
  const displayed = receteGrubunaGoreSirala(rows, (row) => row.grup);

  assert.deepEqual(displayed.map((row) => row.sira), [
    13, 12, 14, 11, 10, 9, 8, 7, 19, 6, 5, 4, 3, 2, 15, 1, 0, 16, 17, 18,
  ]);
  assert.deepEqual(rows.map((row) => row.grup), groups);
});

test("yeterlilik yanıtı eski alanlarla uyumlu kalır ve operasyonel yarı mamulleri ayırır", () => {
  const { kalemler } = normalizeYeterlilik({
    kalemler: [
      { malzemeId: "kutu", malzemeUrunGrubu: "Kutu", gerekliMiktar: 2, mevcutStok: 5 },
      { malzemeId: "ym-grup", malzemeUrunGrubu: "Opr_YM" },
      { malzemeId: "ym-kategori", malzemeKategori: "operasyonel_ym" },
      { malzemeId: "eski" },
      { malzemeId: "granul", malzemeUrunGrubu: "Granül" },
    ],
  });
  const displayed = receteGrubunaGoreSirala(
    kalemler.filter((kalem) => !operasyonelYmKalemi(kalem)),
    (kalem) => kalem.malzemeUrunGrubu,
  );

  assert.deepEqual(displayed.map((kalem) => kalem.malzemeId), ["granul", "kutu", "eski"]);
  assert.equal(displayed[1].gerekliMiktar, 2);
  assert.equal(displayed[1].mevcutStok, 5);
  assert.equal(displayed[2].malzemeUrunGrubu, null);
});
