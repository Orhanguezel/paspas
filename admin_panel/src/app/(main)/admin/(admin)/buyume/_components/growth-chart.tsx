'use client';

import { useId, useMemo } from 'react';
import { GrowthSection } from '../growth-ui';
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts';
import { type ChartConfig, ChartContainer, ChartLegend, ChartLegendContent, ChartTooltipContent } from '@/components/ui/chart';
import type { TranslateFn } from '@/i18n';
import { GROWTH_GSC_LAG_DAYS, formatGrowthDay, growthIsPartialDay, type GrowthMeasurement, type GrowthTarget } from '@/integrations/shared/growth/growth-model';

type Props = { latest?: GrowthMeasurement; target: GrowthTarget | null; today: string; t: TranslateFn };

/**
 * Son ölçümün günlük serisi: gösterim (sol eksen, alan), tıklama ve kendi kaydımızdaki Google ziyaretçisi (sağ eksen).
 * Son 3 gün gölgeli: GSC henüz kesinleşmedi, düşüş gibi görünür ama veri eksiktir.
 */
export function GrowthChart({ latest, target, today, t }: Props) {
  const gradientId = useId();
  // GSC'nin henüz hiç satır vermediği son günler 0 değil boş çizilir (yoksa grafik sert düşüş gösterir).
  const data = useMemo(() => (latest?.data?.daily ?? []).map((d) => {
    const partial = d.date > (latest?.data?.gscFinalThrough ?? latest?.periodEnd ?? today) || growthIsPartialDay(d.date, today);
    return {
      ...d,
      impressions: partial ? null : d.impressions,
      clicks: partial ? null : d.clicks,
      label: new Date(`${d.date}T12:00:00Z`).toLocaleDateString('tr-TR', { day: '2-digit', month: 'short', timeZone: 'UTC' }),
      partial,
    };
  }), [latest, today]);
  const config = useMemo(() => ({
    impressions: { label: t('chart.impressions'), color: 'var(--chart-2)' },
    clicks: { label: t('chart.clicks'), color: 'var(--chart-1)' },
    google: { label: t('chart.google'), color: 'var(--muted-foreground)' },
  }) satisfies ChartConfig, [t]);
  const partial = data.filter((d) => d.partial);
  const hasTraffic = data.some((row) => row.google != null);

  if (!data.length) {
    return <GrowthSection>{t('chart.empty')}</GrowthSection>;
  }
  return (
    <GrowthSection>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-medium">{t('chart.title')}</h2>
        <p className="text-xs text-muted-foreground">Sol eksen gösterim, sağ eksen {hasTraffic ? 'tıklama ve Google kaynaklı ziyaretçi' : 'tıklama'}. Kesinleşmemiş son {GROWTH_GSC_LAG_DAYS} gün GSC çizgisine dahil edilmez.</p>
      </div>
      <ChartContainer config={config} className="h-60 w-full sm:h-72" aria-label={t('chart.title')}>
        <ComposedChart data={data} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-impressions)" stopOpacity={0.3} />
              <stop offset="100%" stopColor="var(--color-impressions)" stopOpacity={0.03} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={20} tickMargin={6} />
          <YAxis yAxisId="impr" tickLine={false} axisLine={false} width={44} allowDecimals={false}
            domain={[0, (max: number) => Math.ceil(Math.max(max, (target?.impressionsPerDay ?? 0) * 1.1))]} />
          <YAxis yAxisId="clk" orientation="right" tickLine={false} axisLine={false} width={32} allowDecimals={false} />
          {partial.length ? <ReferenceArea yAxisId="impr" x1={partial[0].label} x2={partial[partial.length - 1].label} fill="var(--muted)" fillOpacity={0.6} /> : null}
          {target ? <ReferenceLine yAxisId="impr" y={target.impressionsPerDay} stroke="var(--color-impressions)" strokeDasharray="6 4"
            label={{ value: formatGrowthDay(target.targetDate), position: 'insideTopLeft', fill: 'var(--muted-foreground)' }} /> : null}
          <Tooltip cursor={{ strokeDasharray: '3 3' }} content={<ChartTooltipContent labelFormatter={(_, p) => {
            const row = p?.[0]?.payload as (typeof data)[number] | undefined;
            return row ? `${formatGrowthDay(row.date)}${row.partial ? ` (${t('chart.partial')})` : ''}` : '';
          }} />} />
          <ChartLegend content={<ChartLegendContent />} />
          <Area yAxisId="impr" type="monotone" dataKey="impressions" stroke="var(--color-impressions)" fill={`url(#${gradientId})`} />
          <Line yAxisId="clk" type="monotone" dataKey="clicks" stroke="var(--color-clicks)" dot={false} />
          {hasTraffic ? <Line yAxisId="clk" type="monotone" dataKey="google" stroke="var(--color-google)" strokeDasharray="4 3" dot={false} /> : null}
        </ComposedChart>
      </ChartContainer>
    </GrowthSection>
  );
}
