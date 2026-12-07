import { baseApi } from '@/integrations/baseApi';
import type { ContactChannel } from './crm_firsatlar.endpoints';

export type WhatsappDetails = { whatsapp_enabled: 0 | 1 | null; whatsapp_phone: string | null };
export type CompanyContact = WhatsappDetails & {
  id: string; name: string; title: string | null; email: string | null; phone: string | null; linkedin_url: string | null; note: string | null;
};
export type ContactInput = {
  name: string; title?: string | null; email?: string | null; phone?: string | null; linkedinUrl?: string | null;
  whatsappEnabled?: boolean | null; whatsappPhone?: string | null;
};
export type CompanySupplier = {
  id: string; supplier_name: string; country: string; product: string; import_confirmed: number; source_label: string | null; observed_at: string | null;
};
type SupplierInput = { supplierName: string; country: string; product: string; importConfirmed: boolean; sourceLabel: string | null; observedAt: string | null };
export type CompanyDesk = {
  suppliers?: CompanySupplier[];
  company: { id: string; ad: string; kod: string; musteri_durumu: string; telefon: string | null };
  profile: (WhatsappDetails & { buyer_type: string | null; company_note: string | null; company_summary?: string | null; source_ref: string | null }) | null;
  contacts: CompanyContact[];
  research: Array<{ id: string; finding: string; information_type: 'research' | 'customer_statement'; source_url: string | null; source_label: string | null; observed_at: string | null; verification_status: 'unverified' | 'verified' | 'disputed' }>;
  products: Array<{ id: string; product_group: 'PROMATS' | 'MEFATECH' | 'WOGEN'; interest_status: 'unknown' | 'possible' | 'confirmed' | 'not_interested'; current_supplier: string | null; blocker: string | null; purchase_timing: string | null; evidence_note: string | null }>;
  activities: Array<{ id: string; type: string; subject: string; body: string | null; result: string | null; done: number; done_at: string | null; due_at: string | null; planned_start_at: string | null; created_at: string;
    channel?: ContactChannel | null; topic?: string | null; occurred_at?: string | null;
    source_task_id?: string | null; interaction_kind?: string | null; task_resolution?: string | null; contact_name?: string | null } >;
};
export type CompanyResearchListItem = CompanyDesk['research'][number] & {customer_id:string;company_name:string;company_code:string;created_at:string};
export type CrmGtipMatch = {
  name: string;
  role: 'alici' | 'tedarikci';
  country: string | null;
  countryCode: string | null;
  recordCount: number;
  lastShipment: string | null;
  matchType: 'exact' | 'name_prefix';
  hsCodes: string[];
};
export type CrmGtipCandidates = {
  prefix: string;
  country: string | null;
  hasMore: boolean;
  matches: CrmGtipMatch[];
  review: CrmGtipMatch[];
};

const root = '/admin/crm/sirketler';
const tag = (id: string) => [{ type: 'CrmCompanyDesk' as const, id }];
export const crmCompanyDeskApi = baseApi.enhanceEndpoints({ addTagTypes: ['CrmCompanyDesk', 'CrmTasks'] }).injectEndpoints({
  endpoints: (b) => ({
    companyResearchList: b.query<CompanyResearchListItem[], string>({ query: q => ({url:'/admin/crm/arastirmalar',params:q?{q}:undefined}), providesTags:[{type:'CrmCompanyDesk' as const,id:'RESEARCH_LIST'}] }),
    companyDesk: b.query<CompanyDesk, string>({ query: id => `${root}/${id}/masa`, providesTags: (_r,_e,id) => tag(id) }),
    companyGtipCandidates: b.query<CrmGtipCandidates, string>({ query: id => `${root}/${id}/gtip-adaylari` }),
    saveCompanyProfile: b.mutation<unknown,{id:string; body:{buyerType?:string|null;companyNote?:string|null;companySummary?:string|null}}>({ query: ({id,body}) => ({url:`${root}/${id}/profil`,method:'PUT',body}), invalidatesTags: (_r,_e,{id}) => tag(id) }),
    saveCompanySupplier: b.mutation<CompanySupplier,{ id: string; supplierId?: string; body: SupplierInput }>({
      query: ({ id, supplierId, body }) => ({
        url: `${root}/${id}/tedarikciler${supplierId ? '/' + supplierId : ''}`,
        method: supplierId ? 'PUT' : 'POST',
        body,
      }),
      invalidatesTags: (_r, _e, { id }) => tag(id),
    }),
    addCompanyContact: b.mutation<CompanyContact, { id: string; body: ContactInput }>({
      query: ({ id, body }) => ({ url: `${root}/${id}/kisiler`, method: 'POST', body }),
      invalidatesTags: (_r, _e, { id }) => [...tag(id), { type: 'Musteriler', id: 'LIST' }],
    }),
    editCompanyContact: b.mutation<CompanyContact, { id: string; contactId: string; body: Partial<ContactInput> }>({
      query: ({ id, contactId, body }) => ({ url: `${root}/${id}/kisiler/${contactId}`, method: 'PATCH', body }),
      invalidatesTags: (_r, _e, { id }) => [...tag(id), { type: 'Musteriler', id: 'LIST' }],
    }),
    saveCompanyWhatsapp: b.mutation<WhatsappDetails, { id: string; body: { whatsappEnabled: boolean | null; whatsappPhone: string | null } }>({
      query: ({ id, body }) => ({ url: `${root}/${id}/whatsapp`, method: 'PUT', body }),
      invalidatesTags: (_r, _e, { id }) => tag(id),
    }),
    addCompanyResearch: b.mutation<unknown,{id:string; body:{finding:string;informationType:'research'|'customer_statement';sourceUrl?:string;sourceLabel?:string;observedAt?:string;verificationStatus:'unverified'|'verified'|'disputed'}}>({ query: ({id,body}) => ({url:`${root}/${id}/arastirmalar`,method:'POST',body}), invalidatesTags: (_r,_e,{id}) => [...tag(id),{type:'CrmCompanyDesk' as const,id:'RESEARCH_LIST'}] }),
    saveCompanyProduct: b.mutation<unknown,{id:string; body:{productGroup:'PROMATS'|'MEFATECH'|'WOGEN';interestStatus:'unknown'|'possible'|'confirmed'|'not_interested';currentSupplier?:string|null;blocker?:string|null;purchaseTiming?:string|null;evidenceNote?:string|null}}>({ query: ({id,body}) => ({url:`${root}/${id}/urun-ilgisi`,method:'PUT',body}), invalidatesTags: (_r,_e,{id}) => tag(id) }),
    planCompanyContact: b.mutation<{ id: string }, { id: string; body: { nextAction: string; plannedAt: string; channel: ContactChannel; topic: string | null; contactId: string | null } }>({
      query: ({ id, body }) => ({ url: `${root}/${id}/temas-planlari`, method: 'POST', body }),
      invalidatesTags: (_r, _e, { id }) => [...tag(id), { type: 'CrmTasks', id: 'LIST' }],
    }),
    addCompanyActivity: b.mutation<unknown,{id:string;body:{type:'call'|'meeting'|'email'|'whatsapp'|'note'|'task';subject:string;body?:string;result?:string;dueAt?:string}}>({ query: ({id,body}) => ({url:'/admin/crm/aktiviteler',method:'POST',body:{...body,refType:'musteri',refId:id}}), invalidatesTags: (_r,_e,{id}) => [...tag(id), { type: 'CrmTasks', id: 'LIST' }] }),
    completeCompanyActivity: b.mutation<unknown,{companyId:string;activityId:string;result:string}>({ query: ({activityId,result}) => ({url:`/admin/crm/aktiviteler/${activityId}`,method:'PATCH',body:{done:true,result}}), invalidatesTags: (_r,_e,{companyId}) => [...tag(companyId), { type: 'CrmTasks', id: 'LIST' }] }),
  }),
});
export const { useCompanyResearchListQuery, useCompanyDeskQuery, useCompanyGtipCandidatesQuery, useSaveCompanyProfileMutation, useSaveCompanySupplierMutation, useAddCompanyContactMutation, useEditCompanyContactMutation, useSaveCompanyWhatsappMutation, useAddCompanyResearchMutation, useSaveCompanyProductMutation, usePlanCompanyContactMutation, useAddCompanyActivityMutation, useCompleteCompanyActivityMutation } = crmCompanyDeskApi;
