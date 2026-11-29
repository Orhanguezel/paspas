'use client';

import { useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import {
  contactChannels, useCrmRecordTaskOutcomeMutation, useCrmTaskContactPlanQuery, useCrmTaskOutcomesQuery,
  type ContactChannel, type CrmTaskOutcomeInput, type TaskResolution,
} from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';

const selectClass = 'block min-h-10 w-full rounded-md border bg-background px-2';
export const resolutionLabels: Record<TaskResolution, string> = {
  completed: 'Görüşme/iş gerçekleşti',
  no_response: 'Ulaşılamadı / Yanıt alınamadı',
  rescheduled: 'Ertelendi',
  cancelled: 'İptal edildi',
};

function parseCrmDate(value: string) {
  return new Date(/(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? value : value.replace(' ', 'T') + 'Z');
}
export function formatCrmDate(value: string | null, dateOnly = false) {
  if (!value) return '—';
  if (dateOnly) return value.slice(0, 10).split('-').reverse().join('.');
  const date = parseCrmDate(value);
  return Number.isNaN(date.valueOf()) ? '—' : date.toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' });
}
export function taskInputDate(value: string | null, dateOnly = false) {
  if (!value) return '';
  return dateOnly ? value.slice(0, 10) : new Date(parseCrmDate(value).valueOf() + 3 * 3600000).toISOString().slice(0, 16);
}
export function taskDatePayload(date: string, time: string) {
  return time ? new Date(date + 'T' + time + '+03:00').toISOString() : date;
}

export type TaskIntent = TaskResolution | 'edit' | 'detail';
export function TaskOutcomeContent({ id, done = false, intent, waiting = false, onSaved }: {
  id: string; done?: boolean; intent?: TaskIntent; waiting?: boolean; onSaved?: () => void;
}) {
  const [operation, setOperation] = useState<TaskResolution | ''>(
    intent === 'rescheduled' || intent === 'cancelled' ? intent : '',
  );
  const [contactOverride, setContactOverride] = useState<boolean>();
  const [followUp, setFollowUp] = useState(false);
  const [nextChannel, setNextChannel] = useState('');
  const [errorText, setErrorText] = useState('');
  const [saveOutcome, saving] = useCrmRecordTaskOutcomeMutation();
  const history = useCrmTaskOutcomesQuery(id);
  const plan = useCrmTaskContactPlanQuery(id, { skip: done });
  const inFlight = useRef(false);
  const retry = useRef<{ values: string; id: string }>(null);
  const canFollowUp = operation === 'completed' || operation === 'no_response';
  const logContact = canFollowUp && Boolean(plan.data?.hasCompany) &&
    (contactOverride ?? (operation === 'completed' && Boolean(plan.data?.channel)));

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!operation || inFlight.current) return;
    const fields = new FormData(event.currentTarget);
    const read = (name: string) => String(fields.get(name) ?? '').trim();
    const occurred = read('occurredAt');
    const body: Omit<CrmTaskOutcomeInput, 'requestId'> = { outcome: operation, result: read('result') };
    if (operation === 'rescheduled') {
      body.nextDueAt = taskDatePayload(read('nextDate'), read('nextTime'));
      body.waitingOnCustomer = fields.has('waiting');
    }
    if (occurred) body.occurredAt = new Date(occurred + '+03:00').toISOString();
    if (logContact && body.occurredAt) {
      body.actualContact = {
        contactId: read('contactId') || null,
        channel: read('channel') as ContactChannel,
        subject: read('subject'), topic: read('topic') || null, occurredAt: body.occurredAt,
      };
    }
    if (canFollowUp && followUp) {
      body.nextTask = {
        subject: read('nextSubject'),
        dueAt: read('followDate') ? taskDatePayload(read('followDate'), read('followTime')) : undefined,
        channel: read('nextChannel') as ContactChannel || undefined,
        contactId: read('nextContact') || null,
        waitingOnCustomer: fields.has('nextWaiting'),
      };
    }
    const values = JSON.stringify(body);
    if (retry.current?.values !== values) retry.current = { values, id: crypto.randomUUID() };
    if (body.occurredAt && Date.parse(body.occurredAt) > Date.now()) {
      setErrorText('Gerçekleşme tarihi gelecekte olamaz.');
      return;
    }
    setErrorText('');
    inFlight.current = true;
    try {
      await saveOutcome({ id, body: { ...body, requestId: retry.current.id } }).unwrap();
      toast.success(operation === 'rescheduled' ? 'Görev ertelendi.' : operation === 'cancelled' ? 'Görev iptal edildi.' : 'Görev sonucu kaydedildi.');
      onSaved?.();
    } catch (error) {
      const message = (error as { data?: { error?: { message?: string } } })?.data?.error?.message;
      const errors: Record<string, string> = {
        gorev_zaten_tamamlandi: 'Bu görev başka bir oturumda kapatıldı.',
        gerceklesme_tarihi_gerekli: 'Gerçekleşme tarihi gerekli.',
        temas_tarihi_gelecekte: 'Gerçekleşme tarihi gelecekte olamaz.',
        firma_yetkilisi_uyumsuz: 'Seçilen yetkili görevdeki firmaya bağlı değil.',
      };
      setErrorText(errors[message ?? ''] ?? 'Görev sonucu kaydedilemedi. Bilgileri kontrol edip tekrar deneyin.');
    } finally {
      inFlight.current = false;
    }
  }

  return <div className="space-y-4">
    {!done && plan.isLoading && <p role="status">Görev planı yükleniyor…</p>}
    {!done && plan.isError && <p role="alert">Görev planı yüklenemedi. <Button variant="link" onClick={() => void plan.refetch()}>Yeniden dene</Button></p>}
    {!done && plan.isSuccess && <form onSubmit={save} className="space-y-3">
      <label className="block space-y-1 text-sm font-medium">İşlem
        <select className={selectClass} value={operation} onChange={event => {
          setOperation(event.target.value as TaskResolution | '');
          setContactOverride(undefined);
          setErrorText('');
        }}>
          <option value="">İşlem seçin</option>
          <option value="completed">Görüşme/iş gerçekleşti</option>
          <option value="no_response">Ulaşılamadı / Yanıt alınamadı</option>
          <option value="rescheduled">Ertele</option>
          <option value="cancelled">İptal et</option>
        </select>
      </label>
      {operation && <fieldset key={operation} className="space-y-3" disabled={saving.isLoading}>
        {canFollowUp && plan.data?.hasCompany && <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={logContact} onChange={event => setContactOverride(event.target.checked)} />
          {operation === 'no_response' ? 'Temas denemesini kaydet' : 'Gerçekleşen teması kaydet'}
        </label>}
        {logContact && <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-sm">Yetkili
            <select name="contactId" defaultValue={plan.data?.contactId ?? ''} className={selectClass}>
              <option value="">Belirtilmedi</option>
              {plan.data?.contacts.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
            </select>
          </label>
          <label className="text-sm">Kanal
            <select name="channel" defaultValue={plan.data?.channel ?? ''} className={selectClass} required>
              <option value="">Kanal seçin</option>
              {Object.entries(contactChannels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label className="text-sm">Görüşme başlığı<Input name="subject" defaultValue={plan.data?.subject} maxLength={255} required /></label>
          <label className="text-sm">Konu<Input name="topic" defaultValue={plan.data?.topic ?? ''} maxLength={255} /></label>
        </div>}
        {(operation === 'completed' || logContact) && <label className="block text-sm">
          {operation === 'no_response' ? 'Deneme tarihi ve saati' : 'Gerçekleşen tarih ve saat'} (Türkiye saati)
          <Input name="occurredAt" type="datetime-local" required />
        </label>}
        <label className="block text-sm">{canFollowUp ? 'Kısa sonuç' : 'Gerekçe (isteğe bağlı)'}
          <Textarea name="result" rows={2} required={canFollowUp} maxLength={500} />
        </label>
        {operation === 'rescheduled' && <>
          <DateFields name="next" required />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="waiting" defaultChecked={waiting} /> Karşı taraftan yanıt bekleniyor</label>
        </>}
        {canFollowUp && <>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={followUp} onChange={event => setFollowUp(event.target.checked)} /> Sonraki adım ekle</label>
          {followUp && <div className="space-y-2 rounded-lg border p-3">
            <label className="block text-sm">Yeni görev<Input name="nextSubject" required maxLength={255} /></label>
            <DateFields name="follow" />
            {plan.data?.hasCompany && <div className="grid gap-2 sm:grid-cols-2">
              <label className="text-sm">Yeni görev kanalı
                <select name="nextChannel" className={selectClass} value={nextChannel} onChange={event => setNextChannel(event.target.value)}>
                  <option value="">Belirtilmedi</option>
                  {Object.entries(contactChannels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              <label className="text-sm">Yeni görev yetkilisi
                <select name="nextContact" className={selectClass} disabled={!nextChannel}>
                  <option value="">Belirtilmedi</option>
                  {plan.data.contacts.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
                </select>
              </label>
            </div>}
            <label className="flex items-center gap-2 text-sm"><input name="nextWaiting" type="checkbox" /> Karşı taraftan yanıt bekleniyor</label>
          </div>}
        </>}
        {errorText && <p role="alert" className="text-sm text-destructive">{errorText}</p>}
        <Button type="submit">{saving.isLoading ? 'Kaydediliyor…' : operation === 'cancelled' ? 'Görevi iptal et' : operation === 'rescheduled' ? 'Ertelemeyi kaydet' : 'Sonucu kaydet'}</Button>
      </fieldset>}
    </form>}
    <details className="rounded-md border p-3">
      <summary className="cursor-pointer text-sm font-medium">Sonuç ve değişiklik geçmişi</summary>
      {history.isError && <p role="alert">Geçmiş yüklenemedi.</p>}
      <ul className="mt-2 divide-y">
        {history.data?.map(item => <li key={item.id} className="space-y-1 py-2 text-sm">
          <div className="font-medium">{resolutionLabels[item.outcome]}</div>
          {item.result && <p className="break-words">{item.result}</p>}
          <p className="text-muted-foreground">Kayıt {formatCrmDate(item.created_at)}</p>
          {item.occurred_at && <p>Gerçekleşme {formatCrmDate(item.occurred_at)}</p>}
          {item.previous_due_at && <p>Önceki plan {formatCrmDate(item.previous_due_at, Boolean(item.previous_due_date_only))}</p>}
          {item.next_due_at && <p>Yeni takip {formatCrmDate(item.next_due_at, Boolean(item.next_due_date_only))}</p>}
        </li>)}
      </ul>
      {!history.data?.length && !history.isFetching && !history.isError && <p className="mt-2 text-sm text-muted-foreground">Henüz sonuç kaydı yok.</p>}
    </details>
  </div>;
}

function DateFields({ name, required }: { name: string; required?: boolean }) {
  return <div className="grid grid-cols-2 gap-2">
    <label className="text-sm">Yeni takip tarihi <Input name={name + 'Date'} type="date" required={required} /></label>
    <label className="text-sm">Saat (Türkiye saati)<Input name={name + 'Time'} type="time" /></label>
  </div>;
}

export default function TaskOutcome({ id, subject, done = false }: { id: string; subject: string; done?: boolean }) {
  const [open, setOpen] = useState(false);
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button variant="outline" size="sm">{done ? 'Sonuç geçmişi' : 'Sonuç kaydet'}</Button></DialogTrigger>
    <DialogContent className="max-h-[90dvh] overflow-y-auto z-[110]">
      <DialogHeader><DialogTitle>Görev sonucu</DialogTitle><DialogDescription>{subject}</DialogDescription></DialogHeader>
      {open && <TaskOutcomeContent id={id} done={done} onSaved={() => setOpen(false)} />}
    </DialogContent>
  </Dialog>;
}
