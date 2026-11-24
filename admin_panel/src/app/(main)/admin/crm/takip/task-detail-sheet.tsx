'use client';

import { useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Check, Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetBody, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
  useCrmAddTaskStepMutation, useCrmTaskDetailsQuery, useCrmTaskOwnersQuery, useCrmUpdateTaskMutation,
  useCrmUpdateTaskStepMutation, type CrmTask, type CrmTaskDetails, type CrmTaskPatch, type CrmTaskStep,
} from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';
import { TaskOutcomeContent, formatCrmDate } from './task-outcome';

function TaskFields({ task, canAssign }: Pick<CrmTaskDetails, 'task' | 'canAssign'>) {
  const [editing, setEditing] = useState(false);
  const [subject, setSubject] = useState(task.subject);
  const [body, setBody] = useState(task.body ?? '');
  const [owner, setOwner] = useState(task.owner_user_id ?? 'unassigned');
  const { data: owners, isError: ownersError, refetch } = useCrmTaskOwnersQuery(undefined, { skip: !canAssign });
  const [update, state] = useCrmUpdateTaskMutation();

  async function save(patch: CrmTaskPatch, message: string) {
    try {
      await update({ id: task.id, body: patch }).unwrap();
      toast.success(message);
      return true;
    } catch (error) {
      const status = error && typeof error === 'object' && 'status' in error ? error.status : null;
      toast.error(status === 422 ? 'Seçilen kullanıcı görev sorumlusu olarak atanamıyor.' : 'Görev değişiklikleri kaydedilemedi.');
      return false;
    }
  }

  return (
    <div className="space-y-5">
      <dl className="grid gap-3 rounded-lg border bg-muted p-3 text-sm sm:grid-cols-2">
        <div><dt className="text-muted-foreground">Takip tarihi</dt><dd>{formatCrmDate(task.due_at)}</dd></div>
        <div><dt className="text-muted-foreground">Sorumlu</dt><dd className="break-words">{task.owner_name || 'Sorumlu atanmamış'}</dd></div>
        {task.company_id && <div><dt className="text-muted-foreground">Firma</dt><dd><Link className="break-words underline" href={`/admin/crm?firma=${task.company_id}`}>{task.company_name || 'Firma kartını aç'}</Link></dd></div>}
        {task.ref_type === 'firsat' && task.ref_id && <div><dt className="text-muted-foreground">Satış fırsatı</dt><dd><Link className="break-words underline" href={`/admin/firsat?firsat=${task.ref_id}`}>{task.deal_title || 'Satış fırsatını aç'}</Link></dd></div>}
      </dl>

      {task.result && (
        <div className="space-y-1 rounded-lg border p-3 text-sm">
          <h3 className="font-semibold">Son kayıtlı sonuç</h3>
          <p className="whitespace-pre-wrap break-words">{task.result}</p>
        </div>
      )}

      <section className="space-y-3 rounded-lg border p-4" aria-label="Görev metni">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-semibold">Görev</h2>
          {!editing && (
            <Button type="button" variant="outline" size="sm" onClick={() => {
              setSubject(task.subject);
              setBody(task.body ?? '');
              setEditing(true);
            }}>
              <Pencil aria-hidden="true" /> Düzenle
            </Button>
          )}
        </div>

        {editing ? (
          <form className="space-y-3" onSubmit={async event => {
            event.preventDefault();
            const patch: CrmTaskPatch = {};
            if (subject.trim() !== task.subject) patch.subject = subject.trim();
            if (body.trim() !== (task.body ?? '').trim()) patch.body = body.trim() || null;
            if (subject.trim() && Object.keys(patch).length && await save(patch, 'Görev detayları kaydedildi.')) setEditing(false);
          }}>
            <div className="space-y-1">
              <Label htmlFor="crm-task-subject">Görev başlığı</Label>
              <Textarea id="crm-task-subject" value={subject} onChange={event => setSubject(event.target.value)} required maxLength={255} rows={2} disabled={state.isLoading} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="crm-task-body">Açıklama</Label>
              <Textarea id="crm-task-body" value={body} onChange={event => setBody(event.target.value)} rows={4} maxLength={5000} disabled={state.isLoading} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setEditing(false)} disabled={state.isLoading}>Vazgeç</Button>
              <Button type="submit" disabled={state.isLoading || !subject.trim() || (subject.trim() === task.subject && body.trim() === (task.body ?? '').trim())}>Detayları kaydet</Button>
            </div>
          </form>
        ) : (
          <div className="space-y-2 text-sm">
            <p className="whitespace-pre-wrap break-words">{task.subject}</p>
            {task.body?.trim() && task.body.trim() !== task.subject.trim() && (
              <p className="whitespace-pre-wrap break-words text-muted-foreground">{task.body}</p>
            )}
          </div>
        )}
      </section>

      {canAssign && (
        <section className="space-y-2 border-t pt-4" aria-label="Görev ataması">
          <Label htmlFor="crm-task-owner">Görev sorumlusu</Label>
          {ownersError ? (
            <p className="text-sm text-muted-foreground" role="alert">
              Sorumlu listesi yüklenemedi. <Button variant="link" onClick={() => void refetch()}>Yeniden dene</Button>
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Select value={owner} onValueChange={setOwner} disabled={!owners || state.isLoading}>
                <SelectTrigger id="crm-task-owner" className="w-full flex-1">
                  <SelectValue placeholder="Sorumlu seçin" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unassigned">Atanmamış</SelectItem>
                  {task.owner_user_id && owners && !owners.some(candidate => candidate.id === task.owner_user_id) && (
                    <SelectItem value={task.owner_user_id} disabled>{task.owner_name || 'Mevcut sorumlu'}</SelectItem>
                  )}
                  {owners?.map(candidate => <SelectItem key={candidate.id} value={candidate.id}>{candidate.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button variant="outline" disabled={!owners || state.isLoading || owner === (task.owner_user_id ?? 'unassigned')}
                onClick={() => void save({ ownerUserId: owner === 'unassigned' ? null : owner }, 'Görev sorumlusu güncellendi.')}>
                Atamayı kaydet
              </Button>
            </div>
          )}
        </section>
      )}
    </div>
  );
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

function TaskDetails({ initial }: { initial: CrmTask }) {
  const { currentData, isError, refetch } = useCrmTaskDetailsQuery(initial.id);
  const task = currentData?.task ?? initial;

  return (
    <>
      <SheetHeader>
        <SheetTitle>{task.subject}</SheetTitle>
        <SheetDescription>CRM · Görev ve Takip</SheetDescription>
        <Badge variant="outline" className="self-start">{task.done ? 'Tamamlandı' : task.waiting_on_customer ? 'Müşteride' : 'Bizde'}</Badge>
      </SheetHeader>
      <SheetBody>
        {isError ? (
          <p className="text-sm" role="alert">Görev detayı yüklenemedi. <Button variant="link" onClick={() => void refetch()}>Yeniden dene</Button></p>
        ) : currentData ? (
          <Tabs defaultValue="details" className="gap-4">
            <TabsList aria-label="Görev bölümleri" className="w-full">
              <TabsTrigger value="details">Detaylar</TabsTrigger>
              <TabsTrigger value="steps">Adımlar ({currentData.steps.filter(step => step.completed_at).length}/{currentData.steps.length})</TabsTrigger>
              <TabsTrigger value="outcome">Sonuç ve takip</TabsTrigger>
            </TabsList>
            <TabsContent value="details" forceMount className="data-[state=inactive]:hidden"><TaskFields task={task} canAssign={currentData.canAssign} /></TabsContent>
            <TabsContent value="steps" forceMount className="data-[state=inactive]:hidden"><TaskSteps id={task.id} steps={currentData.steps} /></TabsContent>
            <TabsContent value="outcome" forceMount className="data-[state=inactive]:hidden"><TaskOutcomeContent id={task.id} done={Boolean(task.done)} /></TabsContent>
          </Tabs>
        ) : <p className="text-sm text-muted-foreground" role="status">Görev detayı yükleniyor…</p>}
      </SheetBody>
    </>
  );
}

export default function TaskDetailSheet({ task, open, onOpenChange, returnFocus }: {
  task?: CrmTask;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocus: () => HTMLElement | null;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent scroll="body" returnFocus={returnFocus}>
        {task && <TaskDetails key={task.id} initial={task} />}
      </SheetContent>
    </Sheet>
  );
}
