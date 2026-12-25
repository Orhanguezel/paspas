"use client";

// =============================================================
// FILE: src/app/(main)/admin/uretim-emirleri/[id]/_components/uretim-emri-detay-client.tsx
// Paspas ERP — Üretim Emri Detay: ilerleme + makine kuyruğu + durum güncelleme
// =============================================================

import { useEffect, useState } from "react";

import Link from "next/link";

import { AlertTriangle, ArrowLeft, Pencil, RefreshCcw } from "lucide-react";

import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { getApiErrorMessage } from "@/integrations/api-error";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useListIsYukleriAdminQuery } from "@/integrations/endpoints/admin/erp/is_yukler_admin.endpoints";
import { useCheckYeterlilikAdminQuery } from "@/integrations/endpoints/admin/erp/stoklar_admin.endpoints";
import { useCloseUretimEmriAdminMutation, useGetUretimEmriAdminQuery, useLazyGetUretimKarsilastirmaAdminQuery, useGetKalanYarimamullerAdminQuery, useSifirlaKalanYarimamullerAdminMutation } from "@/integrations/endpoints/admin/erp/uretim_emirleri_admin.endpoints";
import type { UretimKarsilastirma } from "@/integrations/shared/erp/uretim_emirleri.types";
import { IS_YUKU_DURUM_BADGE, IS_YUKU_DURUM_LABELS } from "@/integrations/shared/erp/is_yukler.types";
import { EMIR_DURUM_BADGE, EMIR_DURUM_LABELS } from "@/integrations/shared/erp/uretim_emirleri.types";

import UretimEmriForm from "../../_components/uretim-emri-form";
import { uretimAmaci } from "../../_components/uretim-emri-ozet";

interface Props {
  id: string;
}

export default function UretimEmriDetayClient({ id }: Props) {
  const [closeMode, setCloseMode] = useState<"dogrula" | "kalan_iptal" | null>(null);
  const [closeReason, setCloseReason] = useState("");
  const [closeOrder, { isLoading: closing }] = useCloseUretimEmriAdminMutation();
  const [formOpen, setFormOpen] = useState(false);
  const [karsilastirma, setKarsilastirma] = useState<UretimKarsilastirma | null>(null);

  const { data: emri, isLoading, refetch } = useGetUretimEmriAdminQuery(id);
  const [fetchKarsilastirma] = useLazyGetUretimKarsilastirmaAdminQuery();
  const { data: isYukleri } = useListIsYukleriAdminQuery({});
  const { data: yeterlilik, isLoading: yeterlilikLoading } = useCheckYeterlilikAdminQuery(
    { urunId: emri?.urunId ?? "", miktar: emri?.planlananMiktar ?? 0 },
    { skip: !emri?.receteId },
  );

  // Üretim karşılaştırması: üretimde veya tamamlandi iken getir
  useEffect(() => {
    if (emri && (emri.durum === 'uretimde' || emri.durum === 'tamamlandi')) {
      fetchKarsilastirma(id).unwrap().then(setKarsilastirma).catch(() => setKarsilastirma(null));
    } else {
      setKarsilastirma(null);
    }
  }, [emri?.durum, id, fetchKarsilastirma]);

  const makineMapped = (isYukleri?.items ?? []).filter((y) => y.uretimEmriId === id);
  const yeterlilikKalemleri = yeterlilik?.kalemler ?? [];
  const eksikKalemSayisi = yeterlilikKalemleri.filter((kalem) => !kalem.yeterli).length;
  const toplamGerekli = Math.ceil(yeterlilikKalemleri.reduce((total, kalem) => total + kalem.gerekliMiktarFireli, 0));
  const toplamStokHam = Math.ceil(yeterlilikKalemleri.reduce((total, kalem) => total + kalem.toplamStok, 0));
  const toplamRezerve = Math.ceil(yeterlilikKalemleri.reduce((total, kalem) => total + kalem.rezerveStok, 0));
  const toplamSerbest = Math.ceil(yeterlilikKalemleri.reduce((total, kalem) => {
    const serbest = kalem.toplamStok - kalem.rezerveStok;
    return total + Math.max(serbest, 0);
  }, 0));

  function pct(uretilen: number, planlanan: number) {
    if (!planlanan) return 0;
    return Math.min(100, Math.round((uretilen / planlanan) * 100));
  }

  function formatDate(value: string | null | undefined) {
    if (!value) return "—";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return value;
    return d.toLocaleDateString("tr-TR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  }

  function formatDateTime(value: string | null | undefined) {
    if (!value) return "—";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return value;
    const tarih = d.toLocaleDateString("tr-TR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
    const saat = d.toLocaleTimeString("tr-TR", {
      hour: "2-digit",
      minute: "2-digit",
    });
    return `${tarih} ${saat}`;
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <div className="grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={`uretim-emri-detay-skeleton-${i + 1}`} className="h-24" />
          ))}
        </div>
      </div>
    );
  }

  if (!emri) {
    return (
      <div className="py-16 text-center text-muted-foreground">
        <p>Üretim emri bulunamadı</p>
        <Link href="/admin/uretim-emirleri" className="mt-2 inline-block text-sm underline">
          Listeye dön
        </Link>
      </div>
    );
  }

  const assembly = emri.montajMiktarlari;
  const quantityUnit = assembly ? "yarı mamul adedi" : "adet";
  const activeOperation = emri.operasyonlar.find((op) =>
    op.durum === "uretimde" || (op.gercekBaslangic && !op.gercekBitis),
  );

  async function submitClosure() {
    if (!closeMode) return;
    try {
      await closeOrder({ id, mode: closeMode, reason: closeReason.trim() }).unwrap();
      toast.success("Üretim emri kapatıldı.");
      setCloseMode(null);
      setCloseReason("");
    } catch (error) {
      toast.error(getApiErrorMessage(error) ?? "Üretim emri kapatılamadı.");
    }
  }

  const ilerleme = pct(emri.uretilenMiktar, emri.planlananMiktar);
  const displayUrunAd = emri.siparisUrunAd ?? emri.urunAd ?? emri.urunId;
  const displayUrunKod = emri.siparisUrunKod ?? emri.urunKod ?? emri.urunId;
  const showOperasyonelUrun =
    Boolean(emri.siparisUrunAd || emri.siparisUrunKod) &&
    (emri.urunAd !== emri.siparisUrunAd || emri.urunKod !== emri.siparisUrunKod);

  return (
    <div className="space-y-6">
      {/* Başlık */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild>
            <Link href="/admin/uretim-emirleri">
              <ArrowLeft className="size-4" />
            </Link>
          </Button>
          <div>
            <h1 className="font-semibold text-lg">{displayUrunAd}</h1>
            <p className="font-mono text-muted-foreground text-sm">
              {emri.emirNo} · Üretim Emri Detayı
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCcw className="size-4" />
          </Button>
          <Button size="sm" onClick={() => setFormOpen(true)}>
            <Pencil className="mr-1 size-4" /> Düzenle
          </Button>
        </div>
      </div>

      {/* Özet: Emir No + Ürün + Durum (sol) — İlerleme (sağ) */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-3 py-4">
            <div>
              <div className="text-muted-foreground text-xs">Emir No</div>
              <div className="font-mono font-semibold text-lg">{emri.emirNo}</div>
            </div>
            <Separator orientation="vertical" className="hidden h-10 sm:block" />
            <div className="min-w-0">
              <div className="text-muted-foreground text-xs">Ürün</div>
              <div className="truncate font-medium">{displayUrunAd}</div>
              <div className="font-mono text-muted-foreground text-xs">{displayUrunKod}</div>
              {showOperasyonelUrun && (
                <div className="text-muted-foreground text-xs">
                  Operasyonel YM: {emri.urunKod ? `${emri.urunKod} — ` : ""}{emri.urunAd ?? emri.urunId}
                </div>
              )}
            </div>
            <Separator orientation="vertical" className="hidden h-10 sm:block" />
            <div>
              <div className="text-muted-foreground text-xs">Durum</div>
              <Badge variant={EMIR_DURUM_BADGE[emri.durum]} className="mt-1 text-sm">
                {EMIR_DURUM_LABELS[emri.durum]}
              </Badge>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-2 py-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">İlerleme</span>
              <span className="font-semibold tabular-nums">{ilerleme}%</span>
            </div>
            <Progress value={ilerleme} className="h-3" />
            <p className="text-muted-foreground text-xs">
              {emri.uretilenMiktar} / {emri.planlananMiktar} {quantityUnit} tamamlandı
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Montaj bekliyor uyarısı */}
      {emri.durum === "montaj_bekliyor" && (
        <Card className="border-amber-500/[var(--panel-appearance-color-opacity-28fdae8de)] bg-amber-50 dark:bg-amber-950/[var(--panel-appearance-color-opacity-dc934fe30)]">
          <CardContent className="py-4">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 size-2 shrink-0 rounded-full bg-amber-500" />
              <div className="space-y-1 text-sm">
                <p className="font-semibold text-amber-900 dark:text-amber-200">Montaj bekliyor</p>
                <p className="text-amber-800 dark:text-amber-300/[var(--panel-appearance-color-opacity-f39dda099)]">
                  Emir montaj bekliyor durumunda. Kayıtlı mamul girişleri üzerinden tamamlanmayı doğrulayabilir
                  veya yapılmayacak kalan montajı gerekçe girerek kapatabilirsiniz.
                </p>
                {activeOperation ? (
                  <p role="status">{activeOperation.operasyonAdi} açık. Önce Operatör ekranından işi sonlandırın.</p>
                ) : (
                  <div className="flex flex-wrap gap-2 pt-2">
                    <Button size="sm" onClick={() => setCloseMode("dogrula")}>Montajı doğrula ve kapat</Button>
                    <Button size="sm" variant="outline" onClick={() => setCloseMode("kalan_iptal")}>
                      Kalan işi iptal et ve üretimi kapat
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Dialog open={closeMode !== null} onOpenChange={(open) => {
        if (!open && !closing) setCloseMode(null);
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{closeMode === "dogrula" ? "Montajı doğrula ve kapat" : "Kalan işi iptal et ve üretimi kapat"}</DialogTitle>
            <DialogDescription>İşlem mevcut üretim kayıtlarını koruyarak emri aktif listeden çıkarır.</DialogDescription>
          </DialogHeader>
          {closeMode === "kalan_iptal" && (
            <div className="space-y-2">
              <Label htmlFor="close-reason">Kapatma gerekçesi</Label>
              <Textarea id="close-reason" value={closeReason} maxLength={1000} onChange={(event) => setCloseReason(event.target.value)} />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={closing} onClick={() => setCloseMode(null)}>Vazgeç</Button>
            <Button disabled={closing || (closeMode === "kalan_iptal" && !closeReason.trim())} onClick={submitClosure}>
              {closing ? "Kapatılıyor…" : "Üretimi kapat"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Detay bilgileri */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Detaylar</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <div className="flex justify-between sm:flex-col sm:gap-0.5">
              <span className="text-muted-foreground">Müşteri</span>
              <span className="font-medium">{uretimAmaci(emri)}</span>
            </div>
            {assembly && (
              <div>
                <span className="text-muted-foreground">Kayıtlı montaj </span>
                <span className="font-medium">{assembly.takim.toLocaleString("tr-TR")} takım</span>
                {assembly.parcaPerTakim > 0 && (
                  <div className="text-xs text-muted-foreground">Reçete oranı {assembly.parcaPerTakim.toLocaleString("tr-TR")} yarı mamul / takım</div>
                )}
                {emri.siparisPlanlananMiktar != null && (
                  <div className="text-xs text-muted-foreground">Sipariş tahsisi {emri.siparisPlanlananMiktar.toLocaleString("tr-TR")} takım</div>
                )}
              </div>
            )}
            {emri.siparisNo && (
              <div className="flex justify-between sm:flex-col sm:gap-0.5">
                <span className="text-muted-foreground">Sipariş</span>
                <span className="font-medium">{emri.siparisNo}</span>
              </div>
            )}
            <div className="flex justify-between sm:flex-col sm:gap-0.5">
              <span className="text-muted-foreground">Planlanan Miktar</span>
              <span className="font-semibold tabular-nums">{emri.planlananMiktar} {quantityUnit}</span>
            </div>
            <div className="flex justify-between sm:flex-col sm:gap-0.5">
              <span className="text-muted-foreground">Üretilen Miktar</span>
              <span className="font-semibold tabular-nums text-[color:var(--panel-success-ink)]">{emri.uretilenMiktar} {quantityUnit}</span>
            </div>
            <div className="flex justify-between sm:flex-col sm:gap-0.5">
              <span className="text-muted-foreground">Başlangıç</span>
              <span>{formatDate(emri.baslangicTarihi)}</span>
            </div>
            <div className="flex justify-between sm:flex-col sm:gap-0.5">
              <span className="text-muted-foreground">Termin</span>
              <div className="flex items-center gap-1">
                {emri.terminRiski && <AlertTriangle className="size-3.5 text-destructive" />}
                <span className={emri.terminRiski ? "font-medium text-destructive" : undefined}>
                  {formatDate(emri.terminTarihi)}
                </span>
              </div>
            </div>
            <div className="flex justify-between sm:flex-col sm:gap-0.5">
              <span className="text-muted-foreground">Planlanan Bitiş</span>
              <div>
                <div>{formatDateTime(emri.tahminiBitisTarihi)}</div>
                <div className="text-xs text-muted-foreground">İlk plan {formatDateTime(emri.planlananBitisTarihi ?? emri.bitisTarihi)}</div>
                <div className="text-muted-foreground text-xs">
                  {emri.makineAtamaSayisi > 0 ? `${emri.makineAtamaSayisi} makine ataması` : "Operasyon tahmini"}
                </div>
              </div>
            </div>
            <div className="flex justify-between sm:flex-col sm:gap-0.5">
              <span className="text-muted-foreground">Oluşturulma</span>
              <span className="tabular-nums">{formatDateTime(String(emri.createdAt))}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Makine Kuyruğu */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Makine Kuyruğu</CardTitle>
        </CardHeader>
        <CardContent>
          {makineMapped.length === 0 ? (
            <p className="py-4 text-center text-muted-foreground text-sm">Bu emre atanmış makine bulunmuyor</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Sıra</TableHead>
                  <TableHead>Makine</TableHead>
                  <TableHead>Planlanan Süre (dk)</TableHead>
                  <TableHead>Planlanan Bitiş</TableHead>
                  <TableHead>Durum</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {makineMapped.map((y) => (
                  <TableRow key={y.kuyrukId}>
                    <TableCell className="font-mono">{y.sira}</TableCell>
                    <TableCell>
                      <span className="font-medium">{y.makineKod}</span>
                      <span className="ml-1 text-muted-foreground text-xs">— {y.makineAd}</span>
                    </TableCell>
                    <TableCell>{y.planlananSureDk}</TableCell>
                    <TableCell>
                      <div>{formatDateTime(y.tahminiBitis)}</div>
                      <div className="text-xs text-muted-foreground">İlk plan {formatDateTime(y.planlananBitis)}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={IS_YUKU_DURUM_BADGE[y.durum] ?? "outline"}>
                        {IS_YUKU_DURUM_LABELS[y.durum] ?? y.durum}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Malzeme Yeterliliği */}
      {emri.receteId && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <CardTitle className="flex items-center gap-2 text-sm">
                  Malzeme Yeterliliği
                  {yeterlilik && !yeterlilikLoading && (
                    <Badge variant={yeterlilik.tumYeterli ? "default" : "secondary"} className="text-xs">
                      {yeterlilik.tumYeterli ? "Yeterli" : `${eksikKalemSayisi} kalem eksik`}
                    </Badge>
                  )}
                </CardTitle>
                {yeterlilik?.receteAd && (
                  <p className="text-muted-foreground text-xs">Reçete: {yeterlilik.receteAd}</p>
                )}
              </div>

              {!yeterlilikLoading && yeterlilik && (
                <div className="grid min-w-[var(--panel-appearance-min-w-9b10085a5)] gap-2 sm:grid-cols-3">
                  <div className="rounded-md border bg-muted/[var(--panel-appearance-color-opacity-aa57740de)] px-3 py-2">
                    <div className="text-[length:var(--panel-appearance-text-6d3b65a0d)] text-muted-foreground">Malzeme</div>
                    <div className="font-semibold tabular-nums">{yeterlilikKalemleri.length}</div>
                  </div>
                  <div className="rounded-md border bg-muted/[var(--panel-appearance-color-opacity-aa57740de)] px-3 py-2">
                    <div className="text-[length:var(--panel-appearance-text-6d3b65a0d)] text-muted-foreground">Eksik Kalem</div>
                    <div className={`font-semibold tabular-nums ${eksikKalemSayisi > 0 ? "text-destructive" : "text-[color:var(--panel-success-ink)]"}`}>
                      {eksikKalemSayisi}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {yeterlilikLoading ? (
              <div className="space-y-2">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={`yeterlilik-skeleton-${i + 1}`} className="h-6 w-full" />
                ))}
              </div>
            ) : !yeterlilik ? (
              <p className="py-4 text-center text-muted-foreground text-sm">Yeterlilik bilgisi alınamadı</p>
            ) : (
              <div className="space-y-4">
                <div className="rounded-md border bg-muted/[var(--panel-appearance-color-opacity-dc934fe30)] px-3 py-3 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">Ozet:</span>{' '}
                  Toplam gerekli {toplamGerekli} birim, stok {toplamStokHam} (toplam rezerve {toplamRezerve}, serbest {toplamSerbest}).
                  {!yeterlilik.tumYeterli && ` ${eksikKalemSayisi} kalemde stok acigi var.`}
                </div>

                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Malzeme</TableHead>
                      <TableHead className="text-right">Gerekli</TableHead>
                      <TableHead className="text-right">Stok</TableHead>
                      <TableHead className="text-right">Toplam Rezerve</TableHead>
                      <TableHead className="text-right">Serbest</TableHead>
                      <TableHead className="text-right">Eksik</TableHead>
                      <TableHead className="text-center">Durum</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {yeterlilik.kalemler.map((k) => {
                      const serbestMiktar = k.toplamStok - k.rezerveStok;
                      const eksikMiktar = k.rezerveStok - k.toplamStok;
                      return (
                      <TableRow key={k.malzemeId}>
                        <TableCell>
                          <div className="flex min-w-0 items-center gap-2">
                            {k.malzemeGorselUrl ? (
                              <img
                                src={k.malzemeGorselUrl}
                                alt={k.malzemeAd}
                                className="size-8 shrink-0 rounded border object-cover"
                              />
                            ) : (
                              <div className="size-8 shrink-0 rounded border bg-muted" />
                            )}
                            <div className="min-w-0">
                              <div className="truncate font-medium text-sm">{k.malzemeAd}</div>
                              <div className="truncate font-mono text-xs text-muted-foreground">{k.malzemeKod}</div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          <div className="font-semibold">{Math.ceil(k.gerekliMiktarFireli)}</div>
                          {k.fireOrani > 0 && (
                            <div className="text-[length:var(--panel-appearance-text-6d3b65a0d)] text-muted-foreground">%{k.fireOrani.toFixed(0)} fire</div>
                          )}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{Math.ceil(k.toplamStok)}</TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">{Math.ceil(k.rezerveStok)}</TableCell>
                        <TableCell className="text-right tabular-nums font-medium">
                          {serbestMiktar > 0 ? Math.ceil(serbestMiktar) : <span className="text-muted-foreground">—</span>}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {eksikMiktar > 0 ? (
                            <span className="font-semibold text-destructive">{Math.ceil(eksikMiktar)}</span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge variant={k.yeterli ? "outline" : (k.eksikMiktar > 0 ? "destructive" : "secondary")}>
                            {k.yeterli ? "Yeterli" : "Tedarik Gerekli"}
                          </Badge>
                        </TableCell>
                      </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Üretim Karşılaştırması — vardiya kayıtlarından toplanan gerçek üretim vs planlanan */}
      {karsilastirma && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              Üretim Karşılaştırması
              {karsilastirma.fark >= 0 ? (
                <Badge variant="default" className="text-xs">Hedefe Ulaşıldı</Badge>
              ) : (
                <Badge variant="destructive" className="text-xs">Eksik Üretim</Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-md border bg-muted/[var(--panel-appearance-color-opacity-aa57740de)] px-3 py-2">
                <div className="text-[length:var(--panel-appearance-text-6d3b65a0d)] text-muted-foreground">Planlanan</div>
                <div className="font-semibold tabular-nums text-lg">{karsilastirma.planlananMiktar.toLocaleString("tr-TR")}</div>
              </div>
              <div className="rounded-md border bg-muted/[var(--panel-appearance-color-opacity-aa57740de)] px-3 py-2">
                <div className="text-[length:var(--panel-appearance-text-6d3b65a0d)] text-muted-foreground">Toplam Üretilen</div>
                <div className="font-semibold tabular-nums text-lg">{karsilastirma.toplamUretilen.toLocaleString("tr-TR")}</div>
              </div>
              <div className="rounded-md border bg-muted/[var(--panel-appearance-color-opacity-aa57740de)] px-3 py-2">
                <div className="text-[length:var(--panel-appearance-text-6d3b65a0d)] text-muted-foreground">Fire</div>
                <div className="font-semibold tabular-nums text-lg text-[color:var(--panel-warning-ink)]">{karsilastirma.toplamFire.toLocaleString("tr-TR")}</div>
              </div>
              <div className="rounded-md border bg-muted/[var(--panel-appearance-color-opacity-aa57740de)] px-3 py-2">
                <div className="text-[length:var(--panel-appearance-text-6d3b65a0d)] text-muted-foreground">Net Fark</div>
                <div className={`font-semibold tabular-nums text-lg ${karsilastirma.fark >= 0 ? "text-[color:var(--panel-success-ink)]" : "text-destructive"}`}>
                  {karsilastirma.fark >= 0 ? "+" : ""}{karsilastirma.fark.toLocaleString("tr-TR")}
                </div>
              </div>
            </div>
            {karsilastirma.fark < 0 && (
              <div className="mt-3 flex items-start gap-2 rounded-md border border-destructive/[var(--panel-appearance-color-opacity-aa57740de)] bg-destructive/[var(--panel-appearance-color-opacity-d1ce334b6)] px-3 py-2 text-sm">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
                <span>
                  Vardiya kayıtlarında toplam <strong>{karsilastirma.netUretilen.toLocaleString("tr-TR")}</strong> net üretim girilmiş,
                  planlanan miktar <strong>{karsilastirma.planlananMiktar.toLocaleString("tr-TR")}</strong>.
                  {" "}<strong>{Math.abs(karsilastirma.fark).toLocaleString("tr-TR")}</strong> adet eksik.
                </span>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {emri.durum === "tamamlandi" && <KalanYarimamulKarti emirId={id} />}

      <UretimEmriForm open={formOpen} onClose={() => setFormOpen(false)} emri={emri} />
    </div>
  );
}

// V20/R5 — Üretim tamamlandığında elde kalan operasyonel yarımamuller.
// Admin isterse sıfırlar; sessiz değişim yok, onayla ve hareket iziyle.
function KalanYarimamulKarti({ emirId }: { emirId: string }) {
  const { data, isLoading } = useGetKalanYarimamullerAdminQuery(emirId);
  const [sifirla, { isLoading: sifirlaniyor }] = useSifirlaKalanYarimamullerAdminMutation();
  const [secili, setSecili] = useState<Set<string>>(new Set());

  const items = data?.items ?? [];
  useEffect(() => {
    // Varsayılan: hepsi seçili gelir (kullanıcı genelde sıfırlamak ister).
    setSecili(new Set(items.map((i) => i.urunId)));
  }, [data]);

  if (isLoading || items.length === 0) return null;

  const toggle = (urunId: string) => {
    setSecili((prev) => {
      const next = new Set(prev);
      if (next.has(urunId)) next.delete(urunId);
      else next.add(urunId);
      return next;
    });
  };

  const handleSifirla = async () => {
    const urunIds = Array.from(secili);
    if (urunIds.length === 0) return;
    try {
      const res = await sifirla({ id: emirId, urunIds }).unwrap();
      toast.success(`${res.sifirlanan.length} yarımamul sıfırlandı.`);
    } catch {
      toast.error("Sıfırlama başarısız.");
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Elde Kalan Yarımamuller</CardTitle>
        <CardDescription>
          Üretim tamamlandı ancak bu operasyonel yarımamullerden stokta bakiye kaldı.
          Fiziksel olarak elde kalmadıysa seçip sıfırlayabilirsiniz. (Yalnız operasyonel yarımamuller.)
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {items.map((item) => (
          <label
            key={item.urunId}
            className="flex items-center justify-between gap-3 rounded-lg border bg-muted/[var(--panel-appearance-color-opacity-aa57740de)] p-3"
          >
            <div className="flex items-center gap-3">
              <Checkbox
                checked={secili.has(item.urunId)}
                onCheckedChange={() => toggle(item.urunId)}
              />
              <div>
                <div className="font-medium text-sm">{item.urunAd}</div>
                <div className="text-muted-foreground text-xs">{item.urunKod}</div>
              </div>
            </div>
            <span className="font-semibold text-sm tabular-nums">
              {item.stok.toLocaleString("tr-TR")}
            </span>
          </label>
        ))}
        <div className="flex justify-end pt-1">
          <Button
            variant="destructive"
            size="sm"
            disabled={secili.size === 0 || sifirlaniyor}
            onClick={handleSifirla}
          >
            Seçilenleri Sıfırla
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
