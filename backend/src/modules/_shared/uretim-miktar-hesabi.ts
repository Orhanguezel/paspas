export type MiktarHesabi = {
  baskiCarpani: number;
  hedefTakim: number;
  uretilenTakim: number;
  kalanTakim: number;
  hedefBaski: number;
  uretilenBaski: number;
  kalanBaski: number;
  saniyeBaski: number;
  kalanSureSaniye: number;
  hesaplanabilir: boolean;
  kaynak: string;
};
export type QuantityInput = {
  plan: number;
  produced: number;
  operationUnit: string | null;
  targetUnit: string | null;
  linkedTarget: number;
  cycleSeconds: number;
  entries: Array<{ unit: string; net: number }>;
};
export function normalizeProductionQuantity(input: QuantityInput): {
  produced: number;
  basis?: MiktarHesabi;
  unknown?: string;
} {
  const same = (a: number, b: number) => Math.abs(a - b) < 0.0001;
  if (input.operationUnit !== "adet" || input.targetUnit !== "takim" || !(input.linkedTarget > 0))
    return { produced: input.produced };
  const factor = input.plan / input.linkedTarget;
  if (!(factor > 1) || !same(factor, Math.round(factor))) return { produced: input.produced };
  const raw = input.entries.reduce((n, e) => n + e.net, 0);
  const converted = input.entries.reduce((n, e) => n + e.net * (e.unit === "takim" ? factor : 1), 0);
  const knownUnits = input.entries.every((e) => e.unit === "takim" || e.unit === "adet");
  const consistent = knownUnits && (same(input.produced, raw) || same(input.produced, converted));
  const produced = consistent ? (same(input.produced, converted) ? input.produced : converted) : input.produced;
  const basis: MiktarHesabi = {
    baskiCarpani: factor,
    hedefTakim: input.linkedTarget,
    uretilenTakim: produced / factor,
    kalanTakim: Math.max(0, (input.plan - produced) / factor),
    hedefBaski: input.plan,
    uretilenBaski: produced,
    kalanBaski: Math.max(0, input.plan - produced),
    saniyeBaski: input.cycleSeconds,
    kalanSureSaniye: Math.max(0, input.plan - produced) * input.cycleSeconds,
    hesaplanabilir: consistent,
    kaynak: "Sipariş bağlantısındaki takım hedefi ve birimli günlük üretim kayıtları",
  };
  return {
    produced,
    basis,
    ...(!consistent ? { unknown: "Üretim toplamı ile birimli günlük kayıtlar uyuşmuyor; kalan süre belirsiz." } : {}),
  };
}
