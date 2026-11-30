'use client';

import { getErrorMessage } from '@/integrations/shared/growth/growth-errors';

import type { TranslateFn } from '@/i18n';
import { useState } from 'react';
import { Ban, Check, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useDeleteGrowthTaskAdminMutation, useSetGrowthTaskStatusAdminMutation } from '@/integrations/endpoints/admin/growth-admin-endpoints';
import { type GrowthTask } from '@/integrations/shared/growth/growth-model';

type Props = { canEdit: boolean; canDelete: boolean; task: GrowthTask; onEdit: (task: GrowthTask) => void; t: TranslateFn; tc: TranslateFn };

/** Tek açık görev. "Yapıldı" önce not ister; not günlüğe "Yapıldı" kaydı olarak düşer. */
export function TaskRow({ task, onEdit, t, tc, canEdit, canDelete }: Props) {
  const [setStatus, { isLoading }] = useSetGrowthTaskStatusAdminMutation();
  const [remove] = useDeleteGrowthTaskAdminMutation();
  const [note, setNote] = useState<string | null>(null);

  async function close(status: 'yapildi' | 'iptal') {
    try {
      await setStatus({ id: task.id, status, note: note ?? '' }).unwrap();
      setNote(null);
      toast.success(status === 'yapildi' ? t('toasts.closed') : t('toasts.saved'));
    } catch (e) { toast.error(getErrorMessage(e, tc('saveFailed'))); }
  }
  async function del() {
    if (!window.confirm(t('tasks.confirmDelete'))) return;
    try { await remove({ id: task.id }).unwrap(); toast.success(t('toasts.deleted')); } catch (e) { toast.error(getErrorMessage(e, tc('saveFailed'))); }
  }

  return (
    <li className="group rounded-lg border bg-background p-3">
      <div className="flex items-start gap-3">
        {canEdit ? <Button variant="outline" size="icon" aria-label={t('tasks.close')} onClick={() => setNote(note == null ? '' : null)}>
          <Check />
        </Button> : null}
        <button type="button" disabled={!canEdit} className="min-w-0 flex-1 cursor-pointer rounded-md text-left hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" onClick={() => onEdit(task)}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{task.title}</span>
            <Badge variant="outline">{t(`owners.${task.owner}`)}</Badge>
          </div>
          {task.detail ? <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">{task.detail}</p> : null}
        </button>
        <div className="flex shrink-0 gap-1 opacity-60 group-hover:opacity-100">
          {canEdit ? <Button variant="ghost" size="sm" aria-label={tc('edit')} onClick={() => onEdit(task)}><Pencil /></Button> : null}
          {canEdit ? <Button variant="ghost" size="sm" aria-label={t('tasks.cancel')} onClick={() => close('iptal')}><Ban /></Button> : null}
          {canDelete ? <Button variant="ghost" size="sm" aria-label={tc('delete')} onClick={del}><Trash2 /></Button> : null}
        </div>
      </div>
      {canEdit && note != null ? (
        <div className="mt-3 space-y-2 border-t pt-3">
          <div className="text-sm font-medium">{t('tasks.closeTitle')}</div>
          <p className="text-xs text-muted-foreground">{t('tasks.closeHint')}</p>
          <Textarea rows={3} value={note} placeholder={t('tasks.closePlaceholder')} onChange={(e) => setNote(e.target.value)} autoFocus />
          <div className="flex gap-2">
            <Button size="sm" onClick={() => close('yapildi')} disabled={isLoading}><Check /> {t('tasks.closeConfirm')}</Button>
            <Button size="sm" variant="ghost" onClick={() => setNote(null)}>{tc('cancel')}</Button>
          </div>
        </div>
      ) : null}
    </li>
  );
}
