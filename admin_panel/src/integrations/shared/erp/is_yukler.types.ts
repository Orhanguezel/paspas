import { normalizeAssemblyContext } from './assembly-context';
import type { AssemblyContext } from './assembly-context';
import type { MiktarHesabi } from './uretim-miktar.types';
// =============================================================
// FILE: src/integrations/shared/erp/is_yukler.types.ts
// Paspas ERP — İş Yükleri DTO & normalizers
// =============================================================

export interface IsYukuDto {
  bosMakine: boolean;
  kuyrukId: string;
  makineId: string;
  makineKod: string;
  makineAd: string;
  uretimEmriId: string;
  emirNo: string;
  urunKod: string | null;
  urunAd: string | null;
  mamulKod: string | null;
  mamulAd: string | null;
  taraf: string | null;
  assemblyContext?: AssemblyContext;
  operasyonAdi: string | null;
  musteriAd: string | null;
  sira: number;
  planlananSureDk: number;
  hazirlikSuresiDk: number;
  planlananMiktar: number;
  uretilenMiktar: number;
  fireMiktar: number;
  revision?: number;
  montaj: boolean;
  terminTarihi: string | null;
  birim?: string;
  miktarHesabi?:MiktarHesabi;
  tahminiKalanBaslangic?:string|null;
  tahminiBaslangic?: string | null;
  tahminiBitis?: string | null;
  tahminAciklama?: string;
  sureAsildi?: boolean;
  planlananBaslangic: string | null;
  gercekBaslangic?: string | null;
  operasyonBirim?: string | null;
  planlananBitis: string | null;
  durum: string;
  isMultiOp: boolean;
}

export interface IsYukuPatchPayload {
  version?: string;
  makineId?: string;
  sira?: number;
  planlananSureDk?: number;
  durum?: string;
}

export interface IsYukuListResponse {
  items: IsYukuDto[];
  total: number;
}

export interface IsYukuGunlukDilim {
  kuyrukId: string;
  tarih: string;
  baslangic: string;
  bitis: string;
  oranBaslangic: number;
  oranBitis: number;
  oncekiGundenDevam: boolean;
  sonrakiGuneDevam: boolean;
}

export interface IsYukuGunlukMakinePlani {
  makineId: string;
  gunler: { tarih: string; calisir: boolean }[];
  dilimler: IsYukuGunlukDilim[];
}

export interface IsYukuGunlukPlan {
  baslangic: string;
  gun: number;
  makineler: IsYukuGunlukMakinePlani[];
}

export const IS_YUKU_DURUM_LABELS: Record<string, string> = {
  bekliyor: "Bekliyor",
  calisiyor: "Çalışıyor",
  duraklatildi: "Duraklatıldı",
  devam_ediyor: "Devam Ediyor",
  tamamlandi: "Tamamlandı",
  iptal: "İptal",
};

export const IS_YUKU_DURUM_BADGE: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  bekliyor: "outline",
  devam_ediyor: "default",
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
function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

export function normalizeIsYuku(raw: unknown): IsYukuDto {
  const r = isRecord(raw) ? raw : {};
  return {
    bosMakine: r.bosMakine === true || r.bosMakine === 1 || r.bosMakine === "1",
    kuyrukId: toStr(r.kuyrukId),
    makineId: toStr(r.makineId),
    makineKod: toStr(r.makineKod),
    makineAd: toStr(r.makineAd),
    uretimEmriId: toStr(r.uretimEmriId),
    emirNo: toStr(r.emirNo),
    urunKod: r.urunKod != null ? toStr(r.urunKod) : null,
    urunAd: r.urunAd != null ? toStr(r.urunAd) : null,
    mamulKod: r.mamulKod != null ? toStr(r.mamulKod) : null,
    mamulAd: r.mamulAd != null ? toStr(r.mamulAd) : null,
    taraf: r.taraf != null ? toStr(r.taraf) : null,
    assemblyContext: normalizeAssemblyContext(r.assemblyContext),
    operasyonAdi: r.operasyonAdi != null ? toStr(r.operasyonAdi) : null,
    musteriAd: r.musteriAd != null ? toStr(r.musteriAd) : null,
    sira: toNum(r.sira),
    planlananSureDk: toNum(r.planlananSureDk),
    hazirlikSuresiDk: toNum(r.hazirlikSuresiDk),
    planlananMiktar: toNum(r.planlananMiktar),
    uretilenMiktar: toNum(r.uretilenMiktar),
    fireMiktar: toNum(r.fireMiktar),
    revision: r.revision == null ? undefined : toNum(r.revision),
    montaj: typeof r.montaj === "boolean" ? r.montaj : r.montaj === 1 || r.montaj === "1",
    terminTarihi: r.terminTarihi != null ? toStr(r.terminTarihi) : null,
    birim: typeof r.birim === "string" ? r.birim : undefined,
    miktarHesabi: isRecord(r.miktarHesabi) ? r.miktarHesabi as unknown as MiktarHesabi : undefined,
    tahminiKalanBaslangic:r.tahminiKalanBaslangic != null ? toStr(r.tahminiKalanBaslangic) : null,
    tahminiBaslangic: r.tahminiBaslangic != null ? toStr(r.tahminiBaslangic) : null,
    tahminiBitis: r.tahminiBitis != null ? toStr(r.tahminiBitis) : null,
    tahminAciklama: r.tahminAciklama != null ? toStr(r.tahminAciklama) : undefined,
    sureAsildi: r.sureAsildi === true,
    gercekBaslangic: r.gercekBaslangic != null ? toStr(r.gercekBaslangic) : null,
    operasyonBirim: r.operasyonBirim != null ? toStr(r.operasyonBirim) : null,
    planlananBaslangic: r.planlananBaslangic != null ? toStr(r.planlananBaslangic) : null,
    planlananBitis: r.planlananBitis != null ? toStr(r.planlananBitis) : null,
    durum: toStr(r.durum, "bekliyor"),
    isMultiOp: typeof r.isMultiOp === "boolean" ? r.isMultiOp : r.isMultiOp === 1 || r.isMultiOp === "1",
  };
}

export function normalizeIsYukuList(res: unknown): IsYukuListResponse {
  const r = isRecord(res) ? res : {};
  const rawItems = Array.isArray(r.items) ? r.items : Array.isArray(res) ? res : [];
  return {
    items: (rawItems as unknown[]).map(normalizeIsYuku),
    total: toNum(r.total, rawItems.length),
  };
}

export function normalizeIsYukuGunlukPlan(res: unknown): IsYukuGunlukPlan {
  const r = isRecord(res) ? res : {};
  const list = (v: unknown) => (Array.isArray(v) ? v : []).filter(isRecord);
  return {
    baslangic: toStr(r.baslangic),
    gun: toNum(r.gun),
    makineler: list(r.makineler).map((m) => ({
      makineId: toStr(m.makineId),
      gunler: list(m.gunler).map((g) => ({ tarih: toStr(g.tarih), calisir: g.calisir === true })),
      dilimler: list(m.dilimler).map((d) => ({
        kuyrukId: toStr(d.kuyrukId),
        tarih: toStr(d.tarih),
        baslangic: toStr(d.baslangic),
        bitis: toStr(d.bitis),
        oranBaslangic: toNum(d.oranBaslangic),
        oranBitis: toNum(d.oranBitis),
        oncekiGundenDevam: d.oncekiGundenDevam === true,
        sonrakiGuneDevam: d.sonrakiGuneDevam === true,
      })),
    })),
  };
}
