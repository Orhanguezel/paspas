'use client';

import { getErrorMessage } from '@/integrations/shared/growth/growth-errors';

import type { TranslateFn } from '@/i18n';
import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useUpdateGrowthSummaryAdminMutation } from '@/integrations/endpoints/admin/growth-admin-endpoints';
import { formatGrowthNumber, GROWTH_KIND_TONE, type GrowthMeasurement } from '@/integrations/shared/growth/growth-model';

/** Hikâyedeki ölçüm kartı: sayılar otomatik, yorum elle (yerinde düzenlenir). */
export function MeasurementStoryCard({ m, t, tc, canEdit }: { canEdit: boolean; m: GrowthMeasurement; t: TranslateFn; tc: TranslateFn }) {
  const [save, { isLoading }] = useUpdateGrowthSummaryAdminMutation();
  const [draft, setDraft] = useState<string | null>(null);

  async function submit() {
    try { await save({ id: m.id, summary: draft ?? '' }).unwrap(); setDraft(null); toast.success(t('toasts.saved')); }
    catch (e) { toast.error(getErrorMessage(e, tc('saveFailed'))); }
  }

  return (
    <article className="rounded-lg border bg-muted/30 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Badge variant="outline" className={GROWTH_KIND_TONE.olcum}>{t('story.measurement')}</Badge>
          <span className="text-sm tabular-nums">{t('story.metrics', {
            clicks: formatGrowthNumber(m.clicks, 0), impressions: formatGrowthNumber(m.impressions, 0),
            indexed: m.indexedUrls ?? "—", priority: `${m.priorityIndexed ?? "—"}/${m.priorityTotal}`,
          })}</span>
        </div>
        {canEdit && draft == null ? (
          <Button variant="ghost" size="sm" onClick={() => setDraft(m.summary)}>
            <Pencil /> {m.summary ? t('story.editSummary') : t('story.addSummary')}
          </Button>
        ) : null}
      </div>
      {canEdit && draft != null ? (
        <div className="mt-2 space-y-2">
          <Textarea rows={5} value={draft} placeholder={t('story.summaryPlaceholder')} onChange={(e) => setDraft(e.target.value)} autoFocus />
          <div className="flex gap-2">
            <Button size="sm" onClick={submit} disabled={isLoading}>{t('form.save')}</Button>
            <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>{tc('cancel')}</Button>
          </div>
        </div>
      ) : m.summary ? <p className="mt-1.5 whitespace-pre-wrap text-sm">{m.summary}</p> : null}
    </article>
  );
}
