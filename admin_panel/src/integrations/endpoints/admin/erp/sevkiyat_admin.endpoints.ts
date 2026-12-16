import type { ShipmentLineHistoryParams, ShipmentLineHistoryResponse, ShipmentOrdersParams, ShipmentOrdersResponse, ShipmentPackage } from '@/integrations/shared/erp/shipment-orders.types';
// =============================================================
// FILE: src/integrations/endpoints/admin/erp/sevkiyat_admin.endpoints.ts
// Paspas ERP — Sevkiyat RTK Query endpoints
// =============================================================

import { baseApi } from '@/integrations/baseApi';
import type {
  BekleyenlerResponse,
  SevkEmriCreatePayload,
  SevkEmriDto,
  SevkEmriListResponse,
  SevkEmriPatchPayload,
  SiparissizResponse,
} from '@/integrations/shared/erp/sevkiyat.types';
import {
  normalizeBekleyenlerResponse,
  normalizeSevkEmri,
  normalizeSevkEmriList,
  normalizeSiparissizResponse,
} from '@/integrations/shared/erp/sevkiyat.types';

export type ShipmentSettings={planlamaAktif:boolean;acikPlanlar:Array<{id:string;sevkEmriNo:string;durum:string;miktar?:string}>};
const BASE = '/admin/sevkiyat';

export interface BekleyenlerParams {
  siparisId?:string;
  q?: string;
  musteriId?: string;
  stokFiltre?: 'stoklu' | 'tumu';
  limit?: number;
  offset?: number;
}

export interface SiparissizParams {
  q?: string;
  limit?: number;
  offset?: number;
}

export interface SevkEmriListParams {
  q?: string;
  durum?: string;
  musteriId?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
  offset?: number;
  sort?: string;
  order?: string;
}

export const sevkiyatAdminApi = baseApi.injectEndpoints({
  endpoints: (b) => ({
    shipmentLineHistory: b.query<ShipmentLineHistoryResponse,ShipmentLineHistoryParams>({query:params=>({url:`${BASE}/kalem-gecmisi`,params}),providesTags:[{type:'Sevkiyat',id:'ORDERS'}]}),
    shipmentOrders: b.query<ShipmentOrdersResponse,ShipmentOrdersParams>({query:params=>({url:`${BASE}/siparisler`,params}),providesTags:[{type:"Sevkiyat",id:"ORDERS"},{type:"SevkBekleyenler",id:"LIST"}]}),
    shipmentSettings: b.query<ShipmentSettings,void>({query:()=>`${BASE}/ayarlar`,providesTags:[{type:'Sevkiyat',id:'SETTINGS'}]}),
    updateShipmentSettings: b.mutation<ShipmentSettings,{planlamaAktif:boolean}>({query:body=>({url:`${BASE}/ayarlar`,method:'PATCH',body}),invalidatesTags:[{type:'Sevkiyat',id:'SETTINGS'},{type:'SevkBekleyenler',id:'LIST'}]}),
    physicalShipment: b.mutation<unknown,{requestId:string;siparisId:string;planIds?:string[];kalemler:Array<{siparisKalemId:string;miktar:number;planId?:string}&ShipmentPackage>}>({query:body=>({url:`${BASE}/fiziksel-sevk`,method:'POST',body}),invalidatesTags:[{type:'Sevkiyat',id:'LIST'},{type:'SevkBekleyenler',id:'LIST'},{type:'SatisSiparisleri',id:'LIST'},{type:'Stoklar',id:'LIST'},{type:'Urunler',id:'LIST'},{type:'Sevkiyat',id:'ORDERS'}]}),
    shipmentHistory: b.query<{items:Array<{id:string;sevkNo:string;tarih:string;kaynak:string;planId:string|null}>},void>({query:()=>`${BASE}/gecmis`,providesTags:[{type:'Sevkiyat',id:'LIST'}]}),

    listBekleyenlerAdmin: b.query<BekleyenlerResponse, BekleyenlerParams | void>({
      query: (params) => ({ url: `${BASE}/bekleyenler`, params: params ?? undefined }),
      transformResponse: (res: unknown) => normalizeBekleyenlerResponse(res),
      providesTags: [{ type: 'SevkBekleyenler' as const, id: 'LIST' }],
    }),

    listSiparissizAdmin: b.query<SiparissizResponse, SiparissizParams | void>({
      query: (params) => ({ url: `${BASE}/siparissiz`, params: params ?? undefined }),
      transformResponse: (res: unknown) => normalizeSiparissizResponse(res),
      providesTags: [{ type: 'SevkBekleyenler' as const, id: 'SIPARISSIZ' }],
    }),

    listSevkEmirleriAdmin: b.query<SevkEmriListResponse, SevkEmriListParams | void>({
      query: (params) => ({ url: `${BASE}/emirler`, params: params ?? undefined }),
      transformResponse: (res: unknown) => normalizeSevkEmriList(res),
      providesTags: (result) =>
        result
          ? [
              ...result.items.map((e) => ({ type: 'SevkEmri' as const, id: e.id })),
              { type: 'SevkEmirleri' as const, id: 'LIST' },
            ]
          : [{ type: 'SevkEmirleri' as const, id: 'LIST' }],
    }),

    getSevkEmriAdmin: b.query<SevkEmriDto, string>({
      query: (id) => ({ url: `${BASE}/emirler/${id}` }),
      transformResponse: (res: unknown) => normalizeSevkEmri(res),
      providesTags: (_r, _e, id) => [{ type: 'SevkEmri' as const, id }],
    }),

    createSevkEmriAdmin: b.mutation<SevkEmriDto, SevkEmriCreatePayload>({
      query: (body) => ({ url: `${BASE}/emri`, method: 'POST', body }),
      transformResponse: (res: unknown) => normalizeSevkEmri(res),
      invalidatesTags: [
        { type: 'Sevkiyat', id: 'ORDERS' },
        { type: 'SevkEmirleri', id: 'LIST' },
        { type: 'SevkBekleyenler', id: 'LIST' },
        { type: 'SevkBekleyenler', id: 'SIPARISSIZ' },
        { type: 'Sevkiyat', id: 'LIST' },
        { type: 'SatisSiparisleri', id: 'LIST' },
        { type: 'Stoklar', id: 'LIST' },
        { type: 'Urunler', id: 'LIST' },
      ],
    }),

    updateSevkEmriAdmin: b.mutation<SevkEmriDto, { id: string; body: SevkEmriPatchPayload }>({
      query: ({ id, body }) => ({ url: `${BASE}/emirler/${id}`, method: 'PATCH', body }),
      transformResponse: (res: unknown) => normalizeSevkEmri(res),
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'SevkEmri', id },
        { type: 'Sevkiyat', id: 'ORDERS' },
        { type: 'SevkEmirleri', id: 'LIST' },
        { type: 'SevkBekleyenler', id: 'LIST' },
        { type: 'SevkBekleyenler', id: 'SIPARISSIZ' },
        { type: 'Sevkiyat', id: 'LIST' },
        { type: 'SatisSiparisleri', id: 'LIST' },
        { type: 'Stoklar', id: 'LIST' },
        { type: 'Urunler', id: 'LIST' },
      ],
    }),
  }),
  overrideExisting: true,
});

export const {
  useShipmentLineHistoryQuery,
  useShipmentOrdersQuery,
  useShipmentSettingsQuery,
  useUpdateShipmentSettingsMutation,
  usePhysicalShipmentMutation,
  useShipmentHistoryQuery,
  useListBekleyenlerAdminQuery,
  useListSiparissizAdminQuery,
  useListSevkEmirleriAdminQuery,
  useGetSevkEmriAdminQuery,
  useCreateSevkEmriAdminMutation,
  useUpdateSevkEmriAdminMutation,
} = sevkiyatAdminApi;
