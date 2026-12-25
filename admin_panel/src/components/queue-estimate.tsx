import type { MiktarHesabi } from "@/integrations/shared/erp/uretim-miktar.types";
type Props = {
  miktarHesabi?: MiktarHesabi;
  tahminiKalanBaslangic?: string | null;
  compact?: boolean;
  tahminiBaslangic?: string | null;
  tahminiBitis?: string | null;
  tahminAciklama?: string;
  sureAsildi?: boolean;
};
const fmt = (v: string) =>
  new Date(v).toLocaleString("tr-TR", {
    timeZone: "Europe/Istanbul",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
export function QueueEstimate(p: Props) {
  if (!p.tahminAciklama) return null;
  return (
    <details className="mt-2 text-sm text-muted-foreground">
      <summary className="cursor-pointer">Hesap ayrıntıları</summary>
      <div className="mt-2 space-y-2">
        <p>
          Kalan iş başlangıcı:{" "}
          {(p.tahminiKalanBaslangic ?? p.tahminiBaslangic)
            ? fmt((p.tahminiKalanBaslangic ?? p.tahminiBaslangic)!)
            : "Belirsiz"}
        </p>
        {p.sureAsildi && <p>Kaydedilmiş planın süresi aşıldı.</p>}
        {p.miktarHesabi?.hesaplanabilir && (
          <p>
            {p.miktarHesabi.baskiCarpani} baskı = 1 takım · Kalan {p.miktarHesabi.kalanBaski.toLocaleString("tr-TR")}{" "}
            baskı · {p.miktarHesabi.saniyeBaski} sn/baskı · Net üretim süresi:{" "}
            {(p.miktarHesabi.kalanSureSaniye / 3600).toLocaleString("tr-TR", { maximumFractionDigits: 2 })} saat
          </p>
        )}
        <p>{p.tahminAciklama}</p>
      </div>
    </details>
  );
}
export function ForecastEnd({ value, compact = false, grouped = false }: { value?: string | null; compact?: boolean; grouped?: boolean }) {
  return (
    <div className={compact ? "flex flex-wrap items-baseline gap-x-2" : "space-y-1"}>
      <p className={grouped ? "text-sm text-muted-foreground md:sr-only" : "text-sm text-muted-foreground"}>Planlanan Bitiş</p>
      <p className="text-base font-semibold tabular-nums">{value ? fmt(value) : "Bitiş belirsiz"}</p>
    </div>
  );
}
type QuantityItem = {
  miktarHesabi?: MiktarHesabi;
  planlananMiktar: number;
  uretilenMiktar: number;
  birim?: string;
  cevrimSuresiSn?: number;
  montaj?: boolean;
};
export function quantityValues(item: QuantityItem) {
  const q = item.miktarHesabi?.hesaplanabilir ? item.miktarHesabi : null;
  const unit = q ? "takım" : (item.birim ?? (item.montaj ? "takım" : item.cevrimSuresiSn ? "baskı" : "adet"));
  const target = q?.hedefTakim ?? item.planlananMiktar,
    produced = q?.uretilenTakim ?? item.uretilenMiktar,
    remaining = q?.kalanTakim ?? Math.max(0, target - produced);
  return { unit, target, produced, remaining };
}
export function QuantitySummary({
  item,
  compact = false,
  grouped = false,
}: {
  compact?: boolean;
  grouped?: boolean;
  item: QuantityItem;
}) {
  const { unit, target, produced, remaining } = quantityValues(item);
  return (
    <div className={grouped ? "grid grid-cols-3 gap-x-3 text-base" : compact ? "flex flex-wrap gap-x-3 gap-y-1 text-base" : "grid grid-cols-3 gap-4 text-base"}>
      {[
        [grouped ? "Hedef Üretim" : "Hedef", target],
        ["Üretilen", produced],
        ["Kalan", remaining],
      ].map(([label, value]) => (
        <div key={label}>
          <p className={grouped ? "text-sm text-muted-foreground md:sr-only" : "text-sm text-muted-foreground"}>{label}</p>
          <p className={compact && !grouped ? "whitespace-nowrap font-semibold tabular-nums" : "font-semibold tabular-nums"}>
            {Number(value).toLocaleString("tr-TR")} {unit}
          </p>
        </div>
      ))}
    </div>
  );
}
