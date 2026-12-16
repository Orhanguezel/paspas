import { baseApi } from '@/integrations/baseApi';

export type CrmStage = { id: string; name: string; sort: number; probability: number; is_won: number; is_lost: number; is_postponed: number; renk: string | null };
export type CrmPipeline = { id: string; name: string; stages: CrmStage[]; archivedStages?: CrmStage[] };
export type StageLifecyclePreview = {
  action: 'delete' | 'archive' | 'restore';
  blocked: 'sistem_asamasi' | 'son_aktif_asama' | null;
  token: string;
  affectedCount: number;
  historicalCount: number;
  targets: { id: string; name: string }[];
};
export type CrmDeal = {
  id: string; pipeline_id: string; stage_id: string; title: string; status: string;
  amount: number; currency: string; probability: number | null; expected_close_date: string | null;
  owner_user_id: string | null; musteri_id: string | null; musteri_adi: string | null;
  stage_name: string; stage_color: string | null; source: string | null;
  lost_reason: string | null; lost_reason_id?: string | null; lost_description?: string | null; closed_at?: string | null; created_at: string; updated_at: string;
  next_action: string | null; next_action_date: string | null;
  company_product_interest_id: string | null; product_group: string | null;
};
export type CrmActivity = { id: string; type: string; subject: string; body: string | null; created_at: string; owner_name?: string;
  done?: number; task_resolution?: TaskResolution | null; interaction_kind?: string | null; occurred_at?: string | null; contact_name?: string | null;
  channel?: ContactChannel | null; result?: string | null; source_task_id?: string | null;
};
export type DealClosingInput = { lostReasonId?: string; nextActionDate?: string; closedDate?: string;
  lostDescription?: string | null; cancelTaskIds?: string[]; followup?: { subject: string; date: string };
};
export type CrmActivityInput = { id: string; refType?: 'musteri' | 'firsat'; type: 'note' | 'task' | ContactChannel; subject: string;
  requestId?: string; body?: string; result?: string; dueAt?: string;
  contact?: { contactId: string | null; channel: ContactChannel; topic: string | null; occurredAt: string; kind: 'contact' | 'attempt' };
  plan?: { contactId: string | null; channel: ContactChannel | null };
};
export type TaskView = 'today' | 'overdue' | 'upcoming' | 'waiting' | 'unscheduled' | 'all';
export type CrmTask = CrmActivity & {
  ref_type: string | null; ref_id: string | null; company_id: string | null; company_name: string | null;
  deal_title: string | null; due_at: string | null; done: number; result: string | null; waiting_on_customer: number;
  owner_user_id: string | null; contact_name?: string | null; channel?: ContactChannel | null; topic?: string | null;
  date_only?: number; needs_clarification?: number; original_subject?: string | null;
};
export type CrmTaskStep = { id: string; title: string; completed_at: string | null };
export type CrmTaskDetails = { task: CrmTask; steps: CrmTaskStep[]; canAssign: boolean };
export type CrmTaskPatch = { subject?: string; body?: string | null; ownerUserId?: string | null; dueAt?: string | null };
export type TaskResolution = 'completed' | 'rescheduled' | 'no_response' | 'cancelled';
export type CrmTaskOutcome = { id: string; outcome: TaskResolution; kept_open?: number; result: string; previous_due_at: string | null; next_due_at: string | null; previous_due_date_only?: number | null; next_due_date_only?: number | null; occurred_at: string | null; created_at: string };
export const contactChannels = { call: 'Telefon', meeting: 'Toplantı', email: 'E-posta', whatsapp: 'WhatsApp' } as const;
export type ContactChannel = keyof typeof contactChannels;
export type CrmContactPlan = { subject: string; plannedAt: string | null; topic: string | null; channel: ContactChannel | null; hasCompany: boolean;
  contactId: string | null; contacts: { id: string; name: string }[];
};
export type CrmTaskOutcomeInput = {
  outcome: TaskResolution; result: string; requestId: string; nextDueAt?: string; waitingOnCustomer?: boolean; occurredAt?: string; keepOpen?: boolean;
  actualContact?: { contactId: string | null; topic: string | null; channel: ContactChannel; subject: string; occurredAt: string; details?: string };
  nextTask?: { subject: string; dueAt?: string; contactId?: string | null; channel?: ContactChannel; waitingOnCustomer: boolean };
};
export type CrmLossReason = { id: string; name: string };

const root = '/admin/crm';
export type CrmCommunication = {
  id: string;
  channel: 'email' | 'whatsapp' | 'phone' | 'manual';
  direction: 'incoming' | 'outgoing';
  subject: string | null;
  body: string | null;
  recipient: string | null;
  sender?: string | null;
  customer_id?: string | null;
  cc?: string[] | null;
  attachment_names?: string[] | null;
  status: 'logged' | 'sent' | 'failed';
  occurred_at: string;
};
export const crmFirsatlarApi = baseApi.enhanceEndpoints({ addTagTypes: ['CrmTasks', 'CrmCompanyDesk'] }).injectEndpoints({
  endpoints: (b) => ({
    crmPipelines: b.query<CrmPipeline[], void>({ query: () => `${root}/pipelines`, providesTags: [{ type: 'Firsatlar', id: 'PIPELINES' }] }),
    crmCanManageStages: b.query<{ allowed: boolean }, void>({ query: () => `${root}/asamalar/yonetim` }),
    crmAddStage: b.mutation<CrmStage, { pipelineId: string; name: string }>({
      query: ({ pipelineId, name }) => ({ url: `${root}/pipelines/${pipelineId}/asamalar`, method: 'POST', body: { name } }),
      invalidatesTags: [{ type: 'Firsatlar', id: 'PIPELINES' }],
    }),
    crmRenameStage: b.mutation<CrmStage, { id: string; name: string }>({
      query: ({ id, name }) => ({ url: `${root}/asamalar/${id}`, method: 'PATCH', body: { name } }),
      invalidatesTags: [{ type: 'Firsatlar', id: 'PIPELINES' }, { type: 'Firsatlar', id: 'LIST' }, 'Firsat'],
    }),
    crmStageLifecyclePreview: b.query<StageLifecyclePreview,{ id: string; targetId?: string }>({
      query: ({ id,targetId }) => ({ url: `${root}/asamalar/${id}/durum-islemi`, params: { targetId } }),
      providesTags: [{ type: 'Firsatlar', id: 'PIPELINES' }],
    }),
    crmApplyStageLifecycle: b.mutation<{ action: StageLifecyclePreview['action']; movedCount: number },{ id: string; targetId?: string; token: string }>({
      query: ({ id, ...body }) => ({ url: `${root}/asamalar/${id}/durum-islemi`, method: 'POST', body }),
      invalidatesTags: [{ type: 'Firsatlar', id: 'PIPELINES' }, { type: 'Firsatlar', id: 'LIST' }, 'Firsat'],
    }),
    crmDeals: b.query<{ items: CrmDeal[]; total: number }, { q?: string; musteriId?: string; limit?: number; offset?: number; followupMissing?: boolean }>({
      query: (params) => ({ url: `${root}/firsatlar`, params: { limit: 500, ...params } }),
      transformResponse: (items: CrmDeal[], meta) => ({
        items,
        total: Number(meta?.response?.headers.get('x-total-count') ?? items.length),
      }),
      providesTags: [{ type: 'Firsatlar' as const, id: 'LIST' }],
    }),
    crmDeal: b.query<CrmDeal, string>({ query: (id) => `${root}/firsatlar/${id}`, providesTags: (_r, _e, id) => [{ type: 'Firsat' as const, id }] }),
    crmCreateDeal: b.mutation<CrmDeal, Record<string, unknown>>({
      query: (body) => ({ url: `${root}/firsatlar`, method: 'POST', body }),
      invalidatesTags: [{ type: 'Firsatlar' as const, id: 'LIST' }],
    }),
    crmUpdateDeal: b.mutation<CrmDeal, { id: string; body: Record<string, unknown> }>({
      query: ({ id, body }) => ({ url: `${root}/firsatlar/${id}`, method: 'PATCH', body }),
      invalidatesTags: (_r, _e, { id }) => [{ type: 'Firsatlar' as const, id: 'LIST' }, { type: 'Firsat' as const, id }],
    }),
    crmMoveDeal: b.mutation<CrmDeal, { id: string; stageId: string; expectedStageId?: string } & DealClosingInput>({
      query: ({ id, ...body }) => ({ url: `${root}/firsatlar/${id}/asama`, method: 'PATCH', body }),
      invalidatesTags: (_r, error, { id }) => error ? [] : ['CrmTasks', 'CrmCompanyDesk', 'FirsatAktiviteler', { type: 'Firsatlar', id: 'LIST' }, { type: 'Firsat', id }],
    }),
    crmTasks: b.query<{ items: CrmTask[]; total: number; counts?: Record<TaskView, number> }, { taskView: TaskView; offset: number; companyId?: string }>({
      query: ({ taskView, offset, companyId }) => ({ url: `${root}/aktiviteler`, params: { taskView, offset, limit: 30, ...(companyId ? { companyId } : {}) } }),
      transformResponse: (items: CrmTask[], meta) => {
        const counts = meta?.response?.headers.get('x-task-counts');
        return { items, total: Number(meta?.response?.headers.get('x-total-count') ?? items.length), counts: counts ? JSON.parse(counts) : undefined };
      },
      providesTags: [{ type: 'CrmTasks', id: 'LIST' }],
    }),
    crmTaskDetails: b.query<CrmTaskDetails, string>({
      query: id => `${root}/aktiviteler/${id}/gorev`,
      providesTags: (_r, _e, id) => [{ type: 'CrmTasks', id }],
    }),
    crmTaskOwners: b.query<Array<{ id: string; name: string }>, void>({
      query: () => `${root}/gorev-sorumlulari`,
    }),
    crmUpdateTask: b.mutation<void, { id: string; body: CrmTaskPatch }>({
      query: ({ id, body }) => ({ url: `${root}/aktiviteler/${id}/gorev`, method: 'PATCH', body }),
      invalidatesTags: (_r, error, { id }) => error ? [] : ['CrmCompanyDesk', 'FirsatAktiviteler', { type: 'CrmTasks', id: 'LIST' }, { type: 'CrmTasks', id }],
    }),
    crmAddTaskStep: b.mutation<void, { id: string; body: { id: string; title: string } }>({
      query: ({ id, body }) => ({ url: `${root}/aktiviteler/${id}/gorev/adimlar`, method: 'POST', body }),
      invalidatesTags: (_r, error, { id }) => error ? [] : [{ type: 'CrmTasks', id }],
    }),
    crmUpdateTaskStep: b.mutation<void, { id: string; stepId: string; body: { title?: string; completed?: boolean } }>({
      query: ({ id, stepId, body }) => ({ url: `${root}/aktiviteler/${id}/gorev/adimlar/${stepId}`, method: 'PATCH', body }),
      invalidatesTags: (_r, error, { id }) => error ? [] : [{ type: 'CrmTasks', id }],
    }),
    crmTaskContactPlan: b.query<CrmContactPlan | null, string>({
      query: id => `${root}/aktiviteler/${id}/temas-plani`,
      providesTags: (_r, _e, id) => [{ type: 'CrmTasks', id }],
    }),
    crmTaskOutcomes: b.query<CrmTaskOutcome[], string>({
      query: id => `${root}/aktiviteler/${id}/sonuclar`,
      providesTags: (_r, _e, id) => [{ type: 'CrmTasks', id }],
    }),
    crmRecordTaskOutcome: b.mutation<void, { id: string; body: CrmTaskOutcomeInput }>({
      query: ({ id, body }) => ({ url: `${root}/aktiviteler/${id}/sonuclar`, method: 'PATCH', body }),
      invalidatesTags: (_r, error, { id }) => error ? [] : ['CrmCompanyDesk', 'Firsatlar', 'FirsatAktiviteler', { type: 'CrmTasks', id: 'LIST' }, { type: 'CrmTasks', id }],
    }),
    crmLossReasons: b.query<CrmLossReason[], void>({ query: () => `${root}/kaybetme-nedenleri` }),
    crmDealActivities: b.query<CrmTask[], string>({
      query: (id) => ({ url: `${root}/aktiviteler`, params: { refType: 'firsat', refId: id } }),
      providesTags: (_r, _e, id) => [{ type: 'FirsatAktiviteler', id }],
    }),
    crmCompanyCommunications: b.query<CrmCommunication[], string>({
      query: (customerId) => ({ url: `${root}/iletisimler`, params: { customerId } }),
      providesTags: ['FirsatAktiviteler'],
    }),
    crmOpenTasks: b.query<CrmTask[], { id: string; refType: 'musteri' | 'firsat' }>({
      query: ({ id, refType }) => ({ url: `${root}/aktiviteler`, params: {
        ...(refType === 'musteri' ? { companyId: id } : { refType, refId: id }),
        type: 'task', done: 'false', limit: 500,
      } }),
      transformResponse: (items: CrmTask[]) => items.filter((item) => item.task_resolution !== 'cancelled')
        .sort((a, b) => (a.due_at ?? '\uffff').localeCompare(b.due_at ?? '\uffff') || a.created_at.localeCompare(b.created_at)),
      providesTags: (_r, _e, { id }) => [{ type: 'FirsatAktiviteler', id }, { type: 'CrmTasks', id: 'LIST' }],
    }),
    crmAddActivity: b.mutation<CrmActivity, CrmActivityInput>({
      query: ({ id, refType = 'firsat', ...body }) => ({ url: `${root}/aktiviteler`, method: 'POST', body: { ...body, refType, refId: id } }),
      invalidatesTags: (_r, error) => error ? [] : ['FirsatAktiviteler', 'CrmTasks', 'CrmCompanyDesk', 'Musteriler'],
    }),
    crmCustomersForDeals: b.query<{ items: Array<{ id: string; ad: string }> }, void>({
      query: () => '/admin/musteriler?tur=musteri&limit=500',
      transformResponse: (items: Array<{ id: string; ad: string }>) => ({ items }),
    }),
  }),
});

export const {
  useCrmTaskDetailsQuery, useCrmTaskOwnersQuery, useCrmUpdateTaskMutation, useCrmAddTaskStepMutation, useCrmUpdateTaskStepMutation,
  useCrmTasksQuery, useCrmTaskContactPlanQuery, useCrmTaskOutcomesQuery, useCrmRecordTaskOutcomeMutation,
  useCrmStageLifecyclePreviewQuery, useCrmApplyStageLifecycleMutation,
  useCrmCanManageStagesQuery, useCrmAddStageMutation, useCrmRenameStageMutation,
  useCrmPipelinesQuery, useCrmDealsQuery, useCrmDealQuery, useCrmCreateDealMutation,
  useCrmUpdateDealMutation, useCrmMoveDealMutation, useCrmLossReasonsQuery,
  useCrmDealActivitiesQuery, useCrmCompanyCommunicationsQuery, useCrmOpenTasksQuery, useCrmAddActivityMutation, useCrmCustomersForDealsQuery,
} = crmFirsatlarApi;
