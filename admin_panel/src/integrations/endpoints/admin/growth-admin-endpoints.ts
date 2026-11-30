// =============================================================
// FILE: src/integrations/endpoints/admin/growth-admin-endpoints.ts
// Büyüme günlüğü — her yazma çağrısı tüm durumu döndürür, liste önbelleği onunla güncellenir.
// =============================================================
import { baseApi } from '@/integrations/baseApi';
import {
  GROWTH_ADMIN_BASE, type GrowthJournalInput, type GrowthMeasurement, type GrowthState, type GrowthTaskInput, type GrowthTaskStatus, type GrowthTarget,
} from '@/integrations/shared/growth/growth-model';

export type GrowthTraffic = {
  days: number; from: string; to: string; available: boolean; configured: boolean; totalVisitors: number;
  sources: Array<{ source: string; visitors: number; pageviews: number }>;
  daily: Array<{ day: string; source: string; visitors: number; pageviews: number }>;
  campaigns: Array<{ day: string; source: string; utmSource: string; utmCampaign: string; visitors: number; pageviews: number }>;
};

export type GrowthCompetitorInput = { name: string; url: string; observation: string };
export type GrowthCompetitor = GrowthCompetitorInput & { id: number; updatedAt: string };

export type GrowthSerp = {
  query: string; measuredAt: string;
  rows: Array<{ position: number; url: string; domain: string; title: string; own: boolean }>;
};

export const growthAdminApi = baseApi.injectEndpoints({
  endpoints: (b) => ({
    scanGrowthCompetitorsAdmin: b.mutation<GrowthSerp, string>({
      query: (query) => ({ url: `${GROWTH_ADMIN_BASE}/competitors/scan`, method: 'POST', body: { query } }),
    }),
    getGrowthCompetitorsAdmin: b.query<GrowthCompetitor[], void>({
      query: () => ({ url: `${GROWTH_ADMIN_BASE}/competitors` }),
      providesTags: [{ type: 'Growth', id: 'COMPETITORS' }],
    }),
    addGrowthCompetitorAdmin: b.mutation<{ ok: boolean }, GrowthCompetitorInput>({
      query: (body) => ({ url: `${GROWTH_ADMIN_BASE}/competitors`, method: 'POST', body }),
      invalidatesTags: [{ type: 'Growth', id: 'COMPETITORS' }],
    }),
    deleteGrowthCompetitorAdmin: b.mutation<{ ok: boolean }, number>({
      query: (id) => ({ url: `${GROWTH_ADMIN_BASE}/competitors/${id}`, method: 'DELETE' }),
      invalidatesTags: [{ type: 'Growth', id: 'COMPETITORS' }],
    }),
    getGrowthTrafficAdmin: b.query<GrowthTraffic, void>({ query: () => ({ url: `${GROWTH_ADMIN_BASE}/traffic` }) }),
    getGrowthAdmin: b.query<GrowthState, void>({
      query: () => ({ url: GROWTH_ADMIN_BASE }),
      providesTags: [{ type: 'Growth' as const, id: 'LIST' }],
    }),
    getGrowthMeasurementAdmin: b.query<GrowthMeasurement, { id: number }>({
      query: ({ id }) => ({ url: `${GROWTH_ADMIN_BASE}/measurements/${id}` }),
      providesTags: (_r, _e, { id }) => [{ type: 'Growth' as const, id }],
    }),
    saveGrowthTargetAdmin: b.mutation<GrowthState, Omit<GrowthTarget, 'id'>>({
      query: (body) => ({ url: `${GROWTH_ADMIN_BASE}/targets`, method: 'PUT', body }),
      invalidatesTags: [{ type: 'Growth', id: 'LIST' }],
    }),
    measureGrowthAdmin: b.mutation<GrowthState, void>({
      query: () => ({ url: `${GROWTH_ADMIN_BASE}/measure`, method: 'POST' }),
      invalidatesTags: [{ type: 'Growth' as const, id: 'LIST' }],
    }),
    updateGrowthSummaryAdmin: b.mutation<GrowthState, { id: number; summary: string }>({
      query: ({ id, summary }) => ({ url: `${GROWTH_ADMIN_BASE}/measurements/${id}`, method: 'PATCH', body: { summary } }),
      invalidatesTags: (_r, _e, { id }) => [{ type: 'Growth' as const, id: 'LIST' }, { type: 'Growth' as const, id }],
    }),
    saveGrowthJournalAdmin: b.mutation<GrowthState, GrowthJournalInput & { id?: number }>({
      query: ({ id, ...body }) => ({ url: id ? `${GROWTH_ADMIN_BASE}/journal/${id}` : `${GROWTH_ADMIN_BASE}/journal`, method: id ? 'PATCH' : 'POST', body }),
      invalidatesTags: [{ type: 'Growth' as const, id: 'LIST' }],
    }),
    deleteGrowthJournalAdmin: b.mutation<GrowthState, { id: number }>({
      query: ({ id }) => ({ url: `${GROWTH_ADMIN_BASE}/journal/${id}`, method: 'DELETE' }),
      invalidatesTags: [{ type: 'Growth' as const, id: 'LIST' }],
    }),
    saveGrowthTaskAdmin: b.mutation<GrowthState, GrowthTaskInput & { id?: number }>({
      query: ({ id, ...body }) => ({ url: id ? `${GROWTH_ADMIN_BASE}/tasks/${id}` : `${GROWTH_ADMIN_BASE}/tasks`, method: id ? 'PATCH' : 'POST', body }),
      invalidatesTags: [{ type: 'Growth' as const, id: 'LIST' }],
    }),
    setGrowthTaskStatusAdmin: b.mutation<GrowthState, { id: number; status: GrowthTaskStatus; note?: string }>({
      query: ({ id, ...body }) => ({ url: `${GROWTH_ADMIN_BASE}/tasks/${id}/status`, method: 'POST', body }),
      invalidatesTags: [{ type: 'Growth' as const, id: 'LIST' }],
    }),
    deleteGrowthTaskAdmin: b.mutation<GrowthState, { id: number }>({
      query: ({ id }) => ({ url: `${GROWTH_ADMIN_BASE}/tasks/${id}`, method: 'DELETE' }),
      invalidatesTags: [{ type: 'Growth' as const, id: 'LIST' }],
    }),
  }),
  overrideExisting: false,
});

export const {
  useScanGrowthCompetitorsAdminMutation,
  useGetGrowthCompetitorsAdminQuery,
  useAddGrowthCompetitorAdminMutation,
  useDeleteGrowthCompetitorAdminMutation,
  useGetGrowthTrafficAdminQuery,
  useGetGrowthAdminQuery,
  useGetGrowthMeasurementAdminQuery,
  useMeasureGrowthAdminMutation,
  useSaveGrowthTargetAdminMutation,
  useUpdateGrowthSummaryAdminMutation,
  useSaveGrowthJournalAdminMutation,
  useDeleteGrowthJournalAdminMutation,
  useSaveGrowthTaskAdminMutation,
  useSetGrowthTaskStatusAdminMutation,
  useDeleteGrowthTaskAdminMutation,
} = growthAdminApi;
