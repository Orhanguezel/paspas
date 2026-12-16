import { baseApi } from '@/integrations/baseApi';

type ImportStatus = 'yes' | 'no' | 'unknown';
type Interest = 'unknown' | 'possible' | 'confirmed' | 'not_interested';
export type CompanyFields = {
  country?: string | null;
  source?: string | null;
  profile?: string | null;
  scale?: string | null;
  productRange?: { activity: string; coverage?: string; groups: string[]; sale?: ImportStatus } | null;
  salesChannels?: string[];
  worldImport?: ImportStatus;
  turkeyImport?: ImportStatus;
  priority?: number | null;
  primaryContactId?: string | null;
  whatsapp?: string | null;
  promatsInterest?: Interest;
  leadDeskRef?: string | null;
};
type Profile = { code: string; name: string; fields: CompanyFields; revision: string };
export type CustomsRow = {
  id: string; date: string | null; period: string | null; origin: string | null; seller: string | null;
  description: string | null; hsCode: string | null; quantity: number | null; quantityUnit: string | null;
  source: string | null; sourceReference: string | null;
};
type LookupStatus = 'matched' | 'review' | 'not_found';
type CustomsResult = {
  status: LookupStatus; checkedAt: string; matched: CustomsRow[]; review: CustomsRow[];
  matchedCount: number; reviewCount: number; latestDate: string | null;
  origins?: string[]; sellers?: string[]; truncated: boolean;
};
type Check = { checkedAt: string; summary: {
  status: LookupStatus; matched: number; review: number; latestDate: string | null;
} | null } | null;
const root = '/admin/crm/sirketler';
const tag = (id: string) => ({ type: 'CrmCompanyData' as const, id });
const api = baseApi.enhanceEndpoints({ addTagTypes: ['CrmCompanyData'] }).injectEndpoints({
  endpoints: build => ({
    structuredCompanyProfile: build.query<Profile, string>({
      query: id => `${root}/${id}/ticari-profil`, providesTags: (_result, _error, id) => [tag(id)],
    }),
    updateStructuredCompanyProfile: build.mutation<unknown, { id: string; revision: string; fields: CompanyFields }>({
      query: ({ id, ...body }) => ({ url: `${root}/${id}/ticari-profil`, method: 'PUT', body }),
      invalidatesTags: (_result, error, { id }) => error ? [] : [tag(id), { type: 'Musteriler', id: 'LIST' }, { type: 'Musteriler', id }],
    }),
    companyCustomsLastCheck: build.query<Check, string>({
      query: id => `${root}/${id}/gumruk-son-sorgu`, providesTags: (_result, _error, id) => [tag(id)],
    }),
    searchCompanyCustoms: build.mutation<CustomsResult, { id: string; filters: Record<string, string | number> }>({
      query: ({ id, filters }) => ({ url: `${root}/${id}/gumruk-sorgula`, method: 'POST', body: filters }),
      invalidatesTags: (_result, error, { id }) => error ? [] : [tag(id)],
    }),
    batchCompanyCustoms: build.mutation<{ counts: Record<LookupStatus | 'failed', number> }, string[]>({
      query: ids => ({ url: `${root}/gumruk-toplu-sorgula`, method: 'POST', body: { ids } }),
      invalidatesTags: (_result, error, ids) => error ? [] : ids.map(tag),
    }),
  }),
});
export const {
  useStructuredCompanyProfileQuery, useUpdateStructuredCompanyProfileMutation, useCompanyCustomsLastCheckQuery,
  useSearchCompanyCustomsMutation, useBatchCompanyCustomsMutation,
} = api;
