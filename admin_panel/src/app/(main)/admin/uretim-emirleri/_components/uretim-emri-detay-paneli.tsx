"use client";

// =============================================================
// FILE: uretim-emri-detay-paneli.tsx
// Üretim Emirleri — sağ panelde seçilen mamulün detayı
// =============================================================

import type { ReactNode } from "react";

import Link from "next/link";

import { AlertTriangle, ChevronLeft, Eye, Factory, Pencil, Trash2, Wrench } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useLocaleContext } from "@/i18n/LocaleProvider";
import { useStatusQuery } from "@/integrations/hooks";
import { useGetUretimEmriMamulGroupAdminQuery } from "@/integrations/endpoints/admin/erp/uretim_emirleri_admin.endpoints";
import type { UretimEmriDto, UretimEmriOperasyonOzet } from "@/integrations/shared/erp/uretim_emirleri.types";
import { EMIR_DURUM_BADGE } from "@/integrations/shared/erp/uretim_emirleri.types";
import { canAccessAdminPath, type PanelRole } from "@/navigation/permissions";

import { MalzemeYeterlilikButton } from "./malzeme-yeterlilik-modal";
import { mamulOzeti, mamulUyarilari, miktarMetni, tarihMetni } from "./uretim-emri-ozet";

const MAKINE_HAVUZU = "/admin/makine-havuzu";
const TARAF_ETIKETI: Record<string, string> = { sag: "Sağ", sol: "Sol" };

const OP_DURUM_ETIKET: Record<string, { metin: string; sinif: string }> = {
  bekliyor: { metin: "Bekliyor", sinif: "bg-muted text-muted-foreground" },
  planlandi: { metin: "Planlandı", sinif: "bg-muted text-muted-foreground" },
  calisiyor: { metin: "Üretiliyor", sinif: "bg-[var(--state-info)] text-[color:var(--state-on-info)]" },
  duraklatildi: { metin: "Duraklatıldı", sinif: "bg-[var(--state-warning)] text-[color:var(--state-on-warning)]" },
  tamamlandi: { metin: "Tamamlandı", sinif: "bg-[var(--state-success)] text-[color:var(--state-on-success)]" },
};

function opDurumu(op: UretimEmriOperasyonOzet): { metin: string; sinif: string } {
  if (op.durum === "bekliyor" && !op.makineAd) return { metin: "Atanmadı", sinif: "bg-muted text-muted-foreground" };
  return OP_DURUM_ETIKET[op.durum] ?? { metin: op.durum, sinif: "bg-muted text-muted-foreground" };
}

function Bolum({ baslik, children }: { baslik: string; children: ReactNode }) {
  return (
    <section className="space-y-2 border-t pt-3">
      <h3 className="font-semibold text-sm">{baslik}</h3>
      {children}
    </section>
  );
}

function Operasyonlar({ listedEmirler }: { listedEmirler: UretimEmriDto[] }) {
  const { currentData, isLoading, isError } = useGetUretimEmriMamulGroupAdminQuery(listedEmirler[0].id);
  const emirler = currentData ?? listedEmirler;
  const operasyonlar = emirler.flatMap((emir) => emir.operasyonlar.map((op) => ({ emir, op })));
  const montaj = operasyonlar.filter(({ op }) => op.montaj);
  if (isLoading) return <p aria-live="polite" className="text-muted-foreground text-xs">Operasyonlar yükleniyor…</p>;
  if (isError) return <p role="alert" className="text-destructive text-xs">Operasyonlar yüklenemedi.</p>;
  return (
    <>
      {operasyonlar.length === 0 ? <p className="text-muted-foreground text-xs">Bu emir için operasyon kaydı yok.</p> : (
        <ul className="space-y-1.5">
          {operasyonlar.map(({ emir, op }, index) => {
            const durum = opDurumu(op);
            const taraf = emir.taraf ? TARAF_ETIKETI[emir.taraf] : undefined;
            return (
              <li key={`${emir.id}-${op.operasyonAdi}-${index}`} className="rounded border p-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium wrap-anywhere">
                    {taraf && <span className="mr-1">{taraf} ·</span>}{op.operasyonUrunAd ?? op.operasyonAdi}
                    {op.montaj && <Badge variant="outline" className="ml-1">Montaj / Paketleme</Badge>}
                  </span>
                  <span className={`rounded px-1.5 py-0.5 ${durum.sinif}`}>{durum.metin}</span>
                </div>
                <div className="mt-1 flex flex-wrap justify-between gap-x-3 text-muted-foreground">
                  <span>Makine: <span className="text-foreground">{op.makineAd ?? "Makine atanmadı"}</span></span>
                  <span className="tabular-nums">Üretilen: <span className="text-foreground">{op.uretilenMiktar.toLocaleString("tr-TR")} / {op.planlananMiktar.toLocaleString("tr-TR")} {op.operasyonBirim ?? "adet"}</span></span>
                  <span className="tabular-nums">Bitiş: <span className="text-foreground">{tarihMetni(op.tahminiBitis) ?? "Belirlenmedi"}</span></span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-xs">
        Montaj / paketleme:{" "}
        <strong>{montaj.length ? montaj.map(({ op }) => opDurumu(op).metin).join(", ") : "Bu üretimde montaj adımı yok"}</strong>
      </p>
    </>
  );
}

export interface UretimEmriDetayIslemleri {
  islemlerAcik: boolean;
  onRecete: (emirId: string) => void;
  onDuzenle: (emir: UretimEmriDto) => void;
  onSil: (emirler: UretimEmriDto[]) => void;
}

export function UretimEmriDetayPaneli({ emirler, onGeri, islemler }: {
  emirler: UretimEmriDto[];
  onGeri: () => void;
  islemler: UretimEmriDetayIslemleri;
}) {
  const { t } = useLocaleContext();
  const { data: status } = useStatusQuery();
  const roles = (status?.user?.roles ?? []) as PanelRole[];
  const ozet = mamulOzeti(emirler);
  const e = ozet.temsilci;
  const uyarilar = mamulUyarilari(ozet);

  return (
    <article aria-label={`${ozet.urunAd} detayı`} className="space-y-3 rounded-md border bg-card p-4 text-card-foreground">
      <Button variant="ghost" size="sm" className="h-7 px-2 lg:hidden" onClick={onGeri}>
        <ChevronLeft className="size-4" /> Listeye dön
      </Button>
      <header className="space-y-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="font-semibold text-base wrap-anywhere">{ozet.urunAd}</h2>
          <Badge variant={ozet.terminRiski ? "destructive" : EMIR_DURUM_BADGE[ozet.durum]}>
            {t(`admin.erp.uretimEmirleri.statuses.${ozet.durum}`)}
          </Badge>
        </div>
        <p className="text-muted-foreground text-sm wrap-anywhere" title={e.musteriDetay ?? undefined}>{ozet.uretimAmaci}</p>
      </header>

      <dl className="grid grid-cols-3 gap-2 text-sm">
        {[
          { etiket: "Hedef", deger: miktarMetni(ozet.hedef, ozet.birim, "Belirlenmedi") },
          { etiket: "Üretilen", deger: miktarMetni(ozet.uretilen, ozet.birim) },
          { etiket: "Kalan", deger: miktarMetni(ozet.kalan, ozet.birim, "Belirlenemedi") },
        ].map((satir) => (
          <div key={satir.etiket}>
            <dt className="text-muted-foreground text-xs">{satir.etiket}</dt>
            <dd className="font-semibold tabular-nums">{satir.deger}</dd>
          </div>
        ))}
      </dl>
      {ozet.yuzde === null
        ? <p className="text-muted-foreground text-xs">İlerleme hesaplanamadı: {ozet.hedef === null ? "hedef miktar belirlenmedi" : "üretim kaydı yok"}.</p>
        : <div className="space-y-1">
          <Progress value={ozet.yuzde} aria-label={`İlerleme yüzde ${ozet.yuzde}`} />
          <p className="text-muted-foreground text-xs tabular-nums">%{ozet.yuzde} tamamlandı</p>
        </div>}
      <p className="text-sm">Planlanan bitiş: <strong className="tabular-nums">{ozet.planlananBitis ?? "Belirlenmedi"}</strong></p>

      <Bolum baslik="Termin ve uyarılar">
        <p className="text-xs">Termin: <strong>{ozet.terminTarihleri.length ? ozet.terminTarihleri.join(", ") : "Kayıtlı değil"}</strong></p>
        {uyarilar.length > 0 ? (
          <ul className="space-y-0.5 text-destructive text-xs">
            {uyarilar.map((uyari) => (
              <li key={uyari} className="flex items-start gap-1"><AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden="true" />{uyari}</li>
            ))}
          </ul>
        ) : <p className="text-muted-foreground text-xs">Uyarı yok.</p>}
      </Bolum>

      <Bolum baslik="Operasyonlar ve makineler">
        <Operasyonlar listedEmirler={emirler} />
      </Bolum>

      <Bolum baslik="Malzeme ihtiyacı">
        <MalzemeYeterlilikButton orders={emirler} sets={ozet.ilerlemeHedefi || ozet.planlananMiktar} ayrintili />
      </Bolum>

      {islemler.islemlerAcik && (
        <Bolum baslik="İşlemler">
          <div className="flex flex-wrap gap-2">
            {canAccessAdminPath(roles, MAKINE_HAVUZU) && (
              <Button asChild variant="outline" size="sm"><Link href={MAKINE_HAVUZU}><Factory /> Makine Atama</Link></Button>
            )}
            <Button variant="outline" size="sm" onClick={() => islemler.onDuzenle(e)}><Pencil /> Düzenle</Button>
            <Button variant="outline" size="sm" onClick={() => islemler.onRecete(e.id)}><Wrench /> Reçete Detayı</Button>
            <Button asChild variant="outline" size="sm"><Link href={`/admin/uretim-emirleri/${e.id}`}><Eye /> Görüntüle</Link></Button>
            <Button variant="outline" size="sm" className="text-destructive" disabled={!ozet.silinebilir}
              title={ozet.silmeNedeni ?? undefined} onClick={() => islemler.onSil(emirler)}>
              <Trash2 /> Sil
            </Button>
          </div>
          {!ozet.silinebilir && ozet.silmeNedeni && <p className="text-muted-foreground text-xs">{ozet.silmeNedeni}</p>}
        </Bolum>
      )}

      <Bolum baslik="Teknik bilgiler">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          <dt className="text-muted-foreground">Emir no</dt>
          <dd className="font-mono">{emirler.map((emir) => emir.emirNo).join(", ")}</dd>
          <dt className="text-muted-foreground">Plan no</dt>
          <dd className="font-mono">{e.partiNo ?? "Partisiz"}</dd>
          <dt className="text-muted-foreground">Stok kodu</dt>
          <dd className="font-mono">{ozet.stokKodu ?? "—"}</dd>
          {e.receteAd && <><dt className="text-muted-foreground">Reçete</dt><dd>{e.receteAd}</dd></>}
        </dl>
      </Bolum>
    </article>
  );
}
