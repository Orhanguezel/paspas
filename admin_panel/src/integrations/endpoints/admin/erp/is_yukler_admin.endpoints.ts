// =============================================================
// FILE: src/integrations/endpoints/admin/erp/is_yukler_admin.endpoints.ts
// Paspas ERP — İş Yükleri RTK Query endpoints
// =============================================================

import { baseApi } from "@/integrations/baseApi";
import type { IsYukuDto, IsYukuListResponse, IsYukuPatchPayload } from "@/integrations/shared/erp/is_yukler.types";
import { normalizeIsYuku, normalizeIsYukuList } from "@/integrations/shared/erp/is_yukler.types";

const BASE = "/admin/is-yukler";

export const isYukleriAdminApi = baseApi.injectEndpoints({
  endpoints: (b) => ({
    listIsYukleriAdmin: b.query<IsYukuListResponse, { makineId?: string; tamamlananlariGoster?: boolean } | undefined>({
      query: (params) => ({ url: BASE, params: params ?? undefined }),
      transformResponse: (res: unknown) => normalizeIsYukuList(res),
      providesTags: [{ type: "IsYukleri" as const, id: "LIST" }],
    }),

    getIsYukuAdmin: b.query<IsYukuDto, string>({
      query: (id) => ({ url: `${BASE}/${id}` }),
      transformResponse: (res: unknown) => normalizeIsYuku(res),
      providesTags: (_result, _error, id) => [{ type: "IsYukleri" as const, id }],
    }),

    controlledTransferAdmin: b.mutation<void, {
      id: string; makineId: string; sourceMakineId: string; revision: number;
      produced: number; scrap: number; reason: string; physicalStopConfirmed: true;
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
  useControlledTransferAdminMutation,
  useUpdateIsYukuAdminMutation,
  useDeleteIsYukuAdminMutation,
} = isYukleriAdminApi;
