import type { MiktarHesabi } from '@/modules/_shared/uretim-miktar-hesabi';
export type GanttBarDto = {
  gercekBaslangic: string | null;
  miktarHesabi?:MiktarHesabi;
  tahminiKalanBaslangic?:string|null;
  tahminiBaslangic?:string|null;
  tahminiBitis?:string|null;
  kuyrukId: string;
  makineId: string;
  uretimEmriId: string;
  emirOperasyonId: string | null;
  emirNo: string;
  siparisNo: string | null;
  urunId: string;
  urunKod: string | null;
  urunAd: string | null;
  mamulKod: string | null;
  mamulAd: string | null;
  taraf: string | null;
  musteriOzet: string | null;
  operasyonAdi: string | null;
  montaj: boolean;
  sira: number;
  baslangicTarihi: string | null;
  bitisTarihi: string | null;
  segmentler: Array<{ baslangicTarihi: string; bitisTarihi: string }>;
  planlananBaslangicTarihi: string | null;
  planlananBitisTarihi: string | null;
  terminTarihi: string | null;
  planlananMiktar: number;
  uretilenMiktar: number;
  durum: string;
  duraklatmaZamani: string | null;
  acikDurus: boolean; // true = calisiyor/duraklatildi, gercek_bitis yok
  duruslar?: GanttBlockDto[];
};

export type GanttBlockDto = {
  id: string;
  tip: 'tatil' | 'hafta_sonu' | 'durus';
  baslangicTarihi: string;
  bitisTarihi: string;
  etiket: string;
  acik?: boolean; // true = bitis=NULL, devam eden duruş
};

export type GanttMachineDto = {
  makineId: string;
  makineKod: string;
  makineAd: string;
  calisir24Saat: boolean;
  saatlikKapasite: number | null;
  gunlukCalismaSaati: number;
  blocks: GanttBlockDto[];
  items: GanttBarDto[];
};
