import type { MiktarHesabi } from './uretim-miktar.types';
// =============================================================
// FILE: src/integrations/shared/erp/operator.types.ts
// Paspas ERP — Operatör Ekranı DTO & normalizers (makine-merkezli V2)
// =============================================================

// -- Makine Kuyrugu Detay DTO (backend MakineKuyruguDetayDto) --

export interface MakineKuyruguDetayDto {
  islemSurumu: number;
  id: string;
  stokFarki?: number;
  makineId: string;
  makineKod: string;
  makineAd: string;
  uretimEmriId: string;
  emirNo: string;
  emirOperasyonId: string | null;
  operasyonAdi: string | null;
  operasyonSira: number | null;
  urunId: string;
  urunKod: string;
  urunAd: string;
  asilUrunKod: string | null;
  asilUrunAd: string | null;
  asilUrunId: string | null;
  planlananMiktar: number;
  planlananTakimMiktar: number | null;
  uretilenMiktar: number;
  fireMiktar: number;
  montaj: boolean;
  sira: number;
  planlananSureDk: number;
  hazirlikSuresiDk: number;
  cevrimSuresiSn: number;
  birim?: string;
  miktarHesabi?:MiktarHesabi;
  tahminiKalanBaslangic?:string|null;
  tahminiBaslangic?: string | null;
  tahminiBitis?: string | null;
  tahminAciklama?: string;
  sureAsildi?: boolean;
  planlananBaslangic: string | null;
  planlananBitis: string | null;
  gercekBaslangic: string | null;
  gercekBitis: string | null;
  durum: string;
  oncekiUretimToplam: number;
  oncekiFireToplam: number;
  eksikMalzemeler: { urunKod: string; urunAd: string; eksikMiktar: number }[];
  makinePlanliKapali: boolean;
  makineKapaliAciklama: string | null;
  makineKapaliBitisTarih: string | null;
  acikVardiya: { id: string; vardiyaTipi: string; baslangic: string } | null;
}

export type KuyrukDurum = 'bekliyor' | 'calisiyor' | 'duraklatildi' | 'tamamlandi' | 'iptal';

export interface AcikVardiyaDto {
  vardiyaAdi?:string|null;
  makineId: string;
  makineKod: string;
  makineAd: string;
  acikVardiyaId: string | null;
  vardiyaTipi: string | null;
  baslangic: string | null;

  sonVardiyalar: Array<{ id: string; vardiyaTipi: string; vardiyaAdi?: string | null; baslangic: string; bitis: string | null; planlananBitis?: string | null }>;
  gunlukVardiyalar?: Array<AcikVardiyaDto['sonVardiyalar'][number] & { planliCalisma?: boolean }>;
}

export interface QueueActionContext {
  makineId: string;
  uretimEmriId: string;
  emirOperasyonId: string | null;
  beklenenSurum: number;
}
// -- Payloads --

export interface UretimBaslatPayload extends QueueActionContext {
  isDegisimiOnayi?: boolean;
  makineKuyrukId: string;
}

export interface UretimBitirPayload extends QueueActionContext {
  makineKuyrukId: string;
  vardiyaKayitId?: string;
  uretilenMiktar: number;
  fireMiktar?: number;
  birimTipi?: 'adet' | 'takim';
  notlar?: string;
}

export interface DuraklatPayload extends QueueActionContext {
  makineKuyrukId: string;
  vardiyaKayitId?: string;
  durusNedeniId: string;
  neden: string;
  anlikUretimMiktari?: number;
}

export interface DevamEtPayload extends QueueActionContext {
  makineKuyrukId: string;
  vardiyaKayitId?: string;
  uretilenMiktar?: number;
  fireMiktar?: number;
  birimTipi?: 'adet' | 'takim';
  notlar?: string;
}

export interface VardiyaBasiPayload {
  makineId: string;
  vardiyaTipi?: 'gunduz' | 'gece';
  notlar?: string;
}

export interface VardiyaSonuPayload {
  makineId: string;
  vardiyaKayitId?: string;
  uretilenMiktar?: number;
  fireMiktar?: number;
  birimTipi?: 'adet' | 'takim';
  notlar?: string;
}

export interface GunlukUretimPayload extends QueueActionContext {
  makineKuyrukId: string;
  makineId: string;
  vardiyaKayitId: string;
  vardiyaTipi?: 'gunduz' | 'gece';
  uretilenMiktar: number;
  fireMiktar?: number;
  birimTipi?: 'adet' | 'takim';
  notlar?: string;
  takvimDisiGerekce?: string;
}

export interface KalipDegisimBaslatPayload {
  makineId: string;
  makineKuyrukId?: string;
  notlar?: string;
}

export interface KalipDegisimBitirPayload {
  durusKayitId: string;
  notlar?: string;
}

export interface SevkiyatKalemPayload {
  musteriId: string;
  siparisId?: string;
  siparisKalemId?: string;
  urunId: string;
  miktar: number;
  birim?: string;
}

export interface SevkiyatPayload {
  kalemler: SevkiyatKalemPayload[];
  notlar?: string;
}

export interface MalKabulPayload {
  satinAlmaSiparisId: string;
  satinAlmaKalemId: string;
  urunId: string;
  gelenMiktar: number;
  notlar?: string;
}

// -- Response DTOs --

export interface VardiyaKayitDto {
  id: string;
  makineId: string;
  operatorUserId: string | null;
  vardiyaTipi: string;
  baslangic: string;
  bitis: string | null;
  notlar: string | null;
}

export interface SevkiyatDto {
  id: string;
  sevkNo: string;
  operatorUserId: string | null;
  sevkTarihi: string;
  notlar: string | null;
}

export interface SevkiyatKalemDto {
  id: string;
  sevkiyatId: string;
  musteriId: string;
  siparisId: string | null;
  siparisKalemId: string | null;
  urunId: string;
  miktar: number;
  birim: string;
}

export interface MalKabulDto {
  id: string;
  satinAlmaSiparisId: string;
  satinAlmaKalemId: string;
  urunId: string;
  gelenMiktar: number;
  operatorUserId: string | null;
  kabulTarihi: string;
  notlar: string | null;
}

export type OperatorGunlukDurum =
  | 'devam_ediyor'
  | 'yarim_kaldi'
  | 'durdu'
  | 'iptal_edildi'
  | 'makine_arizasi'
  | 'tamamlandi';

export interface OperatorGunlukGirisDto {
  montajBekleyenMiktar?: number;
  id: string;
  uretimEmriId: string;
  makineId: string | null;
  emirOperasyonId: string | null;
  vardiyaKayitId: string | null;
  operatorUserId: string | null;
  gunlukDurum: OperatorGunlukDurum;
  ekUretimMiktari: number;
  fireMiktari: number;
  netMiktar: number;
  birimTipi: string;
  makineArizasi: boolean;
  durusNedeni: string | null;
  notlar: string | null;
  kayitTarihi: string;
  createdAt: string;
}

export interface DurusKayitDto {
  id: string;
  makineId: string;
  makineKuyrukId: string | null;
  operatorUserId: string | null;
  durusNedeniId: string | null;
  durusTipi: string;
  neden: string;
  anlikUretimMiktari: number | null;
  baslangic: string;
  bitis: string | null;
  sureDk: number | null;
}

// -- Normalizers --

function toStr(v: unknown, d = ''): string { return typeof v === 'string' ? v.trim() : d; }
function toNum(v: unknown, d = 0): number { const n = Number(v); return Number.isFinite(n) ? n : d; }
function toBool(v: unknown, d = false): boolean {
  if (typeof v === 'boolean') return v;
  if (v === 1 || v === '1') return true;
  if (v === 0 || v === '0') return false;
  return d;
}
function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

export function normalizeMakineKuyrugu(raw: unknown): MakineKuyruguDetayDto {
  const r = isRecord(raw) ? raw : {};
  return {
    id: toStr(r.id),
    islemSurumu: toNum(r.islemSurumu),
    makineId: toStr(r.makineId),
    makineKod: toStr(r.makineKod),
    makineAd: toStr(r.makineAd),
    uretimEmriId: toStr(r.uretimEmriId),
    emirNo: toStr(r.emirNo),
    emirOperasyonId: r.emirOperasyonId != null ? toStr(r.emirOperasyonId) : null,
    operasyonAdi: r.operasyonAdi != null ? toStr(r.operasyonAdi) : null,
    operasyonSira: r.operasyonSira != null ? toNum(r.operasyonSira) : null,
    urunId: toStr(r.urunId),
    urunKod: toStr(r.urunKod),
    urunAd: toStr(r.urunAd),
    asilUrunKod: r.asilUrunKod != null ? toStr(r.asilUrunKod) : null,
    asilUrunAd: r.asilUrunAd != null ? toStr(r.asilUrunAd) : null,
    asilUrunId: r.asilUrunId != null ? toStr(r.asilUrunId) : null,
    planlananMiktar: toNum(r.planlananMiktar),
    planlananTakimMiktar: r.planlananTakimMiktar != null ? toNum(r.planlananTakimMiktar) : null,
    uretilenMiktar: toNum(r.uretilenMiktar),
    fireMiktar: toNum(r.fireMiktar),
    montaj: toBool(r.montaj),
    sira: toNum(r.sira),
    planlananSureDk: toNum(r.planlananSureDk),
    hazirlikSuresiDk: toNum(r.hazirlikSuresiDk),
    cevrimSuresiSn: toNum(r.cevrimSuresiSn),
    birim: typeof r.birim === "string" ? r.birim : undefined,
    miktarHesabi: isRecord(r.miktarHesabi) ? r.miktarHesabi as unknown as MiktarHesabi : undefined,
    tahminiKalanBaslangic:r.tahminiKalanBaslangic != null ? toStr(r.tahminiKalanBaslangic) : null,
    tahminiBaslangic: r.tahminiBaslangic != null ? toStr(r.tahminiBaslangic) : null,
    tahminiBitis: r.tahminiBitis != null ? toStr(r.tahminiBitis) : null,
    tahminAciklama: r.tahminAciklama != null ? toStr(r.tahminAciklama) : undefined,
    sureAsildi: r.sureAsildi === true,
    planlananBaslangic: r.planlananBaslangic != null ? toStr(r.planlananBaslangic) : null,
    planlananBitis: r.planlananBitis != null ? toStr(r.planlananBitis) : null,
    gercekBaslangic: r.gercekBaslangic != null ? toStr(r.gercekBaslangic) : null,
    gercekBitis: r.gercekBitis != null ? toStr(r.gercekBitis) : null,
    durum: toStr(r.durum, 'bekliyor'),
    oncekiUretimToplam: toNum(r.oncekiUretimToplam),
    oncekiFireToplam: toNum(r.oncekiFireToplam),
    eksikMalzemeler: Array.isArray(r.eksikMalzemeler)
      ? (r.eksikMalzemeler as Record<string, unknown>[]).map((m) => ({
          urunKod: toStr(m.urunKod),
          urunAd: toStr(m.urunAd),
          eksikMiktar: toNum(m.eksikMiktar),
        }))
      : [],
    makinePlanliKapali: toBool(r.makinePlanliKapali, false),
    makineKapaliAciklama: r.makineKapaliAciklama != null ? toStr(r.makineKapaliAciklama) : null,
    makineKapaliBitisTarih: r.makineKapaliBitisTarih != null ? toStr(r.makineKapaliBitisTarih) : null,
    acikVardiya: isRecord(r.acikVardiya)
      ? {
        id: toStr(r.acikVardiya.id),
        vardiyaTipi: toStr(r.acikVardiya.vardiyaTipi),
        baslangic: toStr(r.acikVardiya.baslangic),
      }
      : null,
  };
}

export function normalizeMakineKuyruguList(res: unknown): { items: MakineKuyruguDetayDto[]; total: number } {
  if (Array.isArray(res)) return { items: res.map(normalizeMakineKuyrugu), total: res.length };
  if (isRecord(res) && Array.isArray(res.items)) {
    return { items: (res.items as unknown[]).map(normalizeMakineKuyrugu), total: toNum(res.total) };
  }
  return { items: [], total: 0 };
}

export function normalizeGunlukGiris(raw: unknown): OperatorGunlukGirisDto {
  const r = isRecord(raw) ? raw : {};
  return {
    montajBekleyenMiktar: r.montajBekleyenMiktar != null ? toNum(r.montajBekleyenMiktar) : undefined,
    id: toStr(r.id),
    uretimEmriId: toStr(r.uretimEmriId),
    makineId: r.makineId != null ? toStr(r.makineId) : null,
    emirOperasyonId: r.emirOperasyonId != null ? toStr(r.emirOperasyonId) : null,
    vardiyaKayitId: r.vardiyaKayitId != null ? toStr(r.vardiyaKayitId) : null,
    operatorUserId: r.operatorUserId != null ? toStr(r.operatorUserId) : null,
    gunlukDurum: toStr(r.gunlukDurum, 'devam_ediyor') as OperatorGunlukDurum,
    ekUretimMiktari: toNum(r.ekUretimMiktari),
    fireMiktari: toNum(r.fireMiktari),
    netMiktar: toNum(r.netMiktar),
    birimTipi: toStr(r.birimTipi, 'adet'),
    makineArizasi: toBool(r.makineArizasi),
    durusNedeni: r.durusNedeni != null ? toStr(r.durusNedeni) : null,
    notlar: r.notlar != null ? toStr(r.notlar) : null,
    kayitTarihi: toStr(r.kayitTarihi),
    createdAt: toStr(r.createdAt),
  };
}

export function normalizeDurusKayit(raw: unknown): DurusKayitDto {
  const r = isRecord(raw) ? raw : {};
  return {
    id: toStr(r.id),
    makineId: toStr(r.makineId),
    makineKuyrukId: r.makineKuyrukId != null ? toStr(r.makineKuyrukId) : null,
    operatorUserId: r.operatorUserId != null ? toStr(r.operatorUserId) : null,
    durusNedeniId: r.durusNedeniId != null ? toStr(r.durusNedeniId) : null,
    durusTipi: toStr(r.durusTipi),
    neden: toStr(r.neden),
    anlikUretimMiktari: r.anlikUretimMiktari != null ? toNum(r.anlikUretimMiktari) : null,
    baslangic: toStr(r.baslangic),
    bitis: r.bitis != null ? toStr(r.bitis) : null,
    sureDk: r.sureDk != null ? toNum(r.sureDk) : null,
  };
}
