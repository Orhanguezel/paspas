import { baseApi } from '@/integrations/baseApi';

export type GranulOnerisi = {
  id: string;
  kod: string;
  ad: string;
  toplamIhtiyacKg: number;
  kullanilabilirStokKg: number;
  netAcikKg: number;
  ilkAcik: { emirNo: string; tarih: string | null; kg: number; acikKg: number } | null;
  receteId: string | null;
  formulKg: number | null;
  engel: string | null;
};

type EkstruzyonKaydi = {
  id: string;
  granulId: string;
  baslangic: string;
  bitis: string | null;
  formulSayisi: number | null;
  formulKg: number | null;
  toplamKg: number | null;
  stokHareketId: string | null;
};

type EkstruzyonDurumu = {
  hat: { id: string; ad: string } | null;
  oneriler: GranulOnerisi[];
  aktif: EkstruzyonKaydi | null;
  sonKayitlar: EkstruzyonKaydi[];
  plan: { acikEmirSayisi: number; hesaplanamayan: { emirNo: string; neden: string }[] };
};

const base = '/admin/operator/ekstruzyon';
const ekstruzyonTag = { type: 'UretimEmirleri', id: 'EKSTRUZYON' } as const;

export const ekstruzyonApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getEkstruzyon: build.query<EkstruzyonDurumu, void>({
      query: () => base,
      providesTags: [ekstruzyonTag, { type: 'UretimEmirleri', id: 'LIST' }, { type: 'Stoklar', id: 'LIST' }],
    }),
    baslatEkstruzyon: build.mutation<EkstruzyonKaydi, { id: string; granulId: string }>({
      query: (body) => ({ url: base + '/baslat', method: 'POST', body }),
      invalidatesTags: (result) => result ? [ekstruzyonTag] : [],
    }),
    durdurEkstruzyon: build.mutation<EkstruzyonKaydi, { id: string; formulSayisi: number; receteId: string; formulKg: number }>({
      query: (body) => ({ url: base + '/durdur', method: 'POST', body }),
      invalidatesTags: [ekstruzyonTag, { type: 'Stoklar', id: 'LIST' }, { type: 'Hareketler', id: 'LIST' }],
    }),
  }),
});

export const { useGetEkstruzyonQuery, useBaslatEkstruzyonMutation, useDurdurEkstruzyonMutation } = ekstruzyonApi;
