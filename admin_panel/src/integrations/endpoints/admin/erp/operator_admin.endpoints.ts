// =============================================================
// FILE: src/integrations/endpoints/admin/erp/operator_admin.endpoints.ts
// Paspas ERP — Operatör Ekranı RTK Query endpoints (makine-merkezli V2)
// =============================================================

import { baseApi } from '@/integrations/baseApi';
import type {
  QueueActionContext,
  AcikVardiyaDto,
  DevamEtPayload,
  DurusKayitDto,
  DuraklatPayload,
  GunlukUretimPayload,
  KalipDegisimBaslatPayload,
  KalipDegisimBitirPayload,
  MakineKuyruguDetayDto,
  MalKabulDto,
  MalKabulPayload,
  OperatorGunlukGirisDto,
  SevkiyatDto,
  SevkiyatKalemDto,
  SevkiyatPayload,
  UretimBaslatPayload,
  UretimBitirPayload,
  VardiyaBasiPayload,
  VardiyaKayitDto,
  VardiyaSonuPayload,
} from '@/integrations/shared/erp/operator.types';
import {
  normalizeGunlukGiris,
  normalizeDurusKayit,
  normalizeMakineKuyrugu,
  normalizeMakineKuyruguList,
} from '@/integrations/shared/erp/operator.types';

const BASE = '/admin/operator';

export const operatorAdminApi = baseApi.injectEndpoints({
  endpoints: (b) => ({
    // -- Makine Kuyrugu --
    listMakineKuyruguAdmin: b.query<
      { items: MakineKuyruguDetayDto[]; total: number },
      { makineId?: string; durum?: string; limit?: number; offset?: number } | void
    >({
      query: (params) => ({ url: `${BASE}/kuyruk`, params: params ?? {} }),
      transformResponse: (res: unknown) => normalizeMakineKuyruguList(res),
      providesTags: [{ type: 'MakineKuyrugu' as const, id: 'LIST' }],
    }),

    geriAlAdmin: b.mutation<{ success: boolean; durum: string; tersHareketSayisi: number },
      QueueActionContext & { makineKuyrukId: string; neden: string }>({
      query: (body) => ({ url: `${BASE}/geri-al`, method: 'POST', body }),
      invalidatesTags: ['MakineKuyrugu', 'UretimEmirleri', 'Stoklar', 'Hareketler', 'GunlukGirisler', 'SatisSiparisleri', 'Gantt', 'IsYukleri', 'Dashboard'],
    }),
    // -- Uretim Baslat --
    uretimBaslatAdmin: b.mutation<MakineKuyruguDetayDto, UretimBaslatPayload>({
      query: (body) => ({ url: `${BASE}/baslat`, method: 'POST', body }),
      transformResponse: (res: unknown) => normalizeMakineKuyrugu(res),
      invalidatesTags: [
        { type: 'Gantt', id: 'LIST' },
        { type: 'IsYukleri', id: 'LIST' },
        { type: 'MakineKuyrugu', id: 'LIST' },
        { type: 'UretimEmirleri', id: 'LIST' },
        { type: 'SatisSiparisleri', id: 'LIST' },
        { type: 'SatisSiparisleri', id: 'ISLEMLER' },
      ],
    }),

    // -- Uretim Bitir --
    uretimBitirAdmin: b.mutation<MakineKuyruguDetayDto, UretimBitirPayload>({
      query: (body) => ({ url: `${BASE}/bitir`, method: 'POST', body }),
      transformResponse: (res: unknown) => normalizeMakineKuyrugu(res),
      invalidatesTags: [
        { type: 'Gantt', id: 'LIST' },
        { type: 'IsYukleri', id: 'LIST' },
        { type: 'MakineKuyrugu', id: 'LIST' },
        { type: 'UretimEmirleri', id: 'LIST' },
        { type: 'Stoklar', id: 'LIST' },
        { type: 'GunlukGirisler', id: 'LIST' },
        { type: 'SatisSiparisleri', id: 'LIST' },
        { type: 'SatisSiparisleri', id: 'ISLEMLER' },
      ],
    }),

    // -- Duraklat --
    duraklatAdmin: b.mutation<{ success: boolean }, DuraklatPayload>({
      query: (body) => ({ url: `${BASE}/duraklat`, method: 'POST', body }),
      invalidatesTags: [
        { type: 'Gantt', id: 'LIST' },
        { type: 'IsYukleri', id: 'LIST' },
        { type: 'MakineKuyrugu', id: 'LIST' },
        { type: 'Makineler', id: 'LIST' },
        { type: 'SatisSiparisleri', id: 'LIST' },
        { type: 'SatisSiparisleri', id: 'ISLEMLER' },
      ],
    }),

    // -- Devam Et --
    devamEtAdmin: b.mutation<{ success: boolean }, DevamEtPayload>({
      query: (body) => ({ url: `${BASE}/devam-et`, method: 'POST', body }),
      invalidatesTags: [
        { type: 'Gantt', id: 'LIST' },
        { type: 'IsYukleri', id: 'LIST' },
        { type: 'MakineKuyrugu', id: 'LIST' },
        { type: 'Makineler', id: 'LIST' },
        { type: 'SatisSiparisleri', id: 'LIST' },
        { type: 'SatisSiparisleri', id: 'ISLEMLER' },
      ],
    }),

    // -- Vardiya --
    vardiyaBasiAdmin: b.mutation<VardiyaKayitDto, VardiyaBasiPayload>({
      query: (body) => ({ url: `${BASE}/vardiya-basi`, method: 'POST', body }),
      invalidatesTags: [
        { type: 'Gantt', id: 'LIST' },
        { type: 'IsYukleri', id: 'LIST' },
        { type: 'GunlukGirisler', id: 'LIST' },
        { type: 'MakineKuyrugu', id: 'LIST' },
        { type: 'Vardiyalar', id: 'LIST' },
      ],
    }),

    vardiyaSonuAdmin: b.mutation<VardiyaKayitDto, VardiyaSonuPayload>({
      query: (body) => ({ url: `${BASE}/vardiya-sonu`, method: 'POST', body }),
      invalidatesTags: [
        { type: 'Gantt', id: 'LIST' },
        { type: 'IsYukleri', id: 'LIST' },
        { type: 'GunlukGirisler', id: 'LIST' },
        { type: 'MakineKuyrugu', id: 'LIST' },
        { type: 'Vardiyalar', id: 'LIST' },
      ],
    }),

    gunlukUretimAdmin: b.mutation<OperatorGunlukGirisDto, GunlukUretimPayload>({
      query: (body) => ({ url: `${BASE}/gunluk-giris`, method: 'POST', body }),
      transformResponse: (res: unknown) => normalizeGunlukGiris(res),
      invalidatesTags: [
        { type: 'Gantt', id: 'LIST' },
        { type: 'IsYukleri', id: 'LIST' },
        { type: 'GunlukGirisler', id: 'LIST' },
        { type: 'MakineKuyrugu', id: 'LIST' },
        { type: 'Vardiyalar', id: 'LIST' },
        { type: 'Stoklar', id: 'LIST' },
        { type: 'Hareketler', id: 'LIST' },
        { type: 'UretimEmirleri', id: 'LIST' },
        { type: 'Dashboard', id: 'SUMMARY' },
      ],
    }),

    // -- Sevkiyat --
    sevkiyatOlusturAdmin: b.mutation<
      { sevkiyat: SevkiyatDto; kalemler: SevkiyatKalemDto[] },
      SevkiyatPayload
    >({
      query: (body) => ({ url: `${BASE}/sevkiyat`, method: 'POST', body }),
      invalidatesTags: [
        { type: 'Gantt', id: 'LIST' },
        { type: 'IsYukleri', id: 'LIST' },
        { type: 'Stoklar', id: 'LIST' },
        { type: 'Hareketler', id: 'LIST' },
        { type: 'SatisSiparisleri', id: 'LIST' },
        { type: 'SatisSiparisleri', id: 'ISLEMLER' },
      ],
    }),

    // -- Mal Kabul --
    malKabulAdmin: b.mutation<MalKabulDto, MalKabulPayload>({
      query: (body) => ({ url: `${BASE}/mal-kabul`, method: 'POST', body }),
      invalidatesTags: [
        { type: 'Gantt', id: 'LIST' },
        { type: 'IsYukleri', id: 'LIST' },
        { type: 'Stoklar', id: 'LIST' },
        { type: 'Hareketler', id: 'LIST' },
        { type: 'SatinAlmalar', id: 'LIST' },
      ],
    }),

    // -- Acik Vardiyalar --
    getAcikVardiyalarAdmin: b.query<AcikVardiyaDto[], void>({
      query: () => ({ url: `${BASE}/acik-vardiyalar` }),
      transformResponse: (res: unknown) => (Array.isArray(res) ? (res as AcikVardiyaDto[]) : []),
      providesTags: [
        { type: 'MakineKuyrugu' as const, id: 'LIST' },
        { type: 'Vardiyalar' as const, id: 'LIST' },
      ],
    }),

    listAktifKalipDegisimleriAdmin: b.query<DurusKayitDto[], void>({
      query: () => ({ url: `${BASE}/kalip-degisimleri/aktif` }),
      transformResponse: (res: unknown) => (Array.isArray(res) ? res.map(normalizeDurusKayit) : []),
      providesTags: [{ type: 'MakineKuyrugu' as const, id: 'KALIP_DEGISIM' }],
    }),

    kalipDegisimBaslatAdmin: b.mutation<DurusKayitDto, KalipDegisimBaslatPayload>({
      query: (body) => ({ url: `${BASE}/kalip-degisimi/baslat`, method: 'POST', body }),
      transformResponse: (res: unknown) => normalizeDurusKayit(res),
      invalidatesTags: [
        { type: 'Gantt', id: 'LIST' },
        { type: 'IsYukleri', id: 'LIST' },
        { type: 'MakineKuyrugu', id: 'KALIP_DEGISIM' },
        { type: 'MakineKuyrugu', id: 'LIST' },
      ],
    }),

    kalipDegisimBitirAdmin: b.mutation<DurusKayitDto, KalipDegisimBitirPayload>({
      query: (body) => ({ url: `${BASE}/kalip-degisimi/bitir`, method: 'POST', body }),
      transformResponse: (res: unknown) => normalizeDurusKayit(res),
      invalidatesTags: [
        { type: 'Gantt', id: 'LIST' },
        { type: 'IsYukleri', id: 'LIST' },
        { type: 'MakineKuyrugu', id: 'KALIP_DEGISIM' },
        { type: 'MakineKuyrugu', id: 'LIST' },
      ],
    }),

    // -- Gunluk Girisler --
    listGunlukGirislerAdmin: b.query<
      { items: OperatorGunlukGirisDto[]; total: number },
      { limit?: number; offset?: number; dateFrom?: string; dateTo?: string } | void
    >({
      query: (params) => ({ url: `${BASE}/gunluk-girisler`, params: params ?? {} }),
      transformResponse: (res: unknown) => {
        if (Array.isArray(res)) return { items: res.map(normalizeGunlukGiris), total: res.length };
        return { items: [], total: 0 };
      },
      providesTags: [{ type: 'GunlukGirisler' as const, id: 'LIST' }],
    }),
  }),
  overrideExisting: true,
});

export const {
  useListMakineKuyruguAdminQuery,
  useGeriAlAdminMutation,
  useUretimBaslatAdminMutation,
  useUretimBitirAdminMutation,
  useDuraklatAdminMutation,
  useDevamEtAdminMutation,
  useVardiyaBasiAdminMutation,
  useVardiyaSonuAdminMutation,
  useGunlukUretimAdminMutation,
  useGetAcikVardiyalarAdminQuery,
  useListAktifKalipDegisimleriAdminQuery,
  useKalipDegisimBaslatAdminMutation,
  useKalipDegisimBitirAdminMutation,
  useSevkiyatOlusturAdminMutation,
  useMalKabulAdminMutation,
  useListGunlukGirislerAdminQuery,
} = operatorAdminApi;
