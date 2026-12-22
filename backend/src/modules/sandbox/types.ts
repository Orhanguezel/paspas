export const SANDBOX_DURUMLARI = {
  bekliyor: 'Bekliyor',
  uygulaniyor: 'Uygulanıyor',
  gecti: 'Geçti',
  kaldi: 'Kaldı',
  engelli: 'Engelli',
} as const;

export type SandboxDurum = keyof typeof SANDBOX_DURUMLARI;
export type SandboxSonucDurumu = Exclude<SandboxDurum, 'bekliyor'>;

export const SANDBOX_GECISLERI: Record<SandboxDurum, readonly SandboxSonucDurumu[]> = {
  bekliyor: ['uygulaniyor', 'engelli'],
  uygulaniyor: ['gecti', 'kaldi', 'engelli'],
  gecti: ['uygulaniyor'],
  kaldi: ['uygulaniyor'],
  engelli: ['uygulaniyor'],
};

export type SandboxPlan = {
  baslik: string;
  kapsam: string;
  adimlar: string;
  beklenen: string;
  notId: string | null;
};

export type SandboxSatir = {
  id: string;
  baslik: string;
  kapsam: string;
  durum: SandboxDurum;
  surum: number;
  notId: string | null;
  olusturan: string | null;
  guncellendi: string;
};

export type SandboxSonucu = {
  surum: number;
  durum: SandboxSonucDurumu;
  sonuc: string;
  kanit: string;
  uygulayan: string | null;
  uygulamaTarihi: string | null;
  kaydedildi: string;
};

export type SandboxDetay = SandboxSatir & SandboxPlan & { sonuclar: SandboxSonucu[] };
