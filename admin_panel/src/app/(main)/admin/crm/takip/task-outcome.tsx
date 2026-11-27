'use client';

import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { contactChannels, useCrmRecordTaskOutcomeMutation, useCrmTaskContactPlanQuery, useCrmTaskOutcomesQuery, type ContactChannel } from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';

export function formatCrmDate(value: string | null) {
  if (!value) return '—';
  const date = new Date(value.includes('Z') ? value : value.replace(' ', 'T') + 'Z');
  return Number.isNaN(date.valueOf()) ? '—' : date.toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' });
}

export function TaskOutcomeContent({ id, done = false, onSaved }: { id: string; done?: boolean; onSaved?: () => void }) {
  const [reschedule, setReschedule] = useState(false);
  const [saveOutcome, saving] = useCrmRecordTaskOutcomeMutation();
  const history = useCrmTaskOutcomesQuery(id);
  const plan = useCrmTaskContactPlanQuery(id, { skip: done });

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const result = String(fields.get('result') ?? '').trim();
    const newDate = String(fields.get('nextDate') ?? '');
    const occurred = String(fields.get('occurredAt') ?? '');
    if (saving.isLoading || !result || (reschedule && !newDate) || (plan.data && !reschedule && !occurred)) return;
    try {
      await saveOutcome({ id, body: {
        outcome: reschedule ? 'rescheduled' : 'completed',
        result,
        ...(reschedule
          ? { nextDueAt: new Date(newDate + '+03:00').toISOString(), waitingOnCustomer: fields.has('waiting') }
          : plan.data ? { actualContact: {
            contactId: String(fields.get('contactId') ?? '') || null,
            channel: String(fields.get('channel')) as ContactChannel,
            subject: String(fields.get('actualSubject') ?? '').trim(),
            topic: String(fields.get('topic') ?? '').trim() || null,
            occurredAt: new Date(occurred + '+03:00').toISOString(),
          } } : {}),
      } }).unwrap();
      form.reset();
      setReschedule(false);
      onSaved?.();
      toast.success(reschedule ? 'Sonuç ve yeni takip tarihi kaydedildi.' : 'Görev sonucu kaydedildi.');
    } catch (error) {
      const status = error && typeof error === 'object' && 'status' in error ? error.status : null;
      const message = (error as { data?: { error?: { message?: string } } })?.data?.error?.message;
      toast.error(status === 409 ? 'Bu görev başka bir oturumda tamamlandı.' : message === 'temas_tarihi_gelecekte'
        ? 'Gerçekleşen temas tarihi gelecekte olamaz.' : 'Görev sonucu kaydedilemedi.');
    }
  }

  return (
    <div className="space-y-4">
    {!done && plan.isLoading && <p role="status">Plan yükleniyor…</p>}
    {!done && plan.isError && <p role="alert">Temas planı yüklenemedi.</p>}
    {!done && !plan.isLoading && !plan.isError && (
      <form onSubmit={save} className="space-y-3">
        <label className="block space-y-1 text-sm">İşlem
          <select aria-label="İşlem" className="block min-h-11 w-full rounded-md border bg-background px-3" value={reschedule ? 'reschedule' : 'complete'} onChange={e => setReschedule(e.target.value === 'reschedule')}>
            <option value="complete">Görevi tamamla</option><option value="reschedule">Sonuç alınamadı, yeniden takip et</option>
          </select>
        </label>
        {plan.data && !reschedule && <div className="grid gap-2 sm:grid-cols-2">
          <p className="text-sm text-muted-foreground sm:col-span-2">Planlanan tarih {formatCrmDate(plan.data.plannedAt)}</p>
          <label className="text-sm">Sonraki adım<Input name="actualSubject" defaultValue={plan.data.subject} maxLength={255} required /></label>
          <label className="text-sm">Konu<Input name="topic" defaultValue={plan.data.topic ?? ''} maxLength={255} /></label>
          <label className="text-sm">Görüşülen yetkili
            <select name="contactId" defaultValue={plan.data.contactId ?? ''} className="block min-h-10 w-full rounded-md border bg-background px-2">
              <option value="">Genel</option>
              {plan.data.contacts.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
            </select>
          </label>
          <label className="text-sm">Kanal
            <select name="channel" defaultValue={plan.data.channel} className="block min-h-10 w-full rounded-md border bg-background px-2">
              {Object.entries(contactChannels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label className="text-sm sm:col-span-2">Gerçekleşen tarih ve saat (Türkiye saati)
            <Input type="datetime-local" name="occurredAt" required />
          </label>
        </div>}
        <label className="block space-y-1 text-sm">Sonuç
          <Input name="result" className="min-h-11" required maxLength={500} />
        </label>
        {reschedule && (
          <>
            <label className="block space-y-1 text-sm">Yeni takip tarihi (Türkiye saati)
              <Input type="datetime-local" name="nextDate" className="min-h-11" required />
            </label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="waiting" /> Müşteriden yanıt bekleniyor</label>
          </>
        )}
        <Button className="min-h-11" type="submit" disabled={saving.isLoading}>Kaydet</Button>
      </form>
    )}
    {history.isError && <p role="alert">Sonuç geçmişi yüklenemedi.</p>}
    {history.data?.length ? (
      <ul className="max-h-48 divide-y overflow-y-auto">
        {history.data.map(item => <li key={item.id} className="py-2 text-sm"><p>{item.result}</p><p className="text-muted-foreground">{formatCrmDate(item.created_at)}{item.next_due_at ? ` · Sonraki takip ${formatCrmDate(item.next_due_at)}` : ''}</p></li>)}
      </ul>
    ) : done && <p className="text-sm text-muted-foreground">Yeni sonuç geçmişi kaydı bulunmuyor.</p>}
    </div>
  );
}

export default function TaskOutcome({ id, subject, done = false }: { id: string; subject: string; done?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant="outline" className="min-h-11">{done ? 'Sonuç geçmişi' : 'Sonuç işle'}</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>{done ? 'Görev sonuçları' : 'Görev sonucu'}</DialogTitle><DialogDescription>{subject}</DialogDescription></DialogHeader>
        {open && <TaskOutcomeContent id={id} done={done} onSaved={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}
