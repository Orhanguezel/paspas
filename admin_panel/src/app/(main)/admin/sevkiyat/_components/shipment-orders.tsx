"use client";
import {ShipmentLineHistoryList} from "./shipment-line-history";
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Truck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  useShipmentOrdersQuery,
  usePhysicalShipmentMutation,
} from "@/integrations/endpoints/admin/erp/sevkiyat_admin.endpoints";
import type {
  ShipmentOrder,
  ShipmentOrderLine,
  ShipmentOrdersParams,
} from "@/integrations/shared/erp/shipment-orders.types";
import {
  PhysicalShipmentForm,
  formatShipmentNumber as num,
  shipmentUnit as unit,
  type PhysicalLine,
} from "./physical-shipment-form";
const dates = (value: string | null) =>
  value
    ? new Date(value).toLocaleString("tr-TR", {
        timeZone: "Europe/Istanbul",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Tarih kaydı yok";
function remaining(lines: ShipmentOrderLine[]) {
  const sums = new Map<string, number>();
  for (const l of lines) sums.set(l.urunBirim, (sums.get(l.urunBirim) ?? 0) + l.kalanMiktar);
  return [...sums].map(([u, n]) => `${num(n)} ${unit(u)}`).join(" · ");
}
const errors: Record<string, string> = {
  koli_donusumu_degisti: "Koli içi miktar değişmiş. Formu yeniden açıp güncel oranı kontrol edin.",
  koli_donusumu_tanimsiz: "Koli içi miktar tanımlanmamış. Takım alanını kullanın.",
  kullanilabilir_stok_yetersiz: "Kullanılabilir stok değişmiş veya yetersiz. Güncel miktarları kontrol edin.",
  siparis_kalan_miktari_asildi: "Siparişten kalan miktar değişmiş. Formu yeniden açın.",
  sevk_emri_onay_bekliyor: "Seçilen planın güncel onayı bulunmuyor.",
  islem_anahtari_farkli_icerik: "Bu işlem numarasıyla farklı bir giriş gönderildi. Sipariş geçmişini kontrol edin.",
  dogrudan_sevk_kapali: "Sevkiyat planlaması açılmış. Onaylı plan üzerinden sevk edin.",
  sevkiyat_planlama_kapali: "Sevkiyat planlaması kapatılmış. Formu yeniden açın.",
};
export function ShipmentOrders({ planning, canShip }: { planning: boolean; canShip: boolean }) {
  const [scope, setScope] = useState<"bekleyen" | "tumu" | "gecmis">("bekleyen");
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [dateFrom, setDateFrom] = useState(""),
    [dateTo, setDateTo] = useState(""),
    [planStatus, setPlanStatus] = useState("");
  const [offset, setOffset] = useState(0);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState<{ orderId: string; lineId?: string } | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(text.trim());
      setOffset(0);
    }, 250);
    return () => clearTimeout(timer);
  }, [text]);
  const params: ShipmentOrdersParams = {
    kapsam: scope,
    q: q || undefined,
    dateFrom: scope === "bekleyen" ? undefined : dateFrom || undefined,
    dateTo: scope === "bekleyen" ? undefined : dateTo || undefined,
    planDurum: planStatus || undefined,
    limit: 20,
    offset,
  };
  const query = useShipmentOrdersQuery(params, { skip:scope==="gecmis", pollingInterval: 15000, refetchOnFocus: true });
  const detail = useShipmentOrdersQuery(
    { kapsam: "tumu", siparisId: target?.orderId, limit: 1 },
    { skip: !target, refetchOnMountOrArgChange: true },
  );
  const order = target ? detail.currentData?.items[0] : undefined;
  const rows = useMemo<PhysicalLine[]>(() => {
    if (!order || !order.sevkAcik) return [];
    if (planning)
      return order.planlar
        .filter(
          (p) => p.durum === "onaylandi" && p.siparisKalemId && (!target?.lineId || p.siparisKalemId === target.lineId),
        )
        .map((p) => ({
          id: p.id,
          urunId: p.urunId,
          rezerveStok: p.rezerveStok,
          planReservation: p.miktar,
          siparisKalan: order.kalemler.find((l) => l.id === p.siparisKalemId)?.kalanMiktar,
          planId: p.id,
          siparisKalemId: p.siparisKalemId!,
          urunKod: p.urunKod,
          urunAd: p.urunAd,
          urunBirim: p.urunBirim,
          koliCarpan: p.koliCarpan,
          miktar: Math.min(p.miktar, order.kalemler.find((l) => l.id === p.siparisKalemId)?.kalanMiktar ?? 0),
          stokMiktar: p.stokMiktar,
          kullanilabilirStok: p.kullanilabilirStok,
        }))
        .filter((p) => p.miktar > 0);
    return order.kalemler
      .filter((l) => l.kalanMiktar > 0 && (!target?.lineId || l.id === target.lineId))
      .map((l) => ({
        id: l.id,
        urunId: l.urunId,
        rezerveStok: l.rezerveStok,
        siparisKalemId: l.id,
        urunKod: l.urunKod,
        urunAd: l.urunAd,
        urunBirim: l.urunBirim,
        koliCarpan: l.koliCarpan,
        miktar: l.kalanMiktar,
        stokMiktar: l.stokMiktar,
        kullanilabilirStok: l.kullanilabilirStok,
      }));
  }, [order, planning, target?.lineId]);
  const [ship, shipState] = usePhysicalShipmentMutation();
  const allowed = (o: ShipmentOrder, lineId?: string) =>
    canShip &&
    o.sevkAcik &&
    o.kalemler.some((l) => l.kalanMiktar > 0 && (!lineId || l.id === lineId)) &&
    (!planning || o.planlar.some((p) => p.durum === "onaylandi" && (!lineId || p.siparisKalemId === lineId)));
  return (
    <section className="min-w-0 space-y-4" aria-label="Sipariş sevkiyatları">
      <div className="grid grid-cols-1 gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-2 sm:col-span-2 lg:col-span-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Sevkiyat kapsamı">
            {(
              [
                ["bekleyen", "Sevk bekleyenler"],
                ["tumu", "Tümü"],
                ["gecmis", "Geçmiş sevkiyatlar"],
              ] as const
            ).map(([value, label]) => (
              <Button
                key={value}
                variant={scope === value ? "default" : "outline"}
                aria-pressed={scope === value}
                className="h-11"
                onClick={() => {
                  setScope(value);
                  setPlanStatus("");
                  setOffset(0);
                }}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="shipment-search">Ara</Label>
          <Input
            id="shipment-search"
            className="h-12 text-base"
            placeholder="Müşteri, ürün, sipariş veya sevk no"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        {scope !== "bekleyen" && (
          <>
            <div className="space-y-1">
              <Label htmlFor="shipment-from">Fiziksel sevk tarihi — başlangıç</Label>
              <Input
                id="shipment-from"
                className="h-12 text-base"
                type="date"
                value={dateFrom}
                max={dateTo || undefined}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setOffset(0);
                }}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="shipment-to">Fiziksel sevk tarihi — bitiş</Label>
              <Input
                id="shipment-to"
                className="h-12 text-base"
                type="date"
                value={dateTo}
                min={dateFrom || undefined}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setOffset(0);
                }}
              />
            </div>
          </>
        )}
        {scope === "tumu" && (
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="shipment-plan-filter">Plan durumu</Label>
            <select
              id="shipment-plan-filter"
              className="h-12 w-full rounded-md border bg-background px-3 text-base"
              value={planStatus}
              onChange={(e) => {
                setPlanStatus(e.target.value);
                setOffset(0);
              }}
            >
              <option value="">Tüm plan durumları</option>
              <option value="iptal">İptal edilmiş planlar</option>
              <option value="bekliyor">Onay bekleyen planlar</option>
              <option value="onaylandi">Onaylı planlar</option>
              <option value="sevk_edildi">Tamamlanmış planlar</option>
            </select>
          </div>
        )}
      </div>
      {planning && (
        <p className="text-sm text-muted-foreground">
          Planlama aktif. Sevk girişine yalnız onaylı planların miktarları alınır.
        </p>
      )}
      {scope === "gecmis" ? <ShipmentLineHistoryList q={q} dateFrom={dateFrom} dateTo={dateTo} /> : query.isError ? (
        <div role="alert" className="rounded-xl border p-4">
          Siparişler yüklenemedi.{" "}
          <Button variant="outline" onClick={() => query.refetch()}>
            Yeniden dene
          </Button>
        </div>
      ) : query.isLoading ? (
        <p>Yükleniyor…</p>
      ) : !query.data?.items.length ? (
        <p className="rounded-xl border p-6">Bu filtreye uygun kayıt yok.</p>
      ) : (
        query.data.items.map((o) => {
          const open = expanded.has(o.id),
            done = o.kalemler.length > 0 && o.kalemler.every((l) => l.kalanMiktar === 0);
          const grouped = new Map<string, typeof o.sevkiyatlar>();
          for (const h of o.sevkiyatlar) grouped.set(h.sevkiyatId, [...(grouped.get(h.sevkiyatId) ?? []), h]);
          return (
            <article key={o.id} className="min-w-0 overflow-hidden rounded-2xl border bg-card" data-order-id={o.id}>
              <header className="flex min-w-0 flex-wrap items-center justify-between gap-3 bg-muted/[var(--panel-appearance-color-opacity-b322f5a71)] p-4 sm:p-5">
                <div className="min-w-0 flex-1">
                  <h2 className="break-words text-lg font-bold">{o.musteriAd}</h2>
                  <p className="mt-1 break-words font-medium">{o.siparisNo}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {o.kalemler.length ? `${o.kalemler.length} kalem · ` : ""}
                    {done
                      ? "Tamamı sevk edildi"
                      : o.kalemler.length
                        ? `Siparişten kalan: ${remaining(o.kalemler)}`
                        : "Siparişe bağlanmamış eski kayıtlar"}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {o.siparisId && (
                    <Button
                      className="h-12"
                      disabled={!allowed(o)}
                      title={planning && !allowed(o) ? "Onaylı ve sevk bekleyen bir plan gerekli" : undefined}
                      onClick={() => setTarget({ orderId: o.siparisId! })}
                    >
                      <Truck className="mr-2 size-4" />
                      Toplu Sevk Et
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    className="size-12 p-0"
                    aria-label={`${o.siparisNo} satırlarını ${open ? "kapat" : "aç"}`}
                    aria-expanded={open}
                    onClick={() =>
                      setExpanded((old) => {
                        const next = new Set(old);
                        next.has(o.id) ? next.delete(o.id) : next.add(o.id);
                        return next;
                      })
                    }
                  >
                    {open ? <ChevronDown /> : <ChevronRight />}
                  </Button>
                </div>
              </header>
              {open && (
                <div className="space-y-5 border-t p-2 sm:p-5">
                  {!!o.kalemler.length && (
                    <div className="space-y-3">
                      {o.kalemler.map((l) => (
                        <div key={l.id} className="min-w-0 space-y-3 rounded-xl border p-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="break-words text-base font-semibold">{l.urunAd}</p>
                              <p className="mt-1 text-sm text-muted-foreground">{l.urunKod}</p>
                            </div>
                            <Button
                              className="h-11"
                              disabled={!allowed(o, l.id)}
                              onClick={() => setTarget({ orderId: o.siparisId!, lineId: l.id })}
                            >
                              Sevk Et
                            </Button>
                          </div>
                          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                            {[
                              ["Sipariş", l.siparisMiktar],
                              ["Sevk edilen", l.sevkEdilenMiktar],
                              ["Kalan", l.kalanMiktar],
                              ["Kullanılabilir stok", l.kullanilabilirStok],
                            ].map(([label, value]) => (
                              <div key={String(label)}>
                                <dt className="text-muted-foreground">{label}</dt>
                                <dd className="mt-1 text-base font-bold">
                                  {num(Number(value))} {unit(l.urunBirim)}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      ))}
                    </div>
                  )}
                  {scope === "tumu" && !!grouped.size && (
                    <div className="space-y-3">
                      <h3 className="font-semibold">Gerçekleşen sevkiyatlar</h3>
                      {[...grouped].map(([id, events]) => (
                        <div key={id} className="rounded-xl border bg-muted/[var(--panel-appearance-color-opacity-dc934fe30)] p-4">
                          <div className="flex flex-wrap justify-between gap-2 text-sm">
                            <strong>{events[0].sevkNo}</strong>
                            <span>{dates(events[0].tarih)}</span>
                          </div>
                          <div className="mt-3 space-y-3">
                            {events.map((h) => (
                              <div key={h.id} className="min-w-0">
                                <p className="break-words font-medium">{h.urunAd}</p>
                                <p className="text-sm text-muted-foreground">
                                  {h.urunKod} ·{" "}
                                  <strong>
                                    {num(h.miktar)} {unit(h.birim)}
                                  </strong>
                                </p>
                                {h.koli !== null && (
                                  <p className="mt-1 text-sm">
                                    {num(h.koli)} koli + {num(h.takim ?? 0)} takım
                                    {h.koliCarpan !== null ? ` · 1 koli = ${num(h.koliCarpan)} ${unit(h.birim)}` : ""}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {scope === "tumu" && !!o.planlar.length && (
                    <details className="rounded-xl border p-3">
                      <summary className="cursor-pointer font-medium">Plan kayıtları ({o.planlar.length})</summary>
                      <p className="mt-2 text-xs text-muted-foreground">
                        Plan miktarları fiziksel sevk toplamına ayrıca eklenmez.
                      </p>
                      <div className="mt-3 space-y-3">
                        {o.planlar
                          .filter((p) => !planStatus || p.durum === planStatus)
                          .map((p) => (
                            <div key={p.id} className="rounded-lg bg-muted/[var(--panel-appearance-color-opacity-aa57740de)] p-3 text-sm">
                              <p className="break-words font-medium">
                                {p.sevkEmriNo} · {p.urunKod} · {p.urunAd}
                              </p>
                              <p className="mt-1">
                                {num(p.miktar)} {unit(p.urunBirim)} ·{" "}
                                {p.durum === "iptal"
                                  ? "İptal edildi"
                                  : p.durum === "sevk_edildi"
                                    ? "Tamamlanmış plan"
                                    : p.durum === "onaylandi"
                                      ? "Onaylı"
                                      : "Onay bekliyor"}{" "}
                                · {dates(p.tarih)}
                              </p>
                            </div>
                          ))}
                      </div>
                    </details>
                  )}
                </div>
              )}
            </article>
          );
        })
      )}
      {scope !== "gecmis" && !!query.data?.total && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {offset + 1}–{Math.min(offset + 20, query.data.total)} / {query.data.total} sipariş grubu
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={!offset || query.isFetching}
              onClick={() => setOffset((x) => Math.max(0, x - 20))}
            >
              Önceki
            </Button>
            <Button
              variant="outline"
              disabled={offset + 20 >= query.data.total || query.isFetching}
              onClick={() => setOffset((x) => x + 20)}
            >
              Sonraki
            </Button>
          </div>
        </div>
      )}
      {target && detail.isFetching && !order && <p role="status">Güncel sipariş ve stok bilgileri yükleniyor…</p>}
      {target && detail.isError && (
        <p role="alert">
          Sevk satırları yüklenemedi.{" "}
          <Button onClick={() => setTarget(null)} variant="outline">
            Kapat
          </Button>
        </p>
      )}
      {target && order && !rows.length && (
        <p role="alert">
          Güncel durumda sevk edilebilir satır veya onaylı plan yok.{" "}
          <Button variant="outline" onClick={() => setTarget(null)}>
            Kapat
          </Button>
        </p>
      )}
      {!!rows.length && order && (
        <PhysicalShipmentForm
          key={`${target?.orderId}:${target?.lineId ?? "bulk"}:${planning}`}
          rows={rows}
          reference={`${order.musteriAd} · ${order.siparisNo}${target?.lineId ? " · Tek satır" : " · Toplu sevk"}`}
          isLoading={shipState.isLoading}
          onClose={() => setTarget(null)}
          onSubmit={async (quantities, requestId) => {
            const selected = quantities.map((q) => ({ q, row: rows.find((r) => r.id === q.id)! }));
            try {
              await ship({
                requestId,
                siparisId: order.siparisId!,
                ...(planning ? { planIds: selected.map((x) => x.row.planId!) } : {}),
                kalemler: selected.map(({ q, row }) => ({
                  siparisKalemId: row.siparisKalemId!,
                  miktar: q.miktar,
                  koli: q.koli,
                  takim: q.takim,
                  beklenenKoliCarpan: q.beklenenKoliCarpan,
                  ...(planning ? { planId: row.planId } : {}),
                })),
              }).unwrap();
              toast.success("Sevkiyat kaydedildi.");
              setTarget(null);
            } catch (e) {
              const code = (e as { data?: { error?: { message?: string } } })?.data?.error?.message;
              toast.error(
                errors[code ?? ""] ?? "Sevkiyat kaydedilemedi. Miktarları ve güncel sipariş durumunu kontrol edin.",
              );
              await detail.refetch();
            }
          }}
        />
      )}
    </section>
  );
}
