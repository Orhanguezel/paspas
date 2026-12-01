// =============================================================
// FILE: src/integrations/endpoints/admin/erp/satis_siparisleri_admin.endpoints.ts
// Paspas ERP — Satış Siparişleri RTK Query endpoints
// =============================================================

import { baseApi } from '@/integrations/baseApi';
import type {
  SatisSiparisDto,
  TerminRiskiDetayDto,
  SatisSiparisListResponse,
  SatisSiparisCreatePayload,
  SatisSiparisPatchPayload,
  SiparisDurum,
  KalemUretimDurumu,
  SiparisIslemSatiri,
} from '@/integrations/shared/erp/satis_siparisleri.types';
import {
  normalizeSatisSiparis,
  normalizeSatisSiparisList,
} from '@/integrations/shared/erp/satis_siparisleri.types';

const BASE = '/admin/satis-siparisleri';

type KapatmaMiktari = { urunAd: string | null; birim: string | null; miktar: number };
type KapatmaUretim = {
  id: string; emirNo: string; durum: string; urunAd: string | null; urunKod: string | null; birim: string | null;
  mamulId: string; kayitliMamul: number;
  tahsis: number; digerSiparisTahsisi: number; planlanan: number; gerceklesen: number;
  acikKuyruk: { id: string; durum: string; makineId: string; gercekBaslangic: string | null }[];
  operasyonlar: Array<{
    id: string; ad: string; makine: string | null; urunKod: string | null; durum: string; birim: string;
    planlanan: number; gerceklesen: number; gercekBaslangic: string | null; gercekBitis: string | null; fire: number;
  }>;
  rezervasyonlar: Array<KapatmaMiktari & { urunId: string }>;
};
export type KapatmaUretimKarari =
  | { id: string; action: 'iptal'; stopConfirmed?: boolean }
  | { id: string; action: 'stok'; amount: number }
  | { id: string; action: 'tahsis'; lineId: string; amount: number };
export type KapatmaOnizlemeDto = {
  version: string;
  isActive: boolean;
  siparisNo: string;
  durum: string;
  targets: { id: string; productId: string; number: string; customer: string; free: number }[];
  openProduction: (KapatmaUretim & { transferLimit: number })[];
  kapanis: { reason: string; date: string; lines: { id: string; iptalEdilenMiktar: number }[] } | null;
  kalemler: Array<{
    id: string; urunAd: string | null; urunKod: string | null; birim: string | null;
    siparisMiktari: number; sevkMiktari: number; bakiye: number; uretim: KapatmaUretim[];
  }>;
  bekleyenSevkler: Array<KapatmaMiktari & { id: string; emirNo: string; durum: string }>;
};

export interface SiparisIslemleriParams {
  q?: string;
  musteriId?: string;
  urunId?: string;
  uretimDurumu?: KalemUretimDurumu;
  gorunum?: 'duz' | 'musteri' | 'urun' | 'alt_grup' | 'siparis';
  gizleTamamlanan?: boolean;
  limit?: number;
  offset?: number;
  sort?: string;
  order?: 'asc' | 'desc';
}

export interface SatisSiparisListParams {
  q?: string;
  musteriId?: string;
  durum?: SiparisDurum;
  tamamlananlariGoster?: boolean;
  limit?: number;
  offset?: number;
  sort?: string;
  order?: 'asc' | 'desc';
}

export const satisSiparisleriAdminApi = baseApi.injectEndpoints({
  endpoints: (b) => ({
    listSatisSiparisleriAdmin: b.query<SatisSiparisListResponse, SatisSiparisListParams | void>({
      query: (params) => ({ url: BASE, params: params ?? undefined }),
      transformResponse: (res: unknown) => normalizeSatisSiparisList(res),
      providesTags: (result) =>
        result
          ? [
              ...result.items.map((s) => ({ type: 'SatisSiparis' as const, id: s.id })),
              { type: 'SatisSiparisleri' as const, id: 'LIST' },
            ]
          : [{ type: 'SatisSiparisleri' as const, id: 'LIST' }],
    }),

    getTerminRiskiDetayAdmin: b.query<TerminRiskiDetayDto, string>({
      query: (id) => ({ url: `${BASE}/${id}/termin-riski` }),
      providesTags: (_r, _e, id) => [{ type: 'SatisSiparis', id }],
    }),

    closeSalesOrderAdmin: b.mutation<void, { id: string; reason: string; version: string;
      decisions: KapatmaUretimKarari[]; cancelShipments: boolean }>({
      query: ({ id, ...body }) => ({ url: `${BASE}/${id}/kapat`, method: 'POST', body }),
      invalidatesTags: (_result, error, { id }) => error ? [] : [
        { type: 'SatisSiparis', id },
        { type: 'SatisSiparisleri', id: 'LIST' },
        { type: 'SatisSiparisleri', id: 'ISLEMLER' },
        { type: 'UretimEmirleri', id: 'LIST' },
        { type: 'IsYukleri', id: 'LIST' },
        { type: 'Gantt', id: 'LIST' },
        { type: 'Stoklar', id: 'LIST' },
      ],
    }),

    getKapatmaOnizlemeAdmin: b.query<KapatmaOnizlemeDto, string>({
      query: (id) => ({ url: `${BASE}/${id}/kapatma-onizleme` }),
      providesTags: (_result, _error, id) => [{ type: 'SatisSiparis', id }],
    }),

    getSatisSiparisiAdmin: b.query<SatisSiparisDto, string>({
      query: (id) => ({ url: `${BASE}/${id}` }),
      transformResponse: (res: unknown) => normalizeSatisSiparis(res),
      providesTags: (_r, _e, id) => [{ type: 'SatisSiparis' as const, id }],
    }),

    createSatisSiparisiAdmin: b.mutation<SatisSiparisDto, SatisSiparisCreatePayload>({
      query: (body) => ({ url: BASE, method: 'POST', body }),
      transformResponse: (res: unknown) => normalizeSatisSiparis(res),
      invalidatesTags: [
        { type: 'SatisSiparisleri', id: 'LIST' },
        { type: 'UretimEmirleri', id: 'ADAYLAR' },
      ],
    }),

    updateSatisSiparisiAdmin: b.mutation<SatisSiparisDto, { id: string; body: SatisSiparisPatchPayload }>({
      query: ({ id, body }) => ({ url: `${BASE}/${id}`, method: 'PATCH', body }),
      transformResponse: (res: unknown) => normalizeSatisSiparis(res),
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'Sevkiyat', id: 'ORDERS' },
        { type: 'SevkBekleyenler', id: 'LIST' },
        { type: 'SatisSiparis', id },
        { type: 'SatisSiparisleri', id: 'LIST' },
        { type: 'SatisSiparisleri', id: 'ISLEMLER' },
        { type: 'UretimEmirleri', id: 'LIST' },
        { type: 'UretimEmirleri', id: 'ADAYLAR' },
      ],
    }),

    deleteSatisSiparisiAdmin: b.mutation<void, string>({
      query: (id) => ({ url: `${BASE}/${id}`, method: 'DELETE' }),
      invalidatesTags: (_r, _e, id) => [
        { type: 'Sevkiyat', id: 'ORDERS' },
        { type: 'SevkBekleyenler', id: 'LIST' },
        { type: 'SatisSiparis', id },
        { type: 'SatisSiparisleri', id: 'LIST' },
        { type: 'UretimEmirleri', id: 'LIST' },
        { type: 'UretimEmirleri', id: 'ADAYLAR' },
      ],
    }),

    listSiparisIslemleriAdmin: b.query<SiparisIslemSatiri[], SiparisIslemleriParams | void>({
      query: (params) => ({ url: `${BASE}/islemler`, params: params ?? undefined }),
      providesTags: [{ type: 'SatisSiparisleri' as const, id: 'ISLEMLER' }],
    }),

    uretimeAktarAdmin: b.mutation<
      { message: string; emirler: string[]; partiNo: string; atlananSayisi: number },
      {
        kalemIds?: string[];
        kalemler?: Array<{ kalemId: string; miktar: number }>;
        manuelEmirler?: Array<{ urunId: string; miktar: number; musteriOzet?: string }>;
        birlestir: boolean;
      }
    >({
      query: (body) => ({ url: `${BASE}/islemler/uretime-aktar`, method: 'POST', body }),
      invalidatesTags: [
        { type: 'SatisSiparisleri', id: 'LIST' },
        { type: 'SatisSiparisleri', id: 'ISLEMLER' },
        { type: 'UretimEmirleri', id: 'LIST' },
        { type: 'UretimEmirleri', id: 'ADAYLAR' },
        { type: 'MakineKuyrugu', id: 'ATANMAMIS' },
        { type: 'MakineKuyrugu', id: 'KUYRUKLAR' },
        { type: 'Stoklar', id: 'LIST' },
      ],
    }),

    getNextSiparisNoAdmin: b.query<{ siparisNo: string }, void>({
      query: () => ({ url: `${BASE}/next-no` }),
    }),
  }),
  overrideExisting: true,
});

export const {
  useListSatisSiparisleriAdminQuery,
  useListSiparisIslemleriAdminQuery,
  useUretimeAktarAdminMutation,
  useGetSatisSiparisiAdminQuery,
  useGetKapatmaOnizlemeAdminQuery,
  useCloseSalesOrderAdminMutation,
  useGetTerminRiskiDetayAdminQuery,
  useCreateSatisSiparisiAdminMutation,
  useUpdateSatisSiparisiAdminMutation,
  useDeleteSatisSiparisiAdminMutation,
  useGetNextSiparisNoAdminQuery,
} = satisSiparisleriAdminApi;
