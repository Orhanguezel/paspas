import { baseApi } from "@/integrations/baseApi";
export const CRM_RESEARCH_GROUPS = {
  contact: "İletişim", people: "Yetkililer", profile: "Firma profili", product: "Ürün ve tedarik araştırması",
} as const;
export type ResearchGroup = keyof typeof CRM_RESEARCH_GROUPS;
export type ReconciliationValue = {
  field: string; before: string | null; value: string; sourceRef: string; sourceSystem: string;
};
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
  sourceHighlights?: { id: string; label: string; value: string; sourceRef: string }[];
  contacts?: {name: string; title?: string | null; email?: string | null; phone?: string | null; source: Evidence}[];
  steps: { name: string; status: string; detail: string; warning?: { message: string; settingsPath: string } }[];
  candidates: {
    name: string;
    country: string | null;
    matchType: string;
    role: string;
  }[];
};
export type ImportCandidate = {
  id: string; code: string; name: string; country: string | null; domain: string | null;
  matches: string[]; current: Record<string, string | null>;
};
export type ImportResolution = { type: 'same'; customerId: string; fields: string[] } |
  { type: 'different'; reason: string } | { type: 'skip' };
export type ImportMapping = { mapping?: Record<string, string>; sheet?: string; headerRow?: number; sourceLabel?: string };
export type ImportRow = {
  row: number;
  sheet: string;
  values: Record<string, string>;
  errors: string[];
  warnings: string[];
  targetId: string | null;
  action: string;
  duplicateOf?: number;
  candidates?: ImportCandidate[];
  choice?: { type: ImportResolution['type']; reason?: string; fields?: string[] };
  contactReview?: {
    people: { name: string; title?: string; email?: string; phone?: string; note?: string }[];
    unresolved: string[];
  };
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
  input: { ids?: string[]; sheets?: string[]; web?: boolean; groups?: ResearchGroup[]; origin?: string; sourceLabel?: string; fileName?: string; originalStored?: boolean };
  result: {
    items?: CompanyItem[];
    rows?: ImportRow[];
    headers?: string[];
    mapping?: Record<string, string>;
    samples?: Record<string, string[]>;
    headerRow?: number;
    sheet?: string;
    summary: Record<string, number>;
    applied?: {
      customerIds?: string[];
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
export type ScopeBody = {
  selected: {id:string;code:string}[]; mode:"company"|"people"; strategy:"reuse"|"missing"|"refresh";
  fields:string[]; web:boolean; revision?:string;
};
export type ResearchPlan = {
  preview:{customerId:string;fields:string[]}[]; reused:string[]; busy:string[]; revision:string; jobId?:string;
};
const BASE = "/admin/crm/veri-tamamlama";
const api = baseApi.injectEndpoints({
  endpoints: (b) => ({
    researchList: b.query<{items:Pick<Candidate,"id"|"ad"|"kod"|"country_label"|"domain"|"research_count">[]},void>({
      query:()=>BASE+"/arastirma-listesi"
    }),
    researchPlan: b.mutation<ResearchPlan,ScopeBody>({
      query:body=>({url:BASE+"/arastirma-kapsami",method:"POST",body}),
      invalidatesTags:(_r,_e,body)=>body.revision?[{type:"Musteriler",id:"JOBS"}]:[]
    }),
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
    crmReconciliation: b.query<{
      alternatives: ReconciliationValue[];
      people: { id: string; name: string; title: string | null; sourceRef: string }[];
      contacts: { id: string; name: string; title: string | null }[];
      currentContactName: string | null;
      highlights: { id: string; label: string; value: string; sourceRef: string }[];
      revision: string;
    }, string>({
      query: id => `${BASE}/firmalar/${id}/kaynak-karsilastirma`,
      providesTags: (_r, _e, id) => [{ type: "Musteri", id }],
    }),
    crmPreviewReconciliation: b.mutation<Job, {customerId: string; selected: Pick<ReconciliationValue, "field" | "value" | "sourceRef">[]}>({
      query: body => ({ url: BASE + "/kaynak-karsilastirma-onizle", method: "POST", body }),
      invalidatesTags: [{ type: "Musteriler", id: "JOBS" }],
    }),
    crmEnrichmentResearch: b.mutation<Job, { ids: string[]; web: boolean; groups: ResearchGroup[]; fullScan?: boolean; focus?: string }>({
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
    crmSuggestImport: b.mutation<{ mapping: Record<string, string> }, { id: string; revision: string }>({
      query: ({ id, ...body }) => ({ url: `${BASE}/isler/${id}/excel-esleme-oneri`, method: 'POST', body }),
    }),
    crmRemapImport: b.mutation<Job, ImportMapping & { id: string; revision: string }>({
      query: ({ id, ...body }) => ({ url: `${BASE}/isler/${id}/excel-esleme`, method: 'POST', body }),
      invalidatesTags: (_r, error) => error ? [] : [{ type: 'Musteriler', id: 'JOBS' }],
    }),
    crmResolveImport: b.mutation<Job, { id: string; row: number; revision: string; decision: ImportResolution }>({
      query: ({ id, row, ...body }) => ({ url: `${BASE}/isler/${id}/excel-satirlari/${row}`, method: 'PATCH', body }),
      invalidatesTags: (_r, error) => error ? [] : [{ type: 'Musteriler', id: 'JOBS' }],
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
        contactRows?: number[];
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
  useResearchListQuery, useResearchPlanMutation,
  useCrmEnrichmentCandidatesQuery,
  useCrmEnrichmentFirmQuery,
  useCrmEnrichmentJobsQuery,
  useCrmEnrichmentJobQuery,
  useCrmEnrichmentResearchMutation,
  useCrmReconciliationQuery, useCrmPreviewReconciliationMutation,
  useCrmEnrichmentIdentityMutation,
  useCrmEnrichmentImportMutation,
  useCrmRemapImportMutation, useCrmResolveImportMutation, useCrmSuggestImportMutation,
  useCrmEnrichmentApplyMutation,
} = api;
export const enrichmentError = (e: unknown) =>
  (e as { data?: { error?: { message?: string } } })?.data?.error?.message ??
  "İşlem tamamlanamadı. Yeniden deneyin.";
