import type {
  BankaDurumu,
  FirmaRolu,
  MusteriUygunlugu,
  UygunlukSinifi,
  Yakinlik,
} from "@/integrations/endpoints/admin/erp/yakinlik_bankasi.endpoints";

export const UYGUNLUK_ETIKET: Record<UygunlukSinifi, string> = {
  dogrudan: "Doğrudan alıcı veya satıcı",
  guclu_komsu: "Güçlü komşu portföy",
  arastirilmali: "Araştırılması gereken",
  ilgisiz: "İlgisiz",
};
export const UYGUNLUK_RENK: Record<UygunlukSinifi, "default" | "secondary" | "outline"> = {
  dogrudan: "default",
  guclu_komsu: "secondary",
  arastirilmali: "outline",
  ilgisiz: "outline",
};
export const FIRSAT_ETIKET: Record<NonNullable<MusteriUygunlugu["etiket"]>, string> = {
  hedef_urun_kaniti: "Hedef ürün kanıtı",
  capraz_satis_firsati: "Çapraz satış fırsatı",
};
export const HEDEF_ETIKET: Record<MusteriUygunlugu["hedefUrun"], string> = {
  var: "Kanıt var",
  yok: "Katalogda yok",
  celiskili: "Çelişkili",
  dogrulanmadi: "Doğrulanmadı",
};
export const YAKINLIK_ETIKET: Record<Yakinlik, string> = { guclu: "Güçlü", orta: "Orta", zayif: "Zayıf" };
export const DURUM_ETIKET: Record<BankaDurumu, string> = { oneri: "Öneri", onayli: "Onaylı", pasif: "Pasif" };
export const ROL_ETIKET: Record<FirmaRolu, string> = {
  distributor: "Distribütör",
  ithalatci: "İthalatçı",
  toptanci: "Toptancı",
  uretici: "Üretici veya rakip",
  perakendeci: "Perakendeci",
  son_kullanici: "Son kullanıcı",
  belirsiz: "Belirsiz",
};

export function errorMessage(reason: unknown): string {
  const data = (reason as { data?: { error?: { message?: string } } } | null)?.data;
  return data?.error?.message ?? "İşlem tamamlanamadı. Tekrar deneyin.";
}
