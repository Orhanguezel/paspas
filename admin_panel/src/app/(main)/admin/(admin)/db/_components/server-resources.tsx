'use client';

import { Cpu, HardDrive, MemoryStick, RefreshCcw, type LucideIcon } from 'lucide-react';

import { useAdminT } from '@/app/(main)/admin/_components/common/useAdminT';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { useGetServerResourcesQuery } from '@/integrations/hooks';
import { cn } from '@/lib/utils';

const number = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
const load = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const clock = new Intl.DateTimeFormat('tr-TR', { timeStyle: 'medium' });
const resourceGrid = 'grid gap-3 @3xl:grid-cols-3';

function formatCapacity(bytes: number) {
  const mib = bytes / 1024 ** 2;
  return mib >= 1024 ? `${number.format(mib / 1024)} GiB` : `${number.format(mib)} MiB`;
}

function percent(value: number) {
  return `%${number.format(value)}`;
}

function UsageCard({
  icon: Icon, label, value, usedPercent, detail, critical,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  usedPercent: number;
  detail: string;
  critical?: string;
}) {
  return (
    <Card className={cn('min-w-0 gap-2 py-4', critical && 'border-destructive/50')}>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 px-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid size-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
            <Icon aria-hidden="true" className="size-4" />
          </span>
          <CardTitle className="text-sm">{label}</CardTitle>
        </div>
        {critical && <Badge variant="destructive">{critical}</Badge>}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-2.5 px-4 sm:px-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-xl font-semibold tabular-nums xl:text-2xl">{value}</p>
          <span className="text-sm text-muted-foreground tabular-nums">{percent(usedPercent)}</span>
        </div>
        <Progress
          aria-label={label}
          aria-valuenow={usedPercent}
          value={usedPercent}
          className={cn('h-1.5', critical && 'bg-destructive/15 [&_[data-slot=progress-indicator]]:bg-destructive')}
        />
        <p className="text-sm text-muted-foreground">{detail}</p>
      </CardContent>
    </Card>
  );
}

export function ServerResources({ enabled }: { enabled: boolean }) {
  const t = useAdminT('admin.db.serverResources');
  const { data, isError, isFetching, refetch } = useGetServerResourcesQuery(undefined, {
    skip: !enabled,
    pollingInterval: 30_000,
    skipPollingIfUnfocused: true,
    refetchOnMountOrArgChange: true,
  });

  return (
    <section className="@container min-w-0 space-y-3" aria-labelledby="server-resources-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="server-resources-heading" className="text-base font-semibold">{t('title')}</h2>
        <div className="flex flex-wrap items-center gap-2">
          {data && (
            <span className="text-xs text-muted-foreground">
              {t('lastSample', { time: clock.format(new Date(data.sampledAt)) })}
            </span>
          )}
          <Button size="sm" variant="outline" disabled={!enabled || isFetching} onClick={() => void refetch()}>
            <RefreshCcw aria-hidden="true" className={cn('size-4', isFetching && 'motion-safe:animate-spin')} /> {t('refresh')}
          </Button>
        </div>
      </div>
      {isError && <p role="alert" className="rounded-lg border border-destructive/40 bg-card p-3 text-sm text-destructive">{t(data ? 'stale' : 'error')}</p>}
      {!data && !isError && (
        <div className={resourceGrid} role="status" aria-label={t('loading')}>
          {[1, 2, 3].map((key) => <Skeleton key={key} className="h-36 w-full rounded-xl" />)}
        </div>
      )}
      {data && (
        <div className={resourceGrid}>
          <UsageCard
            icon={HardDrive} label={t('disk')} value={formatCapacity(data.disk.totalBytes)}
            usedPercent={data.disk.usedPercent}
            detail={t('usedAvailable', { used: formatCapacity(data.disk.usedBytes), available: formatCapacity(data.disk.availableBytes) })}
            critical={data.disk.usedPercent >= 95 ? t('diskCritical') : undefined}
          />
          <UsageCard
            icon={MemoryStick} label={t('memory')} value={formatCapacity(data.memory.totalBytes)}
            usedPercent={data.memory.usedPercent}
            detail={t('usedAvailable', { used: formatCapacity(data.memory.usedBytes), available: formatCapacity(data.memory.availableBytes) })}
          />
          <UsageCard
            icon={Cpu} label={t('cpu')} value={t('cores', { count: data.cpu.logicalCores })}
            usedPercent={data.cpu.usedPercent}
            detail={t('loadAverage', { values: data.cpu.loadAverage.map((value) => load.format(value)).join(' / ') })}
          />
        </div>
      )}
    </section>
  );
}
