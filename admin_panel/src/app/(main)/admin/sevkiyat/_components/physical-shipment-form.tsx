"use client";
import { useEffect, useRef, useState } from "react";
import { Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { ShipmentPackage } from "@/integrations/shared/erp/shipment-orders.types";
export type PhysicalLine = {
  id: string;
  urunId?: string;
  rezerveStok?: number;
  planReservation?: number;
  siparisKalan?: number;
  urunKod: string | null;
  urunAd: string | null;
  urunBirim: string | null;
  koliCarpan: number | null;
  miktar: number;
  stokMiktar: number;
  kullanilabilirStok?: number;
  siparisKalemId?: string | null;
  planId?: string;
};
export type PhysicalQuantity = ShipmentPackage & { id: string; miktar: number };
export const formatShipmentNumber = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 4 });
export const shipmentUnit = (unit: string | null) => (unit === "takim" ? "takım" : unit || "takım");
export function PhysicalShipmentForm({
  rows,
  reference,
  isLoading,
  onClose,
  onSubmit,
}: {
  rows: PhysicalLine[];
  reference: string;
  isLoading: boolean;
  onClose: () => void;
  onSubmit: (quantities: PhysicalQuantity[], requestId: string) => Promise<void> | void;
}) {
  const [values, setValues] = useState<Record<string, { koli: string; takim: string }>>({});
  const [requestId] = useState(() => crypto.randomUUID());
  const lock = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [viewport, setViewport] = useState<{ height: number; top: number } | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    const update = () =>
      setViewport(
        window.matchMedia("(max-width: 639px)").matches
          ? { height: Math.round(vv?.height ?? innerHeight), top: Math.round(vv?.offsetTop ?? 0) }
          : null,
      );
    update();
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  const busy = isLoading || submitting;
  const quantities = rows.map((row) => {
    const v = values[row.id];
    const koli = Number((v?.koli || "0").replace(",", ".")),
      takim = Number((v?.takim || "0").replace(",", "."));
    return {
      id: row.id,
      koli,
      takim,
      beklenenKoliCarpan: row.koliCarpan,
      miktar: Math.round((koli * (row.koliCarpan ?? 0) + takim) * 10000) / 10000,
    };
  });
  const pools = new Map<
    string,
    { total: number; stock: number; reserved: number | undefined; own: number; fallback: number }
  >();
  for (const [i, row] of rows.entries()) {
    const key = row.urunId ?? row.id;
    const p = pools.get(key) ?? {
      total: 0,
      stock: row.stokMiktar,
      reserved: row.rezerveStok,
      own: 0,
      fallback: row.kullanilabilirStok ?? row.stokMiktar,
    };
    p.total += quantities[i].miktar;
    if (quantities[i].miktar > 0 && row.planId) p.own += row.planReservation ?? row.miktar;
    pools.set(key, p);
  }
  const availableFor = (row: PhysicalLine) => {
    const p = pools.get(row.urunId ?? row.id)!;
    const own = p.own || (row.planId ? (row.planReservation ?? row.miktar) : 0);
    return Math.max(0, p.reserved === undefined ? p.fallback : p.stock - Math.max(0, p.reserved - own));
  };
  const overdrawn = rows.some((row) => pools.get(row.urunId ?? row.id)!.total > availableFor(row));
  const invalid =
    overdrawn ||
    rows.some((r, i) => {
      const n = quantities[i];
      return (
        !Number.isFinite(n.miktar) ||
        n.miktar < 0 ||
        n.miktar > Math.max(0, Math.min(r.miktar, availableFor(r))) ||
        !Number.isInteger(n.koli) ||
        (n.koli > 0 && !r.koliCarpan)
      );
    });
  async function submit() {
    if (lock.current || invalid || !quantities.some((q) => q.miktar > 0)) return;
    lock.current = true;
    setSubmitting(true);
    try {
      await onSubmit(
        quantities.filter((q) => q.miktar > 0),
        requestId,
      );
    } finally {
      lock.current = false;
      setSubmitting(false);
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        aria-describedby="shipment-reference"
        style={viewport ? { height: viewport.height, top: viewport.top } : undefined}
        className="inset-0 top-0 left-0 flex h-dvh w-full max-w-full translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none p-0 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:h-auto sm:max-h-[92dvh] sm:max-w-3xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl"
      >
        <DialogHeader className="shrink-0 border-b px-5 py-4 text-left">
          <DialogTitle className="text-xl">Fiziksel sevkiyat</DialogTitle>
          <DialogDescription id="shipment-reference" className="break-words pr-5">
            {reference}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
          {rows.map((row, i) => {
            const factor = row.koliCarpan,
              unit = shipmentUnit(row.urunBirim),
              v = values[row.id] ?? { koli: "", takim: "" },
              available = availableFor(row);
            const set = (field: "koli" | "takim", value: string) => {
              if (!(field === "koli" ? /^\d*$/ : /^\d*(?:[.,]\d{0,4})?$/).test(value)) return;
              setValues((old) => ({
                ...old,
                [row.id]: { ...(old[row.id] ?? { koli: "", takim: "" }), [field]: value },
              }));
            };
            return (
              <section
                key={row.id}
                className="min-w-0 space-y-4 rounded-2xl border p-4 sm:p-5"
                aria-label={row.urunAd ?? row.id}
              >
                <div>
                  <p className="break-words text-lg font-bold leading-snug">{row.urunAd}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{row.urunKod}</p>
                </div>
                <dl className="grid grid-cols-1 gap-3 text-base sm:grid-cols-2">
                  <div className="rounded-xl bg-muted/[var(--panel-appearance-color-opacity-28fdae8de)] p-3">
                    <dt className="text-sm text-muted-foreground">
                      {row.planId && row.siparisKalan == null ? "Onaylı plan miktarı" : "Siparişten kalan"}
                    </dt>
                    <dd className="mt-1 text-xl font-bold">
                      {formatShipmentNumber(row.siparisKalan ?? row.miktar)} {unit}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-emerald-50 p-3">
                    <dt className="text-sm text-emerald-800">Kullanılabilir stok</dt>
                    <dd className="mt-1 text-xl font-bold text-emerald-950">
                      {formatShipmentNumber(available)} {unit}
                    </dd>
                  </div>
                </dl>
                {row.planId&&row.siparisKalan!=null&&<p className="rounded-lg bg-amber-50 p-3 text-sm">Bu sevkte onaylı miktar: <strong>{formatShipmentNumber(row.miktar)} {unit}</strong></p>}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor={`koli-${row.id}`} className="text-base">
                      Koli
                    </Label>
                    <Input
                      id={`koli-${row.id}`}
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      className="h-14 rounded-xl text-xl"
                      value={v.koli}
                      disabled={busy || !factor}
                      onChange={(e) => set("koli", e.target.value)}
                    />
                    {factor ? (
                      <p className="text-sm text-muted-foreground">
                        1 koli = {formatShipmentNumber(factor)} {unit}
                      </p>
                    ) : (
                      <p className="text-sm text-muted-foreground">Koli içi miktar tanımlanmamış</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`takim-${row.id}`} className="text-base">
                      Takım
                    </Label>
                    <Input
                      id={`takim-${row.id}`}
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      className="h-14 rounded-xl text-xl"
                      value={v.takim}
                      disabled={busy}
                      onChange={(e) => set("takim", e.target.value)}
                    />
                    <p className="text-sm text-muted-foreground">Koli kullanmadan tüm miktarı girebilirsiniz.</p>
                  </div>
                </div>
                <p className="rounded-xl bg-primary/[var(--panel-appearance-color-opacity-d1ce334b6)] p-4 text-xl font-bold" aria-live="polite">
                  Toplam sevk: {formatShipmentNumber(quantities[i].miktar)} {unit}
                </p>
                {quantities[i].miktar > Math.max(0, Math.min(row.miktar, available)) && (
                  <p role="alert" className="text-sm text-destructive">
                    Onaylı miktar, siparişten kalan veya kullanılabilir stok aşılamaz.
                  </p>
                )}
              </section>
            );
          })}
        </div>
        {overdrawn && (
          <p role="alert" className="shrink-0 px-4 py-2 text-sm text-destructive">
            Aynı ürüne girilen toplam kullanılabilir stoğu aşıyor.
          </p>
        )}
        <div className="sticky bottom-0 flex shrink-0 flex-col-reverse gap-3 border-t bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end">
          <Button variant="outline" className="h-12" disabled={busy} onClick={onClose}>
            Vazgeç
          </Button>
          <Button
            className="h-14 text-base font-bold sm:min-w-64"
            disabled={busy || invalid || !quantities.some((q) => q.miktar > 0)}
            onClick={submit}
          >
            <Truck className="mr-2 size-5" />
            {busy ? "Kaydediliyor…" : "Sevkiyatı tamamla"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
