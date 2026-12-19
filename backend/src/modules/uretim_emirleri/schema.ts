import { sql } from 'drizzle-orm';
import { char, date, datetime, decimal, int, mysqlTable, tinyint, varchar } from 'drizzle-orm/mysql-core';

export type Taraf = 'sag' | 'sol' | 'parca';

const toDateString = (value: Date | string | null | undefined): string | null => {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
};

const toDateTimeString = (value: Date | string | null | undefined): string | null => {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
};

export const uretimEmirleri = mysqlTable('uretim_emirleri', {
  id: char('id', { length: 36 }).primaryKey().notNull(),
  emir_no: varchar('emir_no', { length: 64 }).notNull(),
  parti_no: varchar('parti_no', { length: 32 }),
  siparis_id: char('siparis_id', { length: 36 }),
  siparis_kalem_id: char('siparis_kalem_id', { length: 36 }),
  urun_id: char('urun_id', { length: 36 }).notNull(),
  mamul_urun_id: char('mamul_urun_id', { length: 36 }).notNull(),
  stok_hedef_urun_id: char('stok_hedef_urun_id', { length: 36 }),
  stok_devam_miktari: decimal('stok_devam_miktari', { precision: 12, scale: 4 }),
  taraf: varchar('taraf', { length: 8 }).$type<Taraf>(),
  recete_id: char('recete_id', { length: 36 }),
  musteri_ozet: varchar('musteri_ozet', { length: 255 }),
  musteri_detay: varchar('musteri_detay', { length: 1000 }),
  planlanan_miktar: decimal('planlanan_miktar', { precision: 12, scale: 4 }).notNull(),
  uretilen_miktar: decimal('uretilen_miktar', { precision: 12, scale: 4 }).notNull().default('0.0000'),
  baslangic_tarihi: date('baslangic_tarihi'),
  bitis_tarihi: date('bitis_tarihi'),
  termin_tarihi: date('termin_tarihi'),
  durum: varchar('durum', { length: 32 }).notNull().default('atanmamis'),
  is_active: tinyint('is_active', { unsigned: true }).notNull().default(1),
  created_at: datetime('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  updated_at: datetime('updated_at').notNull().default(sql`CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`),
});

export type UretimEmriRow = typeof uretimEmirleri.$inferSelect;

export type UretimEmriOperasyonOzetDto = {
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
  /** Emir satiri altindaki detay panelinde planlanan/gerceklesen bitis ayri renkte gosterilir. */
  planlananBitis: string | null;
  gercekBaslangic: string | null;
  gercekBitis: string | null;
};

type MontajMiktarlari = { takim: number; parcaPerTakim: number };

export type UretimEmriDto = {
  montajMiktarlari: MontajMiktarlari | null;
  id: string;
  emirNo: string;
  partiNo: string | null;
  operasyonlar: UretimEmriOperasyonOzetDto[];
  siparisKalemIds: string[];
  siparisNo: string | null;
  siparisPlanlananMiktar: number | null;
  siparisUrunKod: string | null;
  siparisUrunAd: string | null;
  siparisUrunGorsel: string | null;
  urunId: string;
  mamulUrunId: string;
  taraf: Taraf | null;
  urunKod: string | null;
  urunAd: string | null;
  urunGorsel: string | null;
  mamulKod: string | null;
  mamulAd: string | null;
  mamulAltGrup: string | null;
  mamulGorsel: string | null;
  receteId: string | null;
  receteAd: string | null;
  planlananMiktar: number;
  uretilenMiktar: number;
  baslangicTarihi: string | null;
  bitisTarihi: string | null;
  terminTarihi: string | null;
  planlananBitisTarihi: string | null;
  tahminiBitisTarihi: string | null;
  musteriAd: string | null;
  musteriDetay: string | null;
  musteriOzetTipi: 'manuel' | 'tekil' | 'toplam';
  terminRiski: boolean;
  makineAtamaSayisi: number;
  makineAdlari: string | null;
  silinebilir: boolean;
  silmeNedeni: string | null;
  durum: string;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
};

/** Repository ham satiri: tarihler Date olabilir, rowToDto ISO string'e cevirir. */
type OperasyonOzetGirdi = Omit<UretimEmriOperasyonOzetDto, 'planlananBitis' | 'gercekBaslangic' | 'gercekBitis'> & {
  planlananBitis?: Date | string | null;
  gercekBaslangic?: Date | string | null;
  gercekBitis?: Date | string | null;
};

type UretimEmriDtoRow = UretimEmriRow & {
  montajMiktarlari?: MontajMiktarlari | null;
  siparisKalemIds?: string[];
  operasyonlar?: OperasyonOzetGirdi[];
  siparisNo?: string | null;
  siparisPlanlananMiktar?: number | null;
  siparisUrunKod?: string | null;
  siparisUrunAd?: string | null;
  siparisUrunGorsel?: string | null;
  urunKod?: string | null;
  urunAd?: string | null;
  urunGorsel?: string | null;
  mamulKod?: string | null;
  mamulAd?: string | null;
  mamulAltGrup?: string | null;
  mamulGorsel?: string | null;
  receteAd?: string | null;
  etkinTerminTarihi?: Date | string | null;
  planlanan_bitis_tarihi?: Date | string | null;
  tahminiBitisTarihi?: string | null;
  musteriAd?: string | null;
  musteriDetay?: string | null;
  musteriOzetTipi?: 'manuel' | 'tekil' | 'toplam' | null;
  terminRiski?: boolean | number | null;
  makineAtamaSayisi?: number | string | null;
  makineAdlari?: string | null;
  silinebilir?: boolean | number | null;
  silmeNedeni?: string | null;
};

export function rowToDto(row: UretimEmriDtoRow): UretimEmriDto {
  const kalemIds = row.siparisKalemIds ?? [];
  const hasSiparis = kalemIds.length > 0;
  return {
    id: row.id,
    emirNo: row.emir_no,
    montajMiktarlari: row.montajMiktarlari ?? null,
    partiNo: row.parti_no ?? null,
    // Repository Date donduruyor; DTO sozlesmesi ISO string.
    operasyonlar: (row.operasyonlar ?? []).map((operasyon) => ({
      ...operasyon,
      planlananBitis: toDateTimeString(operasyon.planlananBitis),
      gercekBaslangic: toDateTimeString(operasyon.gercekBaslangic),
      gercekBitis: toDateTimeString(operasyon.gercekBitis),
    })),
    siparisKalemIds: kalemIds,
    siparisNo: row.siparisNo ?? null,
    siparisPlanlananMiktar: row.siparisPlanlananMiktar ?? null,
    siparisUrunKod: row.siparisUrunKod ?? null,
    siparisUrunAd: row.siparisUrunAd ?? null,
    siparisUrunGorsel: row.siparisUrunGorsel ?? null,
    urunId: row.urun_id,
    mamulUrunId: row.mamul_urun_id,
    taraf: row.taraf ?? null,
    urunKod: row.urunKod ?? null,
    urunAd: row.urunAd ?? null,
    urunGorsel: row.urunGorsel ?? null,
    mamulKod: row.mamulKod ?? null,
    mamulAd: row.mamulAd ?? null,
    mamulAltGrup: row.mamulAltGrup ?? null,
    mamulGorsel: row.mamulGorsel ?? null,
    receteId: row.recete_id ?? null,
    receteAd: row.receteAd ?? null,
    planlananMiktar: Number(row.planlanan_miktar ?? 0),
    uretilenMiktar: Number(row.uretilen_miktar ?? 0),
    baslangicTarihi: toDateString(row.baslangic_tarihi),
    bitisTarihi: toDateString(row.bitis_tarihi),
    terminTarihi: toDateString(row.etkinTerminTarihi ?? row.termin_tarihi),
    tahminiBitisTarihi: row.tahminiBitisTarihi ?? null,
    planlananBitisTarihi: toDateTimeString(row.planlanan_bitis_tarihi) ?? toDateString(row.bitis_tarihi),
    musteriAd: row.musteriAd ?? row.musteri_ozet ?? (hasSiparis ? null : 'Manuel üretim'),
    musteriDetay: row.musteriDetay ?? row.musteri_detay ?? null,
    musteriOzetTipi: row.musteriOzetTipi ?? (hasSiparis ? 'tekil' : 'manuel'),
    terminRiski: Boolean(row.terminRiski),
    makineAtamaSayisi: Number(row.makineAtamaSayisi ?? 0),
    makineAdlari: row.makineAdlari ?? null,
    silinebilir: Boolean(row.silinebilir ?? true),
    silmeNedeni: row.silmeNedeni ?? null,
    durum: row.durum,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export type UretimEmriAdayDto = {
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
};

// -- Uretim Emri <-> Siparis Kalemleri junction --
export const uretimEmriSiparisKalemleri = mysqlTable('uretim_emri_siparis_kalemleri', {
  id: char('id', { length: 36 }).primaryKey().notNull(),
  uretim_emri_id: char('uretim_emri_id', { length: 36 }).notNull(),
  siparis_kalem_id: char('siparis_kalem_id', { length: 36 }).notNull(),
  miktar: decimal('miktar', { precision: 12, scale: 4 }).notNull().default('0.0000'),
  created_at: datetime('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export type UretimEmriSiparisKalemRow = typeof uretimEmriSiparisKalemleri.$inferSelect;

// -- Uretim Emri Operasyonlari --
export const uretimEmriOperasyonlari = mysqlTable('uretim_emri_operasyonlari', {
  id: char('id', { length: 36 }).primaryKey().notNull(),
  uretim_emri_id: char('uretim_emri_id', { length: 36 }).notNull(),
  urun_operasyon_id: char('urun_operasyon_id', { length: 36 }),
  sira: tinyint('sira', { unsigned: true }).notNull().default(1),
  operasyon_adi: varchar('operasyon_adi', { length: 255 }).notNull(),
  // Emir anindaki snapshot: urun karti sonradan degisse bile gecmis emir bozulmaz.
  uretilen_urun_id: char('uretilen_urun_id', { length: 36 }),
  kalip_id: char('kalip_id', { length: 36 }),
  makine_id: char('makine_id', { length: 36 }),
  hazirlik_suresi_dk: int('hazirlik_suresi_dk', { unsigned: true }).notNull().default(60),
  cevrim_suresi_sn: decimal('cevrim_suresi_sn', { precision: 10, scale: 2 }).notNull().default('45.00'),
  planlanan_miktar: decimal('planlanan_miktar', { precision: 12, scale: 4 }).notNull().default('0.0000'),
  uretilen_miktar: decimal('uretilen_miktar', { precision: 12, scale: 4 }).notNull().default('0.0000'),
  fire_miktar: decimal('fire_miktar', { precision: 12, scale: 4 }).notNull().default('0.0000'),
  montaj: tinyint('montaj', { unsigned: true }).notNull().default(0),
  montaj_makine_id: char('montaj_makine_id', { length: 36 }),
  planlanan_baslangic: datetime('planlanan_baslangic'),
  planlanan_bitis: datetime('planlanan_bitis'),
  gercek_baslangic: datetime('gercek_baslangic'),
  gercek_bitis: datetime('gercek_bitis'),
  durum: varchar('durum', { length: 32 }).notNull().default('bekliyor'),
  created_at: datetime('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  updated_at: datetime('updated_at').notNull().default(sql`CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`),
});

export type EmirOperasyonRow = typeof uretimEmriOperasyonlari.$inferSelect;

export type EmirOperasyonDto = {
  id: string;
  uretimEmriId: string;
  urunOperasyonId: string | null;
  sira: number;
  operasyonAdi: string;
  kalipId: string | null;
  makineId: string | null;
  hazirlikSuresiDk: number;
  cevrimSuresiSn: number;
  planlananMiktar: number;
  uretilenMiktar: number;
  fireMiktar: number;
  montaj: boolean;
  montajMakineId: string | null;
  planlananBaslangic: string | null;
  planlananBitis: string | null;
  gercekBaslangic: string | null;
  gercekBitis: string | null;
  durum: string;
};

export function emirOperasyonRowToDto(row: EmirOperasyonRow): EmirOperasyonDto {
  return {
    id: row.id,
    uretimEmriId: row.uretim_emri_id,
    urunOperasyonId: row.urun_operasyon_id ?? null,
    sira: row.sira,
    operasyonAdi: row.operasyon_adi,
    kalipId: row.kalip_id ?? null,
    makineId: row.makine_id ?? null,
    hazirlikSuresiDk: row.hazirlik_suresi_dk,
    cevrimSuresiSn: Number(row.cevrim_suresi_sn),
    planlananMiktar: Number(row.planlanan_miktar ?? 0),
    uretilenMiktar: Number(row.uretilen_miktar ?? 0),
    fireMiktar: Number(row.fire_miktar ?? 0),
    montaj: row.montaj === 1,
    montajMakineId: row.montaj_makine_id ?? null,
    planlananBaslangic: toDateTimeString(row.planlanan_baslangic),
    planlananBitis: toDateTimeString(row.planlanan_bitis),
    gercekBaslangic: toDateTimeString(row.gercek_baslangic),
    gercekBitis: toDateTimeString(row.gercek_bitis),
    durum: row.durum,
  };
}
