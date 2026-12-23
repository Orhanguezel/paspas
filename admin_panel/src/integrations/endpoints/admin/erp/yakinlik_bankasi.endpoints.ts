import { baseApi } from "@/integrations/baseApi";

export type Yakinlik = "guclu" | "orta" | "zayif";
export type BankaDurumu = "oneri" | "onayli" | "pasif";
export type BankaKarari = Exclude<BankaDurumu, "oneri">;
export type UygunlukSinifi = "dogrudan" | "guclu_komsu" | "arastirilmali" | "ilgisiz";
export type FirmaRolu =
  | "distributor"
  | "ithalatci"
  | "toptanci"
  | "uretici"
  | "perakendeci"
  | "son_kullanici"
  | "belirsiz";

export type YakinlikKaniti = {
  id: string;
  firmaAdi: string;
  ulke: string | null;
  aileTuru: "hedef" | "komsu";
  aileAdi: string;
  kanitTuru: "satis" | "ithalat";
  sonuc: "var" | "yok";
  yalnizGtip: boolean;
  rol: FirmaRolu;
  durum: BankaDurumu;
  kaynakUrl: string | null;
  kanitMetni: string;
  incelemeTarihi: string;
};

export type YakinlikIliskisi = {
  id: string;
  urunGrubu: string;
  komsuAile: string;
  yakinlik: Yakinlik;
  gerekce: string;
  durum: BankaDurumu;
  kapsam: { incelenenFirma: number; komsuFirma: number; ikisiBirden: number; komsuSatis: number; komsuIthalat: number };
  kanitlar: YakinlikKaniti[];
};

export type MusteriUygunlugu = {
  urunGrubu: string;
  sinif: UygunlukSinifi;
  etiket: "hedef_urun_kaniti" | "capraz_satis_firsati" | null;
  hedefUrun: "var" | "yok" | "celiskili" | "dogrulanmadi";
  komsuAileler: string[];
  gerekce: string;
  sonrakiAdim: string;
};

export type FirmaUygunlugu = MusteriUygunlugu & {
  firmaAnahtari: string;
  firmaAdi: string;
  ulke: string | null;
  kanitlar: YakinlikKaniti[];
  crmMusteriId: string | null;
};

export type IliskiOnerisi = Pick<YakinlikIliskisi, "urunGrubu" | "komsuAile" | "yakinlik" | "gerekce">;
export type KanitGirdisi = Omit<YakinlikKaniti, "id" | "durum" | "ulke"> & { ulke: string };
export type UygunlukFiltresi = { urunGrubu?: string; uygunluk?: UygunlukSinifi };

const root = "/admin/firma-bulma/yakinlik-bankasi";

export const yakinlikBankasiApi = baseApi.injectEndpoints({
  endpoints: (b) => ({
    yakinlikBankasi: b.query<{ gruplar: string[]; iliskiler: YakinlikIliskisi[] }, void>({
      query: () => root,
      providesTags: ["YakinlikBankasi"],
    }),
    firmaUygunluklari: b.query<{ items: FirmaUygunlugu[] }, UygunlukFiltresi>({
      query: (filter) => {
        const params = new URLSearchParams(
          Object.entries(filter).filter((entry): entry is [string, string] => Boolean(entry[1])),
        );
        return `${root}/firmalar?${params}`;
      },
      providesTags: ["YakinlikBankasi"],
    }),
    yakinlikOner: b.mutation<YakinlikIliskisi, IliskiOnerisi>({
      query: (body) => ({ url: `${root}/iliskiler`, method: "POST", body }),
      invalidatesTags: ["YakinlikBankasi"],
    }),
    yakinlikGuncelle: b.mutation<YakinlikIliskisi, { id: string; yakinlik: Yakinlik; gerekce: string }>({
      query: ({ id, ...body }) => ({ url: `${root}/iliskiler/${id}`, method: "PATCH", body }),
      invalidatesTags: ["YakinlikBankasi"],
    }),
    yakinlikKarari: b.mutation<YakinlikIliskisi, { id: string; durum: BankaKarari }>({
      query: ({ id, durum }) => ({ url: `${root}/iliskiler/${id}/karar`, method: "PATCH", body: { durum } }),
      invalidatesTags: ["YakinlikBankasi"],
    }),
    kanitEkle: b.mutation<{ id: string; yeni: boolean }, KanitGirdisi>({
      query: (body) => ({ url: `${root}/kanitlar`, method: "POST", body }),
      invalidatesTags: ["YakinlikBankasi"],
    }),
    kanitKarari: b.mutation<{ id: string; durum: BankaDurumu }, { id: string; durum: BankaKarari }>({
      query: ({ id, durum }) => ({ url: `${root}/kanitlar/${id}/karar`, method: "PATCH", body: { durum } }),
      invalidatesTags: ["YakinlikBankasi"],
    }),
  }),
});

export const {
  useYakinlikBankasiQuery,
  useFirmaUygunluklariQuery,
  useYakinlikOnerMutation,
  useYakinlikGuncelleMutation,
  useYakinlikKarariMutation,
  useKanitEkleMutation,
  useKanitKarariMutation,
} = yakinlikBankasiApi;
