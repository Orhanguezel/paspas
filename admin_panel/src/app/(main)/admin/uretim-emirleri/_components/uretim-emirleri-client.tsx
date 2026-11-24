"use client";

// =============================================================
// FILE: uretim-emirleri-client.tsx
// Paspas ERP — Üretim Emirleri liste sayfası
// =============================================================

import { Component, Fragment, type ReactNode, useEffect, useMemo, useState } from "react";

import Link from "next/link";

import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Eye,
  Factory,
  Pencil,
  Plus,
  RefreshCcw,
  Search,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useLocaleContext } from "@/i18n/LocaleProvider";
import { getApiErrorMessage } from "@/integrations/api-error";
import {
  useKuyrukCikarAdminMutation,
  useListKuyrukAdminQuery,
} from "@/integrations/endpoints/admin/erp/makine_havuzu_admin.endpoints";
import {
  useListSiparisIslemleriAdminQuery,
  useUretimeAktarAdminMutation,
} from "@/integrations/endpoints/admin/erp/satis_siparisleri_admin.endpoints";
import { useCheckYeterlilikAdminQuery } from "@/integrations/endpoints/admin/erp/stoklar_admin.endpoints";
import {
  useDeleteUretimEmriAdminMutation,
  useGetUretimEmriMamulGroupAdminQuery,
  useListUretimEmirleriAdminQuery,
  useUpdateMamulUretimEmriAdminMutation,
} from "@/integrations/endpoints/admin/erp/uretim_emirleri_admin.endpoints";
import { useListUrunlerAdminQuery } from "@/integrations/endpoints/admin/erp/urunler_admin.endpoints";
import type { SiparisIslemSatiri } from "@/integrations/shared/erp/satis_siparisleri.types";
import type {
  UretimEmriDto,
  UretimEmriDurum,
  UretimEmriOperasyonOzet,
} from "@/integrations/shared/erp/uretim_emirleri.types";
import {
  EMIR_DURUM_BADGE,
  grupAsimetrik,
  grupPlanlanan,
  grupUretilen,
  mamulGrupKey,
} from "@/integrations/shared/erp/uretim_emirleri.types";

import { MakineMontajPlanlama } from "./makine-montaj-planlama";
import { ReceteDetayModal } from "./recete-detay-modal";

// ── MalzemeBadge ─────────────────────────────────────────────
function MalzemeBadge({
  urunId,
  miktar,
  receteId,
  atla = false,
}: {
  urunId: string;
  miktar: number;
  receteId: string | null;
  atla?: boolean;
}) {
  // Tamamlanmış emirde yeterlilik kontrolü anlamsız — sorgu atılmaz (R7).
  const { data, isLoading } = useCheckYeterlilikAdminQuery({ urunId, miktar }, { skip: !receteId || atla });

  if (!receteId || atla) return <span className="text-muted-foreground text-xs">—</span>;
  if (isLoading) return <Skeleton className="h-5 w-16" />;
  if (!data) return <span className="text-muted-foreground text-xs">—</span>;

  if (data.tumYeterli) {
    return (
      <Badge variant="default" className="bg-emerald-600 text-xs">
        Yeterli
      </Badge>
    );
  }

  const eksikSayisi = data.kalemler.filter((k) => !k.yeterli).length;
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge variant="destructive" className="text-xs cursor-help">
            {eksikSayisi} eksik
          </Badge>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="max-w-xs">
          <div className="space-y-1 text-xs">
            {data.kalemler
              .filter((k) => !k.yeterli)
              .map((k) => (
                <div key={k.malzemeId}>
                  <span className="font-medium">{k.malzemeAd}</span>: stok {k.mevcutStok.toFixed(1)}, gerekli{" "}
                  {k.gerekliMiktarFireli.toFixed(1)} {k.birim}
                </div>
              ))}
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function UretimOlusturGrid({
  mod = "olustur",
  emri,
  onCreated,
}: {
  mod?: "olustur" | "duzenle";
  emri?: UretimEmriDto | null;
  onCreated: () => void;
}) {
  const [selectedGroup, setSelectedGroup] = useState<string>("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [aktarilacak, setAktarilacak] = useState<Record<string, string>>({});
  const [manuelRows, setManuelRows] = useState<Array<{ id: string; urunId: string; miktar: string }>>([]);
  const { data: rowsData, isLoading } = useListSiparisIslemleriAdminQuery({
    gizleTamamlanan: true,
    limit: 500,
    sort: "created_at",
    order: "desc",
  });
  // `rowsData ?? []` her render'da yeni bir dizi üretirdi; bu dizi aşağıdaki
  // init-effect'in bağımlılığı olduğundan, "duzenle" modunda effect her render
  // tekrar çalışıp setState yapıyor → sonsuz render döngüsü → "Maximum update
  // depth exceeded" (Düzelt'e basınca tüm sayfa çöküyordu). useMemo ile referansı
  // sabitleyerek döngüyü kırıyoruz.
  const rows = useMemo(() => rowsData ?? [], [rowsData]);
  const [uretimeAktar, aktarState] = useUretimeAktarAdminMutation();
  const [updateMamul, updateMamulState] = useUpdateMamulUretimEmriAdminMutation();
  const { data: urunData } = useListUrunlerAdminQuery({
    kategori: "urun",
    tedarikTipi: "uretim",
    isActive: true,
    limit: 500,
    sort: "ad",
    order: "asc",
  });

  // Ürün grubu kaynağı: yalnızca sipariş satırlarından değil, TÜM aktif üretim
  // ürünlerinin alt gruplarından beslenir (V7 Not 1b). Böylece açık sipariş
  // satırı olmayan gruplar da seçilebilir ve manuel üretim eklenebilir.
  const groups = useMemo(() => {
    const values = new Set<string>();
    for (const urun of urunData?.items ?? []) values.add(urun.altGrup || "Genel");
    for (const row of rows) values.add(row.urunAltGrup || "Genel");
    return Array.from(values).sort((a, b) => a.localeCompare(b, "tr"));
  }, [rows, urunData?.items]);

  useEffect(() => {
    if (mod !== "duzenle" || !emri) return;
    const mamul = (urunData?.items ?? []).find((urun) => urun.id === emri.mamulUrunId);
    if (mamul) setSelectedGroup(mamul.altGrup || "Genel");
    const ids = new Set(emri.siparisKalemIds);
    setSelectedIds(ids);
    setAktarilacak(Object.fromEntries(
      rows
        .filter((row) => ids.has(row.kalemId))
        .map((row) => [row.kalemId, String(row.aktarilanMiktar)]),
    ));
  }, [mod, emri, rows, urunData?.items]);

  const filteredRows = useMemo(() => {
    if (!selectedGroup) return [];
    return rows.filter((row) => (row.urunAltGrup || "Genel") === selectedGroup && kalan(row) > 0);
  }, [rows, selectedGroup, mod, emri]);

  const manuelUrunler = useMemo(() => {
    if (!selectedGroup) return [];
    return (urunData?.items ?? []).filter((urun) => (urun.altGrup || "Genel") === selectedGroup);
  }, [selectedGroup, urunData?.items]);

  function kalan(row: SiparisIslemSatiri) {
    const mevcutGrupTahsis = mod === "duzenle" && emri?.siparisKalemIds.includes(row.kalemId)
      ? row.aktarilanMiktar
      : 0;
    return row.kalanMiktar + mevcutGrupTahsis;
  }

  function toggleRow(row: SiparisIslemSatiri, checked: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (checked) {
        next.add(row.kalemId);
        setAktarilacak((values) => ({ ...values, [row.kalemId]: values[row.kalemId] ?? String(kalan(row)) }));
      } else {
        next.delete(row.kalemId);
      }
      return next;
    });
  }

  async function handleAktar() {
    const kalemler = filteredRows
      .filter((row) => selectedIds.has(row.kalemId))
      .map((row) => ({
        kalemId: row.kalemId,
        miktar: Math.min(kalan(row), Number(aktarilacak[row.kalemId] ?? kalan(row))),
      }))
      .filter((row) => row.miktar > 0);
    const manuelEmirler = manuelRows
      .map((row) => ({ urunId: row.urunId, miktar: Number(row.miktar), musteriOzet: "Manuel üretim" }))
      .filter((row) => row.urunId && row.miktar > 0);

    if (kalemler.length === 0 && manuelEmirler.length === 0) {
      toast.error("Üretime aktarılacak satır seçin.");
      return;
    }

    try {
      if (mod === "duzenle" && emri) {
        if (!emri.partiNo) throw new Error("parti_no_zorunlu");
        const mevcutTahsis = rows
          .filter((row) => emri.siparisKalemIds.includes(row.kalemId))
          .reduce((sum, row) => sum + row.aktarilanMiktar, 0);
        const uretimCarpani = mevcutTahsis > 0 ? emri.planlananMiktar / mevcutTahsis : 1;
        // Manuel satırlar mamulün planlanan miktarına eklenmez; partiye ayrı emir olarak
        // açılırlar (backend). Eklenirse aynı miktar iki kez sayılır.
        // Yalnız manuel satır ekleniyorsa mevcut mamul miktarını koru. Önceki kod
        // boş kalem listesini 0'a indirip backend'in positive doğrulamasına takılıyordu.
        const planlananMiktar = kalemler.length > 0
          ? kalemler.reduce((sum, row) => sum + row.miktar, 0) * uretimCarpani
          : emri.planlananMiktar;
        await updateMamul({
          partiNo: emri.partiNo,
          mamulUrunId: emri.mamulUrunId,
          planlananMiktar,
          siparisTahsisleri: kalemler.map((row) => ({ siparisKalemId: row.kalemId, miktar: row.miktar })),
          manuelEmirler,
        }).unwrap();
        toast.success(
          manuelEmirler.length > 0
            ? `Mamul üretim grubu güncellendi. ${manuelEmirler.length} manuel emir partiye eklendi.`
            : "Mamul üretim grubu güncellendi.",
        );
      } else {
        const result = await uretimeAktar({ kalemler, manuelEmirler, birlestir: false }).unwrap();
        toast.success(`${result.message} Parti: ${result.partiNo}`);
      }
      setSelectedIds(new Set());
      setAktarilacak({});
      setManuelRows([]);
      onCreated();
    } catch (error: unknown) {
      const message =
        typeof error === "object" && error && "data" in error
          ? ((error as { data?: { error?: { detail?: string; message?: string } } }).data?.error?.detail ??
            (error as { data?: { error?: { detail?: string; message?: string } } }).data?.error?.message)
          : undefined;
      toast.error(message ?? "Üretime aktarma başarısız.");
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-sm">
            {mod === "duzenle" ? "Üretimi Düzelt" : "Yeni Üretim Oluştur"}
          </h2>
          <p className="text-muted-foreground text-xs">Sipariş kalemlerini ürün grubuna göre üretime aktar.</p>
        </div>
        <div className="flex items-center gap-2">
          <Select
            value={selectedGroup || "_none"}
            onValueChange={(value) => {
              setSelectedGroup(value === "_none" ? "" : value);
              setSelectedIds(new Set());
              setAktarilacak({});
              setManuelRows([]);
            }}
          >
            <SelectTrigger className="h-8 w-52 text-xs">
              <SelectValue placeholder="Ürün grubu seç" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="_none" className="text-xs">
                Ürün grubu seç
              </SelectItem>
              {groups.map((group) => (
                <SelectItem key={group} value={group} className="text-xs">
                  {group}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            onClick={handleAktar}
            disabled={aktarState.isLoading || updateMamulState.isLoading || (selectedIds.size === 0 && manuelRows.length === 0)}
          >
            {mod === "duzenle" ? "Üretimi Güncelle" : "Üretime Aktar"}
          </Button>
        </div>
      </div>

      <div className="overflow-auto rounded-md border">
        <Table>
          <TableHeader className="bg-muted/[var(--panel-appearance-color-opacity-aa57740de)]">
            <TableRow>
              <TableHead className="w-12">Seç</TableHead>
              <TableHead>Sipariş No</TableHead>
              <TableHead>Müşteri</TableHead>
              <TableHead>Ürün</TableHead>
              <TableHead className="text-right">Sipariş Miktarı</TableHead>
              <TableHead className="text-right">Aktarılan</TableHead>
              <TableHead className="text-right">Kalan</TableHead>
              <TableHead className="w-36 text-right">Üretime Aktarılacak</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                  Yükleniyor...
                </TableCell>
              </TableRow>
            ) : !selectedGroup ? (
              <TableRow>
                <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                  Ürün grubu seçin.
                </TableCell>
              </TableRow>
            ) : filteredRows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                  Bu grupta açık sipariş satırı yok.
                </TableCell>
              </TableRow>
            ) : (
              filteredRows.map((row) => {
                const kalanMiktar = kalan(row);
                return (
                  <TableRow key={row.kalemId}>
                    <TableCell>
                      <Checkbox
                        checked={selectedIds.has(row.kalemId)}
                        onCheckedChange={(value) => toggleRow(row, value === true)}
                        disabled={kalanMiktar <= 0}
                      />
                    </TableCell>
                    <TableCell className="font-mono text-xs">{row.siparisNo}</TableCell>
                    <TableCell className="text-xs">{row.musteriAd}</TableCell>
                    <TableCell>
                      <div className="text-xs font-medium">{row.urunAd}</div>
                      <div className="font-mono text-muted-foreground text-[length:var(--panel-appearance-text-38cb6b4a2)]">{row.urunKod}</div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{row.miktar.toLocaleString("tr-TR")}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.aktarilanMiktar.toLocaleString("tr-TR")}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{kalanMiktar.toLocaleString("tr-TR")}</TableCell>
                    <TableCell className="text-right">
                      <Input
                        type="number"
                        min={0}
                        max={kalanMiktar}
                        step="0.0001"
                        className="ml-auto h-8 w-28 text-right text-xs"
                        value={aktarilacak[row.kalemId] ?? String(kalanMiktar)}
                        onChange={(event) =>
                          setAktarilacak((values) => ({ ...values, [row.kalemId]: event.target.value }))
                        }
                        disabled={!selectedIds.has(row.kalemId)}
                      />
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <div className="space-y-2 rounded-md border p-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-sm">Manuel Üretim</h3>
            <p className="text-muted-foreground text-xs">Yalnızca seçilen gruba ait mamuller listelenir.</p>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={!selectedGroup || manuelUrunler.length === 0}
            onClick={() =>
              setManuelRows((current) => [...current, { id: crypto.randomUUID(), urunId: "", miktar: "1" }])
            }
          >
            <Plus className="mr-1 size-4" />
            Manuel Üretim Ekle
          </Button>
        </div>
        {manuelRows.map((row) => (
          <div key={row.id} className="grid gap-2 md:grid-cols-[1fr_140px_40px]">
            <Select
              value={row.urunId || "_none"}
              onValueChange={(value) =>
                setManuelRows((current) =>
                  current.map((item) =>
                    item.id === row.id ? { ...item, urunId: value === "_none" ? "" : value } : item,
                  ),
                )
              }
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Mamül seç" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="_none" className="text-xs">
                  Mamül seç
                </SelectItem>
                {manuelUrunler.map((urun) => (
                  <SelectItem key={urun.id} value={urun.id} className="text-xs">
                    {urun.kod} — {urun.ad}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              type="number"
              min={0.0001}
              step="0.0001"
              className="h-8 text-right text-xs"
              value={row.miktar}
              onChange={(event) =>
                setManuelRows((current) =>
                  current.map((item) => (item.id === row.id ? { ...item, miktar: event.target.value } : item)),
                )
              }
            />
            <Button
              variant="ghost"
              size="icon"
              className="size-8 text-destructive"
              onClick={() => setManuelRows((current) => current.filter((item) => item.id !== row.id))}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Diyalog Hata Sınırı ──────────────────────────────────────
// Düzelt diyaloğundaki bir çalışma-zamanı hatası tüm sayfayı çökertmesin
// (Next.js global error boundary yerine burada yakalanıp anlaşılır mesaj gösterilir).
class DialogErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-md border border-destructive/[var(--panel-appearance-color-opacity-b322f5a71)] bg-destructive/[var(--panel-appearance-color-opacity-d1ce334b6)] p-4 text-sm text-destructive">
          Bu kayıt açılırken beklenmeyen bir hata oluştu. Lütfen pencereyi kapatıp tekrar deneyin;
          sorun sürerse yazılım ekibine bildirin.
        </div>
      );
    }
    return this.props.children;
  }
}


// ── Üretim Detay Paneli ──────────────────────────────────────
// Emir satırının altında açılır; o emir numarasına bağlı üretimleri listeler
// (çift taraflı üretimde 2 satır). Tasarım Makine İş Yükleri görünümüne yakın.
// YN a2b9aa7a.
const OP_DURUM_ETIKET: Record<string, { metin: string; sinif: string }> = {
  bekliyor: { metin: "Makineye atandı", sinif: "bg-muted text-muted-foreground" },
  planlandi: { metin: "Makineye atandı", sinif: "bg-muted text-muted-foreground" },
  calisiyor: { metin: "Üretiliyor", sinif: "bg-[var(--state-info)] text-[color:var(--state-on-info)]" },
  duraklatildi: { metin: "Duraklatıldı", sinif: "bg-[var(--state-warning)] text-[color:var(--state-on-warning)]" },
  tamamlandi: { metin: "Tamamlandı", sinif: "bg-[var(--state-success)] text-[color:var(--state-on-success)]" },
};

function opDurumu(op: UretimEmriOperasyonOzet): { metin: string; sinif: string } {
  if (op.durum === "bekliyor" && !op.makineAd) {
    return { metin: "Atanmadı", sinif: "bg-muted text-muted-foreground" };
  }
  return OP_DURUM_ETIKET[op.durum] ?? { metin: op.durum, sinif: "bg-muted text-muted-foreground" };
}

/** "17/08 Pazartesi" + saat (planlanan) veya "17/08/2026" + saat (gerçekleşen). */
function panelTarih(value: string | null, tamamlandi: boolean): { tarih: string; saat: string } | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const saat = d.toLocaleTimeString("tr-TR", { timeZone: 'Europe/Istanbul', hour: "2-digit", minute: "2-digit" });
  if (tamamlandi) return { tarih: d.toLocaleDateString("tr-TR", { timeZone: 'Europe/Istanbul', day: "2-digit", month: "2-digit", year: "numeric" }), saat };
  const gun = d.toLocaleDateString("tr-TR", { timeZone: 'Europe/Istanbul', day: "2-digit", month: "2-digit" });
  const haftaGunu = d.toLocaleDateString("tr-TR", { timeZone: 'Europe/Istanbul', weekday: "long" });
  return { tarih: `${gun} ${haftaGunu}`, saat };
}

function UretimDetayPaneli({ emirler }: { emirler: UretimEmriDto[] }) {
  const satirlar = emirler.flatMap((emir) =>
    (emir.operasyonlar ?? []).map((op) => ({ emir, op })),
  );

  if (satirlar.length === 0) {
    return (
      <div className="px-4 py-3 text-muted-foreground text-xs">
        Bu emir için henüz üretim kaydı yok.
      </div>
    );
  }

  return (
    <div className="divide-y border-slate-200 border-t">
      {emirler.length === 1 && (emirler[0].taraf === "sag" || emirler[0].taraf === "sol") && (
        <div className="px-4 py-2 text-xs text-[color:var(--panel-warning-ink)]">Bu üretime bağlı eş parça kaydı bulunamadı.</div>
      )}
      {satirlar.map(({ emir, op }, i) => {
        const durum = opDurumu(op);
        const gercekBaslangic = panelTarih(op.gercekBaslangic ?? null, true);
        const gercekBitis = panelTarih(op.gercekBitis, true);
        const planlananBitis = panelTarih(op.planlananBitis, false);
        const tahminiBitis = panelTarih(op.tahminiBitis ?? null, true);
        const birim = op.montaj ? "Takım" : "Adet";
        return (
          <div
            key={`${emir.id}-${op.operasyonAdi}-${i}`}
            className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-3 text-sm"
          >
            {/* Ürün adı + Operasyonel YM adı (YM daha belirgin) */}
            <div className="min-w-56 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-foreground">{op.operasyonUrunAd ?? emir.urunAd ?? op.operasyonAdi}</span>
                {op.montaj && (
                  <Badge variant="outline" className="border-[var(--state-warning-border)] bg-card px-1.5 py-0 text-[length:var(--panel-appearance-text-38cb6b4a2)] text-[color:var(--panel-warning-ink)]">
                    <Wrench className="mr-1 size-2.5" />
                    Montaj
                  </Badge>
                )}
              </div>
              <div className="text-[length:var(--panel-appearance-text-6d3b65a0d)] text-muted-foreground">
                {op.operasyonUrunKod ?? emir.urunKod ?? "—"} · {emir.emirNo}
              </div>
            </div>

            {/* Makine */}
            <div className="flex min-w-32 items-center gap-1 text-foreground text-xs">
              <Factory className="size-3 shrink-0 text-muted-foreground" />
              <span className="truncate">{op.makineAd ?? "Atama bekliyor"}</span>
            </div>

            {/* Üretim durumu */}
            <span className={`rounded px-2 py-0.5 font-medium text-[length:var(--panel-appearance-text-6d3b65a0d)] ${durum.sinif}`}>{durum.metin}</span>

            {/* Üretilen miktar — plan aşımı kırpılmaz (S4) */}
            <div className="min-w-32 text-center tabular-nums">
              {op.uretilenMiktar > 0 ? (
                <span className="font-semibold text-foreground">
                  {op.uretilenMiktar.toLocaleString("tr-TR")}{" "}
                  <span className="font-normal text-[length:var(--panel-appearance-text-38cb6b4a2)] text-muted-foreground">{birim}</span>
                </span>
              ) : (
                <span className="text-muted-foreground text-xs">—</span>
              )}
              {op.planlananMiktar > 0 && (
                <div className="text-xs font-medium text-muted-foreground">
                  hedef {op.planlananMiktar.toLocaleString("tr-TR")} {birim} · kalan {Math.max(0, op.planlananMiktar - op.uretilenMiktar).toLocaleString("tr-TR")} {birim}
                </div>
              )}
            </div>

            {/* Bitiş tarihi — planlanan ve gerçekleşen farklı renkte */}
            <div className="min-w-28 text-right">
              {gercekBaslangic && <div className="text-xs text-muted-foreground">Başlangıç: {gercekBaslangic.tarih} {gercekBaslangic.saat}</div>}
              {gercekBitis
                ? <div className="text-xs font-medium text-[color:var(--panel-success-ink)]">Gerçek bitiş: {gercekBitis.tarih} {gercekBitis.saat}</div>
                : <div className="text-xs text-muted-foreground">Gerçek bitiş kaydı yok</div>}
              {!gercekBitis && <div className="text-xs font-medium">{tahminiBitis ? `Güncel tahmin: ${tahminiBitis.tarih} ${tahminiBitis.saat}` : 'Bitiş belirsiz'}</div>}
              {planlananBitis && <div className="text-[length:var(--panel-appearance-text-38cb6b4a2)] text-muted-foreground">İlk planlanan bitiş: {planlananBitis.tarih} {planlananBitis.saat}</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function MamulDetay({ emirId }: { emirId: string }) {
  const { data, isLoading, isError } = useGetUretimEmriMamulGroupAdminQuery(emirId);
  if (isLoading) return <div className="px-4 py-3 text-xs text-muted-foreground">Parça kayıtları yükleniyor…</div>;
  if (isError) return <div className="px-4 py-3 text-xs text-destructive">Parça kayıtları yüklenemedi.</div>;
  return <UretimDetayPaneli emirler={data ?? []} />;
}

// ── Liste Hata Sınırı ────────────────────────────────────────
// Tek bir bozuk kayıt/grup, tüm üretim emirleri listesini düşürmesin
// (2026-08-15 canlı "Application Error" vakası — YN 977aa834).
class ListeErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-md border border-destructive/[var(--panel-appearance-color-opacity-b322f5a71)] bg-destructive/[var(--panel-appearance-color-opacity-d1ce334b6)] p-6 text-sm text-destructive">
          Liste görüntülenirken beklenmeyen bir hata oluştu. Sayfayı yenileyip tekrar deneyin;
          sorun sürerse yazılım ekibine bildirin.
        </div>
      );
    }
    return this.props.children;
  }
}

// ── Ana Bileşen ───────────────────────────────────────────────
export default function UretimEmirleriClient() {
  const { t } = useLocaleContext();
  const [search, setSearch] = useState("");
  const [durum, setDurum] = useState<UretimEmriDurum | "hepsi">("hepsi");
  const [showCompleted, setShowCompleted] = useState(false);
  const [sortBy, setSortBy] = useState("bitis_tarihi");
  const [aktarModalOpen, setAktarModalOpen] = useState(false);
  const [editing, setEditing] = useState<UretimEmriDto | null>(null);
  const [deleteTarget, setDelete] = useState<UretimEmriDto[] | null>(null);
  const [selectedEmirForRecete, setSelectedEmirForRecete] = useState<string | null>(null);
  // Makineden Çıkar bir mamul (tek/çift taraflı) bazında çalışır: aynı mamulün
  // tüm üretim emirlerinin kuyruk kayıtları çıkarılır.
  const [cikarTarget, setCikarTarget] = useState<{ emirNo: string; emirIds: string[] } | null>(null);
  const [page, setPage] = useState(0);
  const [activeTab, setActiveTab] = useState<"goruntule" | "planla">("goruntule");
  // Parti bazında "Makine ve Montaj Planlama" bloğunu buton ile açma (YN 1ea4431f):
  // otomatik render cache/zamanlama sorunlarına takılıyordu; kullanıcı butonla açar.
  const [acikPlanlama, setAcikPlanlama] = useState<Set<string>>(new Set());
  // Emir satırının altında açılan üretim detayı (YN a2b9aa7a)
  const [acikDetay, setAcikDetay] = useState<Set<string>>(new Set());
  const PAGE_SIZE = 25;
  const isPlanlaTab = activeTab === "planla";

  function toggleDetay(key: string) {
    setAcikDetay((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function togglePlanlama(partiKey: string) {
    setAcikPlanlama((current) => {
      const next = new Set(current);
      if (next.has(partiKey)) next.delete(partiKey);
      else next.add(partiKey);
      return next;
    });
  }

  const DURUM_OPTIONS: Array<{ value: UretimEmriDurum | "hepsi"; label: string }> = [
    { value: "hepsi", label: t("admin.erp.uretimEmirleri.statuses.hepsi") },
    { value: "atanmamis", label: t("admin.erp.uretimEmirleri.statuses.atanmamis") },
    { value: "planlandi", label: t("admin.erp.uretimEmirleri.statuses.planlandi") },
    { value: "uretimde", label: t("admin.erp.uretimEmirleri.statuses.uretimde") },
    { value: "montaj_bekliyor", label: t("admin.erp.uretimEmirleri.statuses.montaj_bekliyor") },
    { value: "tamamlandi", label: t("admin.erp.uretimEmirleri.statuses.tamamlandi") },
    { value: "iptal", label: t("admin.erp.uretimEmirleri.statuses.iptal") },
  ];

  const SORT_OPTIONS = [
    { value: "created_at", label: t("admin.erp.uretimEmirleri.sortOptions.createdAt") },
    { value: "bitis_tarihi", label: t("admin.erp.uretimEmirleri.sortOptions.bitisTarihi") },
    { value: "baslangic_tarihi", label: t("admin.erp.uretimEmirleri.sortOptions.baslangicTarihi") },
    { value: "emir_no", label: t("admin.erp.uretimEmirleri.sortOptions.emirNo") },
  ];

  const params = {
    ...(search ? { q: search } : {}),
    ...(durum !== "hepsi" ? { durum } : {}),
    ...(showCompleted ? { tamamlananlariGoster: true } : {}),
    sort: sortBy,
    order: (sortBy === "bitis_tarihi" ? "asc" : "desc") as "asc" | "desc",
    page: page,
    limit: PAGE_SIZE,
  };

  const { data, isLoading, isFetching, refetch } = useListUretimEmirleriAdminQuery(params, { pollingInterval: 15000, refetchOnFocus: true });
  const [deleteEmri, deleteState] = useDeleteUretimEmriAdminMutation();
  const { data: kuyruklar = [], isFetching: kuyrukFetching } = useListKuyrukAdminQuery(undefined, {
    skip: !cikarTarget,
  });
  const [kuyrukCikar, { isLoading: cikarLoading }] = useKuyrukCikarAdminMutation();

  const rawItems = data?.items ?? [];

  const items = useMemo(() => {
    return [...rawItems].sort((a, b) => {
      const partiCompare = (a.partiNo ?? "ZZZ").localeCompare(b.partiNo ?? "ZZZ", "tr");
      if (partiCompare !== 0) return partiCompare;
      if (sortBy !== "bitis_tarihi") return 0;
      const dateA = a.tahminiBitisTarihi;
      const dateB = b.tahminiBitisTarihi;
      if (!dateA && !dateB) return 0;
      if (!dateA) return 1;
      if (!dateB) return -1;
      return dateA < dateB ? -1 : dateA > dateB ? 1 : 0;
    });
  }, [rawItems, sortBy]);

  // Mamul grubu yalniz kalici (parti, mamul) kimliginden olusur; siparis bagi
  // silinse bile grup degismez.
  // Sağ/Sol detayları "Makine ve Montaj Planlama" bloğunda görünür.
  const partiGruplari = useMemo(() => {
    const partiOrder: string[] = [];
    const partiMap = new Map<string, { parti: string; emirIds: string[]; mamulMap: Map<string, UretimEmriDto[]> }>();

    for (const e of items) {
      const parti = e.partiNo ?? "Partisiz Üretimler";
      let bucket = partiMap.get(parti);
      if (!bucket) {
        bucket = { parti, emirIds: [], mamulMap: new Map() };
        partiMap.set(parti, bucket);
        partiOrder.push(parti);
      }
      bucket.emirIds.push(e.id);
      const key = mamulGrupKey(e);
      const grup = bucket.mamulMap.get(key) ?? [];
      grup.push(e);
      bucket.mamulMap.set(key, grup);
    }

    return partiOrder.flatMap((parti) => {
      const bucket = partiMap.get(parti);
      if (!bucket) return [];
      const mamuller = Array.from(bucket.mamulMap.values()).map((emirler) => ({
        key: mamulGrupKey(emirler[0]),
        emirler,
        temsilci: emirler[0],
      }));
      // Grup başlığında gösterilecek ürün grubu (ör. "Pars Grubu").
      // Mamul adının ilk kelimesinden türetilir; karışık gruplarda boş bırakılır.
      const grupAdlari = new Set(
        mamuller
          .map((m) => (m.temsilci.mamulAd ?? "").trim().split(/\s+/)[0])
          .filter((x) => x.length > 1),
      );
      const urunGrubu = grupAdlari.size === 1 ? `${[...grupAdlari][0]} Grubu` : null;
      return [{ parti, emirIds: bucket.emirIds, mamuller, urunGrubu }];
    });
  }, [items]);

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const ozet = useMemo(() => {
    const terminRiskli = items.filter((item) => item.terminRiski && item.durum !== "tamamlandi").length;
    const aktif = items.filter((item) => item.durum === "planlandi" || item.durum === "uretimde").length;
    const tamamlanan = items.filter((item) => item.durum === "tamamlandi").length;
    return { toplam: total, terminRiskli, aktif, tamamlanan };
  }, [total, items]);

  const currentPage = Math.min(page, totalPages - 1);
  const canPrev = currentPage > 0;
  const canNext = (currentPage + 1) * PAGE_SIZE < total;

  const pageNumbers = useMemo(() => {
    const pages: number[] = [];
    const start = Math.max(0, currentPage - 2);
    const end = Math.min(totalPages - 1, currentPage + 2);
    for (let i = start; i <= end; i += 1) pages.push(i);
    return pages;
  }, [currentPage, totalPages]);

  async function confirmDelete() {
    if (!deleteTarget?.length) return;
    try {
      for (const emri of deleteTarget) {
        await deleteEmri(emri.id).unwrap();
      }
      toast.success(t("admin.erp.common.deleted", { item: t("admin.erp.uretimEmirleri.singular") }));
    } catch (err: unknown) {
      const message =
        typeof err === "object" && err && "data" in err
          ? ((err as { data?: { error?: { message?: string; detail?: string } } }).data?.error?.detail ??
            (err as { data?: { error?: { message?: string; detail?: string } } }).data?.error?.message)
          : undefined;
      toast.error(message ?? t("admin.erp.common.deleteFailed"));
    } finally {
      setDelete(null);
    }
  }

  async function confirmCikar() {
    if (!cikarTarget) return;
    const emirIdSet = new Set(cikarTarget.emirIds);
    const allItems = kuyruklar.flatMap((g) => g.kuyruk);
    const emirItems = allItems.filter((k) => emirIdSet.has(k.uretimEmriId));

    if (emirItems.length === 0) {
      toast.error("Bu emrin kuyrukta atanmış operasyonu bulunamadı.");
      setCikarTarget(null);
      return;
    }

    // Aktif veya duraklatılmış operasyonlar çıkarılamaz
    const aktifler = emirItems.filter((k) => k.durum === "calisiyor" || k.durum === "duraklatildi");
    if (aktifler.length > 0) {
      toast.error("Aktif veya duraklatılmış operasyonlar çıkarılamaz. Önce operasyonu durdurun.");
      setCikarTarget(null);
      return;
    }

    const cikarilacaklar = emirItems.filter((k) => k.durum === "bekliyor");
    if (cikarilacaklar.length === 0) {
      toast.error("Bu emrin çıkarılabilir operasyonu bulunamadı.");
      setCikarTarget(null);
      return;
    }

    try {
      for (const item of cikarilacaklar) {
        await kuyrukCikar(item.id).unwrap();
      }
      toast.success(`${cikarilacaklar.length} operasyon makineden çıkarıldı.`);
    } catch (err) {
      toast.error(getApiErrorMessage(err) ?? "Makineden çıkarma sırasında hata oluştu.");
    } finally {
      setCikarTarget(null);
    }
  }

  function getDurumLabel(d: UretimEmriDurum): string {
    return t(`admin.erp.uretimEmirleri.statuses.${d}`);
  }

  function resetFilters() {
    setSearch("");
    setDurum("hepsi");
    setSortBy("bitis_tarihi");
    setPage(0);
  }

  function formatDateShort(value: string | null | undefined) {
    if (!value) return null;
    try {
      const d = new Date(value);
      if (Number.isNaN(d.getTime())) return null;
      return d.toLocaleDateString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric" });
    } catch {
      return null;
    }
  }

  // Bir mamul grubunun (tek emir veya çift taraflı Sağ/Sol) liste gösterim verisi.
  function aggregateMamul(emirler: UretimEmriDto[]) {
    const temsilci = emirler[0];
    const ciftTarafli = emirler.length > 1;
    // Çift taraflı: her iki tarafın planlananı eşittir → mamul adedi = max(tek taraf).
    const planlananMiktar = grupPlanlanan(emirler);
    const siparisPlanlananMiktar = Math.max(0, ...emirler.map((emir) => emir.siparisPlanlananMiktar ?? 0));
    // Taraflar arasında planlanan farklıysa satırda işaretlenir (throw edilmez).
    const asimetrik = grupAsimetrik(emirler);
    // Takım adedi: montaj operasyonundan okunur (toplama/min DEĞİL) — bkz. grupUretilen.
    const uretilen = grupUretilen(emirler);
    const uretilenMiktar = uretilen.miktar ?? 0;
    const uretilenVar = uretilen.miktar !== null;
    // Montaj üretimi takım cinsinden gelir; aynı birimdeki sipariş hedefiyle karşılaştır.
    // Operasyonun parça hedefiyle bölmek yüzdeyi yarıya düşürür (UE-2026-0190).
    const ilerlemeHedefi = uretilen.birim === "Takım" && siparisPlanlananMiktar > 0
      ? siparisPlanlananMiktar
      : planlananMiktar;
    const yuzde = ilerlemeHedefi > 0 ? Math.min(100, Math.round((uretilenMiktar / ilerlemeHedefi) * 100)) : 0;
    const makineAdlari = Array.from(new Set(emirler.map((e) => e.makineAdlari).filter((x): x is string => Boolean(x))));
    const tumAtanmamis = emirler.every((e) => e.makineAtamaSayisi === 0);
    const silinebilir = emirler.every((e) => e.silinebilir);
    const silmeNedeni = emirler.map((e) => e.silmeNedeni).find((x): x is string => Boolean(x)) ?? null;
    const terminRiski = emirler.some((e) => e.terminRiski && e.durum !== "tamamlandi");
    const hepsiTamamlandi = emirler.every((e) => e.durum === "tamamlandi");
    // Birleşik durum: hepsi tamamlandıysa tamamlandi; değilse en az ilerlemiş anlamlı durum.
    const durumOncelik: UretimEmriDurum[] = [
      "atanmamis",
      "montaj_bekliyor",
      "planlandi",
      "uretimde",
      "iptal",
      "tamamlandi",
    ];
    const durum: UretimEmriDurum = hepsiTamamlandi
      ? "tamamlandi"
      : (durumOncelik.find((d) => emirler.some((e) => e.durum === d)) ?? temsilci.durum);
    return {
      temsilci,
      ciftTarafli,
      emirIds: emirler.map((e) => e.id),
      planlananMiktar,
      siparisPlanlananMiktar,
      ilerlemeHedefi,
      asimetrik,
      uretilenMiktar,
      uretilenBirim: uretilen.birim,
      uretilenVar,
      yuzde,
      makineAdlari,
      tumAtanmamis,
      silinebilir,
      silmeNedeni,
      terminRiski,
      durum,
    };
  }

  function renderMamulDeleteButton(silinebilir: boolean, silmeNedeni: string | null, emirler: UretimEmriDto[]) {
    const button = (
      <Button
        variant="ghost"
        size="icon"
        className="size-7 text-destructive hover:text-destructive disabled:text-muted-foreground"
        onClick={() => setDelete(emirler)}
        disabled={!silinebilir}
      >
        <Trash2 className="size-3.5" />
      </Button>
    );
    if (!silinebilir && silmeNedeni) {
      return (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <span>{button}</span>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="max-w-xs">
              <p className="whitespace-pre-line text-xs">{silmeNedeni}</p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      );
    }
    return button;
  }

  return (
    <div className="space-y-4">
      {/* Başlık */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-semibold text-lg">{t("admin.erp.uretimEmirleri.title")}</h1>
          <p className="text-muted-foreground text-sm">
            {t("admin.erp.common.totalCount", {
              count: String(data?.total ?? 0),
              item: t("admin.erp.uretimEmirleri.singular").toLowerCase(),
            })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCcw className={isFetching ? "size-4 animate-spin" : "size-4"} />
          </Button>
          {isPlanlaTab && (
            <Button size="sm" onClick={() => setAktarModalOpen(true)}>
              <Plus className="mr-1 size-4" /> Yeni Üretim Oluştur
            </Button>
          )}
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as "goruntule" | "planla")}>
        <TabsList>
          <TabsTrigger value="goruntule">Üretimleri Görüntüle</TabsTrigger>
          <TabsTrigger value="planla">Üretim Planla</TabsTrigger>
        </TabsList>
      </Tabs>

      {/* Özet Kartlar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: t("admin.erp.uretimEmirleri.summary.total"), value: ozet.toplam, color: "" },
          { label: t("admin.erp.uretimEmirleri.summary.active"), value: ozet.aktif, color: "text-[color:var(--panel-info-ink)]" },
          {
            label: t("admin.erp.uretimEmirleri.summary.terminRiskli"),
            value: ozet.terminRiskli,
            color: ozet.terminRiskli > 0 ? "text-destructive" : "",
          },
          { label: t("admin.erp.uretimEmirleri.summary.completed"), value: ozet.tamamlanan, color: "text-[color:var(--panel-success-ink)]" },
        ].map((s) => (
          <Card key={s.label} className="shadow-none">
            <CardContent className="pt-4 pb-3 px-4">
              <p className="text-xs text-muted-foreground">{s.label}</p>
              <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filtreler */}
      <div className="flex flex-wrap items-center gap-2 justify-end">
        <div className="relative w-full max-w-50">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
          <Input
            className="pl-8 h-8 text-xs"
            placeholder={t("admin.erp.uretimEmirleri.searchPlaceholder")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={durum} onValueChange={(v) => setDurum(v as UretimEmriDurum | "hepsi")}>
          <SelectTrigger className="h-8 w-32 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DURUM_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value} className="text-xs">
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={sortBy} onValueChange={setSortBy}>
          <SelectTrigger className="h-8 w-40 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SORT_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value} className="text-xs">
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="ghost" size="sm" className="h-8 px-2 text-xs" onClick={resetFilters}>
          {t("admin.erp.uretimEmirleri.resetFilters")}
        </Button>
        <Button
          variant={showCompleted ? "secondary" : "outline"}
          size="sm"
          className="h-8 px-3 text-xs"
          onClick={() => setShowCompleted((v) => !v)}
        >
          {showCompleted ? "Tamamlananları Gizle" : "Tamamlananları Göster"}
        </Button>
      </div>

      <Dialog open={aktarModalOpen} onOpenChange={setAktarModalOpen}>
        <DialogContent className="max-h-[var(--panel-appearance-max-h-f449bc9fd)] w-[var(--panel-appearance-w-e65a83b73)] max-w-[var(--panel-appearance-max-w-e65a83b73)] overflow-auto sm:max-w-[var(--panel-appearance-max-w-e65a83b73)]">
          <DialogHeader>
            <DialogTitle>Yeni Üretim Oluştur</DialogTitle>
          </DialogHeader>
          <UretimOlusturGrid
            onCreated={() => {
              setAktarModalOpen(false);
              refetch();
            }}
          />
        </DialogContent>
      </Dialog>

      {/* Tablo — V7 Not 1e/Not 2: parti bazında bölümler. Her parti için
          parti başlığı → mamul satırları (çift taraflı tek satır) → o partinin
          Makine ve Montaj Planlama bloğu. */}
      {isLoading ? (
        <div className="rounded-md border bg-card text-card-foreground shadow-sm overflow-hidden">
          <Table>
            <TableHeader className="bg-muted/[var(--panel-appearance-color-opacity-aa57740de)]">
              <TableRow>
                <TableHead className="w-32">{t("admin.erp.uretimEmirleri.columns.emirNo")}</TableHead>
                <TableHead className="min-w-40">{t("admin.erp.uretimEmirleri.columns.urunId")}</TableHead>
                <TableHead className="w-36">Müşteri</TableHead>
                <TableHead className="w-32">Güncel tahmini bitiş</TableHead>
                <TableHead className="w-24 text-right">{t("admin.erp.uretimEmirleri.columns.planlanan")}</TableHead>
                <TableHead className="w-36">{t("admin.erp.uretimEmirleri.columns.ilerleme")}</TableHead>
                <TableHead className="w-24 text-center">{t("admin.erp.uretimEmirleri.columns.malzeme")}</TableHead>
                {isPlanlaTab && <TableHead className="w-48">Makine</TableHead>}
                {isPlanlaTab && <TableHead className="w-24 text-right pr-4" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={`ue-skel-${i + 1}`}>
                  {Array.from({ length: isPlanlaTab ? 9 : 7 }).map((__, j) => (
                    <TableCell key={`ue-skel-${i + 1}-${j + 1}`}>
                      <Skeleton className="h-5 w-full" />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-md border bg-card text-card-foreground shadow-sm py-16 text-center text-muted-foreground">
          {t("admin.erp.uretimEmirleri.notFound")}
        </div>
      ) : (
        <ListeErrorBoundary>
        <div className="space-y-6">
          {partiGruplari.map((parti) => (
            <div key={parti.parti} className="space-y-2">
              <div className="rounded-md border bg-card text-card-foreground shadow-sm overflow-hidden">
                <div className="bg-muted/[var(--panel-appearance-color-opacity-b322f5a71)] px-4 py-2 flex items-center justify-between gap-2">
                  <div className="flex items-baseline gap-2">
                    {/* Satırdaki emir no ile aynı biçim — daha belirgin (YN b23bee2e) */}
                    <span className="font-bold font-mono text-foreground text-sm">{parti.parti}</span>
                    {parti.urunGrubu && (
                      <span className="text-muted-foreground text-xs">{parti.urunGrubu}</span>
                    )}
                  </div>
                  {isPlanlaTab && (
                    <Button
                      size="sm"
                      variant={acikPlanlama.has(parti.parti) ? "secondary" : "outline"}
                      className="h-7 gap-1 text-xs"
                      onClick={() => togglePlanlama(parti.parti)}
                    >
                      <Wrench className="size-3.5" />
                      Makine ve Montaj Planlama
                      {acikPlanlama.has(parti.parti) ? (
                        <ChevronLeft className="size-3.5 rotate-90" />
                      ) : (
                        <ChevronRight className="size-3.5 rotate-90" />
                      )}
                    </Button>
                  )}
                </div>
                {/* table-fixed: Urun sutunu artan tum genisligi yutup diger
                    sutunlari sikistirmasin; genislikler oransal dagilir
                    (YN 70fe2d32). */}
                <Table className={`table-fixed ${isPlanlaTab ? "min-w-[var(--panel-appearance-min-w-ba72d8dd1)]" : "min-w-[var(--panel-appearance-min-w-828a3e491)]"}`}>
                  <TableHeader className="bg-muted/[var(--panel-appearance-color-opacity-aa57740de)]">
                    <TableRow>
                      <TableHead className="w-[var(--panel-appearance-w-d1e1d77ec)]" />
                      <TableHead className="w-[var(--panel-appearance-w-234d0e738)]">{t("admin.erp.uretimEmirleri.columns.emirNo")}</TableHead>
                      <TableHead className="w-[var(--panel-appearance-w-a0e12e68c)]">{t("admin.erp.uretimEmirleri.columns.urunId")}</TableHead>
                      <TableHead className="w-[var(--panel-appearance-w-1137d6133)]">Müşteri</TableHead>
                      <TableHead className="w-[var(--panel-appearance-w-7f147472f)]">Güncel tahmini bitiş</TableHead>
                      <TableHead className="w-[var(--panel-appearance-w-f9c014bef)] text-right">
                        {t("admin.erp.uretimEmirleri.columns.planlanan")}
                      </TableHead>
                      <TableHead className="w-[var(--panel-appearance-w-3ccce1f4d)] text-right">Üretilen</TableHead>
                      <TableHead className="w-[var(--panel-appearance-w-234d0e738)]">{t("admin.erp.uretimEmirleri.columns.ilerleme")}</TableHead>
                      <TableHead className="w-[var(--panel-appearance-w-23ec5e7f2)] text-center">
                        {t("admin.erp.uretimEmirleri.columns.malzeme")}
                      </TableHead>
                      {isPlanlaTab && <TableHead className="w-[var(--panel-appearance-w-011fbf3ab)]">Makine</TableHead>}
                      {isPlanlaTab && <TableHead className="w-[var(--panel-appearance-w-23ec5e7f2)] text-right pr-4" />}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {parti.mamuller.map((mamul) => {
                      const agg = aggregateMamul(mamul.emirler);
                      const e = agg.temsilci;
                      const activeEmirler = mamul.emirler.filter(x=>!['tamamlandi','iptal'].includes(x.durum));
                      const estimates = activeEmirler.map(x=>x.tahminiBitisTarihi);
                      const estimatedEnd = estimates.length && estimates.every((v):v is string=>!!v) ? [...estimates].sort().at(-1)! : null;
                      const planlananBitis = estimatedEnd ? panelTarih(estimatedEnd, true) : null;
                      const displayUrunAd = e.mamulAd ?? e.mamulUrunId;
                      const displayUrunKod = e.mamulKod;
                      return (
                        <Fragment key={mamul.key}>
                        <TableRow
                          className={`group transition-colors hover:bg-muted ${agg.terminRiski ? "bg-destructive/[var(--panel-appearance-color-opacity-d1ce334b6)]" : ""}`}
                        >
                          {/* Detay panelini aç/kapat (YN a2b9aa7a) */}
                          <TableCell className="pr-0 align-top">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-6"
                              aria-label={acikDetay.has(mamul.key) ? "Detayı kapat" : "Detayı aç"}
                              aria-expanded={acikDetay.has(mamul.key)}
                              onClick={() => toggleDetay(mamul.key)}
                            >
                              <ChevronRight
                                className={`size-4 transition-transform ${acikDetay.has(mamul.key) ? "rotate-90" : ""}`}
                              />
                            </Button>
                          </TableCell>

                          {/* Emir No + Durum */}
                          <TableCell>
                            <div className="font-bold font-mono text-sm text-foreground leading-none">{e.emirNo}</div>
                            <Badge
                              className="mt-1 px-2 py-0 text-[length:var(--panel-appearance-text-38cb6b4a2)] font-semibold"
                              variant={agg.terminRiski ? "destructive" : EMIR_DURUM_BADGE[agg.durum]}
                            >
                              {getDurumLabel(agg.durum)}
                            </Badge>
                          </TableCell>

                          {/* Ürün (mamul bazında) */}
                          <TableCell>
                            <div className="min-w-0 flex-1">
                              <div className="font-medium text-sm text-foreground line-clamp-1">{displayUrunAd}</div>
                              {displayUrunKod && (
                                <div className="text-xs text-muted-foreground font-mono">{displayUrunKod}</div>
                              )}
                            </div>
                          </TableCell>

                          {/* Müşteri */}
                          <TableCell>
                            {e.musteriAd ? (
                              <div
                                className="truncate font-medium text-foreground text-sm"
                                title={e.musteriDetay || e.musteriAd || undefined}
                              >
                                {e.musteriAd}
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground italic">
                                {t("admin.erp.uretimEmirleri.siparissiz")}
                              </span>
                            )}
                          </TableCell>

                          {/* Planlanan Bitiş */}
                          <TableCell>
                            {planlananBitis ? (
                              <div className="text-sm font-medium text-foreground">{planlananBitis.tarih} {planlananBitis.saat}</div>
                            ) : (
                              <span className="text-xs text-muted-foreground">{activeEmirler.length ? "Bitiş belirsiz" : "Tamamlandı"}</span>
                            )}
                            {agg.terminRiski && (
                              <div className="flex items-center gap-1 mt-0.5">
                                <AlertTriangle className="size-3 text-destructive" />
                                <span className="text-[length:var(--panel-appearance-text-38cb6b4a2)] text-destructive font-medium">Termin riski</span>
                              </div>
                            )}
                          </TableCell>

                          {/* Planlanan Miktar */}
                          <TableCell className="text-right">
                            <span className="font-bold text-sm text-foreground">
                              {agg.ilerlemeHedefi.toLocaleString("tr-TR")}
                            </span>
                            <div className="text-xs font-medium text-muted-foreground">{agg.uretilenBirim}</div>
                            {agg.asimetrik && (
                              <div className="font-medium text-[length:var(--panel-appearance-text-38cb6b4a2)] text-[color:var(--panel-warning-ink)]">Taraflar farklı planlı</div>
                            )}
                          </TableCell>

                          {/* Üretilen — montaj operasyonundan okunur; operatör veri
                              girmediyse boş kalır (YN b23bee2e) */}
                          <TableCell className="text-right">
                            {agg.uretilenVar ? (
                              <span className="font-semibold text-foreground text-sm">
                                {agg.uretilenMiktar.toLocaleString("tr-TR")}{" "}
                                <span className="font-normal text-[length:var(--panel-appearance-text-38cb6b4a2)] text-muted-foreground">{agg.uretilenBirim}</span>
                              </span>
                            ) : (
                              <span className="text-muted-foreground text-xs">—</span>
                            )}
                          </TableCell>

                          {/* İlerleme — yalnız çubuk; makine kırılımı detay paneline taşındı (YN a2b9aa7a) */}
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <Progress value={Math.min(100, agg.yuzde)} className="h-1.5 max-w-20 flex-1" />
                              <span className="font-bold text-[length:var(--panel-appearance-text-38cb6b4a2)] text-muted-foreground tabular-nums">{agg.yuzde}%</span>
                            </div>
                          </TableCell>

                          {/* Malzeme */}
                          <TableCell className="text-center">
                            <MalzemeBadge
                              urunId={e.urunId}
                              miktar={e.planlananMiktar}
                              receteId={e.receteId}
                              atla={agg.durum === "tamamlandi"}
                            />
                          </TableCell>

                          {/* Makine (mamul özeti — atama bloktan yapılır) */}
                          {isPlanlaTab && (
                            <TableCell>
                              {agg.tumAtanmamis ? (
                                <span className="text-xs text-muted-foreground">Atanmamış</span>
                              ) : (
                                <div className="space-y-1">
                                  <div className="text-xs font-medium text-foreground flex items-center gap-1">
                                    <Factory className="size-3 text-muted-foreground shrink-0" />
                                    <span className="truncate max-w-30">{agg.makineAdlari.join(", ")}</span>
                                  </div>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-6 text-[length:var(--panel-appearance-text-6d3b65a0d)] px-1.5 text-destructive hover:text-destructive gap-1"
                                    onClick={() => setCikarTarget({ emirNo: e.emirNo, emirIds: agg.emirIds })}
                                  >
                                    <X className="size-3" />
                                    Makineden Çıkar
                                  </Button>
                                </div>
                              )}
                            </TableCell>
                          )}

                          {/* Aksiyonlar */}
                          {isPlanlaTab && (
                            <TableCell className="text-right pr-3">
                              <div className="flex justify-end items-center gap-0.5">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-7 text-indigo-600"
                                  title="Reçete Detayı"
                                  onClick={() => setSelectedEmirForRecete(e.id)}
                                >
                                  <Wrench className="size-3.5" />
                                </Button>
                                <Button variant="ghost" size="icon" className="size-7" asChild>
                                  <Link href={`/admin/uretim-emirleri/${e.id}`}>
                                    <Eye className="size-3.5" />
                                  </Link>
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-7"
                                  onClick={() => {
                                    setEditing(e);
                                  }}
                                >
                                  <Pencil className="size-3.5" />
                                </Button>
                                {renderMamulDeleteButton(agg.silinebilir, agg.silmeNedeni, mamul.emirler)}
                              </div>
                            </TableCell>
                          )}
                        </TableRow>
                        {acikDetay.has(mamul.key) && (
                          <TableRow key={`${mamul.key}-detay`} className="hover:bg-transparent">
                            <TableCell colSpan={isPlanlaTab ? 11 : 9} className="bg-muted p-0">
                              <MamulDetay emirId={mamul.emirler[0].id} />
                            </TableCell>
                          </TableRow>
                        )}
                      </Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Partinin Makine ve Montaj Planlama bloğu — butonla açılır */}
              {isPlanlaTab && acikPlanlama.has(parti.parti) && (
                <MakineMontajPlanlama uretimEmriIds={parti.emirIds} />
              )}
            </div>
          ))}

          {total > PAGE_SIZE && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-muted/[var(--panel-appearance-color-opacity-3ccce1f4d)] px-4 py-3">
              <p className="text-muted-foreground text-sm">
                {currentPage * PAGE_SIZE + 1}–{Math.min((currentPage + 1) * PAGE_SIZE, total)} / {total}
              </p>
              <div className="flex flex-wrap items-center gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!canPrev || isFetching}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                >
                  <ChevronLeft className="size-4 mr-1" />
                  Önceki
                </Button>
                {pageNumbers.map((pageNum) => (
                  <Button
                    key={pageNum}
                    variant={pageNum === currentPage ? "default" : "outline"}
                    size="sm"
                    className="min-w-9 h-8"
                    disabled={isFetching}
                    onClick={() => setPage(pageNum)}
                  >
                    {pageNum + 1}
                  </Button>
                ))}
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!canNext || isFetching}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Sonraki
                  <ChevronRight className="size-4 ml-1" />
                </Button>
              </div>
            </div>
          )}
        </div>
        </ListeErrorBoundary>
      )}

      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[var(--panel-appearance-max-h-f449bc9fd)] w-[var(--panel-appearance-w-e65a83b73)] max-w-[var(--panel-appearance-max-w-e65a83b73)] overflow-auto sm:max-w-[var(--panel-appearance-max-w-e65a83b73)]">
          <DialogHeader>
            <DialogTitle>Üretimi Düzelt</DialogTitle>
          </DialogHeader>
          {editing && (
            <DialogErrorBoundary>
              <UretimOlusturGrid
                mod="duzenle"
                emri={editing}
                onCreated={() => {
                  setEditing(null);
                  refetch();
                }}
              />
            </DialogErrorBoundary>
          )}
        </DialogContent>
      </Dialog>

      {/* Sil Onayı */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(v) => !v && setDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("admin.erp.uretimEmirleri.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("admin.erp.common.deleteDescriptionIrreversible", {
                name: deleteTarget?.map((emri) => emri.emirNo).join(", ") ?? "",
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("admin.common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={deleteState.isLoading}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/[var(--panel-appearance-color-opacity-883caeb7c)]"
            >
              {deleteState.isLoading ? t("admin.erp.common.deleting") : t("admin.common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Makineden Çıkar Onayı */}
      <AlertDialog open={!!cikarTarget} onOpenChange={(v) => !v && setCikarTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Makineden Çıkar</AlertDialogTitle>
            <AlertDialogDescription>
              <strong>{cikarTarget?.emirNo}</strong> emrinin tüm makine atamaları kaldırılacak. Devam edilsin mi?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>İptal</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmCikar}
              disabled={cikarLoading || kuyrukFetching}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/[var(--panel-appearance-color-opacity-883caeb7c)]"
            >
              {cikarLoading ? "Çıkarılıyor…" : kuyrukFetching ? "Yükleniyor…" : "Evet, Çıkar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ReceteDetayModal
        emirId={selectedEmirForRecete}
        onOpenChange={(open) => !open && setSelectedEmirForRecete(null)}
      />
    </div>
  );
}
