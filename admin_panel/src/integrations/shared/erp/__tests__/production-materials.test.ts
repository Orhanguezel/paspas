import { describe, expect, it } from "vitest";
import { normalizeUretimEmri } from "../uretim_emirleri.types";
import { normalizeYeterlilik } from "../stoklar.types";
import { productionRequest, componentRequests, materialRows } from "@/lib/production-materials";

const right = normalizeUretimEmri({ id: "1", urunId: "R", urunKod: "R", mamulUrunId: "P", planlananMiktar: 20 });
const left = normalizeUretimEmri({ id: "2", urunId: "L", urunKod: "L", mamulUrunId: "P", receteId: "L1", planlananMiktar: 20 });
const lines = normalizeYeterlilik({ kalemler: [
  { malzemeId: "R", malzemeKategori: "operasyonel_ym", gerekliMiktar: 20 },
  { malzemeId: "L", malzemeUrunGrubu: "Opr_YM", gerekliMiktar: 20 },
  { malzemeId: "box", malzemeUrunGrubu: "Koli", gerekliMiktar: 3, toplamStok: 5, rezerveStok: 1, mevcutStok: 4 },
  { malzemeId: "box", malzemeUrunGrubu: "Koli", gerekliMiktar: 2, toplamStok: 5, rezerveStok: 1, mevcutStok: 4 },
  { malzemeId: "G", malzemeUrunGrubu: "Granül", birim: "kg", gerekliMiktar: 23, stokTakipAktif: false },
]}).kalemler;

describe("Production material levels", () => {
  it("uses a single finished product query, ignoring linked component recipe IDs", () => {
    expect(productionRequest([left,right], 10)).toEqual({urunId:"P", miktar:10, receteId:undefined, view:"production"});
    expect(productionRequest([right], 20).urunId).toBe("P");
    expect(componentRequests([right,left],lines).map(x=>[x.params.urunId,x.params.miktar,x.params.receteId]))
      .toEqual([["R",20,undefined],["L",20,"L1"]]);
  });
  it("preserves explicit finished recipes and reads manual components from the direct recipe", () => {
    const manual = {...right, urunId:"P",receteId:"P1"};
    expect(productionRequest([manual],20).receteId).toBe("P1");
    expect(componentRequests([manual], lines).map(r=>r.params.urunId)).toEqual(["R","L"]);
  });
  it("sums direct packaging once and never deducts an existing reservation twice", () => {
    expect(materialRows(lines,"product")).toMatchObject([{malzemeId:"box",gerekliMiktar:5,mevcutStok:4,eksikMiktar:1}]);
  });
  it("shows untracked granule demand without inventing a stock balance", () => {
    expect(materialRows(lines,"component")).toMatchObject([{malzemeId:"G",birim:"kg",gerekliMiktar:23,stokTakipAktif:false}]);
  });
  it("restricts extrusion to direct raw inputs", () => {
    const inputs=normalizeYeterlilik({kalemler:[{malzemeId:"raw",malzemeKategori:"hammadde",gerekliMiktar:2}]}).kalemler;
    expect(materialRows([...inputs,...lines],"extrusion").map(r=>r.malzemeId)).toEqual(["raw"]);
  });
});
