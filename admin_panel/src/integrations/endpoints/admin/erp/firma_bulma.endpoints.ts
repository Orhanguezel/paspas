import { baseApi } from '@/integrations/baseApi';

export type FirmaProfil = { sektor: string | null; hsKodlari: string[]; hedefUlkeler: string[]; aynaAdlari: string[]; aynaSorguAdlari?: string[] };
export type FirmaAday = { id: string; firmaAdi: string; ulke: string | null; hsKodlari: string[]; sevkiyatSayisi: number; tedarikciSayisi: number; sonSevkiyat: string | null; uygunlukPuani: number; uygunlukNedenleri: string[]; kaynak: string[]; durum: string; crmMusteriId: string | null; crmEslesmeAdedi?: number; updatedAt?: string | null };
export type FirmaSonuc = { rol: 'alici' | 'tedarikci'; ad: string; ulke: string | null; sevkiyat: number; sonSevkiyatAyi: string | null; lastShipment: { hsCode: string; date: string | null; exporter: string | null } | null };
export type FirmaTrade = { total: number; summary: { buyers: number; suppliers: number; countries: number }; sonuclar: FirmaSonuc[]; nextOffset: number | null; dahaFazlaVar: boolean; facets: { hsCodes: Array<{ code: string; count: number }> } };
export type FirmaAynaAlici = {
  name: string;
  country: string | null;
  shipments: number;
  totalValue: number;
  valueCurrency: string | null;
  firstDate: string | null;
  lastDate: string | null;
  contact: (FirmaIletisim & { domain?: string | null }) | null;
};
export type FirmaAynasi = {
  names: string[];
  totals: { shipments: number; buyers: number; markets: number; totalValue: number; valueCurrency: string | null } | null;
  buyers: FirmaAynaAlici[];
  products: Array<{ hsCode: string; description: string | null; shipments: number }>;
};
export type SektorAnalizi = { status: string; period: { start: string; end: string } | null; markets: Array<{ country: string; current: number; previous: number; buyers: number; exporters: number; score: number | null; competition: string; eligible: boolean }>; coverage: { records: number; unknownDestination: number }; notes: string[] };
export type FirmaDetay = {
  buyer: { name: string; country: string | null };
  totals: { shipments: number; netWeight: number | null; firstDate: string | null; lastDate: string | null; suppliers: number; products: number };
  coverage: { countUnit: string; shipmentIdentityVerified: boolean; notice: string };
  timeline: Array<{ period: string; shipments: number; netWeight: number }>;
  shipments: { items: Array<{ id: string; date: string | null; buyer: string; exporter: string | null; originCountry: string | null; hsCode: string; description: string | null; quantity: number | null; netWeight: number | null; source: string | null }>; total: number; hasMore: boolean };
  suppliers: Array<{ name: string; country: string | null; shipments: number; lastShipment: string | null }>;
  counterpartPage: { total: number; hasMore: boolean };
  products: Array<{ hsCode: string; description: string | null; shipments: number }>;
  productPage: { total: number; hasMore: boolean };
};
export type FirmaIletisim = { website: string | null; emails: string[]; phones: string[]; people: Array<{ fullName: string | null; title: string | null; email: string | null }>; address: string | null; sources: string[] };
export type PromatsUrunGtip = { id: string; kod: string; ad: string; gtipKodu: string | null; kaynak: string | null; updatedAt: string | null };

const root = '/admin/firma-bulma';
export const firmaBulmaApi = baseApi.injectEndpoints({
  endpoints: (b) => ({
    firmaDurum: b.query<{ yapilandirildi: boolean; kaynak: string; iletisimHavuzuHazir: boolean }, void>({ query: () => `${root}/durum` }),
    firmaProfil: b.query<FirmaProfil, void>({ query: () => `${root}/profil`, providesTags: ['FirmaBulmaProfil'] }),
    firmaProfilKaydet: b.mutation<FirmaProfil, FirmaProfil>({ query: (body) => ({ url: `${root}/profil`, method: 'PUT', body }), invalidatesTags: ['FirmaBulmaProfil', 'FirmaBulmaAdaylar'] }),
    firmaGtipKaynaklari: b.query<{ codes: Array<{ code: string; productCount: number; productNames: string[]; source: string }>; sourceProductCount: number; note: string }, void>({ query: () => `${root}/gtip-kaynaklari`, providesTags: ['FirmaBulmaProfil'] }),
    firmaUrunGtip: b.query<{ items: PromatsUrunGtip[] }, void>({ query: () => `${root}/urun-gtip`, providesTags: ['FirmaBulmaProfil'] }),
    firmaUrunGtipKaydet: b.mutation<{ ok: boolean }, { id: string; gtipKodu: string; kaynak: string }>({ query: ({ id, ...body }) => ({ url: `${root}/urun-gtip/${id}`, method: 'PUT', body }), invalidatesTags: ['FirmaBulmaProfil'] }),
    firmaHsAra: b.query<{ items: Array<{ hsCode: string; description: string | null; recordCount: number }> }, string>({ query: (q) => `${root}/hs-ara?q=${encodeURIComponent(q)}` }),
    firmaGtipOneriler: b.query<{ gtip: Array<{ kod: string; aciklama: string | null; sektor: string | null; kayit: number }>; firmalar: unknown[] }, string>({ query: (q) => `${root}/oneriler?q=${encodeURIComponent(q)}` }),
    firmaProfilTara: b.mutation<{ bulunan: number; kayitliKodSayisi: number }, { limit: number }>({ query: (body) => ({ url: `${root}/profil-tara`, method: 'POST', body }), invalidatesTags: ['FirmaBulmaAdaylar'] }),
    firmaAdaylar: b.query<{ items: FirmaAday[] }, string>({ query: (durum) => `${root}/potansiyeller?durum=${durum}`, providesTags: ['FirmaBulmaAdaylar'] }),
    firmaAdayDurum: b.mutation<{ ok: boolean }, { id: string; durum: string }>({ query: ({ id, durum }) => ({ url: `${root}/potansiyeller/${id}/durum`, method: 'PATCH', body: { durum } }), invalidatesTags: ['FirmaBulmaAdaylar'] }),
    firmaAdayCrm: b.mutation<{ ok: boolean; musteriId: string; zatenVardi: boolean }, string>({ query: (id) => ({ url: `${root}/potansiyeller/${id}/crm`, method: 'POST' }), invalidatesTags: ['FirmaBulmaAdaylar', { type: 'Musteriler', id: 'LIST' }] }),
    firmaAyna: b.query<FirmaAynasi, void>({ query: () => `${root}/ayna/iz`, providesTags: ['FirmaBulmaProfil'] }),
    firmaAynaTara: b.mutation<FirmaAynasi, string[]>({ query: (names) => ({ url: `${root}/ayna/tara`, method: 'POST', body: { names } }) }),
    firmaSektor: b.query<SektorAnalizi, { hsCode: string; origin: string }>({ query: (p) => `${root}/sektor-analizi?hsCode=${encodeURIComponent(p.hsCode)}&origin=${encodeURIComponent(p.origin)}` }),
    firmaTrade: b.query<FirmaTrade, { q: string; offset: number; role: string; hsCode?: string; origin?: string; destination?: string; dateFrom?: string; dateTo?: string }>({ query: (p) => `${root}/ticaret-ara?${new URLSearchParams(Object.entries(p).filter(([, value]) => value !== undefined && value !== '').map(([key, value]) => [key, String(value)])).toString()}` }),
    firmaDetay: b.query<FirmaDetay, { buyer: string; country?: string | null; role: string }>({ query: (p) => `${root}/firma-detay?${new URLSearchParams(Object.entries(p).filter(([, value]) => value !== undefined && value !== null && value !== '').map(([key, value]) => [key, String(value)])).toString()}` }),
    firmaBilgileri: b.query<{ items: Record<string, FirmaIletisim | null> }, { name: string; country?: string | null }>({ query: (p) => `${root}/firma-bilgileri?${new URLSearchParams(Object.entries(p).filter(([, value]) => value !== undefined && value !== null && value !== '').map(([key, value]) => [key, String(value)])).toString()}` }),
  }),
});
export const { useFirmaDurumQuery, useFirmaProfilQuery, useFirmaProfilKaydetMutation, useFirmaGtipKaynaklariQuery, useFirmaUrunGtipQuery, useFirmaUrunGtipKaydetMutation, useFirmaHsAraQuery, useFirmaGtipOnerilerQuery, useFirmaProfilTaraMutation, useFirmaAdaylarQuery, useFirmaAdayDurumMutation, useFirmaAdayCrmMutation, useFirmaAynaQuery, useFirmaAynaTaraMutation, useFirmaSektorQuery, useFirmaTradeQuery, useFirmaDetayQuery, useFirmaBilgileriQuery } = firmaBulmaApi;
