// =============================================================
// FILE: src/integrations/endpoints/admin/erp/is_yukler_admin.endpoints.ts
// Paspas ERP — İş Yükleri RTK Query endpoints
// =============================================================

import { baseApi } from "@/integrations/baseApi";
import type { IsYukuDto, IsYukuGunlukPlan, IsYukuListResponse, IsYukuPatchPayload } from "@/integrations/shared/erp/is_yukler.types";
import { normalizeIsYuku, normalizeIsYukuGunlukPlan, normalizeIsYukuList } from "@/integrations/shared/erp/is_yukler.types";

const BASE = "/admin/is-yukler";

export type QueueChangePreview = {
  position: number;
  version: string;
  material: { urunId: string; urunAd: string; eksikMiktar: number }[];
  jobs: { id: string; name: string; machine: string; number: string; before: string | null; after: string | null }[];
  assembly: { before: string | null; after: string | null; finishBefore: string | null; finishAfter: string | null;
    operations: { id: string; name: string; number: string }[] } | null;
};
export type QueueChangePreviewInput = {
  id: string; kind: 'assign' | 'remove' | 'move' | 'reorder'; target?: string; position?: number;
};

export type MachineAssignmentDraft = {
  moves: { id: string; unassigned: boolean; target: string | null; position: number }[];
  assembly: { id: string; unassigned: boolean; enabled: boolean }[];
};
export type MachineAssignmentPreview = {
  version: string;
  stops: { id: string; running: boolean; revision: number; produced: number; scrap: number; started: string | null; stopped: string | null }[];
  times: Record<string, { start: string | null; end: string | null }>;
  material: { number: string; items: { stage?: 'Üretim' | 'Montaj' | 'Paketleme'; birim?: string; urunId: string; urunAd: string; gerekliMiktar: number; eksikMiktar: number }[] }[];
};
export type MachineTransferConfirmation = Pick<MachineAssignmentPreview['stops'][number], 'id' | 'revision' | 'produced' | 'scrap'> & {
  reason: string; physicalStopConfirmed: true;
};

export const isYukleriAdminApi = baseApi.injectEndpoints({
  endpoints: (b) => ({
    listIsYukleriAdmin: b.query<IsYukuListResponse, { makineId?: string; tamamlananlariGoster?: boolean } | undefined>({
      query: (params) => ({ url: BASE, params: params ?? undefined }),
      transformResponse: (res: unknown) => normalizeIsYukuList(res),
      providesTags: [{ type: "IsYukleri" as const, id: "LIST" }],
    }),

    getIsYukuGunlukPlanAdmin: b.query<IsYukuGunlukPlan, { baslangic: string; gun: number; makineId?: string }>({
      query: (params) => ({ url: `${BASE}/gunluk-plan`, params }),
      transformResponse: (res: unknown) => normalizeIsYukuGunlukPlan(res),
      providesTags: [{ type: "IsYukleri" as const, id: "LIST" }],
    }),

    getIsYukuAdmin: b.query<IsYukuDto, string>({
      query: (id) => ({ url: `${BASE}/${id}` }),
      transformResponse: (res: unknown) => normalizeIsYuku(res),
      providesTags: (_result, _error, id) => [{ type: "IsYukleri" as const, id }],
    }),

    queueChangePreviewAdmin: b.mutation<QueueChangePreview, QueueChangePreviewInput>({
      query: (body) => ({ url: `${BASE}/atama-onizleme`, method: 'POST', body }),
    }),

    previewMachineAssignmentsAdmin: b.mutation<MachineAssignmentPreview, MachineAssignmentDraft>({
      query: (body) => ({ url: `${BASE}/atama-taslagi`, method: 'POST', body }),
    }),

    applyMachineAssignmentsAdmin: b.mutation<MachineAssignmentPreview, {
      draft: MachineAssignmentDraft; version: string; confirmations: MachineTransferConfirmation[];
    }>({
      query: (body) => ({ url: `${BASE}/atama-taslagi/uygula`, method: 'POST', body }),
      invalidatesTags: (_result, error) => error ? [] : [
        { type: 'IsYukleri', id: 'LIST' },
        { type: 'MakineKuyrugu', id: 'ATANMAMIS' },
        { type: 'MakineKuyrugu', id: 'KUYRUKLAR' },
        { type: 'MakineKuyrugu', id: 'LIST' },
        { type: 'Gantt', id: 'LIST' },
        { type: 'SatisSiparisleri', id: 'ISLEMLER' },
        { type: 'UretimEmirleri', id: 'LIST' },
      ],
    }),

    controlledTransferAdmin: b.mutation<void, {
      id: string; makineId: string; sourceMakineId: string; revision: number;
      produced: number; scrap: number; reason: string; physicalStopConfirmed: true; position: number; version: string;
    }>({
      query: ({ id, ...body }) => ({ url: `${BASE}/${id}/kontrollu-devir`, method: "POST", body }),
      invalidatesTags: (_result, error) => error ? [] : [
        { type: "IsYukleri", id: "LIST" },
        { type: "MakineKuyrugu", id: "KUYRUKLAR" },
        { type: "Gantt", id: "LIST" },
        { type: "UretimEmirleri", id: "LIST" },
      ],
    }),

    updateIsYukuAdmin: b.mutation<IsYukuDto, { id: string; body: IsYukuPatchPayload }>({
      query: ({ id, body }) => ({ url: `${BASE}/${id}`, method: "PATCH", body }),
      transformResponse: (res: unknown) => normalizeIsYuku(res),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "IsYukleri", id: "LIST" },
        { type: "IsYukleri", id },
        { type: "MakineKuyrugu", id: "ATANMAMIS" },
        { type: "MakineKuyrugu", id: "KUYRUKLAR" },
        { type: "Gantt", id: "LIST" },
      ],
    }),

    deleteIsYukuAdmin: b.mutation<void, string>({
      query: (id) => ({ url: `${BASE}/${id}`, method: "DELETE" }),
      invalidatesTags: (_result, _error, id) => [
        { type: "IsYukleri", id: "LIST" },
        { type: "IsYukleri", id },
        { type: "MakineKuyrugu", id: "ATANMAMIS" },
        { type: "MakineKuyrugu", id: "KUYRUKLAR" },
        { type: "Gantt", id: "LIST" },
        { type: "UretimEmirleri", id: "LIST" },
      ],
    }),
  }),
  overrideExisting: true,
});

export const {
  useListIsYukleriAdminQuery,
  useGetIsYukuAdminQuery,
  useGetIsYukuGunlukPlanAdminQuery,
  useQueueChangePreviewAdminMutation,
  usePreviewMachineAssignmentsAdminMutation,
  useApplyMachineAssignmentsAdminMutation,
  useControlledTransferAdminMutation,
  useUpdateIsYukuAdminMutation,
  useDeleteIsYukuAdminMutation,
} = isYukleriAdminApi;
