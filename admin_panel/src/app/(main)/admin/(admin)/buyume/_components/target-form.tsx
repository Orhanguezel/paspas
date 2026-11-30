'use client';

import { type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { getErrorMessage } from '@/integrations/shared/growth/growth-errors';
import { useSaveGrowthTargetAdminMutation } from '@/integrations/endpoints/admin/growth-admin-endpoints';
import type { GrowthTarget } from '@/integrations/shared/growth/growth-model';

const fields = [
  { key: 'indexedUrls', label: 'Dizindeki URL sayısı' },
  { key: 'impressionsPerDay', label: 'Günlük gösterim' },
  { key: 'clicksPerDay', label: 'Günlük tıklama' },
] as const;

export function TargetForm({ target, today, onDone }: { target: GrowthTarget | null; today: string; onDone: () => void }) {
  const [save, { isLoading }] = useSaveGrowthTargetAdminMutation();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await save({
        targetDate: String(form.get('targetDate')), label: String(form.get('label')),
        indexedUrls: Number(form.get('indexedUrls')), impressionsPerDay: Number(form.get('impressionsPerDay')),
        clicksPerDay: Number(form.get('clicksPerDay')),
      }).unwrap();
      toast.success('Büyüme hedefi kaydedildi.');
      onDone();
    } catch (error) {
      toast.error(getErrorMessage(error, 'Hedef kaydedilemedi.'));
    }
  }

  return <form onSubmit={submit} className="grid gap-3">
    <label className="grid gap-1">Hedef tarihi<Input type="date" name="targetDate" defaultValue={target?.targetDate ?? today} required /></label>
    {fields.map(({ key, label }) => <label key={key} className="grid gap-1">{label}
      <Input type="number" name={key} min={0} max={4_294_967_295} step={1} defaultValue={target?.[key]} required />
    </label>)}
    <label className="grid gap-1">Hedef açıklaması<Input name="label" maxLength={200} defaultValue={target?.label} /></label>
    <Button type="submit" disabled={isLoading}>Hedefi kaydet</Button>
  </form>;
}
