import { useMemo } from 'react';
import { baseApi } from '@/integrations/baseApi';
import { useAppDispatch } from '@/stores/hooks';
import type { FirmaAday, FirmaProfil } from '@/integrations/endpoints/admin/erp/firma_bulma.endpoints';
import type { MusteriUygunlugu, UygunlukFiltresi } from '@/integrations/endpoints/admin/erp/yakinlik_bankasi.endpoints';
import type { CronStatus } from './FirmaArastirmaCronPanel';
import type {
  FirmaAynasiSonucu, FirmaBulmaIletisim, FirmaBulmaPotansiyeli, FirmaBulmaProfili,
  FirmaGtipKaynaklari, HsSatiri, RadarAdayi, RadarOneriCevabi, RadarTradeFilters,
  RadarTradeResponse, SektorAnaliziSonucu,
} from './firma-bulma-types';

export * from './firma-bulma-types';

const requestApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    firmaArastirmaCron: builder.query<CronStatus, void>({
      query: () => ({ url: '/admin/firma-bulma/arastirma-cron', cache: 'no-store' }),
    }),
    firmaBulmaRequest: builder.mutation<unknown, { url: string; method: string; body?: object }>({
      query: (request) => ({ ...request, cache: 'no-store' }),
    }),
  }),
});
export const { useFirmaArastirmaCronQuery } = requestApi;

export type SerperStatus = {
  code: 'missing' | 'configured' | 'ready' | 'invalid' | 'quota' | 'rate_limited' | 'unavailable';
  message: string;
  settingsPath: string;
  accountUrl: string;
  checkedAt: string | null;
  canManage: boolean;
};
export type CompanyWebInput = { name: string; country?: string; website?: string };
export type CompanyWebResult = {
  companyName: string;
  country: string | null;
  website: string | null;
  facts: Array<{ field: string; value: string; source: { url: string; label: string } }>;
  unavailable?: boolean;
  note: string;
  provider?: 'direct' | 'serper' | 'public_web';
  warning?: Pick<SerperStatus,'code' | 'message' | 'settingsPath'>;
};

export type SharedCompanyIdentity = { name: string; country: string; role?: 'alici' | 'tedarikci' };
export type SharedContactUpdate = SharedCompanyIdentity & {
  revision: number; sourceUrl: string; website?: string; address?: string; emails: string[]; phones: string[];
};

type Candidate = FirmaAday & { iletisim?: FirmaBulmaIletisim | null; musteriUygunlugu?: MusteriUygunlugu | null; createdAt: string };
const root = '/admin/firma-bulma';

function withParams(path: string, values: Record<string, string | number | null | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== '' && value != null) params.set(key, String(value));
  }
  return `${path}?${params}`;
}

/** Keep the source module's imperative contract on Paspas' authenticated transport. */
export function useFirmaBulma() {
  const dispatch = useAppDispatch();
  return useMemo(() => {
    async function send<T>(path: string, method = 'GET', body?: object, signal?: AbortSignal): Promise<T> {
      if (signal?.aborted) throw new DOMException('İstek iptal edildi.', 'AbortError');
      const request = dispatch(requestApi.endpoints.firmaBulmaRequest.initiate({ url: root + path, method, body }, { track: false }));
      const abort = () => request.abort();
      signal?.addEventListener('abort', abort, { once: true });
      try {
        return await request.unwrap() as T;
      } catch (reason) {
        const error = reason as { name?: string; data?: { error?: { message?: string } } };
        if (error.name === 'AbortError') throw new DOMException('İstek iptal edildi.', 'AbortError');
        throw new Error(error.data?.error?.message || 'İstek tamamlanamadı. Tekrar deneyin.');
      } finally {
        signal?.removeEventListener('abort', abort);
      }
    }

    return {
      cronRun: () => send<{ started: boolean; reason?: string }>('/arastirma-cron/calistir', 'POST'),
      cronPause: (paused: boolean) => send<{ paused: boolean }>('/arastirma-cron', 'PATCH', { paused }),
      durum: () => send<{ yapilandirildi: boolean; kaynak: string; iletisimHavuzuHazir: boolean; ortakHavuzYazilabilir: boolean }>('/durum'),
      webStatus: () => send<SerperStatus>('/web/durum'),
      webSearch: (input: CompanyWebInput) => send<CompanyWebResult>('/web/ara', 'POST', input),
      serperTest: () => send<Omit<SerperStatus,'canManage'>>('/web/serper/test', 'POST'),
      serperSave: (key: string) => send<Omit<SerperStatus,'canManage'>>('/web/serper', 'PUT', { key }),
      apifyStatus: () => send<SerperStatus>('/web/apify'),
      apifyTest: () => send<Omit<SerperStatus,'canManage'>>('/web/apify/test', 'POST'),
      apifySave: (key: string) => send<Omit<SerperStatus,'canManage'>>('/web/apify', 'PUT', { key }),
      profil: () => send<FirmaProfil>('/profil'),
      profilKaydet: async (body: FirmaBulmaProfili) => {
        const saved = await send<FirmaProfil>('/profil');
        return send<FirmaProfil>('/profil', 'PUT', { ...body, aynaAdlari: saved.aynaAdlari });
      },
      profilTara: (limit: number) => send<{ bulunan: number; profil: FirmaProfil }>('/profil-tara', 'POST', { limit }),
      gtipKaynaklari: () => send<FirmaGtipKaynaklari>('/gtip-kaynaklari'),
      hsAra: (q: string) => send<{ items: HsSatiri[] }>(withParams('/hs-ara', { q })),
      oneriler: (q: string, signal?: AbortSignal) => send<RadarOneriCevabi>(withParams('/oneriler', { q }), 'GET', undefined, signal),
      aynaIz: () => send<FirmaAynasiSonucu>('/ayna/iz'),
      aynaTara: (names: string[]) => send<FirmaAynasiSonucu>('/ayna/tara', 'POST', { names }),
      sektorAnalizi: (hsCode: string, origin: string) => send<SektorAnaliziSonucu>(withParams('/sektor-analizi', { hsCode, origin })),
      ticaretAra: (q: string, offset: number, role: 'all' | 'alici' | 'tedarikci', filters: RadarTradeFilters, signal?: AbortSignal, hsCodes: string[] = []) =>
        send<RadarTradeResponse>(withParams('/ticaret-ara', { q, offset, role, ...filters, hsCodes: hsCodes.join(',') }), 'GET', undefined, signal),
      firmaDetay: (buyer: string, country: string | null | undefined, role: 'alici' | 'tedarikci', options: Record<string, string | number | undefined>) =>
        send<Record<string, unknown>>(withParams('/firma-detay', { buyer, country: country ?? '__unknown__', role, ...options })),
      ortakIletisimYetki: () => send<{ canSave: boolean }>('/ortak-iletisim/yetki'),
      ortakIletisimKaydet: (input: SharedContactUpdate) =>
        send<{ changed: boolean; contact: FirmaBulmaIletisim | null }>('/ortak-iletisim', 'PUT', input),
      firmaBilgileri: (name: string, country?: string | null) =>
        send<{ items: Record<string, FirmaBulmaIletisim | null> }>(withParams('/firma-bilgileri', { name, country })),
      potansiyeller: async (durum = 'tumu', fit: UygunlukFiltresi = {}) => {
        const { items } = await send<{ items: Candidate[] }>(withParams('/potansiyeller', { durum, ...fit }));
        return { items: items.map((item): FirmaBulmaPotansiyeli => ({
          ...item,
          sevkiyat: item.sevkiyatSayisi,
          tedarikci: item.tedarikciSayisi,
          uygunlukEtiketi: item.uygunlukPuani >= 70 ? 'Yüksek' : item.uygunlukPuani >= 40 ? 'Orta' : 'Düşük',
          musteriUygunlugu: item.musteriUygunlugu ?? null,
          iletisim: item.iletisim ?? null,
          kaynaklar: item.kaynak,
          durum: item.durum as FirmaBulmaPotansiyeli['durum'],
          crmFirmaId: item.crmMusteriId,
          crmFirmaAdi: item.crmMusteriId ? item.firmaAdi : null,
          updatedAt: item.updatedAt ?? item.createdAt,
        })) };
      },
      potansiyelDurum: (id: string, durum: 'aday' | 'nitelikli' | 'elenmis') =>
        send(`/potansiyeller/${encodeURIComponent(id)}/durum`, 'PATCH', { durum }),
      potansiyelCrmAktar: (id: string) => send(`/potansiyeller/${encodeURIComponent(id)}/crm`, 'POST'),
      adayAktar: (body: { buyerName: string; country?: string | null; hsCode?: string | null; role: 'alici' | 'tedarikci' }) =>
        send<{ zatenVardi: boolean }>(`/adaylar`, 'POST', body),
      adaylar: async () => {
        const { items } = await send<{ items: Candidate[] }>('/adaylar');
        return { items: items.filter((item) => item.crmMusteriId).map((item): RadarAdayi => ({
          id: item.crmMusteriId!,
          unvan: item.firmaAdi,
          ulke: item.ulke,
          web: item.iletisim?.website ?? null,
          eposta: item.iletisim?.emails?.[0] ?? null,
          notlar: [...item.kaynak, item.hsKodlari.length ? `HS kodu: ${item.hsKodlari.join(', ')}` : '', `${item.sevkiyatSayisi} gümrük kaydı`, item.sonSevkiyat ? `Son sevkiyat: ${item.sonSevkiyat}` : ''].filter(Boolean).join(' · '),
          aktif: true,
          olusturulma: item.updatedAt ?? item.createdAt,
        })) };
      },
    };
  }, [dispatch]);
}
