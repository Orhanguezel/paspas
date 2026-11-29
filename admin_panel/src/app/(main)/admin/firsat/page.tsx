'use client';

import { useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCompanyDeskQuery } from '@/integrations/endpoints/admin/erp/crm_company_desk.endpoints';
import OpportunityBoard from './opportunity-board';
import TaskOutcome from '../crm/takip/task-outcome';
import { arrayMove } from '@dnd-kit/sortable';
import { useAdminMenuIdentity } from '../_components/sidebar/app-sidebar';
import {
  type CrmBoardPreference, useGetCrmBoardPreferenceQuery, useSaveCrmBoardPreferenceMutation,
} from '@/integrations/endpoints/admin/erp/crm_board_preference.endpoints';
import StageSettings from './stage-settings';
import { LayoutGrid, List, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  type CrmDeal, type CrmStage, useCrmPipelinesQuery, useCrmDealsQuery, useCrmDealQuery,
  useCrmCreateDealMutation, useCrmUpdateDealMutation, useCrmMoveDealMutation,
  useCrmLossReasonsQuery, useCrmDealActivitiesQuery, useCrmAddActivityMutation,
  useCrmCustomersForDealsQuery, useCrmCanManageStagesQuery,
} from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';

const validId = (value: string | null) => value && /^[0-9a-f-]{36}$/i.test(value) ? value : '';
const date = (value: string | null | undefined) => value ? new Date(value).toLocaleDateString('tr-TR') : '—';
const errorText = (error: unknown) => {
  const data = error && typeof error === 'object' && 'data' in error ? (error as { data?: { error?: { message?: string } } }).data : null;
  return data?.error?.message ?? 'İşlem tamamlanamadı.';
};

export default function FirsatPage() {
  const params = useSearchParams();
  const router = useRouter();
  const companyId = validId(params.get('firma'));
  const productInterestId = validId(params.get('urunIlgisi'));
  const linkedCreate = Boolean(companyId && productInterestId);
  const companyDesk = useCompanyDeskQuery(companyId, { skip: !linkedCreate });
  const interest = companyDesk.currentData?.products.find(product => product.id === productInterestId);
  const [view, setView] = useState<'pano' | 'liste'>('pano');
  const [query, setQuery] = useState('');
  const [stageFilter, setStageFilter] = useState('');
  const [showHidden, setShowHidden] = useState(false);
  const { user: { id: userId } } = useAdminMenuIdentity();
  const boardPreference = useGetCrmBoardPreferenceQuery(userId, { skip: !userId });
  const [saveBoardPreference] = useSaveCrmBoardPreferenceMutation();
  const [savingBoard, setSavingBoard] = useState(false);
  const writingBoard = useRef(false);
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(() => /^[0-9a-f-]{36}$/i.test(params.get('firsat') ?? '') ? params.get('firsat') : null);
  const [formOpen, setFormOpen] = useState(linkedCreate);
  const [editing, setEditing] = useState<CrmDeal | null>(null);
  const [pendingStage, setPendingStage] = useState<{ id: string; stage: CrmStage; expectedStageId: string } | null>(null);
  const [lossReason, setLossReason] = useState('');
  const [followupDate, setFollowupDate] = useState('');
  const [form, setForm] = useState({ title: '', musteriId: linkedCreate ? companyId : '', expectedCloseDate: '', source: '', stageId: '', nextAction: '', nextActionDate: '' });
  const { data: pipelines = [] } = useCrmPipelinesQuery();
  const { data, isLoading, isFetching, refetch } = useCrmDealsQuery({ limit: 500 });
  const { data: reasons = [] } = useCrmLossReasonsQuery();
  const { data: customers } = useCrmCustomersForDealsQuery();
  const [createDeal, createState] = useCrmCreateDealMutation();
  const [updateDeal, updateState] = useCrmUpdateDealMutation();
  const [moveDeal, moveState] = useCrmMoveDealMutation();
  const moving = useRef(false);
  const { data: stagePermission } = useCrmCanManageStagesQuery();
  const pipeline = pipelines[0];
  const stages = pipeline?.stages ?? [];
  const defaultStages = [...stages].sort((a, b) => Number(Boolean(a.is_won || a.is_lost)) - Number(Boolean(b.is_won || b.is_lost)) || a.sort - b.sort);
  const preference = boardPreference.currentData?.value ?? { order: [], hidden: [] };
  const positions = new Map(preference.order.map((id, index) => [id, index]));
  const orderedStages = defaultStages.sort((a, b) => (positions.get(a.id) ?? Infinity) - (positions.get(b.id) ?? Infinity));
  const hiddenCount = orderedStages.filter(stage => preference.hidden.includes(stage.id)).length;
  const activeStageFilter = stages.some(stage => stage.id === stageFilter) ? stageFilter : '';
  const boardStages = orderedStages.filter(stage =>
    activeStageFilter ? stage.id === activeStageFilter : showHidden || !preference.hidden.includes(stage.id));
  const deals = useMemo(() => (data?.items ?? []).filter(item =>
    (!activeStageFilter || item.stage_id === activeStageFilter) &&
    `${item.title} ${item.musteri_adi ?? ''}`.toLocaleLowerCase('tr').includes(query.toLocaleLowerCase('tr')) &&
    (!overdueOnly || Boolean(item.next_action_date && new Date(item.next_action_date) < new Date()))
  ), [data, query, overdueOnly, activeStageFilter]);

  const boardDisabled = !boardPreference.isSuccess || savingBoard;
  async function saveBoard(value: CrmBoardPreference) {
    if (boardDisabled || writingBoard.current) return;
    writingBoard.current = true;
    setSavingBoard(true);
    try {
      await saveBoardPreference(value).unwrap();
      await boardPreference.refetch().unwrap();
    } catch {
      toast.error('Pano tercihi kaydedilemedi.');
    } finally {
      writingBoard.current = false;
      setSavingBoard(false);
    }
  }

  function reorderStage(from: string, to: string) {
    const order = orderedStages.map(stage => stage.id);
    const source = order.indexOf(from);
    const target = order.indexOf(to);
    if (source < 0 || target < 0 || source === target) return;
    void saveBoard({ ...preference, order: arrayMove(order, source, target) });
  }

  function edit(deal?: CrmDeal) {
    setEditing(deal ?? null);
    setForm({ title: deal?.title ?? '', musteriId: deal?.musteri_id ?? '', expectedCloseDate: deal?.expected_close_date?.slice(0, 10) ?? '', source: deal?.source ?? '', stageId: deal?.stage_id ?? stages[0]?.id ?? '', nextAction: deal?.next_action ?? '', nextActionDate: deal?.next_action_date?.slice(0, 10) ?? '' });
    setFormOpen(true);
  }
  function closeForm() {
    setFormOpen(false);
    if (linkedCreate) router.replace('/admin/firsat', { scroll: false });
  }
  async function save() {
    if (linkedCreate && !editing && !interest) return toast.error('Bağlı ürün ilgisi doğrulanamadı.');
    if (!form.title.trim()) return toast.error('Fırsat başlığı gerekli.');
    try {
      const body = { title: form.title.trim(), musteriId: form.musteriId || null, expectedCloseDate: form.expectedCloseDate || null, source: form.source || null, nextAction: form.nextAction || null, nextActionDate: form.nextActionDate || null };
      if (editing) await updateDeal({ id: editing.id, body }).unwrap();
      else await createDeal({ ...body, stageId: form.stageId || stages.find(stage => !stage.is_won && !stage.is_lost && !stage.is_postponed)?.id, ...(linkedCreate ? { productInterestId } : {}) }).unwrap();
      closeForm(); toast.success('Fırsat kaydedildi.');
    } catch (error) { toast.error(errorText(error)); }
  }
  async function persistMove(id: string, stage: CrmStage, expectedStageId: string, fields?: { lostReasonId?: string; nextActionDate?: string }) {
    if (moving.current) return false;
    moving.current = true;
    try {
      await moveDeal({ id, stageId: stage.id, expectedStageId, ...fields }).unwrap();
      toast.success('Aşama güncellendi.');
      return true;
    } catch (error) {
      toast.error(errorText(error) === 'firsat_asamasi_degisti' ? 'Aşama başka bir oturumda değiştirildi. Pano yenilendi.' : 'Aşama güncellenemedi. Kart mevcut aşamasında kaldı.');
      void refetch();
      return false;
    } finally { moving.current = false; }
  }

  function changeStage(id: string, stage: CrmStage, stageId?: string) {
    const expectedStageId = stageId ?? data?.items.find(deal => deal.id === id)?.stage_id;
    if (!expectedStageId || expectedStageId === stage.id || moving.current) return;
    if (stage.is_lost || stage.is_postponed) {
      setLossReason('');
      setFollowupDate('');
      setPendingStage({ id, stage, expectedStageId });
      return;
    }
    void persistMove(id, stage, expectedStageId);
  }

  async function confirmLoss() {
    if (!pendingStage || (pendingStage.stage.is_lost && !lossReason)) return toast.error('Kaybetme nedeni seçin.');
    if (pendingStage.stage.is_postponed && !followupDate) return toast.error('Takip tarihi seçin.');
    const saved = await persistMove(pendingStage.id, pendingStage.stage, pendingStage.expectedStageId, {
      lostReasonId: pendingStage.stage.is_lost ? lossReason : undefined,
      nextActionDate: pendingStage.stage.is_postponed ? followupDate : undefined,
    });
    if (saved) setPendingStage(null);
  }
  return <main className="space-y-5 text-foreground">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <h1 className="text-2xl font-semibold">Satış Fırsatları</h1>
      <div className="flex flex-wrap gap-2">
        {pipeline && <StageSettings pipeline={pipeline} canManage={Boolean(stagePermission?.allowed)} board={{
          stages: orderedStages, hidden: preference.hidden, disabled: boardDisabled,
          status: boardPreference.isError ? 'Pano tercihi okunamadı. Sayfayı yenileyin.' : savingBoard ? 'Kaydediliyor…' : undefined,
          onVisibility: id => void saveBoard({ ...preference, hidden: preference.hidden.includes(id)
            ? preference.hidden.filter(item => item !== id) : [...preference.hidden, id] }),
          onReorder: reorderStage,
          onReset: () => { setShowHidden(false); setStageFilter(''); void saveBoard({ order: [], hidden: [] }); },
        }} />}
        <button onClick={() => edit()} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground"><Plus size={16} /> Yeni fırsat</button>
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card text-card-foreground p-3 shadow-sm">
      <div className="flex rounded-xl border p-0.5"><button onClick={() => setView('pano')} className={`inline-flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-bold ${view === 'pano' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'}`}><LayoutGrid size={14} /> Pano</button><button onClick={() => setView('liste')} className={`inline-flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-bold ${view === 'liste' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'}`}><List size={14} /> Liste</button></div>
      <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Fırsat veya firma ara" className="min-w-48 flex-1 rounded-xl border border-border px-3 py-2 text-sm" />
      <select aria-label="Aşama filtresi" value={activeStageFilter} onChange={event => setStageFilter(event.target.value)}
        className="min-h-9 rounded-lg border bg-background px-2 text-sm">
        <option value="">Tüm aşamalar</option>
        {orderedStages.map(stage => <option key={stage.id} value={stage.id}>{stage.name}</option>)}
      </select>
      {view === 'pano' && hiddenCount > 0 && <button type="button" aria-pressed={showHidden} onClick={() => { setStageFilter(''); setShowHidden(value => !value); }}
        className="rounded-lg border px-3 py-2 text-xs font-semibold">{showHidden ? 'Gizli aşamaları kapat' : 'Gizli aşamaları göster'} ({hiddenCount})</button>}
      <button onClick={() => setOverdueOnly((value) => !value)} className={`rounded-xl border px-3 py-2 text-xs font-bold ${overdueOnly ? "border-indigo-600 bg-accent text-accent-foreground" : "border-border"}`}>Takibi geçenler</button>
      <button onClick={() => refetch()} className="rounded-xl border border-border px-3 py-2 text-xs font-bold">{isFetching ? 'Yenileniyor…' : 'Yenile'}</button>
    </div>
    {isLoading ? <p role="status">Fırsatlar yükleniyor…</p> : view === 'pano' ? (
      boardStages.length ? <OpportunityBoard stages={boardStages} deals={deals} busy={moveState.isLoading || Boolean(pendingStage)}
        reorderDisabled={boardDisabled || Boolean(activeStageFilter)} onOpen={setSelectedId} onMove={changeStage} onReorderStage={reorderStage} />
        : <p role="status" className="rounded-lg border p-4 text-sm text-muted-foreground">Panoda gösterilen aşama yok.</p>
    ) : (
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[var(--panel-appearance-min-w-1390b0738)] text-left text-sm">
          <thead className="bg-muted text-muted-foreground"><tr>{['Fırsat', 'Firma', 'Aşama', 'Sonraki adım', 'Takip tarihi'].map(label => <th key={label} className="p-3">{label}</th>)}</tr></thead>
          <tbody>{deals.map(deal => (
            <tr key={deal.id} className="border-t">
              <td className="p-3"><button className="font-medium underline-offset-4 hover:underline" onClick={() => setSelectedId(deal.id)}>{deal.title}</button></td>
              <td className="p-3">{deal.musteri_adi || '—'}</td><td className="p-3">{deal.stage_name}</td>
              <td className="p-3">{deal.next_action || '—'}</td><td className="p-3">{date(deal.next_action_date)}</td>
            </tr>
          ))}</tbody>
        </table>
        {!deals.length && <p className="p-6 text-center text-muted-foreground">Fırsat bulunamadı.</p>}
      </div>
    )}
    {selectedId && <DealDrawer id={selectedId} stages={stages} onClose={() => setSelectedId(null)} onEdit={(deal) => { setSelectedId(null); edit(deal); }} onStage={changeStage} />}
    {formOpen && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/[var(--panel-appearance-color-opacity-28fdae8de)] p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) closeForm(); }}><section role="dialog" aria-modal="true" aria-label="Fırsat formu" className="w-full max-w-xl rounded-2xl bg-card text-card-foreground p-5 shadow-2xl"><div className="mb-4 flex justify-between"><h2 className="text-lg font-black">{editing ? 'Fırsatı düzenle' : 'Yeni fırsat'}</h2><button onClick={closeForm} aria-label="Kapat"><X size={20} /></button></div><div className="grid gap-3 sm:grid-cols-2"><label className="sm:col-span-2 text-xs font-bold">Başlık<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 w-full rounded-lg border p-2.5 text-sm" /></label><label className="sm:col-span-2 text-xs font-bold">Firma<select value={form.musteriId} disabled={(linkedCreate && !editing) || Boolean(editing?.company_product_interest_id)} onChange={(e) => setForm({ ...form, musteriId: e.target.value })} className="mt-1 w-full rounded-lg border p-2.5 text-sm"><option value="">Firma seçin</option>{linkedCreate && companyDesk.currentData && !customers?.items.some(item => item.id === companyId) && <option value={companyId}>{companyDesk.currentData.company.ad}</option>}{customers?.items?.map((c) => <option key={c.id} value={c.id}>{c.ad}</option>)}</select></label>{linkedCreate && !editing && <p className="text-sm">{interest ? `Ürün grubu ${interest.product_group}` : 'Bağlı ürün ilgisi yükleniyor…'}</p>}<label className="text-xs font-bold">Beklenen kapanış<input type="date" value={form.expectedCloseDate} onChange={(e) => setForm({ ...form, expectedCloseDate: e.target.value })} className="mt-1 w-full rounded-lg border p-2.5 text-sm" /></label>{!editing && <label className="text-xs font-bold">Aşama<select value={form.stageId} onChange={(e) => setForm({ ...form, stageId: e.target.value })} className="mt-1 w-full rounded-lg border p-2.5 text-sm">{stages.filter((s) => !s.is_won && !s.is_lost && !s.is_postponed).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}<label className="sm:col-span-2 text-xs font-bold">Kaynak<input value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} className="mt-1 w-full rounded-lg border p-2.5 text-sm" /></label><label className="sm:col-span-2 text-xs font-bold">Sıradaki adım<input value={form.nextAction} onChange={(e) => setForm({ ...form, nextAction: e.target.value })} className="mt-1 w-full rounded-lg border p-2.5 text-sm" /></label><label className="sm:col-span-2 text-xs font-bold">Sıradaki adım tarihi<input type="date" value={form.nextActionDate} onChange={(e) => setForm({ ...form, nextActionDate: e.target.value })} className="mt-1 w-full rounded-lg border p-2.5 text-sm" /></label></div><div className="mt-5 flex justify-end gap-2"><button onClick={closeForm} className="rounded-lg border px-4 py-2 text-sm">Vazgeç</button><button onClick={() => void save()} disabled={createState.isLoading || updateState.isLoading || (linkedCreate && !editing && !interest)} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-bold text-white">Kaydet</button></div></section></div>}
    {pendingStage && <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/[var(--panel-appearance-color-opacity-28fdae8de)] p-4"><section role="dialog" aria-modal="true" aria-label="Aşama değişikliği" className="w-full max-w-md rounded-2xl bg-card text-card-foreground p-5"><h2 className="text-lg font-black">{pendingStage.stage.is_lost ? "Kaybetme nedeni" : "Takip tarihi"}</h2>{pendingStage.stage.is_lost ? <><p className="mt-1 text-sm text-muted-foreground">Kaybedildi aşamasına geçmek için neden seçin.</p><select value={lossReason} onChange={(e) => setLossReason(e.target.value)} className="mt-4 w-full rounded-lg border p-2.5"><option value="">Neden seçin</option>{reasons.map((reason) => <option key={reason.id} value={reason.id}>{reason.name}</option>)}</select></> : <><p className="mt-1 text-sm text-muted-foreground">Ertelenen fırsat için takip tarihi seçin.</p><input type="date" value={followupDate} onChange={(e) => setFollowupDate(e.target.value)} className="mt-4 w-full rounded-lg border p-2.5" /></>}<div className="mt-4 flex justify-end gap-2"><button onClick={() => setPendingStage(null)} className="rounded-lg border px-4 py-2 text-sm">Vazgeç</button><button disabled={moveState.isLoading} onClick={() => void confirmLoss()} className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-bold text-white">Kaydet</button></div></section></div>}
  </main>;
}

function DealDrawer({ id, stages, onClose, onEdit, onStage }: { id: string; stages: CrmStage[]; onClose: () => void; onEdit: (deal: CrmDeal) => void; onStage: (id: string, stage: CrmStage, stageId?: string) => void }) {
  const { data: deal } = useCrmDealQuery(id);
  const { data: activities = [] } = useCrmDealActivitiesQuery(id);
  const [activityType, setActivityType] = useState('note');
  const [activityText, setActivityText] = useState('');
  const [addActivity, state] = useCrmAddActivityMutation();
  async function add() { if (!activityText.trim()) return; try { await addActivity({ id, type: activityType, subject: activityText.trim() }).unwrap(); setActivityText(''); toast.success('Aktivite eklendi.'); } catch (error) { toast.error(errorText(error)); } }
  return <div className="fixed inset-0 z-[90] bg-slate-950/[var(--panel-appearance-color-opacity-28fdae8de)]" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><aside role="dialog" aria-modal="true" aria-label="Fırsat detayı" className="absolute inset-y-0 right-0 w-full max-w-[var(--panel-appearance-max-w-c7840f3f0)] overflow-y-auto bg-muted p-4 shadow-2xl sm:p-6"><div className="mb-4 flex justify-between"><h2 className="text-xl font-black">Fırsat detayı</h2><button onClick={onClose} aria-label="Kapat" className="rounded-lg border bg-card text-card-foreground p-2"><X size={18} /></button></div>{deal && <><section className="rounded-2xl border bg-card text-card-foreground p-5"><div className="flex justify-between gap-3"><div><h3 className="text-lg font-black">{deal.title}</h3><p className="text-sm text-muted-foreground">{deal.musteri_adi || 'Firma belirtilmedi'}</p></div><button onClick={() => onEdit(deal)} className="self-start rounded-lg border px-3 py-2 text-xs font-bold">Düzenle</button></div><div className="mt-4 grid gap-3 text-sm sm:grid-cols-2"><p><span className="text-muted-foreground">Kapanış</span><br /><strong>{date(deal.expected_close_date)}</strong></p><p><span className="text-muted-foreground">Kaynak</span><br /><strong>{deal.source || '—'}</strong></p><p><span className="text-muted-foreground">Sıradaki adım</span><br /><strong>{deal.next_action || '—'}</strong></p><p><span className="text-muted-foreground">Takip tarihi</span><br /><strong>{date(deal.next_action_date)}</strong></p></div><label className="mt-4 block text-xs font-bold">Aşamayı değiştir<select value={deal.stage_id} onChange={(e) => { const stage = stages.find((s) => s.id === e.target.value); if (stage) onStage(id, stage, deal.stage_id); }} className="mt-1 w-full rounded-lg border p-2.5 text-sm">{stages.map((stage) => <option key={stage.id} value={stage.id}>{stage.name}</option>)}</select></label>{deal.lost_reason && <p className="mt-3 text-xs text-rose-700">Kaybetme nedeni: {deal.lost_reason}</p>}</section><section className="mt-4 rounded-2xl border bg-card text-card-foreground p-5"><h3 className="font-black">Aktiviteler</h3><div className="mt-3 flex gap-2"><select value={activityType} onChange={(e) => setActivityType(e.target.value)} className="rounded-lg border p-2 text-xs">{[['note', 'Not'], ['call', 'Arama'], ['meeting', 'Görüşme'], ['email', 'E-posta'], ['whatsapp', 'WhatsApp'], ['task', 'Görev']].map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select><input value={activityText} onChange={(e) => setActivityText(e.target.value)} placeholder="Aktivite açıklaması" className="min-w-0 flex-1 rounded-lg border p-2 text-sm" /><button onClick={() => void add()} disabled={state.isLoading} className="rounded-lg bg-indigo-600 px-3 text-xs font-bold text-white">Ekle</button></div><div className="mt-4 space-y-2">{activities.map((item) => <article key={item.id} className="rounded-xl border bg-muted p-3"><div className="text-sm font-bold">{item.subject}</div><div className="text-xs text-muted-foreground">{item.interaction_kind === 'attempt' ? 'Temas denemesi' : item.type} · {date(item.created_at)}{item.owner_name ? ` · ${item.owner_name}` : ''}</div>{item.body && <p className="mt-1 text-sm">{item.body}</p>}{item.type === 'task' && <div className="mt-2"><TaskOutcome id={item.id} subject={item.subject} done={Boolean(item.done || item.task_resolution === 'cancelled')} /></div>}</article>)}{!activities.length && <p className="text-sm text-muted-foreground">Henüz aktivite yok.</p>}</div></section></>}</aside></div>;
}
