'use client';

import type { TranslateFn } from '@/i18n';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useGetGrowthMeasurementAdminQuery } from '@/integrations/endpoints/admin/growth-admin-endpoints';
import { formatGrowthNumber, growthIsIndexedState, type GrowthPageRow } from '@/integrations/shared/growth/growth-model';
import { TABLE_HEAD_ROW } from '../growth-ui';

type Props = { id: number; t: TranslateFn; tc: TranslateFn };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="space-y-2"><h3 className="text-sm font-semibold">{title}</h3><div className="overflow-x-auto rounded-lg border">{children}</div></section>;
}

function PageTable({ rows, head, t }: { rows: GrowthPageRow[]; head: string; t: TranslateFn }) {
  return (
    <Table>
      <TableHeader><TableRow className={TABLE_HEAD_ROW}>
        <TableHead>{head}</TableHead>
        <TableHead className="text-right">{t('measurements.impressions')}</TableHead>
        <TableHead className="text-right">{t('measurements.clicks')}</TableHead>
        <TableHead className="text-right">{t('measurements.position')}</TableHead>
      </TableRow></TableHeader>
      <TableBody>{rows.map((r) => (
        <TableRow key={r.key}>
          <TableCell className="max-w-[320px] truncate text-sm">{r.key}</TableCell>
          <TableCell className="text-right tabular-nums">{r.impressions}</TableCell>
          <TableCell className="text-right tabular-nums">{r.clicks}</TableCell>
          <TableCell className="text-right tabular-nums">{formatGrowthNumber(r.position)}</TableCell>
        </TableRow>
      ))}</TableBody>
    </Table>
  );
}

/** Bir ölçümün tam verisi: öncelikli sayfaların dizin durumu, en çok gösterim alan sayfalar, sorgular, dizin dağılımı. */
export function MeasurementDetail({ id, t, tc }: Props) {
  const { data, isLoading } = useGetGrowthMeasurementAdminQuery({ id });
  if (isLoading) return <p className="text-sm text-muted-foreground">{tc('loading')}</p>;
  const d = data?.data;
  if (!d?.priority?.length && !d?.topPages?.length) return <p className="text-sm text-muted-foreground">{t('measurements.noData')}</p>;

  return (
    <div className="space-y-6">
      {d.priority?.length ? (
        <Section title={t('measurements.priorityTable')}>
          <Table>
            <TableHeader><TableRow className={TABLE_HEAD_ROW}>
              <TableHead>{t('measurements.page')}</TableHead>
              <TableHead>{t('measurements.state')}</TableHead>
              <TableHead className="text-right">{t('measurements.impressions')}</TableHead>
              <TableHead className="text-right">{t('measurements.clicks')}</TableHead>
              <TableHead className="text-right">{t('measurements.position')}</TableHead>
            </TableRow></TableHeader>
            <TableBody>{d.priority.map((p) => (
              <TableRow key={p.path}>
                <TableCell className="text-sm">{p.path}</TableCell>
                <TableCell className={`text-xs ${growthIsIndexedState(p.state) ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>{p.state}</TableCell>
                <TableCell className="text-right tabular-nums">{p.impressions}</TableCell>
                <TableCell className="text-right tabular-nums">{p.clicks}</TableCell>
                <TableCell className="text-right tabular-nums">{formatGrowthNumber(p.position)}</TableCell>
              </TableRow>
            ))}</TableBody>
          </Table>
        </Section>
      ) : null}
      {d.topPages?.length ? <Section title={t('measurements.topPages')}><PageTable rows={d.topPages} head={t('measurements.page')} t={t} /></Section> : null}
      {d.topQueries?.length ? <Section title={t('measurements.topQueries')}><PageTable rows={d.topQueries} head={t('measurements.query')} t={t} /></Section> : null}
      {d.coverage?.length ? (
        <Section title={t('measurements.coverage')}>
          <ul className="divide-y text-sm">{d.coverage.map((c) => (
            <li key={c.state} className="flex justify-between px-3 py-1.5"><span>{c.state}</span><span className="tabular-nums">{c.n}</span></li>
          ))}</ul>
        </Section>
      ) : null}
    </div>
  );
}
