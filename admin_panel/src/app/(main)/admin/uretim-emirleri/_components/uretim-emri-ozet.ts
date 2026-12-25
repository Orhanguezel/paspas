// =============================================================
// FILE: uretim-emri-ozet.ts
// Üretim Emirleri — liste kartı ve detay paneli için mamul özeti
// =============================================================

import { musteriEtiketi } from "@/app/(main)/admin/is-yukler/_components/is-yuku-karti";
import type { UretimEmriDto, UretimEmriDurum } from "@/integrations/shared/erp/uretim_emirleri.types";
import { grupAsimetrik, grupPlanlanan, grupUretilen } from "@/integrations/shared/erp/uretim_emirleri.types";

// Birleşik durum: hepsi tamamlandıysa tamamlandi; değilse en az ilerlemiş anlamlı durum.
const DURUM_ONCELIK: UretimEmriDurum[] = ["atanmamis", "montaj_bekliyor", "planlandi", "uretimde", "iptal", "tamamlandi"];

export function tarihMetni(value: string | null | undefined): string | null {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", day: "2-digit", month: "2-digit", year: "numeric" });
}

/**
 * Üretimin kimin için yapıldığını gösterir. Yalnız gösterimdir; kayıttaki amaç değişmez.
 * Siparişsiz emrin varsayılan "Manuel üretim" özeti "Stoğa Üretim" olarak görünür;
 * elle başka bir özet yazılmışsa (stok dışı istisna) o metin korunur.
 */
export function uretimAmaci(emir: Pick<UretimEmriDto, "musteriAd" | "musteriOzetTipi">): string {
  if (emir.musteriOzetTipi === "manuel") return musteriEtiketi(emir.musteriAd);
  return emir.musteriAd?.trim() || "Müşteri bilgisi yok";
}

/** Bir mamul grubunun (tek emir veya çift taraflı Sağ/Sol) gösterim verisi. */
export function mamulOzeti(emirler: UretimEmriDto[]) {
  const temsilci = emirler[0];
  // Çift taraflı: her iki tarafın planlananı eşittir → mamul adedi = max(tek taraf).
  const planlananMiktar = grupPlanlanan(emirler);
  const siparisPlanlananMiktar = Math.max(0, ...emirler.map((emir) => emir.siparisPlanlananMiktar ?? 0));
  // Taraflar arasında planlanan farklıysa işaretlenir (throw edilmez).
  const asimetrik = grupAsimetrik(emirler);
  // Takım adedi: montaj operasyonundan okunur (toplama/min DEĞİL) — bkz. grupUretilen.
  const uretilen = grupUretilen(emirler);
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
  // Bilinmeyen miktar sıfır sayılmaz: hedef ya da üretim kaydı yoksa kalan ve yüzde boş kalır.
  const hedef = ilerlemeHedefi > 0 ? ilerlemeHedefi : null;
  const kalan = hedef !== null && uretilen.miktar !== null ? Math.max(0, hedef - uretilen.miktar) : null;
  const yuzde = hedef !== null && uretilen.miktar !== null ? Math.min(100, Math.round((uretilen.miktar / hedef) * 100)) : null;
  const riskliEmirler = emirler.filter((e) => e.terminRiski && e.durum !== "tamamlandi");
  const riskTerminTarihleri = [...new Set(riskliEmirler.map((emir) => emir.terminTarihi).filter(Boolean))]
    .sort()
    .map(tarihMetni)
    .filter((tarih): tarih is string => tarih !== null);
  const terminTarihleri = [...new Set(emirler.map((emir) => emir.terminTarihi).filter(Boolean))]
    .sort()
    .map(tarihMetni)
    .filter((tarih): tarih is string => tarih !== null);
  const durum: UretimEmriDurum = emirler.every((e) => e.durum === "tamamlandi")
    ? "tamamlandi"
    : (DURUM_ONCELIK.find((d) => emirler.some((e) => e.durum === d)) ?? temsilci.durum);
  const aktifBitisler = emirler.filter((x) => !["tamamlandi", "iptal"].includes(x.durum)).map((x) => x.tahminiBitisTarihi);
  const planlananBitis = aktifBitisler.length && aktifBitisler.every((v): v is string => !!v)
    ? tarihMetni([...aktifBitisler].sort().at(-1))
    : null;
  return {
    temsilci,
    urunAd: temsilci.mamulAd || temsilci.urunAd || temsilci.mamulUrunId,
    stokKodu: temsilci.mamulKod ?? temsilci.urunKod,
    uretimAmaci: uretimAmaci(temsilci),
    ciftTarafli: emirler.length > 1,
    planlananMiktar,
    ilerlemeHedefi,
    hedef,
    uretilen: uretilen.miktar,
    kalan,
    birim: uretilen.birim.toLocaleLowerCase("tr-TR"),
    yuzde,
    asimetrik,
    silinebilir: emirler.every((e) => e.silinebilir),
    silmeNedeni: emirler.map((e) => e.silmeNedeni).find((x): x is string => Boolean(x)) ?? null,
    terminRiski: riskliEmirler.length > 0,
    riskTerminTarihleri,
    terminTarihleri,
    durum,
    planlananBitis,
  };
}

export type MamulOzeti = ReturnType<typeof mamulOzeti>;

/** Kart ve detayda açık metinle gösterilecek önemli uyarılar. */
export function mamulUyarilari(ozet: MamulOzeti): string[] {
  const uyarilar: string[] = [];
  if (ozet.terminRiski) {
    uyarilar.push(ozet.riskTerminTarihleri.length
      ? `Termin riski: termin ${ozet.riskTerminTarihleri.join(", ")}`
      : "Termin riski: termin tarihi kayıtlı değil");
  }
  if (ozet.asimetrik) uyarilar.push("Sağ ve sol taraf farklı miktarda planlı");
  if (ozet.durum === "atanmamis") uyarilar.push("Makine ataması bekliyor");
  return uyarilar;
}

export function miktarMetni(miktar: number | null, birim: string, bos = "Kayıt yok"): string {
  return miktar === null ? bos : `${miktar.toLocaleString("tr-TR")} ${birim}`;
}
