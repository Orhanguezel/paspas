'use client';

import { getErrorMessage } from '@/integrations/shared/growth/growth-errors';

import type { TranslateFn } from '@/i18n';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useSaveGrowthTaskAdminMutation } from '@/integrations/endpoints/admin/growth-admin-endpoints';
import { GROWTH_TASK_OWNERS, type GrowthTask, type GrowthTaskInput, type GrowthTaskOwner } from '@/integrations/shared/growth/growth-model';

type Props = { task?: GrowthTask; initial?: Partial<GrowthTaskInput>; closeAfterSave?: boolean; today: string; onDone: () => void; t: TranslateFn; tc: TranslateFn };

/** Görev ekle/düzenle: hangi gün, kim, ne. Yeni görevde form açık kalır (aynı güne art arda görev girilir). */
export function TaskForm({ task, initial, closeAfterSave, today, onDone, t, tc }: Props) {
  const [save, { isLoading }] = useSaveGrowthTaskAdminMutation();
  const [form, setForm] = useState<GrowthTaskInput>({
    dueDate: task?.dueDate ?? initial?.dueDate ?? today, title: task?.title ?? initial?.title ?? '', detail: task?.detail ?? initial?.detail ?? '', owner: task?.owner ?? initial?.owner ?? 'ekip',
  });
  const set = (p: Partial<GrowthTaskInput>) => setForm((f) => ({ ...f, ...p }));

  async function submit() {
    try {
      await save({ ...form, id: task?.id }).unwrap();
      toast.success(t('toasts.saved'));
      if (task || closeAfterSave) onDone(); else set({ title: '', detail: '' });
    } catch (e) { toast.error(getErrorMessage(e, tc('saveFailed'))); }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm" htmlFor="growth-task-date">{t('form.dueDate')}
          <Input id="growth-task-date" className="mt-1" type="date" value={form.dueDate} onChange={(e) => set({ dueDate: e.target.value })} />
        </label>
        <label className="text-sm" htmlFor="growth-task-owner">{t('form.owner')}
          <Select value={form.owner} onValueChange={(v) => set({ owner: v as GrowthTaskOwner })}>
            <SelectTrigger id="growth-task-owner" className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent>{GROWTH_TASK_OWNERS.map((o) => <SelectItem key={o} value={o}>{t(`owners.${o}`)}</SelectItem>)}</SelectContent>
          </Select>
        </label>
        <label className="text-sm sm:col-span-2" htmlFor="growth-task-title">{t('form.title')}
          <Input id="growth-task-title" className="mt-1" maxLength={240} value={form.title} onChange={(e) => set({ title: e.target.value })} />
        </label>
        <label className="text-sm sm:col-span-2" htmlFor="growth-task-detail">{t('form.detail')}
          <Textarea id="growth-task-detail" className="mt-1" rows={5} value={form.detail ?? ''} onChange={(e) => set({ detail: e.target.value })} />
        </label>
      </div>
      <Button onClick={submit} disabled={isLoading || form.title.trim().length < 2 || !form.dueDate}>{t('form.save')}</Button>
    </div>
  );
}
