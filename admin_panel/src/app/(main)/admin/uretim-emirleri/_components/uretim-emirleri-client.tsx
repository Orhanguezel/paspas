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
  Pencil,
  Plus,
  RefreshCcw,
  Search,
  Trash2,
  Wrench,
  Ellipsis,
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
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useLocaleContext } from "@/i18n/LocaleProvider";
import {
  useListSiparisIslemleriAdminQuery,
  useUretimeAktarAdminMutation,
} from "@/integrations/endpoints/admin/erp/satis_siparisleri_admin.endpoints";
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

import { MalzemeYeterlilikButton } from "./malzeme-yeterlilik-modal";
import { ReceteDetayModal } from "./recete-detay-modal";

function TerminRiskiBilgisi({ tarihler }: { tarihler: string[] }) {
  const [acilis, setAcilis] = useState<"onizleme" | "sabit" | null>(null);

  function goster() {
    setAcilis((mevcut) => mevcut ?? "onizleme");
  }

  function onizlemeyiKapat() {
    setAcilis((mevcut) => mevcut === "onizleme" ? null : mevcut);
  }

  return (
    <Popover open={acilis !== null} onOpenChange={(acik) => setAcilis(acik ? "sabit" : null)}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="ml-1 inline-flex items-center gap-1 rounded text-xs text-destructive focus-visible:outline-2 focus-visible:outline-ring"
          onPointerEnter={(event) => { if (event.pointerType === "mouse") goster(); }}
          onPointerLeave={onizlemeyiKapat}
          onFocus={(event) => { if (event.target.matches(":focus-visible")) goster(); }}
          onBlur={onizlemeyiKapat}
          onClick={(event) => {
            event.preventDefault();
            setAcilis((mevcut) => mevcut === "sabit" ? null : "sabit");
          }}
        >
          <AlertTriangle className="size-3" aria-hidden="true" /> Termin riski
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        className="w-auto max-w-[calc(100vw-2rem)] px-3 py-2 text-xs"
        aria-label="Termin tarihi"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        {tarihler.length ? tarihler.map((tarih) => <div key={tarih}>Termin tarihi {tarih}</div>) : "Termin tarihi kayıtlı değil"}
      </PopoverContent>
    </Popover>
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
  bekliyor: { metin: "Bekliyor", sinif: "bg-muted text-muted-foreground" },
  planlandi: { metin: "Planlandı", sinif: "bg-muted text-muted-foreground" },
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

function planTarihi(value: string | null | undefined) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", day: "2-digit", month: "2-digit", year: "numeric" });
}

function UretimMiktari({ uretilen, hedef, birim }: { uretilen: number | null; hedef: number; birim: string }) {
  return <span className="tabular-nums"><strong>{uretilen?.toLocaleString("tr-TR") ?? "—"}</strong>{" / "}{hedef.toLocaleString("tr-TR")} {birim}</span>;
}

function MamulDetay({ listedEmirler, planla }: { listedEmirler: UretimEmriDto[]; planla: boolean }) {
  const { currentData, isLoading, isError } = useGetUretimEmriMamulGroupAdminQuery(listedEmirler[0].id);
  const emirler = currentData ?? listedEmirler;
  const operasyonlar = emirler.flatMap((emir) => emir.operasyonlar.map((op) => ({ emir, op })));
  const mesaj = isLoading ? "Parça kayıtları yükleniyor…" : isError ? "Parça kayıtları yüklenemedi."
    : operasyonlar.length === 0 ? "Bu emir için operasyon kaydı yok." : null;

  return <>
    {mesaj && <TableRow className="bg-muted"><TableCell colSpan={planla ? 8 : 7}
      className={isError ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>{mesaj}</TableCell></TableRow>}
    {operasyonlar.map(({ emir, op }, index) => {
      const durum = opDurumu(op);
      return <TableRow key={`${emir.id}-${op.operasyonAdi}-${index}`} className="bg-muted/60 text-xs">
        <TableCell />
        <TableCell className="whitespace-normal wrap-anywhere">{op.makineAd ?? "Atama bekliyor"}</TableCell>
        <TableCell className="whitespace-normal wrap-anywhere">
          <div className="font-medium">{op.operasyonUrunAd ?? op.operasyonAdi}</div>
          {op.operasyonUrunKod && <div className="text-muted-foreground">{op.operasyonUrunKod}</div>}
        </TableCell>
        <TableCell />
        <TableCell className="whitespace-normal">
          <span className={`inline-block rounded px-1.5 py-0.5 ${durum.sinif}`}>{durum.metin}</span>
          {op.montaj && <Badge variant="outline" className="mt-1">Montaj</Badge>}
        </TableCell>
        <TableCell className="whitespace-normal text-right"><UretimMiktari uretilen={op.uretilenMiktar} hedef={op.planlananMiktar} birim={op.operasyonBirim ?? "adet"} /></TableCell>
        <TableCell className="whitespace-normal tabular-nums">{planTarihi(op.tahminiBitis)}</TableCell>
        {planla && <TableCell />}
      </TableRow>;
    })}
  </>;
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
export default function UretimEmirleriClient({ initialView = "planla" }: { initialView?: "goruntule" | "planla" }) {
  const { t } = useLocaleContext();
  const [search, setSearch] = useState("");
  const [durum, setDurum] = useState<UretimEmriDurum | "hepsi">("hepsi");
  const [showCompleted, setShowCompleted] = useState(false);
  const [sortBy, setSortBy] = useState("bitis_tarihi");
  const [aktarModalOpen, setAktarModalOpen] = useState(false);
  const [editing, setEditing] = useState<UretimEmriDto | null>(null);
  const [deleteTarget, setDelete] = useState<UretimEmriDto[] | null>(null);
  const [selectedEmirForRecete, setSelectedEmirForRecete] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  // Emir satırının altında açılan üretim detayı (YN a2b9aa7a)
  const [acikDetay, setAcikDetay] = useState<Set<string>>(new Set());
  const PAGE_SIZE = 25;
  const isPlanlaTab = initialView === "planla";

  function toggleDetay(key: string) {
    setAcikDetay((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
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
    const yariMamulEmirleri = emirler.filter((emir) => emir.montajMiktarlari);
    const receteTakimHedefi = Math.max(0, ...yariMamulEmirleri.map((emir) => {
      const oran = emir.montajMiktarlari?.parcaPerTakim ?? 0;
      return oran > 0 ? Math.ceil(emir.planlananMiktar / oran) : 0;
    }));
    const ilerlemeHedefi = yariMamulEmirleri.length
      ? siparisPlanlananMiktar || receteTakimHedefi
      : uretilen.birim === "Takım" && siparisPlanlananMiktar > 0
      ? siparisPlanlananMiktar
      : planlananMiktar;
    const yuzde = ilerlemeHedefi > 0 ? Math.min(100, Math.round((uretilenMiktar / ilerlemeHedefi) * 100)) : 0;
    const silinebilir = emirler.every((e) => e.silinebilir);
    const silmeNedeni = emirler.map((e) => e.silmeNedeni).find((x): x is string => Boolean(x)) ?? null;
    const riskliEmirler = emirler.filter((e) => e.terminRiski && e.durum !== "tamamlandi");
    const terminRiski = riskliEmirler.length > 0;
    const riskTerminTarihleri = [...new Set(riskliEmirler.map((emir) => emir.terminTarihi).filter(Boolean))]
      .sort()
      .map(formatDateShort)
      .filter((tarih): tarih is string => tarih !== null);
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
      planlananMiktar,
      siparisPlanlananMiktar,
      ilerlemeHedefi,
      asimetrik,
      uretilenMiktar,
      uretilenBirim: uretilen.birim,
      uretilenVar,
      yuzde,
      silinebilir,
      silmeNedeni,
      terminRiski,
      riskTerminTarihleri,
      durum,
    };
  }

  return (
    <div className="min-w-0 space-y-3">
      {/* Başlık */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-semibold text-lg">{t("admin.erp.uretimEmirleri.title")}</h1>
        <div className="flex items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/operator/ekstruzyon">Ekstrüzyon</Link>
          </Button>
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


      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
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
          <div key={s.label} className="flex items-baseline gap-1.5">
            <dt className="text-muted-foreground">{s.label}</dt>
            <dd className={`font-semibold tabular-nums ${s.color}`}>{s.value}</dd>
          </div>
        ))}
      </dl>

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

      {isLoading ? (
        <div className="rounded-md border bg-card p-3" aria-busy="true">
          {Array.from({ length: 5 }, (_, i) => <Skeleton className="mb-2 h-9 w-full" key={i} />)}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-md border bg-card text-card-foreground shadow-sm py-16 text-center text-muted-foreground">
          {t("admin.erp.uretimEmirleri.notFound")}
        </div>
      ) : (
        <ListeErrorBoundary>
        <div className="space-y-3">
          <div className="rounded-md border bg-card text-card-foreground">
            <Table
              className="[&_th]:h-8 [&_th]:whitespace-normal"
              containerProps={{ tabIndex: 0, role: "region", "aria-label": "Üretim emirleri", style: { maxHeight: "70dvh", overflow: "auto" } }}
            >
            <TableHeader className="sticky top-0 z-10 bg-card shadow-sm">
              <TableRow>
                <TableHead><span className="sr-only">Operasyonlar</span></TableHead>
                <TableHead>{t("admin.erp.uretimEmirleri.columns.emirNo")}</TableHead>
                <TableHead className="w-[22%] min-w-44">Ürün</TableHead>
                <TableHead className="w-[18%] min-w-40">Müşteri</TableHead>
                <TableHead>Durum</TableHead>
                <TableHead className="text-right">Üretilen / Hedef</TableHead>
                <TableHead>Planlanan Bitiş</TableHead>
                {isPlanlaTab && <TableHead><span className="sr-only">İşlemler</span></TableHead>}
              </TableRow>
            </TableHeader>
              {partiGruplari.map((parti) => (
                <TableBody key={parti.parti} aria-label={parti.parti}>
                  {parti.emirIds.length > 1 && <TableRow className="bg-muted/50">
                    <TableHead colSpan={isPlanlaTab ? 8 : 7} scope="rowgroup">
                      <div className="flex flex-wrap items-baseline gap-2 py-1">
                        <span className="font-bold font-mono text-foreground text-sm">{parti.parti}</span>
                        {parti.urunGrubu && <span className="text-muted-foreground text-xs">{parti.urunGrubu}</span>}
                      </div>
                    </TableHead>
                  </TableRow>}
                    {parti.mamuller.map((mamul) => {
                      const agg = aggregateMamul(mamul.emirler);
                      const e = agg.temsilci;
                      const activeEmirler = mamul.emirler.filter(x=>!['tamamlandi','iptal'].includes(x.durum));
                      const estimates = activeEmirler.map(x=>x.tahminiBitisTarihi);
                      const estimatedEnd = estimates.length && estimates.every((v):v is string=>!!v) ? [...estimates].sort().at(-1)! : null;
                      const planlananBitis = planTarihi(estimatedEnd);
                      const displayUrunAd = e.mamulAd || e.urunAd || e.mamulUrunId;
                      const displayUrunKod = e.mamulKod ?? e.urunKod;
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

                          <TableCell className="font-bold font-mono text-sm">{e.emirNo}</TableCell>

                          {/* Ürün (mamul bazında) */}
                          <TableCell>
                            <div className="whitespace-normal wrap-anywhere">
                              <Link href={`/admin/uretim-emirleri/${e.id}`} className="font-medium text-sm text-foreground hover:underline">{displayUrunAd}</Link>
                              {displayUrunKod && (
                                <div className="text-xs text-muted-foreground font-mono">{displayUrunKod}</div>
                              )}
                            </div>
                          </TableCell>

                          {/* Müşteri */}
                          <TableCell>
                            {e.musteriAd ? (
                              <div
                                className="whitespace-normal wrap-anywhere font-medium text-foreground text-sm"
                                title={e.musteriDetay || e.musteriAd || undefined}
                              >
                                {e.musteriAd}
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground italic">
                                Stok için üretim
                              </span>
                            )}
                          </TableCell>

                          <TableCell>
                            <Badge
                              className="px-2 py-0 text-[length:var(--panel-appearance-text-38cb6b4a2)] font-semibold"
                              variant={agg.terminRiski ? "destructive" : EMIR_DURUM_BADGE[agg.durum]}
                            >
                              {getDurumLabel(agg.durum)}
                            </Badge>
                            {agg.terminRiski && <TerminRiskiBilgisi tarihler={agg.riskTerminTarihleri} />}
                            <MalzemeYeterlilikButton urunId={e.urunId} miktar={e.planlananMiktar} receteId={e.receteId} />
                          </TableCell>

                          <TableCell className="whitespace-normal text-right">
                            <UretimMiktari uretilen={agg.uretilenVar ? agg.uretilenMiktar : null} hedef={agg.ilerlemeHedefi} birim={agg.uretilenBirim.toLocaleLowerCase("tr-TR")} />
                            {agg.asimetrik && <div className="text-xs text-[color:var(--panel-warning-ink)]">Taraflar farklı planlı</div>}
                          </TableCell>

                          <TableCell className="whitespace-normal tabular-nums">{planlananBitis}</TableCell>

                          {isPlanlaTab && <TableCell className="text-right">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="size-7" aria-label={`${e.emirNo} işlemleri`}><Ellipsis className="size-4" /></Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onSelect={() => setSelectedEmirForRecete(e.id)}><Wrench /> Reçete Detayı</DropdownMenuItem>
                                <DropdownMenuItem asChild><Link href={`/admin/uretim-emirleri/${e.id}`}><Eye /> Görüntüle</Link></DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => setEditing(e)}><Pencil /> Düzenle</DropdownMenuItem>
                                <DropdownMenuItem variant="destructive" disabled={!agg.silinebilir} title={agg.silmeNedeni ?? undefined} onSelect={() => setDelete(mamul.emirler)}>
                                  <Trash2 /> Sil
                                </DropdownMenuItem>
                                {!agg.silinebilir && agg.silmeNedeni && <p className="max-w-56 px-2 py-1 text-xs text-muted-foreground">{agg.silmeNedeni}</p>}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </TableCell>}
                        </TableRow>
                        {acikDetay.has(mamul.key) && <MamulDetay listedEmirler={mamul.emirler} planla={isPlanlaTab} />}
                      </Fragment>
                      );
                    })}
                </TableBody>
              ))}
            </Table>
          </div>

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

      <ReceteDetayModal
        emirId={selectedEmirForRecete}
        onOpenChange={(open) => !open && setSelectedEmirForRecete(null)}
      />
    </div>
  );
}
