import { baseApi } from '@/integrations/baseApi';

export type CrmBoardPreference = { order: string[]; hidden: string[] };

const boardPreferenceApi = baseApi.injectEndpoints({
  endpoints: builder => ({
    getCrmBoardPreference: builder.query<{ value: CrmBoardPreference | null }, string>({
      query: () => '/admin/crm-board-preference',
    }),
    saveCrmBoardPreference: builder.mutation<{ value: CrmBoardPreference }, CrmBoardPreference>({
      query: body => ({ url: '/admin/crm-board-preference', method: 'PUT', body }),
    }),
  }),
});

export const { useGetCrmBoardPreferenceQuery, useSaveCrmBoardPreferenceMutation } = boardPreferenceApi;
