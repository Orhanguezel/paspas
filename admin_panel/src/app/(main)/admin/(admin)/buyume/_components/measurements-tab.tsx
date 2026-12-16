'use client';

import type { TranslateFn } from '@/i18n';
import { useState } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { SidePanel, SidePanelBody, SidePanelHeader } from '../growth-ui';
import { formatGrowthDay, formatGrowthNumber, type GrowthMeasurement } from '@/integrations/shared/growth/growth-model';
import { TABLE_HEAD_ROW, TableFrame } from '../growth-ui';
import { MeasurementDetail } from './measurement-detail';

type Props = { measurements: GrowthMeasurement[]; loading: boolean; t: TranslateFn; tc: TranslateFn };

/** Ölçüm arşivi (yeniden eskiye); satıra tıklayınca öncelikli sayfalar, sorgular ve dizin durumu. */
export function MeasurementsTab({ measurements, loading, t, tc }: Props) {
  const [openId, setOpenId] = useState<number | null>(null);
  const open = measurements.find((m) => m.id === openId);

  return (
    <>
      <TableFrame loading={loading} empty={!measurements.length} loadingText={tc('loading')} emptyText={t('measurements.empty')}>
        <Table>
          <TableHeader><TableRow className={TABLE_HEAD_ROW}>
            <TableHead className="w-32">{t('measurements.date')}</TableHead>
            <TableHead className="w-44">{t('measurements.window')}</TableHead>
            <TableHead className="text-right">{t('measurements.clicks')}</TableHead>
            <TableHead className="text-right">{t('measurements.impressions')}</TableHead>
            <TableHead className="text-right">{t('measurements.position')}</TableHead>
            <TableHead className="text-right">{t('measurements.indexed')}</TableHead>
            <TableHead className="text-right">{t('measurements.priority')}</TableHead>
            <TableHead className="text-right">{t('measurements.google')}</TableHead>
            <TableHead className="w-24">{t('measurements.source')}</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {measurements.map((m) => (
              <TableRow key={m.id} className="cursor-pointer" onClick={() => setOpenId(m.id)}>
                <TableCell className="font-medium">{formatGrowthDay(m.measuredOn)}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{formatGrowthDay(m.periodStart)} – {formatGrowthDay(m.periodEnd)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatGrowthNumber(m.clicks, 0)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatGrowthNumber(m.impressions, 0)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatGrowthNumber(m.avgPosition)}</TableCell>
                <TableCell className="text-right tabular-nums">{m.indexedUrls ?? '—'}</TableCell>
                <TableCell className="text-right tabular-nums">{m.priorityIndexed ?? '—'}/{m.priorityTotal}</TableCell>
                <TableCell className="text-right tabular-nums">{m.googleVisitors ?? '—'}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{t(`measurements.sources.${m.source}`)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableFrame>
      <SidePanel open={open != null} onClose={() => setOpenId(null)} size="lg">
        <SidePanelHeader title={t('measurements.detail')} subtitle={open ? formatGrowthDay(open.measuredOn, true) : ''} />
        <SidePanelBody>{open ? <MeasurementDetail id={open.id} t={t} tc={tc} /> : null}</SidePanelBody>
      </SidePanel>
    </>
  );
}
