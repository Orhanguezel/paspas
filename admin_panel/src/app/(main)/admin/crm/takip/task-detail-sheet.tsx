'use client';

import { useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Check, Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetBody, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import {
  contactChannels, useCrmAddTaskStepMutation, useCrmTaskDetailsQuery, useCrmTaskOwnersQuery, useCrmUpdateTaskMutation,
  useCrmUpdateTaskStepMutation, type CrmTask, type CrmTaskDetails, type CrmTaskPatch, type CrmTaskStep,
} from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';
import CompanyMail from '../company-mail';
import { TaskOutcomeContent, formatCrmDate, taskDatePayload, taskInputDate, type TaskIntent } from './task-outcome';

function TaskFields({ task, canAssign, onSaved }: Pick<CrmTaskDetails, 'task' | 'canAssign'> & { onSaved: () => void }) {
  const { data: owners, isError: ownersError, refetch } = useCrmTaskOwnersQuery(undefined, { skip: !canAssign });
  const [update, state] = useCrmUpdateTaskMutation();
  const initialDate = task.needs_clarification ? '' : taskInputDate(task.due_at, Boolean(task.date_only));
  return <form className="space-y-3 rounded-lg border p-3" onSubmit={async event => {
    event.preventDefault();
    if (state.isLoading) return;
    const fields = new FormData(event.currentTarget);
    const subject = String(fields.get('subject') ?? '').trim();
    const body = String(fields.get('body') ?? '').trim();
    const owner = String(fields.get('owner') ?? '');
    const date = String(fields.get('date') ?? '');
    const time = String(fields.get('time') ?? '');
    const patch: CrmTaskPatch = {};
    if (subject !== task.subject) patch.subject = subject;
    if (body !== (task.body ?? '').trim()) patch.body = body || null;
    if (canAssign && owner && owner !== (task.owner_user_id ?? 'unassigned')) patch.ownerUserId = owner === 'unassigned' ? null : owner;
    if (date !== initialDate.slice(0, 10) || time !== initialDate.slice(11)) patch.dueAt = date ? taskDatePayload(date, time) : null;
    try {
      if (Object.keys(patch).length) await update({ id: task.id, body: patch }).unwrap();
      onSaved();
      toast.success('Görev bilgileri kaydedildi.');
    } catch {
      toast.error('Görev bilgileri kaydedilemedi.');
    }
  }}>
    <label className="block text-sm">Görev başlığı<Input name="subject" defaultValue={task.subject} required maxLength={255} /></label>
    {task.subject.length > 115 && <p className="text-xs text-muted-foreground">Kısa başlık önerisi: {compactTaskTitle(task.subject)}</p>}
    <label className="block text-sm">Açıklama<Textarea name="body" defaultValue={task.body ?? ''} rows={3} maxLength={5000} /></label>
    <div className="grid grid-cols-2 gap-2">
      <label className="text-sm">Planlanan tarih<Input name="date" type="date" defaultValue={initialDate.slice(0, 10)} /></label>
      <label className="text-sm">Saat (Türkiye saati)<Input name="time" type="time" defaultValue={initialDate.slice(11)} /></label>
    </div>
    {canAssign && <label className="block text-sm">Görev sorumlusu
      <select name="owner" defaultValue={task.owner_user_id ?? 'unassigned'} disabled={!owners}
        className="block min-h-10 w-full rounded-md border bg-background px-2">
        <option value="unassigned">Atanmamış</option>
        {task.owner_user_id && !owners?.some(candidate => candidate.id === task.owner_user_id) && <option value={task.owner_user_id}>{task.owner_name || 'Mevcut sorumlu'}</option>}
        {owners?.map(candidate => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
      </select>
    </label>}
    {ownersError && <p role="alert" className="text-sm">Sorumlu listesi yüklenemedi. <Button type="button" variant="link" onClick={() => void refetch()}>Yeniden dene</Button></p>}
    <div className="flex flex-wrap gap-2">
      <Button type="submit" disabled={state.isLoading}>Değişiklikleri kaydet</Button>
      <Button type="button" variant="outline" onClick={onSaved}>Kapat</Button>
    </div>
  </form>;
}

export function compactTaskTitle(subject: string) {
  if (subject.length <= 115) return subject;
  const firstSentence = subject.match(/^.{12,110}?[.!?](?=\s|$)/)?.[0];
  return firstSentence ?? subject.slice(0, 110).replace(/\s+\S*$/, '') + '…';
}

export function plannedTaskDate(task: CrmTask) {
  return !task.due_at || task.needs_clarification ? 'Tarih belirlenmedi' : formatCrmDate(task.due_at, Boolean(task.date_only));
}

export function taskStatus(task: CrmTask) {
  if (task.task_resolution === 'cancelled') return 'İptal edildi';
  if (task.task_resolution === 'no_response') return 'Yanıt alınamadı';
  if (task.done) return 'Tamamlandı';
  return task.waiting_on_customer ? 'Karşı tarafta' : 'Bizde';
}

function StepRow({ step, busy, update }: {
  step: CrmTaskStep;
  busy: boolean;
  update: (stepId: string, body: { title?: string; completed?: boolean }) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(step.title);
  const completed = Boolean(step.completed_at);

  async function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (title.trim() && await update(step.id, { title: title.trim() })) setEditing(false);
  }

  return (
    <li className="flex min-w-0 items-center gap-3 rounded-lg border p-3">
      <Checkbox checked={completed} disabled={busy} onCheckedChange={value => void update(step.id, { completed: value === true })}
        aria-label={step.title + (completed ? ' adımını yeniden aç' : ' adımını tamamla')} />
      {editing ? (
        <form onSubmit={rename} className="flex min-w-0 flex-1 items-center gap-2">
          <Input aria-label="Adım adı" autoFocus value={title} onChange={event => setTitle(event.target.value)} required maxLength={255} />
          <Button variant="outline" size="icon" type="submit" aria-label="Adım adını kaydet" disabled={busy || !title.trim()}>
            <Check aria-hidden="true" />
          </Button>
          <Button variant="ghost" type="button" disabled={busy} onClick={() => setEditing(false)}>Vazgeç</Button>
        </form>
      ) : (
        <>
          <span className={completed ? 'min-w-0 flex-1 break-words line-through text-muted-foreground' : 'min-w-0 flex-1 break-words'}>{step.title}</span>
          <Button type="button" variant="ghost" size="icon" aria-label={step.title + ' adımını düzenle'} disabled={busy} onClick={() => { setTitle(step.title); setEditing(true); }}>
            <Pencil aria-hidden="true" />
          </Button>
        </>
      )}
    </li>
  );
}

function TaskSteps({ id, steps }: { id: string; steps: CrmTaskStep[] }) {
  const [title, setTitle] = useState('');
  const retryId = useRef<string>(null);
  const [add, adding] = useCrmAddTaskStepMutation();
  const [change, changing] = useCrmUpdateTaskStepMutation();
  const busy = adding.isLoading || changing.isLoading;

  async function addStep(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !title.trim()) return;
    const stepId = retryId.current ?? (retryId.current = crypto.randomUUID());
    try {
      await add({ id, body: { id: stepId, title: title.trim() } }).unwrap();
      retryId.current = null;
      setTitle('');
    } catch {
      toast.error('Görev adımı eklenemedi.');
    }
  }

  async function update(stepId: string, body: { title?: string; completed?: boolean }) {
    try {
      await change({ id, stepId, body }).unwrap();
      return true;
    } catch {
      toast.error('Görev adımı güncellenemedi.');
      return false;
    }
  }

  return (
    <div className="space-y-3">
      <form className="flex flex-wrap items-center gap-2" onSubmit={addStep}>
        <Input aria-label="Yeni görev adımı" placeholder="Yapılacak adımı yazın" className="min-w-0 flex-1"
          value={title} onChange={event => { setTitle(event.target.value); retryId.current = null; }} required maxLength={255} disabled={busy} />
        <Button type="submit" variant="outline" disabled={busy || !title.trim()}><Plus aria-hidden="true" /> Adım ekle</Button>
      </form>
      {steps.length === 0 && <p className="text-sm text-muted-foreground">Bu göreve henüz adım eklenmedi.</p>}
      <ul className="space-y-2">{steps.map(step => <StepRow key={step.id} step={step} busy={busy} update={update} />)}</ul>
    </div>
  );
}

function TaskDetails({ id, initial, intent, close }: { id: string; initial?: CrmTask; intent: TaskIntent; close: () => void }) {
  const [mailOpen, setMailOpen] = useState(false);
  const [editing, setEditing] = useState(intent === 'edit');
  const { currentData, isError, refetch } = useCrmTaskDetailsQuery(id);
  const task = currentData?.task ?? initial;
  if (!task) return <>
    <SheetHeader><SheetTitle>Görev detayı</SheetTitle><SheetDescription>Bağlı görev ve takip sonucu</SheetDescription></SheetHeader>
    <SheetBody>{isError ? <p role="alert">Görev yüklenemedi. <Button variant="link" onClick={() => void refetch()}>Yeniden dene</Button></p>
      : <p role="status">Görev yükleniyor…</p>}</SheetBody>
  </>;
  const closed = Boolean(task.done || task.task_resolution === 'cancelled');

  return <>
    <SheetHeader>
      <SheetTitle className="break-words">{compactTaskTitle(task.subject)}</SheetTitle>
      <SheetDescription>Görev ve takip sonucu</SheetDescription>
    </SheetHeader>
    <SheetBody>
      {task.company_id && (!task.channel || task.channel === 'email') && (mailOpen
        ? <CompanyMail customerId={task.company_id} taskId={task.id} onClose={() => setMailOpen(false)} />
        : <Button type="button" size="sm" variant="outline" onClick={() => setMailOpen(true)}>Taslağı incele</Button>)}
      <div className="space-y-4">
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
          {task.company_id && <div><dt className="text-muted-foreground">Firma</dt><dd><Link className="break-words underline" href={`/admin/crm?firma=${task.company_id}`}>{task.company_name || 'Firma kartı'}</Link></dd></div>}
          {task.contact_name && <div><dt className="text-muted-foreground">Yetkili</dt><dd>{task.contact_name}</dd></div>}
          <div><dt className="text-muted-foreground">Planlanan tarih</dt><dd>{plannedTaskDate(task)}</dd></div>
          {task.channel && <div><dt className="text-muted-foreground">Kanal</dt><dd>{contactChannels[task.channel]}</dd></div>}
          <div><dt className="text-muted-foreground">Sorumlu</dt><dd>{task.owner_name || 'Atanmamış'}</dd></div>
          <div><dt className="text-muted-foreground">Sıra kimde</dt><dd><Badge variant="outline">{taskStatus(task)}</Badge></dd></div>
          {task.topic && <div className="col-span-2"><dt className="text-muted-foreground">Konu</dt><dd className="break-words">{task.topic}</dd></div>}
          {task.ref_type === 'firsat' && task.ref_id && <div className="col-span-2"><dt className="text-muted-foreground">Satış fırsatı</dt><dd><Link className="break-words underline" href={`/admin/firsat?firsat=${task.ref_id}`}>{task.deal_title || 'Fırsatı aç'}</Link></dd></div>}
        </dl>
        {task.needs_clarification ? <p className="rounded-md bg-muted p-2 text-sm">Görev netleştirilmeli. Planlanan tarihi düzenleyebilirsiniz.</p> : null}
        {isError ? (
          <p className="text-sm" role="alert">Görev detayı yüklenemedi. <Button variant="link" onClick={() => void refetch()}>Yeniden dene</Button></p>
        ) : currentData ? <>
          {!closed && (editing
            ? <TaskFields task={task} canAssign={currentData.canAssign} onSaved={() => setEditing(false)} />
            : <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}><Pencil aria-hidden="true" /> Düzenle</Button>)}
          <TaskOutcomeContent id={task.id} done={closed} intent={intent} waiting={Boolean(task.waiting_on_customer)} onSaved={close} />
          <details className="rounded-md border p-3">
            <summary className="cursor-pointer text-sm font-medium">{currentData.steps.length ? `Kontrol listesi (${currentData.steps.filter(step => step.completed_at).length}/${currentData.steps.length})` : 'Kontrol listesi ekle'}</summary>
            <div className="mt-3"><TaskSteps id={task.id} steps={currentData.steps} /></div>
          </details>
        </> : <p className="text-sm text-muted-foreground" role="status">Görev detayı yükleniyor…</p>}
        <details className="rounded-md border p-3">
          <summary className="cursor-pointer text-sm font-medium">Açıklama ve kaynak</summary>
          <div className="mt-2 space-y-2 break-words text-sm">
            {(task.original_subject || task.subject !== compactTaskTitle(task.subject)) && <p>{task.original_subject ?? task.subject}</p>}
            {task.body && task.body !== task.subject && <p className="whitespace-pre-wrap">{task.body}</p>}
            <p className="text-muted-foreground">Oluşturma / aktarım {formatCrmDate(task.created_at)}</p>
            {task.needs_clarification && task.due_at && <p>Kaynak tarih {formatCrmDate(task.due_at, Boolean(task.date_only))}</p>}
            {task.result && <p>{task.result}</p>}
          </div>
        </details>
      </div>
    </SheetBody>
  </>;
}

export default function TaskDetailSheet({ task, taskId = task?.id, intent, open, onOpenChange, returnFocus }: {
  taskId?: string;
  task?: CrmTask;
  intent: TaskIntent;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocus: () => HTMLElement | null;
}) {
  return <Sheet open={open} onOpenChange={onOpenChange}>
    <SheetContent scroll="body" returnFocus={returnFocus}>
      {taskId && open && <TaskDetails key={taskId + intent} id={taskId} initial={task} intent={intent} close={() => onOpenChange(false)} />}
    </SheetContent>
  </Sheet>;
}
