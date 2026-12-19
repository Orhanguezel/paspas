// =============================================================
// FILE: src/integrations/shared/erp/uretim_emirleri.types.ts
// Paspas ERP — Üretim Emirleri DTO & normalizers
// =============================================================

export type UretimEmriDurum = "atanmamis" | "planlandi" | "uretimde" | "montaj_bekliyor" | "tamamlandi" | "iptal";

export function mamulGrupKey(emir: Pick<UretimEmriDto, "id" | "partiNo" | "mamulUrunId">): string {
  // Partisiz emirler tek kovada birleştirilmez — her emir kendi grubudur.
  // Canlı doğrulama (2026-08-18): partisiz kayıtların hiçbiri gerçek Sağ/Sol
  // çifti değil; ortak kovada birleşmeleri alakasız emirleri aynı mamul grubuna
  // sokuyor ve asimetrik planlanan miktarla listeyi çökertiyordu.
  if (!emir.partiNo) return `emir::${emir.id}`;
  return `${emir.partiNo}::${emir.mamulUrunId}`;
}

// Only the card defines the heading. Keep batch/product pairs intact for planning and edit actions.
export function groupProductionOrders(items: readonly UretimEmriDto[]) {
  const groups = new Map<string, { label: string | null; orders: Map<string, UretimEmriDto[]> }>();
  for (const order of items) {
    const label = order.mamulAltGrup?.trim() || null;
    const id = label?.normalize("NFC").toLocaleLowerCase("tr") ?? "";
    let group = groups.get(id);
    if (!group) {
      group = { label, orders: new Map() };
      groups.set(id, group);
    }
    const key = mamulGrupKey(order);
    const rows = group.orders.get(key) ?? [];
    rows.push(order);
    group.orders.set(key, rows);
  }
  return Array.from(groups, ([id, { label, orders }]) => ({
    id, label, products: Array.from(orders, ([key, emirler]) => ({ key, emirler })),
  }));
}

export function grupPlanlanan(emirler: UretimEmriDto[]): number {
  // Asimetrik planlanan miktar canlıda gerçekleşebilir (kısmi revizyon vb.) —
  // render yolunda hata fırlatmak yerine en büyük hedef gösterilir; asimetri
  // `grupAsimetrik` ile ayrıca işaretlenir.
  return emirler.reduce((max, emir) => Math.max(max, emir.planlananMiktar), 0);
}

export function grupAsimetrik(emirler: UretimEmriDto[]): boolean {
  return new Set(emirler.map((emir) => emir.planlananMiktar)).size > 1;
}

export interface UretimEmriOperasyonOzet {
  operasyonAdi: string;
  tahminiBitis?: string | null;
  operasyonUrunAd?: string | null;
  operasyonUrunKod?: string | null;
  operasyonBirim?: string | null;
  makineAd: string | null;
  montaj: boolean;
  planlananMiktar: number;
  uretilenMiktar: number;
  durum: string;
  planlananBitis: string | null;
  gercekBaslangic?: string | null;
  gercekBitis: string | null;
}

/**
 * Bir mamul grubunun ÜRETİLEN adedi.
 *
 * Montaj = sağ+sol parçaların birleştirilip paketlenmesi; takım orada doğar.
 * Enjeksiyon parça sayar, montaj takım sayar — bu yüzden operasyon miktarlarını
 * TOPLAMAK birim hatasıdır (canlı örnek UE-2026-0155: 90 + 2.176 = 2.266 ≠ 2.176).
 *
 * Kural (canlı veriyle doğrulandı, 2026-08-18):
 *  1) Grupta `montaj` operasyonu varsa → o operasyonun üretileni, birim "Takım".
 *  2) Montaj yok ama grup çift taraflıysa → tam çift sayısı = min(taraflar), birim "Takım".
 *  3) Montaj yok ve tek emir → emrin kendi üretileni, birim "Adet".
 *
 * Emir başına canlıda 2+ montaj operasyonu yok; montaj operasyonunun sırası sabit
 * değil (UE-2026-0155'te 2., UE-2026-0156'da 1.), bu yüzden bayrağa göre okunur.
 */
export function grupUretilen(emirler: UretimEmriDto[]): { miktar: number | null; birim: "Takım" | "Adet" } {
  // Belirleyici kaynakta üretim yoksa `miktar: null` döner ve ekranda boş görünür.
  // Müşteri isteği: "operatör montaj yapılan tarafı için veri girmediyse boş gelsin."
  // Dolayısıyla enjeksiyon tarafı üretmiş olsa bile (canlı örnek UE-2026-0032:
  // enjeksiyon 780, montaj 0) takım henüz doğmadığı için sütun boş kalır — "0" yazmak
  // üretim yapılmış izlenimi verirdi.
  const bos = (deger: number): number | null => (deger > 0 ? deger : null);

  const stockAssembly = emirler.filter((emir) => emir.montajMiktarlari);
  if (stockAssembly.length > 0) {
    return { miktar: stockAssembly.reduce((sum, emir) => sum + (emir.montajMiktarlari?.takim ?? 0), 0), birim: "Takım" };
  }

  const montajOp = emirler.flatMap((emir) => emir.operasyonlar ?? []).find((op) => op.montaj);
  if (montajOp) return { miktar: bos(montajOp.uretilenMiktar), birim: "Takım" };
  if (emirler.length > 1) {
    return { miktar: bos(Math.min(...emirler.map((emir) => emir.uretilenMiktar))), birim: "Takım" };
  }
  return { miktar: bos(emirler[0]?.uretilenMiktar ?? 0), birim: "Adet" };
}

export interface UretimEmriDto {
  montajMiktarlari?: { takim: number; parcaPerTakim: number } | null;
  id: string;
  emirNo: string;
  partiNo: string | null;
  operasyonlar: UretimEmriOperasyonOzet[];
  siparisKalemIds: string[];
  siparisNo: string | null;
  siparisPlanlananMiktar: number | null;
  siparisUrunKod: string | null;
  siparisUrunAd: string | null;
  siparisUrunGorsel: string | null;
  urunId: string;
  mamulUrunId: string;
  taraf: "sag" | "sol" | "parca" | null;
  urunKod: string | null;
  urunAd: string | null;
  mamulKod: string | null;
  mamulAd: string | null;
  mamulAltGrup?: string | null;
  mamulGorsel: string | null;
  receteId: string | null;
  receteAd: string | null;
  planlananMiktar: number;
  uretilenMiktar: number;
  baslangicTarihi: string | null;
  bitisTarihi: string | null;
  terminTarihi: string | null;
  planlananBitisTarihi: string | null;
  tahminiBitisTarihi?: string | null;
  musteriAd: string | null;
  musteriDetay: string | null;
  musteriOzetTipi: "manuel" | "tekil" | "toplam";
  terminRiski: boolean;
  makineAtamaSayisi: number;
  makineAdlari: string | null;
  silinebilir: boolean;
  silmeNedeni: string | null;
  durum: UretimEmriDurum;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  urunGorsel: string | null;
}

export interface UretimEmriListResponse {
  items: UretimEmriDto[];
  total: number;
  pageCount?: number;
  page?: number;
  offset?: number;
}

export interface UretimEmriCreatePayload {
  emirNo: string;
  partiNo?: string;
  siparisKalemIds?: string[];
  urunId: string;
  receteId?: string;
  musteriOzet?: string;
  musteriDetay?: string;
  planlananMiktar: number;
  uretilenMiktar?: number;
  baslangicTarihi?: string;
  bitisTarihi?: string;
  terminTarihi?: string;
  durum?: UretimEmriDurum;
  isActive?: boolean;
}

export type UretimEmriPatchPayload = Partial<UretimEmriCreatePayload>;

export interface HammaddeUyari {
  urunId: string;
  urunAd: string;
  urunKod: string;
  gerekliMiktar: number;
  mevcutStok: number;
  eksikMiktar: number;
}

export interface UretimEmriCreateResponse extends UretimEmriDto {
  hammaddeUyarilari: HammaddeUyari[];
}

export interface HammaddeKontrolResponse {
  yeterli: boolean;
  uyarilar: HammaddeUyari[];
}

export interface UretimKarsilastirma {
  planlananMiktar: number;
  toplamUretilen: number;
  toplamFire: number;
  netUretilen: number;
  fark: number;
}

export interface HammaddeYeterlilikItemDto {
  urunId: string;
  urunKod: string | null;
  urunAd: string | null;
  urunGorsel: string | null;
  gerekliMiktar: number;
  toplamStok: number;
  rezerveStok: number;
  rezerveKuyruk: number;
  kalanSerbest: number;
  eksikMiktar: number;
}

export interface HammaddeYeterlilikResponse {
  yeterli: boolean;
  items: HammaddeYeterlilikItemDto[];
}

export interface UretimEmriAdayDto {
  siparisKalemId: string;
  siparisNo: string;
  urunId: string;
  urunKod: string | null;
  urunAd: string | null;
  receteId: string | null;
  musteriAd: string;
  miktar: number;
  aktarilanMiktar: number;
  kalanMiktar: number;
  terminTarihi: string | null;
}

export const EMIR_DURUM_LABELS: Record<UretimEmriDurum, string> = {
  atanmamis: "Atanmamış",
  planlandi: "Planlandı",
  uretimde: "Üretimde",
  montaj_bekliyor: "Montaj Bekliyor",
  tamamlandi: "Tamamlandı",
  iptal: "İptal",
};

export const EMIR_DURUM_BADGE: Record<UretimEmriDurum, "default" | "secondary" | "destructive" | "outline"> = {
  atanmamis: "secondary",
  planlandi: "outline",
  uretimde: "default",
  montaj_bekliyor: "secondary",
  tamamlandi: "default",
  iptal: "destructive",
};

function toStr(v: unknown, d = ""): string {
  return typeof v === "string" ? v.trim() : d;
}
function toNum(v: unknown, d = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
}
function toBool(v: unknown, d = true): boolean {
  if (typeof v === "boolean") return v;
  if (v === 1 || v === "1") return true;
  if (v === 0 || v === "0") return false;
  return d;
}
function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
function toStrArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((item): item is string => typeof item === "string" && item.length > 0);
  return [];
}

export function normalizeUretimEmri(raw: unknown): UretimEmriDto {
  const r = isRecord(raw) ? raw : {};
  const assembly = isRecord(r.montajMiktarlari) ? r.montajMiktarlari : null;
  return {
    id: toStr(r.id),
    montajMiktarlari: assembly ? { takim: toNum(assembly.takim), parcaPerTakim: toNum(assembly.parcaPerTakim) } : null,
    emirNo: toStr(r.emirNo),
    partiNo: r.partiNo != null ? toStr(r.partiNo) : null,
    operasyonlar: Array.isArray(r.operasyonlar)
      ? (r.operasyonlar as unknown[]).map((o) => {
          const op = isRecord(o) ? o : {};
          return {
            operasyonAdi: toStr(op.operasyonAdi),
            tahminiBitis: op.tahminiBitis != null ? toStr(op.tahminiBitis) : null,
            operasyonUrunAd: op.operasyonUrunAd != null ? toStr(op.operasyonUrunAd) : null,
            operasyonUrunKod: op.operasyonUrunKod != null ? toStr(op.operasyonUrunKod) : null,
            operasyonBirim: op.operasyonBirim != null ? toStr(op.operasyonBirim) : null,
            makineAd: op.makineAd != null ? toStr(op.makineAd) : null,
            montaj: toBool(op.montaj, false),
            planlananMiktar: toNum(op.planlananMiktar),
            uretilenMiktar: toNum(op.uretilenMiktar),
            durum: toStr(op.durum, "bekliyor"),
            planlananBitis: op.planlananBitis != null ? toStr(op.planlananBitis) : null,
            gercekBaslangic: op.gercekBaslangic != null ? toStr(op.gercekBaslangic) : null,
            gercekBitis: op.gercekBitis != null ? toStr(op.gercekBitis) : null,
          };
        })
      : [],
    siparisKalemIds: toStrArray(r.siparisKalemIds),
    siparisNo: r.siparisNo != null ? toStr(r.siparisNo) : null,
    siparisPlanlananMiktar: r.siparisPlanlananMiktar != null ? toNum(r.siparisPlanlananMiktar) : null,
    siparisUrunKod: r.siparisUrunKod != null ? toStr(r.siparisUrunKod) : null,
    siparisUrunAd: r.siparisUrunAd != null ? toStr(r.siparisUrunAd) : null,
    siparisUrunGorsel: r.siparisUrunGorsel != null ? toStr(r.siparisUrunGorsel) : null,
    urunId: toStr(r.urunId),
    mamulUrunId: toStr(r.mamulUrunId),
    taraf: r.taraf === "sag" || r.taraf === "sol" || r.taraf === "parca" ? r.taraf : null,
    urunKod: r.urunKod != null ? toStr(r.urunKod) : null,
    urunAd: r.urunAd != null ? toStr(r.urunAd) : null,
    mamulKod: r.mamulKod != null ? toStr(r.mamulKod) : null,
    mamulAd: r.mamulAd != null ? toStr(r.mamulAd) : null,
    mamulAltGrup: r.mamulAltGrup != null ? toStr(r.mamulAltGrup) : null,
    mamulGorsel: r.mamulGorsel != null ? toStr(r.mamulGorsel) : null,
    receteId: r.receteId != null ? toStr(r.receteId) : null,
    receteAd: r.receteAd != null ? toStr(r.receteAd) : null,
    planlananMiktar: toNum(r.planlananMiktar),
    uretilenMiktar: toNum(r.uretilenMiktar),
    baslangicTarihi: r.baslangicTarihi != null ? toStr(r.baslangicTarihi) : null,
    bitisTarihi: r.bitisTarihi != null ? toStr(r.bitisTarihi) : null,
    terminTarihi: r.terminTarihi != null ? toStr(r.terminTarihi) : null,
    tahminiBitisTarihi: r.tahminiBitisTarihi != null ? toStr(r.tahminiBitisTarihi) : null,
    planlananBitisTarihi: r.planlananBitisTarihi != null ? toStr(r.planlananBitisTarihi) : null,
    musteriAd: r.musteriAd != null ? toStr(r.musteriAd) : null,
    musteriDetay: r.musteriDetay != null ? toStr(r.musteriDetay) : null,
    musteriOzetTipi: toStr(r.musteriOzetTipi, "manuel") as "manuel" | "tekil" | "toplam",
    terminRiski: toBool(r.terminRiski, false),
    makineAtamaSayisi: toNum(r.makineAtamaSayisi, 0),
    makineAdlari: r.makineAdlari != null ? toStr(r.makineAdlari) : null,
    silinebilir: toBool(r.silinebilir, true),
    silmeNedeni: r.silmeNedeni != null ? toStr(r.silmeNedeni) : null,
    durum: toStr(r.durum, "atanmamis") as UretimEmriDurum,
    isActive: toBool(r.isActive),
    createdAt: toStr(r.createdAt),
    updatedAt: toStr(r.updatedAt),
    urunGorsel: r.urunGorsel != null ? toStr(r.urunGorsel) : null,
  };
}

export function normalizeUretimEmriCreateResponse(raw: unknown): UretimEmriCreateResponse {
  const r = isRecord(raw) ? raw : {};
  const dto = normalizeUretimEmri(raw);
  const rawUyarilar = Array.isArray(r.hammaddeUyarilari) ? r.hammaddeUyarilari : [];
  return {
    ...dto,
    hammaddeUyarilari: rawUyarilar.map((u: unknown) => {
      const item = isRecord(u) ? u : {};
      return {
        urunId: toStr(item.urunId),
        urunAd: toStr(item.urunAd),
        urunKod: toStr(item.urunKod),
        gerekliMiktar: toNum(item.gerekliMiktar),
        mevcutStok: toNum(item.mevcutStok),
        eksikMiktar: toNum(item.eksikMiktar),
      };
    }),
  };
}

export function normalizeUretimEmriAday(raw: unknown): UretimEmriAdayDto {
  const r = isRecord(raw) ? raw : {};
  return {
    siparisKalemId: toStr(r.siparisKalemId),
    siparisNo: toStr(r.siparisNo),
    urunId: toStr(r.urunId),
    urunKod: r.urunKod != null ? toStr(r.urunKod) : null,
    urunAd: r.urunAd != null ? toStr(r.urunAd) : null,
    receteId: r.receteId != null ? toStr(r.receteId) : null,
    musteriAd: toStr(r.musteriAd),
    miktar: toNum(r.miktar),
    aktarilanMiktar: toNum(r.aktarilanMiktar),
    kalanMiktar: toNum(r.kalanMiktar),
    terminTarihi: r.terminTarihi != null ? toStr(r.terminTarihi) : null,
  };
}

export function normalizeUretimEmriList(res: unknown): UretimEmriListResponse {
  const r = isRecord(res) ? res : {};
  const rawItems = Array.isArray(r.items) ? r.items : Array.isArray(res) ? res : [];
  return {
    items: (rawItems as unknown[]).map(normalizeUretimEmri),
    total: toNum(r.total, rawItems.length),
    ...(typeof r.pageCount === "number" && typeof r.page === "number" && typeof r.offset === "number"
      ? { pageCount: r.pageCount, page: r.page, offset: r.offset } : {}),
  };
}
