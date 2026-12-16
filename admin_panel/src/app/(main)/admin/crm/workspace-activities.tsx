'use client';

import { useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { getApiErrorMessage } from '@/integrations/api-error';
import {
  contactChannels, useCrmAddActivityMutation, type ContactChannel, type CrmActivity, type CrmCommunication, type CrmDeal, type CrmTask,
} from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';
import TaskDetailSheet from './takip/task-detail-sheet';
import { ContactRecordFields } from './contact-record-fields';
import { formatCrmDate, parseCrmDate, taskDatePayload, type TaskIntent } from './takip/task-outcome';

type Context = { id: string; refType: 'musteri' | 'firsat' };
type Person = { id: string; name: string };
const fieldClass = 'mt-1 block min-h-10 w-full rounded-md border bg-background px-2 text-sm';

export function CrmActivityForm({ target, contacts, opportunities, companyName, mode, initialKind = 'note', onClose }: {
  target: Context; contacts: Person[]; opportunities?: CrmDeal[]; companyName?: string; mode: 'task' | 'interaction'; onClose: () => void;
  initialKind?: 'note' | 'contact';
}) {
  const [kind, setKind] = useState<'note' | 'contact' | 'attempt'>(initialKind);
  const [save, { isLoading }] = useCrmAddActivityMutation();
  const request = useRef<string | null>(null);
  const saving = useRef(false);
  const task = mode === 'task';
  const heading = task ? 'Görev planla' : 'İletişim kaydet';
  const hasContact = !task && kind !== 'note';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    const values = new FormData(event.currentTarget);
    const text = (key: string) => String(values.get(key) ?? '').trim();
    const subject = text('subject');
    const selectedChannel = text('channel') as ContactChannel | '';
    if (!subject || (hasContact && (!selectedChannel || !text('occurredAt')))) return;
    const contactId = text('contactId') || null;
    saving.current = true;
    try {
      await save({
        ...(task && text('deal') ? { id: text('deal'), refType: 'firsat' as const } : target), requestId: request.current ?? (request.current = crypto.randomUUID()),
        type: task ? 'task' : hasContact && selectedChannel ? selectedChannel : 'note', subject, body: text('body') || undefined,
        result: hasContact ? text('result') || undefined : undefined,
        dueAt: task && text('date') ? taskDatePayload(text('date'), text('time')) : undefined,
        plan: task && (selectedChannel || contactId) ? { contactId, channel: selectedChannel || null } : undefined,
        contact: hasContact && selectedChannel ? {
          kind, channel: selectedChannel, contactId, topic: text('topic') || null, occurredAt: new Date(text('occurredAt') + ':00+03:00').toISOString(),
        } : undefined,
      }).unwrap();
      toast.success(task ? 'Görev kaydedildi.' : 'Kayıt eklendi.');
      onClose();
    } catch (error) {
      toast.error(getApiErrorMessage(error) ?? 'Kayıt eklenemedi.');
    } finally { saving.current = false; }
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !saving.current) onClose(); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>{heading}</DialogTitle><DialogDescription>
        {companyName ?? (task ? 'İşi ve varsa planlanan tarihi girin.' : 'İç not, görüşme veya temas denemesi ekleyin.')}
      </DialogDescription></DialogHeader>
      <form className="space-y-3" onSubmit={(event) => void submit(event)} onChange={() => { request.current = null; }}>
        {!task && <label className="block text-sm">Kayıt türü
          <select className={fieldClass} value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>
            <option value="note">İç not</option><option value="contact">Karşılıklı görüşme</option><option value="attempt">Temas denemesi</option>
          </select>
        </label>}
        {hasContact ? <ContactRecordFields contacts={contacts} attempted={kind === 'attempt'} /> : <>
          <label className="block text-sm">{task ? 'Görev başlığı' : 'Başlık'}<Input name="subject" required maxLength={255} /></label>
          <label className="block text-sm">Açıklama<Textarea name="body" maxLength={5000} rows={4} /></label>
        </>}
        {task && <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-sm">Kanal
            <select className={fieldClass} name="channel" defaultValue="">
              <option value="">Seçin</option>{Object.entries(contactChannels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label className="text-sm">Kişi
            <select className={fieldClass} name="contactId" defaultValue="">
              <option value="">Genel</option>{contacts.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
            </select>
          </label>
        </div>}
        {task && opportunities?.length ? <label className="block text-sm">Bağlı fırsat
          <select name="deal" className={fieldClass}><option value="">Firma takibi</option>
            {opportunities.map((deal) => <option key={deal.id} value={deal.id}>{deal.title}</option>)}
          </select>
        </label> : null}
        {task && <div className="grid grid-cols-2 gap-2">
          <label className="text-sm">Planlanan tarih<Input type="date" name="date" /></label>
          <label className="text-sm">Saat (Türkiye saati)<Input type="time" name="time" /></label>
        </div>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={isLoading}>Vazgeç</Button>
          <Button type="submit" disabled={isLoading}>Kaydet</Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}

export function CrmOpenTaskList({ tasks }: { tasks: CrmTask[] }) {
  const focus = useRef<HTMLElement | null>(null);
  const [selected, setSelected] = useState<{ task: CrmTask; intent: TaskIntent } | null>(null);
  const actions: { label: string; intent: TaskIntent }[] = [
    { label: 'Sonuç kaydet', intent: 'completed' }, { label: 'Ertele', intent: 'rescheduled' },
    { label: 'Düzenle', intent: 'edit' }, { label: 'İptal et', intent: 'cancelled' },
  ];
  return <>
    {tasks.length ? <ul className="divide-y">
      {tasks.map((task) => <li key={task.id} className="space-y-2 py-3">
        <p className="break-words font-medium">{task.subject}</p>
        <p className="text-sm text-muted-foreground">{[
          task.due_at && !task.needs_clarification ? formatCrmDate(task.due_at, Boolean(task.date_only)) : 'Tarih belirlenmedi',
          task.owner_name || 'Sorumlu atanmadı', task.contact_name, task.deal_title,
          task.waiting_on_customer ? 'Sıra müşteride' : 'Sıra bizde',
        ].filter(Boolean).join(' · ')}</p>
        <div className="flex flex-wrap gap-1">{actions.map(({ label, intent }) =>
          <Button key={intent} type="button" size="sm" variant="outline" onClick={(event) => {
            focus.current = event.currentTarget;
            setSelected({ task, intent });
          }}>{label}</Button>)}</div>
      </li>)}
    </ul> : <p className="text-sm text-muted-foreground">Açık görev yok.</p>}
    <TaskDetailSheet task={selected?.task} intent={selected?.intent ?? 'detail'} open={Boolean(selected)}
      onOpenChange={(open) => { if (!open) setSelected(null); }} returnFocus={() => focus.current} />
  </>;
}

const communicationChannels = { email: 'E-posta', whatsapp: 'WhatsApp', phone: 'Telefon', manual: 'Manuel iletişim' };

export function CrmActivityHistory({ items, communications = [], onOpenTask }: {
  items: CrmActivity[]; communications?: CrmCommunication[]; onOpenTask?: (id: string) => void;
}) {
  const entries = [
    ...items.map((item) => ({
      id: item.id, subject: item.subject, body: item.body, result: item.result,
      date: item.occurred_at || item.created_at,
      attachments: [],
      companyId: null,
      taskId: item.source_task_id ?? (item.type === 'task' ? item.id : null),
      details: [
        item.type === 'note' ? 'İç not' : item.type === 'task' ? (item.task_resolution === 'cancelled' ? 'İptal edilen görev' : 'Görev sonucu')
          : item.interaction_kind === 'attempt' ? 'Temas denemesi' : item.interaction_kind === 'contact' ? 'Görüşme' : 'Temas',
        item.channel ? contactChannels[item.channel] : null, item.contact_name,
      ],
    })),
    ...communications.map((item) => ({
      id: item.id, subject: item.subject || communicationChannels[item.channel], body: item.body, result: null,
      date: item.occurred_at,
      attachments: Array.isArray(item.attachment_names) ? item.attachment_names : [],
      companyId: item.customer_id,
      taskId: null,
      details: [communicationChannels[item.channel], item.direction === 'incoming' ? 'Gelen' : 'Giden',
        item.status === 'sent' ? 'Gönderildi' : item.status === 'failed' ? 'Gönderilemedi' : 'Kayıtlı',
        item.sender ? 'Kimden ' + item.sender : null, item.recipient,
        Array.isArray(item.cc) && item.cc.length ? 'Bilgi ' + item.cc.join(', ') : null],
    })),
  ].sort((a, b) => parseCrmDate(b.date).getTime() - parseCrmDate(a.date).getTime());

  return entries.length ? <ul className="divide-y">
    {entries.map((item) => <li key={item.id} className="space-y-1 py-3">
      <p className="break-words font-medium">{item.subject}</p>
      <p className="break-words text-sm text-muted-foreground">{[...item.details, formatCrmDate(item.date)].filter(Boolean).join(' · ')}</p>
      {item.taskId && onOpenTask && <Button size="sm" variant="link" className="h-auto p-0" onClick={() => onOpenTask(item.taskId!)}>Görevi aç</Button>}
      {item.result && <p className="whitespace-pre-wrap break-words text-sm">{item.result}</p>}
      {item.companyId && item.attachments.length > 0 && <ul className="space-y-1 text-sm">
        {item.attachments.map((file, index) => <li key={index}><a className="break-all underline"
          href={'/api/admin/crm/eposta/firmalar/' + item.companyId + '/gonderimler/' + item.id + '/ekler/' + index}>{file}</a></li>)}
      </ul>}
      {item.body && <details className="text-sm"><summary className="cursor-pointer">Açıklamayı aç</summary><p className="mt-1 whitespace-pre-wrap break-words">{item.body}</p></details>}
    </li>)}
  </ul> : <p className="text-sm text-muted-foreground">Henüz iletişim, görüşme veya not yok.</p>;
}
