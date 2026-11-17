import { baseApi } from "@/integrations/baseApi";
export type Evidence = {
  kind: string;
  label: string;
  url?: string;
  record?: string;
  observedAt: string;
  note?: string;
};
export type Proposal = {
  id: string;
  field: string;
  before: string | null;
  value: string;
  source: Evidence;
  confidence: string;
  conflict: boolean;
  selectedByDefault: boolean;
};
export type CompanyItem = {
  customerId: string;
  name: string;
  code: string;
  identityStatus: string;
  country: string | null;
  proposals: Proposal[];
  steps: { name: string; status: string; detail: string }[];
  candidates: {
    name: string;
    country: string | null;
    matchType: string;
    role: string;
  }[];
};
export type ImportRow = {
  row: number;
  sheet: string;
  values: Record<string, string>;
  errors: string[];
  warnings: string[];
  targetId: string | null;
  action: string;
  duplicateOf?: number;
};
export type Job = {
  id: string;
  kind: string;
  label: string;
  status: string;
  step: string;
  revision: string | null;
  error_message?: string | null;
  created_at: string;
  input: { ids?: string[]; sheets?: string[]; web?: boolean };
  result: {
    items?: CompanyItem[];
    rows?: ImportRow[];
    headers?: string[];
    mapping?: Record<string, string>;
    summary: Record<string, number>;
    applied?: {
      fields: number;
      created: number;
      existing: number;
      skipped: number;
    };
  } | null;
};
export type Candidate = {
  id: string;
  kod: string;
  ad: string;
  country_code: string | null;
  country_label: string | null;
  legal_name: string | null;
  domain: string | null;
  missing: string[];
  research_count: number;
  musteri_durumu: string;
};
const BASE = "/admin/crm/veri-tamamlama";
const api = baseApi.injectEndpoints({
  endpoints: (b) => ({
    crmEnrichmentCandidates: b.query<{ items: Candidate[] }, void>({
      query: () => BASE + "/adaylar",
      providesTags: [{ type: "Musteriler", id: "ENRICHMENT" }],
    }),
    crmEnrichmentFirm: b.query<
      {
        identity: {
          legal_name: string;
          country_code: string | null;
          domain: string | null;
        };
        evidence: {
          id: string;
          field_name: string;
          before_value: string | null;
          after_value: string;
          source: Evidence;
          created_at: string;
        }[];
      },
      string
    >({
      query: (id) => BASE + "/firmalar/" + id,
      providesTags: (_r, _e, id) => [{ type: "Musteri", id }],
    }),
    crmEnrichmentJobs: b.query<{ items: Job[] }, void>({
      query: () => BASE + "/isler",
      providesTags: [{ type: "Musteriler", id: "JOBS" }],
    }),
    crmEnrichmentJob: b.query<Job, string>({
      query: (id) => BASE + "/isler/" + id,
      providesTags: [{ type: "Musteriler", id: "JOBS" }],
    }),
    crmEnrichmentResearch: b.mutation<Job, { ids: string[]; web: boolean }>({
      query: (body) => ({ url: BASE + "/arastir", method: "POST", body }),
      invalidatesTags: [{ type: "Musteriler", id: "JOBS" }],
    }),
    crmEnrichmentIdentity: b.mutation<
      Job,
      {
        customerId: string;
        legalName: string;
        country: string;
        website?: string;
        sourceNote: string;
      }
    >({
      query: (body) => ({ url: BASE + "/kimlik-onizle", method: "POST", body }),
      invalidatesTags: [{ type: "Musteriler", id: "JOBS" }],
    }),
    crmEnrichmentImport: b.mutation<Job, FormData>({
      query: (body) => ({ url: BASE + "/excel-onizle", method: "POST", body }),
      invalidatesTags: [{ type: "Musteriler", id: "JOBS" }],
    }),
    crmEnrichmentApply: b.mutation<
      {
        alreadyApplied: boolean;
        fields: number;
        created: number;
        existing: number;
        skipped: number;
      },
      {
        id: string;
        revision: string;
        proposalIds: string[];
        rows: number[];
        overwrite: boolean;
        confirm: true;
      }
    >({
      query: ({ id, ...body }) => ({
        url: BASE + "/isler/" + id + "/uygula",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Musteriler", "Musteri"],
    }),
  }),
});
export const {
  useCrmEnrichmentCandidatesQuery,
  useCrmEnrichmentFirmQuery,
  useCrmEnrichmentJobsQuery,
  useCrmEnrichmentJobQuery,
  useCrmEnrichmentResearchMutation,
  useCrmEnrichmentIdentityMutation,
  useCrmEnrichmentImportMutation,
  useCrmEnrichmentApplyMutation,
} = api;
export const enrichmentError = (e: unknown) =>
  (e as { data?: { error?: { message?: string } } })?.data?.error?.message ??
  "İşlem tamamlanamadı. Yeniden deneyin.";
