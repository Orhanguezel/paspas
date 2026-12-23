import type { MusteriUygunlugu } from '@/integrations/endpoints/admin/erp/yakinlik_bankasi.endpoints';

export type FirmaAynasiSonucu = {
  names: string[];
  totals: {
    shipments: number;
    buyers: number;
    markets: number;
    totalValue: number;
    valueCurrency: string | null;
    firstDate: string | null;
    lastDate: string | null;
  } | null;
  spellings: Array<{ name: string; shipments: number }>;
  buyers: Array<{
    name: string;
    country: string | null;
    shipments: number;
    totalValue: number;
    valueCurrency: string | null;
    firstDate: string | null;
    lastDate: string | null;
    contact: FirmaBulmaIletisim | null;
  }>;
  timeline: Array<{ year: number; shipments: number; totalValue: number }>;
  products: Array<{
    hsCode: string;
    description: string | null;
    shipments: number;
  }>;
  shipments: Array<Record<string, unknown>>;
};

export type FirmaBulmaIletisim = {
  sharedRevision?: number;
  domain?: string | null;
  website?: string | null;
  emails?: string[];
  phones?: string[];
  people?: Array<{
    fullName?: string | null;
    title?: string | null;
    email?: string | null;
    mxValid?: boolean;
  }>;
  address?: string | null;
  logoUrl?: string | null;
  summary?: string | null;
  socialLinks?: Array<{ platform?: string | null; url: string }>;
  products?: string[];
  categories?: string[];
  languages?: string[];
  certificates?: string[];
  catalogs?: Array<{ title?: string | null; url: string }>;
  sourceUrls?: string[];
  sources?: string[];
  enrichedAt?: string | null;
  errorMessage?: string | null;
  status?: string;
};

export type SektorAnaliziSonucu = {
  status: 'ready' | 'empty';
  profile: {
    name: string;
    country: string | null;
    city: string | null;
    sector: string | null;
    hsCode: string;
    targets: string[];
    declaredMarkets: string[];
  };
  origin: string;
  originCode: string | null;
  scenario: boolean;
  hsCode: string;
  period: {
    previousStart: string;
    start: string;
    end: string;
    latestRecord: string;
    months: number;
  } | null;
  computedAt: string | null;
  ownHistory: { shipments: number; markets: number; scannedAt: string } | null;
  cache: { hit: boolean; stale?: boolean };
  markets: SektorPazari[];
  monthly: Array<{
    month: string;
    shipments: number;
    originShipments: number;
    ownShipments: number;
  }>;
  flows: Array<{
    origin: string;
    originCode: string | null;
    destination: string;
    destinationCode: string | null;
    shipments: number;
  }>;
  coverage: {
    records: number;
    located: number;
    unknownDestination: number;
    unknownOrigin: number;
    domesticRecords: number;
    excludedLatestMonth: boolean;
  };
  investments: Array<{
    country: string;
    countryCode: string;
    mode: 'sales-office' | 'distributor';
    reason: string;
    indicators: SektorMakroGosterge[];
    missing: string[];
  }>;
  macroStatus: 'ready' | 'partial' | 'unavailable' | 'not-requested';
  notes: string[];
};

export type SektorPazari = {
  country: string;
  countryCode: string | null;
  current: number;
  previous: number;
  buyers: number;
  exporters: number;
  originCurrent: number;
  originPrevious: number;
  ownCurrent: number;
  ownPrevious: number;
  activeMonths: number;
  previousMonths: number;
  comparable: boolean;
  change: number | null;
  density: number;
  concentration: number;
  competition: 'high' | 'medium' | 'low';
  eligible: boolean;
  domestic: boolean;
  targeted: boolean;
  declared: boolean;
  score: number | null;
  strategy: 'expand' | 'enter' | 'watch';
  sources: string[];
};

export type SektorMakroGosterge = {
  code: string;
  label: string;
  value: number;
  year: number;
  unit: string;
  url: string;
};

export type RadarOneriCevabi = {
  gtip: Array<{
    kod: string;
    aciklama: string | null;
    sektor?: string | null;
    kayit: number;
  }>;
  firmalar: Array<{
    ad: string;
    rol: 'alici' | 'tedarikci';
    kayit: number;
    ulke: string | null;
  }>;
};

export type HsSatiri = {
  hsCode: string;
  description: string | null;
  recordCount: number;
};

export type RadarTradeFilters = Record<(typeof RADAR_TRADE_FILTER_KEYS)[number], string>;

export const RADAR_TRADE_FILTER_KEYS = ['hsCode', 'exporter', 'buyer', 'origin', 'destination', 'dateFrom', 'dateTo', 'quantityMin', 'quantityMax', 'quantityUnit', 'weightMin', 'weightMax'] as const;

export type RadarTradeResponse = {
  destinationCoverage?: {
    totalRecords: number;
    knownRecords: number;
    unknownRecords: number;
  };
  filters?: RadarTradeFilters;
  facets?: {
    origins: string[];
    destinations: string[];
    hsCodes: Array<{
      code: string;
      description: string | null;
      sector: string | null;
      count: number;
    }>;
  };
  role?: 'all' | 'alici' | 'tedarikci';
  total?: number;
  sorgu: string;
  tur: 'firma' | 'gtip';
  sonuclar: RadarTradeResult[];
  dahaFazlaVar: boolean;
  sinir: number;
  summary?: {
    total: number;
    buyers: number;
    suppliers: number;
    countries: number;
    lastShipmentMonth: string | null;
  };
  offset?: number;
  nextOffset?: number | null;
};

export type RadarTradeResult = {
  rol: 'alici' | 'tedarikci';
  ad: string;
  ulke: string | null;
  ulkeKodu: string | null;
  sevkiyat: number;
  sonSevkiyatAyi: string | null;
  lastShipment?: RadarTradeShipment | null;
};

export type RadarTradeShipment = {
  id: string;
  date: string | null;
  period: string | null;
  buyer: string;
  buyerCountry: string | null;
  departureCountry?: string | null;
  loadingPort?: string | null;
  exporter: string | null;
  originCountry: string | null;
  hsCode: string;
  quantity: number | null;
  quantityUnit: string | null;
  netWeight: number | null;
};

export type IthalatciCevabi = {
  query: { hsCode?: string; variants?: string[]; countries?: string[] };
  bosSonuc?: { sebep?: string; oneri?: string } | null;
  marketFilterRelaxed?: boolean;
  page: { limit: number; offset: number; hasMore: boolean };
  summary: {
    records: number;
    buyers: number;
    countries: number;
    firstDate: string | null;
    lastDate: string | null;
  };
  items: IthalatciSatiri[];
  /** Listedeki hangi firmalar ERP havuzunda — normalize unvan -> firma id. */
  erpKayitlari?: Record<string, string>;
};

export type IthalatciSatiri = {
  buyerName: string;
  country: string | null;
  shipments: number;
  totalValue: number;
  netWeight: number;
  lastShipment: string | null;
  supplierCount: number;
  topSuppliers: string[];
  source: string;
};

export type RadarAdayi = {
  id: string;
  unvan: string;
  ulke: string | null;
  web: string | null;
  eposta: string | null;
  notlar: string | null;
  aktif: boolean;
  olusturulma: string;
};

export type FirmaBulmaProfili = {
  sektor: string | null;
  hsKodlari: string[];
  hedefUlkeler: string[];
};

export type FirmaGtipKaynaklari = {
  codes: Array<{
    code: string;
    productCount: number;
    productNames: string[];
    ownShipments: number;
    observedCodes: string[];
    descriptions: string[];
  }>;
  observed: Array<{ hsCode: string; description: string | null; shipments: number }>;
  mirrorReady: boolean;
};

export type FirmaBulmaPotansiyeli = {
  id: string;
  firmaAdi: string;
  ulke: string | null;
  hsKodlari: string[];
  sevkiyat: number;
  tedarikci: number;
  sonSevkiyat: string | null;
  uygunlukPuani: number;
  uygunlukEtiketi: string;
  uygunlukNedenleri: string[];
  musteriUygunlugu: MusteriUygunlugu | null;
  iletisim: FirmaBulmaIletisim | null;
  kaynaklar: string[];
  durum: 'aday' | 'nitelikli' | 'zenginlestiriliyor' | 'zenginlestirildi' | 'crm_aktarildi' | 'elenmis';
  crmFirmaId: string | null;
  crmFirmaAdi: string | null;
  updatedAt: string;
};
