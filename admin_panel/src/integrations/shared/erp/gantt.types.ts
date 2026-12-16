import type { MiktarHesabi } from './uretim-miktar.types';
// =============================================================
// FILE: src/integrations/shared/erp/gantt.types.ts
// Paspas ERP — Gantt DTO & normalizers
// =============================================================

export interface GanttBarDto {
  gercekBaslangic: string | null;
  kuyrukId: string;
  makineId: string;
  uretimEmriId: string;
  emirOperasyonId: string | null;
  emirNo: string;
  siparisNo: string | null;
  urunId: string;
  urunKod: string | null;
  urunAd: string | null;
  musteriOzet: string | null;
  operasyonAdi: string | null;
  montaj: boolean;
  sira: number;
  baslangicTarihi: string | null;
  bitisTarihi: string | null;
  segmentler: Array<{ baslangicTarihi: string; bitisTarihi: string }>;
  birim?: string;
  miktarHesabi?:MiktarHesabi;
  tahminiKalanBaslangic?:string|null;
  tahminiBaslangic?: string | null;
  tahminiBitis?: string | null;
  tahminAciklama?: string;
  sureAsildi?: boolean;
  planlananBaslangicTarihi: string | null;
  planlananBitisTarihi: string | null;
  terminTarihi: string | null;
  planlananMiktar: number;
  uretilenMiktar: number;
  durum: string;
  duraklatmaZamani: string | null;
  acikDurus: boolean; // true = calisiyor/duraklatildi, gercek_bitis yok
}

export interface GanttBlockDto {
  id: string;
  tip: "tatil" | "hafta_sonu" | "durus";
  baslangicTarihi: string;
  bitisTarihi: string;
  etiket: string;
  acik?: boolean; // true = bitis=NULL, devam eden arıza
}

export interface GanttMachineDto {
  makineId: string;
  makineKod: string;
  makineAd: string;
  calisir24Saat: boolean;
  saatlikKapasite: number | null;
  gunlukCalismaSaati: number;
  blocks: GanttBlockDto[];
  items: GanttBarDto[];
}

export interface GanttListResponse {
  items: GanttMachineDto[];
  total: number;
}

function toStr(v: unknown, d = ""): string {
  return typeof v === "string" ? v.trim() : d;
}
function toNum(v: unknown, d = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
}
function toBool(v: unknown): boolean {
  return v === 1 || v === true || v === "1";
}
function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

export function normalizeGanttBar(raw: unknown): GanttBarDto {
  const r = isRecord(raw) ? raw : {};
  return {
    gercekBaslangic: r.gercekBaslangic != null ? toStr(r.gercekBaslangic) : null,
    kuyrukId: toStr(r.kuyrukId),
    makineId: toStr(r.makineId),
    uretimEmriId: toStr(r.uretimEmriId),
    emirOperasyonId: r.emirOperasyonId != null ? toStr(r.emirOperasyonId) : null,
    emirNo: toStr(r.emirNo),
    siparisNo: r.siparisNo != null ? toStr(r.siparisNo) : null,
    urunId: toStr(r.urunId),
    urunKod: r.urunKod != null ? toStr(r.urunKod) : null,
    urunAd: r.urunAd != null ? toStr(r.urunAd) : null,
    musteriOzet: r.musteriOzet != null ? toStr(r.musteriOzet) : null,
    operasyonAdi: r.operasyonAdi != null ? toStr(r.operasyonAdi) : null,
    montaj: toBool(r.montaj),
    sira: toNum(r.sira),
    baslangicTarihi: r.baslangicTarihi != null ? toStr(r.baslangicTarihi) : null,
    bitisTarihi: r.bitisTarihi != null ? toStr(r.bitisTarihi) : null,
    segmentler: Array.isArray(r.segmentler)
      ? r.segmentler.map((segment) => {
        const s = isRecord(segment) ? segment : {};
        return {
          baslangicTarihi: toStr(s.baslangicTarihi),
          bitisTarihi: toStr(s.bitisTarihi),
        };
      }).filter((segment) => segment.baslangicTarihi && segment.bitisTarihi)
      : [],
    birim: typeof r.birim === "string" ? r.birim : undefined,
    miktarHesabi: isRecord(r.miktarHesabi) ? r.miktarHesabi as unknown as MiktarHesabi : undefined,
    tahminiKalanBaslangic:r.tahminiKalanBaslangic != null ? toStr(r.tahminiKalanBaslangic) : null,
    tahminiBaslangic: r.tahminiBaslangic != null ? toStr(r.tahminiBaslangic) : null,
    tahminiBitis: r.tahminiBitis != null ? toStr(r.tahminiBitis) : null,
    tahminAciklama: r.tahminAciklama != null ? toStr(r.tahminAciklama) : undefined,
    sureAsildi: r.sureAsildi === true,
    planlananBaslangicTarihi: r.planlananBaslangicTarihi != null ? toStr(r.planlananBaslangicTarihi) : null,
    planlananBitisTarihi: r.planlananBitisTarihi != null ? toStr(r.planlananBitisTarihi) : null,
    terminTarihi: r.terminTarihi != null ? toStr(r.terminTarihi) : null,
    planlananMiktar: toNum(r.planlananMiktar),
    uretilenMiktar: toNum(r.uretilenMiktar),
    durum: toStr(r.durum, "bekliyor"),
    duraklatmaZamani: r.duraklatmaZamani != null ? toStr(r.duraklatmaZamani) : null,
    acikDurus: toBool(r.acikDurus),
  };
}

export function normalizeGanttMachine(raw: unknown): GanttMachineDto {
  const r = isRecord(raw) ? raw : {};
  const rawItems = Array.isArray(r.items) ? r.items : [];
  const rawBlocks = Array.isArray(r.blocks) ? r.blocks : [];
  return {
    makineId: toStr(r.makineId),
    makineKod: toStr(r.makineKod),
    makineAd: toStr(r.makineAd),
    calisir24Saat: toBool(r.calisir24Saat),
    saatlikKapasite: r.saatlikKapasite != null ? toNum(r.saatlikKapasite) : null,
    gunlukCalismaSaati: toNum(r.gunlukCalismaSaati, 8),
    blocks: rawBlocks.map((block) => {
      const b = isRecord(block) ? block : {};
      return {
        id: toStr(b.id),
        tip: toStr(b.tip, "tatil") as "tatil" | "hafta_sonu" | "durus",
        baslangicTarihi: toStr(b.baslangicTarihi),
        bitisTarihi: toStr(b.bitisTarihi),
        etiket: toStr(b.etiket),
        acik: toBool(b.acik),
      };
    }),
    items: rawItems.map(normalizeGanttBar),
  };
}

export function normalizeGanttList(res: unknown): GanttListResponse {
  const r = isRecord(res) ? res : {};
  const rawItems = Array.isArray(r.items) ? r.items : Array.isArray(res) ? res : [];
  return {
    items: (rawItems as unknown[]).map(normalizeGanttMachine),
    total: toNum(r.total, rawItems.length),
  };
}
