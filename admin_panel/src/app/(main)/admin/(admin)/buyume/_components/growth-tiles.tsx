'use client';

import type { TranslateFn } from '@/i18n';
import { formatGrowthDay, formatGrowthNumber, growthChangePct, growthPerDay, type GrowthMeasurement, type GrowthTarget } from '@/integrations/shared/growth/growth-model';
import { SummaryTiles } from '../growth-ui';

type Props = {
  latest?: GrowthMeasurement;
  target: GrowthTarget | null;
  openCount: number;
  overdueCount: number;
  onTasks: () => void;
  t: TranslateFn;
};

const tone = (value: number | null, goal?: number) => (goal == null || value == null ? undefined : value >= goal ? 'text-emerald-700 dark:text-emerald-300' : undefined);
const pct = (n: number | null) => (n == null ? '' : `${n > 0 ? '+' : ''}${n}%`);

/** Son ölçümün 7 günlük penceresi, günlük ortalama; her kutuda sıradaki ara hedef. */
export function GrowthTiles({ latest, target, openCount, overdueCount, onTasks, t }: Props) {
  const clicks = latest ? growthPerDay(latest.clicks) : null;
  const impressions = latest ? growthPerDay(latest.impressions) : null;
  const change = (cur: number, prev: number) => { const p = growthChangePct(cur, prev); return p == null ? '' : t('tiles.change', { pct: pct(p) }); };
  const goal = (v?: number) => (v == null ? '' : t('tiles.target', { value: formatGrowthNumber(v, 0) }));
  const join = (...parts: string[]) => parts.filter(Boolean).join(' · ');

  return (<div className="space-y-2">
    {latest ? <p className="text-caption text-muted-foreground">{t('tiles.window', { start: formatGrowthDay(latest.periodStart), end: formatGrowthDay(latest.periodEnd) })} · {t(latest.data?.alignedPeriods ? 'period.aligned' : 'period.legacy')}</p> : null}
    <SummaryTiles tiles={[
      { key: 'clicks', label: t('tiles.clicks'), value: formatGrowthNumber(clicks), tone: tone(clicks, target?.clicksPerDay),
        hint: join(goal(target?.clicksPerDay), latest ? change(latest.clicks, latest.prevClicks) : '') },
      { key: 'impressions', label: t('tiles.impressions'), value: formatGrowthNumber(impressions), tone: tone(impressions, target?.impressionsPerDay),
        hint: join(goal(target?.impressionsPerDay), latest ? change(latest.impressions, latest.prevImpressions) : '') },
      { key: 'indexed', label: t('tiles.indexed'), value: latest?.indexedUrls ?? '—', tone: tone(latest?.indexedUrls ?? null, target?.indexedUrls),
        hint: join(goal(target?.indexedUrls), t('period.snapshot')) },
      { key: 'priority', label: t('tiles.priority'), value: latest ? `${latest.priorityIndexed ?? '—'} / ${latest.priorityTotal}` : '—',
        tone: latest && latest.priorityIndexed === latest.priorityTotal ? 'text-emerald-700 dark:text-emerald-300' : undefined, hint: latest ? formatGrowthDay(latest.measuredOn) : '' },
      { key: 'tasks', label: t('tiles.tasks'), value: openCount, onClick: onTasks,
        tone: overdueCount ? 'text-amber-700 dark:text-amber-300' : undefined, hint: overdueCount ? t('tiles.overdue', { count: overdueCount }) : t('tiles.noOverdue') },
    ]} />
    </div>
  );
}
