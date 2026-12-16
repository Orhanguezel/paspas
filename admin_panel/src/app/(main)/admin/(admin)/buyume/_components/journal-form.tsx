'use client';

import { getErrorMessage } from '@/integrations/shared/growth/growth-errors';

import type { TranslateFn } from '@/i18n';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useSaveGrowthJournalAdminMutation } from '@/integrations/endpoints/admin/growth-admin-endpoints';
import { GROWTH_JOURNAL_KINDS, type GrowthJournalEntry, type GrowthJournalInput, type GrowthJournalKind } from '@/integrations/shared/growth/growth-model';

type Props = { entry?: GrowthJournalEntry; today: string; onDone: () => void; t: TranslateFn; tc: TranslateFn };

/** Günlük kaydı ekle/düzenle: tarih (geçmişe yazılabilir), tür, başlık, ayrıntı. */
export function JournalForm({ entry, today, onDone, t, tc }: Props) {
  const [save, { isLoading }] = useSaveGrowthJournalAdminMutation();
  const [form, setForm] = useState<GrowthJournalInput>({
    entryDate: entry?.entryDate ?? today, kind: entry?.kind ?? 'yapildi', title: entry?.title ?? '', body: entry?.body ?? '',
  });
  const set = (p: Partial<GrowthJournalInput>) => setForm((f) => ({ ...f, ...p }));

  async function submit() {
    try { await save({ ...form, id: entry?.id }).unwrap(); toast.success(t('toasts.saved')); onDone(); }
    catch (e) { toast.error(getErrorMessage(e, tc('saveFailed'))); }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">{t('form.date')}
          <Input className="mt-1" type="date" max={today} value={form.entryDate} onChange={(e) => set({ entryDate: e.target.value })} />
        </label>
        <label className="text-sm">{t('form.kind')}
          <Select value={form.kind} onValueChange={(v) => set({ kind: v as GrowthJournalKind })}>
            <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent>{GROWTH_JOURNAL_KINDS.map((k) => <SelectItem key={k} value={k}>{t(`kinds.${k}`)}</SelectItem>)}</SelectContent>
          </Select>
        </label>
        <label className="text-sm sm:col-span-2">{t('form.title')}
          <Input className="mt-1" maxLength={200} value={form.title} onChange={(e) => set({ title: e.target.value })} />
        </label>
        <label className="text-sm sm:col-span-2">{t('form.body')}
          <Textarea className="mt-1" rows={8} value={form.body ?? ''} onChange={(e) => set({ body: e.target.value })} />
        </label>
      </div>
      <Button onClick={submit} disabled={isLoading || form.title.trim().length < 2 || !form.entryDate}>{t('form.save')}</Button>
    </div>
  );
}
