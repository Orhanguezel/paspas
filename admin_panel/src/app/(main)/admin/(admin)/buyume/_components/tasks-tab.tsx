'use client';

import { getErrorMessage } from '@/integrations/shared/growth/growth-errors';

import type { TranslateFn } from '@/i18n';
import { RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useSetGrowthTaskStatusAdminMutation } from '@/integrations/endpoints/admin/growth-admin-endpoints';
import { formatGrowthDay, type GrowthTask, type GrowthTaskGroup } from '@/integrations/shared/growth/growth-model';
import { TaskRow } from './task-row';

type Props = {
  canEdit: boolean;
  canDelete: boolean;
  groups: GrowthTaskGroup[];
  closed: GrowthTask[];
  today: string;
  onEdit: (task: GrowthTask) => void;
  t: TranslateFn;
  tc: TranslateFn;
};

/** Açık görevler gün gün (geciken gün işaretli), altında kapananlar; kapanan görev yeniden açılabilir. */
export function TasksTab({ groups, closed, today, onEdit, t, tc, canEdit, canDelete }: Props) {
  const [setStatus] = useSetGrowthTaskStatusAdminMutation();

  async function reopen(id: number) {
    try { await setStatus({ id, status: 'acik' }).unwrap(); toast.success(t('toasts.saved')); }
    catch (e) { toast.error(getErrorMessage(e, tc('saveFailed'))); }
  }

  return (
    <div className="space-y-6">
      {!groups.length ? <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">{t('tasks.empty')}</div> : null}
      {groups.map((g) => (
        <section key={g.date} className="space-y-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            {formatGrowthDay(g.date, true)}
            {g.overdue ? <Badge variant="outline" className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300">{t('tasks.overdue')}</Badge> : null}
            {g.date === today ? <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary">{t('tasks.today')}</Badge> : null}
          </h3>
          <ul className="space-y-2">
            {g.tasks.map((task) => <TaskRow key={task.id} task={task} canEdit={canEdit} canDelete={canDelete} onEdit={onEdit} t={t} tc={tc} />)}
          </ul>
        </section>
      ))}
      {closed.length ? (
        <details className="rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-semibold">{t('tasks.closed')} ({closed.length})</summary>
          <ul className="mt-3 divide-y">
            {closed.map((task) => (
              <li key={task.id} className="flex items-start justify-between gap-3 py-2">
                <button type="button" disabled={!canEdit} className="min-w-0 flex-1 cursor-pointer rounded-md text-left hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" onClick={() => onEdit(task)}>
                  <div className={`text-sm ${task.status === 'iptal' ? 'text-muted-foreground line-through' : ''}`}>{task.title}</div>
                  <div className="text-xs text-muted-foreground">
                    {task.doneAt ? formatGrowthDay(task.doneAt.slice(0, 10)) : ''}
                    {task.status === 'iptal' ? ` · ${t('tasks.cancelled')}` : ''} · {t(`owners.${task.owner}`)}
                  </div>
                  {task.doneNote ? <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">{task.doneNote}</p> : null}
                </button>
                {canEdit ? <Button variant="ghost" size="sm" onClick={() => reopen(task.id)}><RotateCcw /> {t('tasks.reopen')}</Button> : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
