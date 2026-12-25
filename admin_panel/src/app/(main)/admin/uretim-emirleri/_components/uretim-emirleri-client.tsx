"use client";

// =============================================================
// FILE: uretim-emirleri-client.tsx
// Paspas ERP — Üretim Emirleri liste-detay sayfası
// =============================================================

import { Component, type ReactNode, useEffect, useMemo, useState } from "react";

import Link from "next/link";

import { ChevronLeft, ChevronRight, Plus, RefreshCcw, Search, Trash2 } from "lucide-react";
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
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useLocaleContext } from "@/i18n/LocaleProvider";
import {
  useListSiparisIslemleriAdminQuery,
  useUretimeAktarAdminMutation,
} from "@/integrations/endpoints/admin/erp/satis_siparisleri_admin.endpoints";
import {
  useDeleteUretimEmriAdminMutation,
  useListUretimEmirleriAdminQuery,
  useUpdateMamulUretimEmriAdminMutation,
} from "@/integrations/endpoints/admin/erp/uretim_emirleri_admin.endpoints";
import { useListUrunlerAdminQuery } from "@/integrations/endpoints/admin/erp/urunler_admin.endpoints";
import type { SiparisIslemSatiri } from "@/integrations/shared/erp/satis_siparisleri.types";
import type { UretimEmriDto, UretimEmriDurum } from "@/integrations/shared/erp/uretim_emirleri.types";
import { groupProductionOrders } from "@/integrations/shared/erp/uretim_emirleri.types";
import { cn } from "@/lib/utils";

import { ReceteDetayModal } from "./recete-detay-modal";
import { UretimEmriDetayPaneli } from "./uretim-emri-detay-paneli";
import { UretimEmriKartListesi } from "./uretim-emri-kart-listesi";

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
  // Liste-detay seçimi; dar ekranda detay görünümüne geçişi de tutar.
  const [seciliKey, setSeciliKey] = useState<string | null>(null);
  const [mobilDetay, setMobilDetay] = useState(false);
  const PAGE_SIZE = 25;
  const isPlanlaTab = initialView === "planla";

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
    groupPage: page,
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

  const productGroups = useMemo(() => groupProductionOrders(items), [items]);
  // İlk açılışta ve seçili kayıt listeden çıktığında ilk görünür üretim seçilir.
  const seciliMamul = useMemo(() => {
    const mamuller = productGroups.flatMap((group) => group.products);
    return mamuller.find((mamul) => mamul.key === seciliKey) ?? mamuller[0] ?? null;
  }, [productGroups, seciliKey]);

  const total = data?.total ?? 0;
  const totalPages = data?.pageCount ?? Math.max(1, Math.ceil(total / PAGE_SIZE));

  const ozet = useMemo(() => {
    const terminRiskli = items.filter((item) => item.terminRiski && item.durum !== "tamamlandi").length;
    const aktif = items.filter((item) => item.durum === "planlandi" || item.durum === "uretimde").length;
    const tamamlanan = items.filter((item) => item.durum === "tamamlandi").length;
    return { toplam: total, terminRiskli, aktif, tamamlanan };
  }, [total, items]);

  const currentPage = data?.page ?? Math.min(page, totalPages - 1);
  const pageOffset = data?.offset ?? currentPage * PAGE_SIZE;
  const canPrev = currentPage > 0;
  const canNext = currentPage + 1 < totalPages;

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

  function resetFilters() {
    setSearch("");
    setDurum("hepsi");
    setSortBy("bitis_tarihi");
    setPage(0);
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
        <div className="grid gap-3 lg:grid-cols-[minmax(0,45fr)_minmax(0,55fr)]">
          <div className={cn("min-w-0 space-y-3", mobilDetay && "hidden lg:block")}>
          <section aria-label="Üretim emirleri" className="space-y-3 lg:max-h-[70dvh] lg:overflow-auto lg:pr-1">
            <UretimEmriKartListesi
              gruplar={productGroups}
              seciliKey={seciliMamul?.key ?? null}
              onSec={(key) => {
                setSeciliKey(key);
                setMobilDetay(true);
              }}
            />
          </section>

          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-muted/[var(--panel-appearance-color-opacity-3ccce1f4d)] px-4 py-3">
              <p className="text-muted-foreground text-sm">
                {pageOffset + 1}–{pageOffset + items.length} / {total}
              </p>
              <div className="flex flex-wrap items-center gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!canPrev || isFetching}
                  onClick={() => setPage(currentPage - 1)}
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
                  onClick={() => setPage(currentPage + 1)}
                >
                  Sonraki
                  <ChevronRight className="size-4 ml-1" />
                </Button>
              </div>
            </div>
          )}
          </div>

          <div className={cn("min-w-0", !mobilDetay && "hidden lg:block")}>
            <div className="lg:max-h-[70dvh] lg:overflow-auto">
              {seciliMamul && (
                <UretimEmriDetayPaneli
                  key={seciliMamul.key}
                  emirler={seciliMamul.emirler}
                  onGeri={() => setMobilDetay(false)}
                  islemler={{
                    islemlerAcik: isPlanlaTab,
                    onRecete: setSelectedEmirForRecete,
                    onDuzenle: setEditing,
                    onSil: setDelete,
                  }}
                />
              )}
            </div>
          </div>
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
