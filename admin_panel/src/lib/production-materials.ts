import type { YeterlilikKalemDto } from "../integrations/shared/erp/stoklar.types";
import type { UretimEmriDto } from "../integrations/shared/erp/uretim_emirleri.types";
import { operasyonelYmKalemi, receteGrubunaGoreSirala } from "./recete-grup-sirasi";

export type MaterialStage = "product" | "component" | "extrusion";

export function recipeRequest(productId: string, quantity: number, recipe?: string | null) {
  return { urunId: productId, miktar: quantity, receteId: recipe || undefined, view: "production" as const };
}

export function productionRequest(orders: UretimEmriDto[], sets: number) {
  const productId = orders[0].mamulUrunId || orders[0].urunId;
  const direct = orders.find(o => o.urunId === productId && o.receteId);
  return recipeRequest(productId, sets, direct?.receteId);
}

function granule(item: YeterlilikKalemDto) {
  return /^(granül|granul)$/iu.test(item.malzemeUrunGrubu?.trim() ?? "");
}

export function materialRows(lines: readonly YeterlilikKalemDto[], stage: MaterialStage) {
  const grouped = new Map<string, YeterlilikKalemDto>();
  for (const line of lines) {
    if (stage === "product" && (operasyonelYmKalemi(line) || granule(line))) continue;
    if (stage === "component" && !granule(line)) continue;
    if (stage === "extrusion" && line.malzemeKategori !== "hammadde") continue;
    const prev = grouped.get(line.malzemeId);
    const required = (prev?.gerekliMiktar ?? 0) + line.gerekliMiktar;
    const notes = new Set([prev?.aciklama, line.aciklama].filter(Boolean));
    grouped.set(line.malzemeId, {
      ...line, gerekliMiktar: required, aciklama: Array.from(notes).join(" · "),
      eksikMiktar: Math.max(0, required - line.mevcutStok),
    });
  }
  const rows = [...grouped.values()].sort((a,b) => Number(b.eksikMiktar > 0) - Number(a.eksikMiktar > 0));
  return receteGrubunaGoreSirala(rows, row => row.malzemeUrunGrubu);
}

export function componentRequests(orders: UretimEmriDto[], lines: readonly YeterlilikKalemDto[]) {
  const direct = orders.filter(o => o.urunId !== o.mamulUrunId && o.durum !== "iptal");
  if (direct.length) return direct.map(o => ({
    id: o.id, label: o.urunKod || o.emirNo, params: recipeRequest(o.urunId, o.planlananMiktar, o.receteId),
  }));
  const materials = new Map<string, { quantity: number; label: string }>();
  for (const item of lines.filter(operasyonelYmKalemi)) {
    const id = item.malzemeId;
    materials.set(id, { quantity: item.gerekliMiktar + (materials.get(id)?.quantity ?? 0), label: item.malzemeKod });
  }
  return Array.from(materials, ([id, row]) => ({ id, label: row.label, params: recipeRequest(id, row.quantity) }));
}
