'use client';

import { getErrorMessage } from '@/integrations/shared/growth/growth-errors';

import type { TranslateFn } from '@/i18n';
import { Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useDeleteGrowthJournalAdminMutation } from '@/integrations/endpoints/admin/growth-admin-endpoints';
import { buildGrowthStory, formatGrowthDay, GROWTH_KIND_TONE, type GrowthJournalEntry, type GrowthMeasurement } from '@/integrations/shared/growth/growth-model';
import { MeasurementStoryCard } from './measurement-story-card';

type Props = {
  canEdit: boolean;
  canDelete: boolean;
  journal: GrowthJournalEntry[];
  measurements: GrowthMeasurement[];
  onEdit: (entry: GrowthJournalEntry) => void;
  t: TranslateFn;
  tc: TranslateFn;
};

/** Tarihli hikâye: gün başlığı, altında o günün ölçümü ve günlük kayıtları (yeniden eskiye). */
export function StoryTab({ journal, measurements, onEdit, t, tc, canEdit, canDelete }: Props) {
  const [remove] = useDeleteGrowthJournalAdminMutation();
  const days = buildGrowthStory({ journal, measurements });

  async function del(id: number) {
    if (!window.confirm(t('story.confirmDelete'))) return;
    try { await remove({ id }).unwrap(); toast.success(t('toasts.deleted')); } catch (e) { toast.error(getErrorMessage(e, tc('saveFailed'))); }
  }

  if (!days.length) return <div className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">{t('story.empty')}</div>;
  return (
    <ol className="relative space-y-6 border-l pl-5">
      {days.map((day) => (
        <li key={day.date} className="space-y-2">
          <span className="absolute -left-[5px] mt-1.5 size-2.5 rounded-full bg-primary" aria-hidden />
          <h3 className="text-sm font-semibold">{formatGrowthDay(day.date, true)}</h3>
          {day.items.map((item) => item.type === 'measurement'
            ? <MeasurementStoryCard key={`m${item.measurement.id}`} m={item.measurement} canEdit={canEdit} t={t} tc={tc} />
            : (
              <article key={`j${item.entry.id}`} className="group rounded-lg border bg-background p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <Badge variant="outline" className={GROWTH_KIND_TONE[item.entry.kind]}>{t(`kinds.${item.entry.kind}`)}</Badge>
                    <span className="font-medium">{item.entry.title}</span>
                    {item.entry.taskId ? <span className="text-xs text-muted-foreground">· {t('story.fromTask')}</span> : null}
                  </div>
                  <div className="flex shrink-0 gap-1 opacity-60 group-hover:opacity-100">
                    {canEdit ? <Button variant="ghost" size="sm" aria-label={tc('edit')} onClick={() => onEdit(item.entry)}><Pencil /></Button> : null}
                    {canDelete ? <Button variant="ghost" size="sm" aria-label={tc('delete')} onClick={() => del(item.entry.id)}><Trash2 /></Button> : null}
                  </div>
                </div>
                {item.entry.body ? <p className="mt-1.5 whitespace-pre-wrap break-words text-sm text-muted-foreground">{item.entry.body}</p> : null}
                {item.entry.author?.trim() && (
                  <p className="mt-2 break-words text-xs text-muted-foreground">{t('story.recordedBy', { name: item.entry.author })}</p>
                )}
              </article>
            ))}
        </li>
      ))}
    </ol>
  );
}
