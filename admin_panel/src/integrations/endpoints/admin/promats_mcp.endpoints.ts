export type PromatsScope='ofis_oku'|'ofis_yaz'|'okuma'|'not'|'crm_okuma'|'crm_gumruk_oku'|'crm_arastirma'|'crm_aktarim'|'tema_oku'|'tema_yaz'|'panel_sayfa'|'teklif_kurali_oku'|'teklif_kurali_yaz';
import { baseApi } from '@/integrations/baseApi';

export type PromatsMcpJeton = {
  id: string; ad: string; onek: string; kapsamlar: PromatsScope[];
  sonKullanma: string; sonKullanimAt: string | null; sonKullanimIp: string | null;
  kullanimSayisi: number; iptalAt: string | null; createdAt: string;
  kullanici: { id: string; ad: string; email: string };
};
export type PromatsMcpListe = {
  ofisBaglantisi?: string | null;
  items: PromatsMcpJeton[]; mcpUrl: string; yonetici: boolean;
  oauth: { url: string; clientId: string } | null;
  kapsamSecenekleri: { kod: PromatsScope; ad: string; aciklama: string }[];
};
export type PromatsMcpArac = { ad: string; baslik: string };
type PromatsMcpKatalog = { surum: string; aracSayisi: number };
export type PromatsMcpTest = {
  durum: 'etkin' | 'iptal' | 'suresi_doldu' | 'erp_erisimi_kapali' | 'oauth_kapali' | 'oauth_yeniden_baglan';
  zaman: string;
  hesapAktif: boolean;
  yonetici: boolean;
  kapsamlar: PromatsScope[];
  oauth: { erisimGecerli: boolean; yenilenebilir: boolean } | null;
  katalog: (PromatsMcpKatalog & { araclar: PromatsMcpArac[] }) | null;
  tumAraclar: PromatsMcpArac[];
  erpIzinleri: string[];
  sonKatalog: (PromatsMcpKatalog & { zaman: string }) | null;
  sonSohbetTesti: string | null;
};
export type PromatsMcpCreate = { jeton: string; item: PromatsMcpJeton; komut: string };
export type PromatsMcpHistoryItem = {
  id: string; islem: string; baslik: string; sahip: string | null; baglanti: string | null; ozet: string | null;
  durum: 'yapildi' | 'basarisiz' | 'sonuc_yok' | 'onaylanmadi' | 'bekliyor' | 'suruyor';
  createdAt: string; kullanildiAt: string | null; sonKullanma: string | null; sonucAt: string | null; userId: string;
};
export type PromatsMcpHistory = { items: PromatsMcpHistoryItem[] };
export type PromatsOAuthRequest = { gecerli: boolean; istemci: string; kapsamSecenekleri: PromatsMcpListe['kapsamSecenekleri']; sureler: number[] };

export const promatsMcpApi = baseApi.injectEndpoints({ endpoints: (builder) => ({
  officeAccess: builder.query<{allowed:boolean; configured:boolean; panelUrl:string},void>({
    query: () => ({ url: '/admin/ajan-ofisi/status', cache: 'no-store' }),
    keepUnusedDataFor: 0,
  }),
  startOffice: builder.mutation<{ready:boolean},void>({
    query: () => ({ url: '/admin/ajan-ofisi/session', method: 'POST', body: {}, cache: 'no-store' }),
  }),
  listPromatsMcpJetonlar: builder.query<PromatsMcpListe, { hepsi?: boolean; iptalDahil?: boolean }>({
    query: (params) => ({ url: '/admin/promats-mcp/jetonlar', params: { hepsi: params.hepsi ? '1' : '0', iptalDahil: params.iptalDahil ? '1' : '0' } }),
  }),
  testPromatsMcpJeton: builder.query<PromatsMcpTest, string>({
    query: (id) => ({ url: `/admin/promats-mcp/jetonlar/${encodeURIComponent(id)}/test`, cache: 'no-store' }),
    keepUnusedDataFor: 0,
  }),
  createPromatsMcpJeton: builder.mutation<PromatsMcpCreate, { ad: string; kapsamlar: PromatsScope[]; gun: number }>({
    query: (body) => ({ url: '/admin/promats-mcp/jetonlar', method: 'POST', body }),
  }),
  updatePromatsMcpScopes: builder.mutation<{ item: PromatsMcpJeton }, { id: string; kapsamlar: PromatsScope[]; oncekiKapsamlar: PromatsScope[] }>({
    query: ({ id, ...body }) => ({ url: `/admin/promats-mcp/jetonlar/${encodeURIComponent(id)}/kapsamlar`, method: 'PATCH', body }),
  }),
  revokePromatsMcpJeton: builder.mutation<{ ok: boolean }, string>({
    query: (id) => ({ url: `/admin/promats-mcp/jetonlar/${encodeURIComponent(id)}`, method: 'DELETE' }),
  }),
  listPromatsMcpHistory: builder.query<PromatsMcpHistory, { hepsi?: boolean; kullaniciId?: string }>({
    query: (params) => ({ url: '/admin/promats-mcp/gecmis', params: { hepsi: params.hepsi ? '1' : '0', kullaniciId: params.kullaniciId } }),
  }),
  getPromatsOAuthRequest: builder.query<PromatsOAuthRequest, string>({
    query: (istek) => ({ url: '/admin/promats/oauth/istek', params: { istek } }),
  }),
  decidePromatsOAuth: builder.mutation<{ yonlendir: string }, { istek: string; onay: boolean; kapsamlar: PromatsScope[]; gun: number }>({
    query: (body) => ({ url: '/admin/promats/oauth/onay', method: 'POST', body }),
  }),
}), overrideExisting: false });

export const { useListPromatsMcpJetonlarQuery, useCreatePromatsMcpJetonMutation,
  useRevokePromatsMcpJetonMutation, useUpdatePromatsMcpScopesMutation, useListPromatsMcpHistoryQuery,
  useLazyTestPromatsMcpJetonQuery, useGetPromatsOAuthRequestQuery, useDecidePromatsOAuthMutation } = promatsMcpApi;
