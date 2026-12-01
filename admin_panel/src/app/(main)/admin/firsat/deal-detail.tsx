'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { getApiErrorMessage } from '@/integrations/api-error';
import { useCompanyDeskQuery } from '@/integrations/endpoints/admin/erp/crm_company_desk.endpoints';
import {
  useCrmDealActivitiesQuery, useCrmDealQuery, useCrmLossReasonsQuery, useCrmOpenTasksQuery, useCrmUpdateDealMutation,
  type CrmDeal, type CrmLossReason, type CrmStage, type DealClosingInput,
} from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';
import { CrmActivityForm, CrmActivityHistory, CrmOpenTaskList } from '../crm/workspace-activities';
import { formatCrmDate } from '../crm/takip/task-outcome';

const fieldClass = 'mt-1 block min-h-10 w-full rounded-md border bg-background px-2 text-sm';
const sectionClass = 'space-y-3 rounded-lg border p-4';
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul' }).format(new Date());

function ClosingFields({ lost, reasons, deal }: { lost: boolean; reasons: CrmLossReason[]; deal?: CrmDeal }) {
  const hasLegacyReason = deal?.lost_reason && !reasons.some((reason) => reason.id === deal.lost_reason_id);
  return <>
    {lost && <>
      <label className="block text-sm">Kaybetme nedeni
        <select required={!hasLegacyReason} className={fieldClass} name="lostReasonId" defaultValue={deal?.lost_reason_id ?? ''}>
          <option value="">{hasLegacyReason && !deal?.lost_reason_id ? deal?.lost_reason : 'Neden seçin'}</option>
          {hasLegacyReason && deal?.lost_reason_id && <option value={deal.lost_reason_id}>{deal.lost_reason}</option>}
          {reasons.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <label className="block text-sm">Açıklama<Textarea name="lostDescription" rows={4} maxLength={5000} defaultValue={deal?.lost_description ?? ''} /></label>
    </>}
    <label className="block text-sm">{lost ? 'Kaybedilme tarihi' : 'Kazanılma tarihi'}
      <Input name="closedDate" type="date" max={today()} defaultValue={deal ? deal.closed_at?.slice(0, 10) ?? '' : today()} required={!deal} />
    </label>
  </>;
}

function fields(data: FormData, lost: boolean): DealClosingInput {
  const string = (name: string) => String(data.get(name) ?? '').trim();
  return {
    ...(lost && string('lostReasonId') ? { lostReasonId: string('lostReasonId') } : {}),
    ...(lost ? { lostDescription: string('lostDescription') || null } : {}),
    ...(string('closedDate') ? { closedDate: string('closedDate') } : {}),
  };
}

export function DealStageDialog({ id, stage, busy, onClose, onApply }: {
  id: string; stage: CrmStage; busy: boolean; onClose: () => void;
  onApply: (value: DealClosingInput) => Promise<boolean>;
}) {
  const terminal = Boolean(stage.is_won || stage.is_lost);
  const lost = Boolean(stage.is_lost);
  const [followup, setFollowup] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const { currentData: deal } = useCrmDealQuery(id, { skip: !terminal });
  const { currentData: reasons = [] } = useCrmLossReasonsQuery(undefined, { skip: !lost });
  const { currentData: tasks, isError } = useCrmOpenTasksQuery({ id, refType: 'firsat' }, { skip: !terminal });
  const title = terminal ? (lost ? 'Fırsatı kaybedildi olarak kapat' : 'Fırsatı kazanıldı olarak kapat') : 'Fırsatı ertele';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const value = terminal ? {
      ...fields(data, lost), cancelTaskIds: selected,
      ...(followup ? { followup: { subject: String(data.get('followupSubject') ?? '').trim(), date: String(data.get('followupDate') ?? '') } } : {}),
    } : { nextActionDate: String(data.get('nextActionDate') ?? '') };
    if (await onApply(value)) onClose();
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>
        {terminal ? 'Kapanış bilgilerini ve açık görevleri kontrol edin.' : 'Fırsatı yeniden değerlendireceğiniz tarihi seçin.'}
      </DialogDescription></DialogHeader>
      <form className="space-y-4" onSubmit={(event) => void submit(event)}>
        {terminal ? <>
          <ClosingFields lost={lost} reasons={reasons} />
          <fieldset className="space-y-2 rounded-md border p-3">
            <legend className="px-1 text-sm font-medium">İptal edilecek görevler</legend>
            {isError ? <p role="alert" className="text-sm text-destructive">Açık görevler okunamadı.</p> : !tasks ? <p role="status">Görevler yükleniyor…</p>
              : tasks.length ? <>
                <p className="text-xs text-muted-foreground">Seçilmeyen görevler açık kalır.</p>
                {tasks.map((task) => <label key={task.id} className="flex items-start gap-2 text-sm">
                  <Checkbox checked={selected.includes(task.id)} onCheckedChange={(checked) => setSelected((value) =>
                    checked === true ? [...value, task.id] : value.filter((key) => key !== task.id))} />
                  <span>{task.subject} · {task.due_at ? formatCrmDate(task.due_at, Boolean(task.date_only)) : 'Tarih belirlenmedi'}</span>
                </label>)}
              </> : <p className="text-sm text-muted-foreground">Açık görev yok.</p>}
          </fieldset>
          {lost && deal?.musteri_id && <>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={followup} onCheckedChange={(checked) => setFollowup(checked === true)} /> İleride tekrar görüş
            </label>
            {followup && <div className="space-y-2">
              <label className="block text-sm">Firma takip görevi<Input name="followupSubject" required maxLength={255} /></label>
              <label className="block text-sm">Takip tarihi<Input name="followupDate" type="date" min={today()} required /></label>
            </div>}
          </>}
        </> : <label className="block text-sm">Takip tarihi<Input name="nextActionDate" type="date" required /></label>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Vazgeç</Button>
          <Button type="submit" disabled={busy || (terminal && !tasks)}>Kaydet</Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}

function EditClosing({ deal, onClose }: { deal: CrmDeal; onClose: () => void }) {
  const { currentData: reasons = [] } = useCrmLossReasonsQuery();
  const [update, { isLoading }] = useCrmUpdateDealMutation();
  return <Dialog open onOpenChange={(open) => { if (!open && !isLoading) onClose(); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>Kapanış bilgilerini düzenle</DialogTitle>
        <DialogDescription>Bu fırsatın kayıtlı kapanış bilgilerini güncelleyin.</DialogDescription>
      </DialogHeader>
      <form className="space-y-4" onSubmit={async (event) => {
        event.preventDefault();
        if (isLoading) return;
        const body = fields(new FormData(event.currentTarget), deal.status === 'lost');
        if (body.closedDate === deal.closed_at?.slice(0, 10)) delete body.closedDate;
        if (body.lostReasonId === deal.lost_reason_id) delete body.lostReasonId;
        if (body.lostDescription === (deal.lost_description ?? null)) delete body.lostDescription;
        try {
          if (Object.keys(body).length) await update({ id: deal.id, body }).unwrap();
          toast.success('Kapanış bilgisi kaydedildi.');
          onClose();
        } catch (error) {
          toast.error(getApiErrorMessage(error) ?? 'Kapanış bilgisi kaydedilemedi.');
        }
      }}>
        <ClosingFields lost={deal.status === 'lost'} reasons={reasons} deal={deal} />
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose} disabled={isLoading}>Vazgeç</Button>
          <Button type="submit" disabled={isLoading}>Kaydet</Button></div>
      </form>
    </DialogContent>
  </Dialog>;
}

export default function DealDrawer({ id, stages, onClose, onEdit, onStage }: {
  id: string; stages: CrmStage[]; onClose: () => void; onEdit: (deal: CrmDeal) => void;
  onStage: (id: string, stage: CrmStage, stageId?: string) => void;
}) {
  const { currentData: deal, isError } = useCrmDealQuery(id);
  const { currentData: tasks, isError: tasksError } = useCrmOpenTasksQuery({ id, refType: 'firsat' });
  const { currentData: history, isError: historyError } = useCrmDealActivitiesQuery(id);
  const companyId = deal?.musteri_id ?? '';
  const { currentData: company } = useCompanyDeskQuery(companyId, { skip: !companyId });
  const [dialog, setDialog] = useState<'closure' | 'task' | 'interaction' | null>(null);
  const next = tasks?.[0];
  const closed = deal?.status === 'won' || deal?.status === 'lost';

  return <Sheet open onOpenChange={(open) => { if (!open) onClose(); }}>
    <SheetContent scroll="body" className="sm:max-w-2xl">
      <SheetHeader><SheetTitle>Fırsat detayı</SheetTitle><SheetDescription>{deal?.title || 'Fırsat kaydı'}</SheetDescription></SheetHeader>
      <SheetBody className="space-y-4">
        {!deal && <p role={isError ? 'alert' : 'status'}>{isError ? 'Fırsat bilgileri yüklenemedi.' : 'Fırsat yükleniyor…'}</p>}
        {deal && <>
          <section className={sectionClass}>
            <div className="flex items-start justify-between gap-2">
              <div><h3 className="break-words text-lg font-semibold">{deal.title}</h3>
                {companyId && <Link className="text-sm text-primary underline" href={`/admin/crm?firma=${companyId}`}>{deal.musteri_adi}</Link>}
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => onEdit(deal)}>Düzenle</Button>
            </div>
            <label className="block text-sm">Aşama
              <select className={fieldClass} value={deal.stage_id} onChange={(event) => {
                const stage = stages.find((item) => item.id === event.target.value);
                if (stage) onStage(id, stage, deal.stage_id);
              }}>{stages.map((stage) => <option key={stage.id} value={stage.id}>{stage.name}</option>)}</select>
            </label>
            {next && <div className="text-sm"><p className="font-medium">Sıradaki görev</p><p>{next.subject} · {
              next.due_at && !next.needs_clarification ? formatCrmDate(next.due_at, Boolean(next.date_only)) : 'Tarih belirlenmedi'}</p></div>}
            {deal.expected_close_date && <p className="text-sm text-muted-foreground">Beklenen kapanış {formatCrmDate(deal.expected_close_date, true)}</p>}
          </section>
          {closed && <section className={sectionClass}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Kapanış bilgisi</h3>
              <Button type="button" variant="outline" size="sm" onClick={() => setDialog('closure')}>Kapanışı düzenle</Button>
            </div>
            {deal.closed_at && <p className="text-sm">{deal.status === 'lost' ? 'Kaybedilme tarihi' : 'Kazanılma tarihi'} {formatCrmDate(deal.closed_at, true)}</p>}
            {deal.lost_reason && <p className="text-sm">Kaybetme nedeni {deal.lost_reason}</p>}
            {deal.lost_description && <p className="whitespace-pre-wrap break-words text-sm">{deal.lost_description}</p>}
          </section>}
          <section className={sectionClass}>
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Açık görevler</h3>
              <Button type="button" size="sm" onClick={() => setDialog('task')}>Görev planla</Button></div>
            {tasks ? <CrmOpenTaskList tasks={tasks} /> : <p role={tasksError ? 'alert' : 'status'} className="text-sm">{tasksError ? 'Açık görevler yüklenemedi.' : 'Görevler yükleniyor…'}</p>}
          </section>
          <section className={sectionClass}>
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Görüşmeler ve Notlar</h3>
              <Button type="button" variant="outline" size="sm" onClick={() => setDialog('interaction')}>Görüşme kaydet</Button></div>
            {history ? <CrmActivityHistory items={history.filter((item) => item.type !== 'task' || item.done || item.task_resolution === 'cancelled')} />
              : <p role={historyError ? 'alert' : 'status'} className="text-sm">{historyError ? 'Geçmiş yüklenemedi.' : 'Geçmiş yükleniyor…'}</p>}
          </section>
        </>}
      </SheetBody>
      {deal && dialog === 'closure' && <EditClosing deal={deal} onClose={() => setDialog(null)} />}
      {(dialog === 'task' || dialog === 'interaction') && <CrmActivityForm target={{ id, refType: 'firsat' }}
        contacts={company?.contacts ?? []} mode={dialog} onClose={() => setDialog(null)} />}
    </SheetContent>
  </Sheet>;
}
