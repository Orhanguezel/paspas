'use client';

import { RefreshCcw } from 'lucide-react';

import { useAdminT } from '@/app/(main)/admin/_components/common/useAdminT';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useListAutomaticDbBackupsQuery } from '@/integrations/hooks';

import { formatDate, formatSize } from '../shared/format';

export function AutomaticBackupsCard({ adminSkip }: { adminSkip: boolean }) {
  const t = useAdminT('admin.db.automaticBackups');
  const { data, isFetching, isError, refetch } = useListAutomaticDbBackupsQuery(undefined, {
    skip: adminSkip,
    refetchOnMountOrArgChange: true,
  });

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-start justify-between gap-3 sm:flex-row">
        <div className="space-y-1.5">
          <CardTitle className="text-base">{t('title')}</CardTitle>
          <CardDescription>{t('description')}</CardDescription>
        </div>
        <Button size="sm" variant="outline" disabled={adminSkip || isFetching} onClick={() => void refetch()}>
          <RefreshCcw className="size-4" /> {t('refresh')}
        </Button>
      </CardHeader>
      <CardContent aria-busy={isFetching}>
        {isError ? (
          <p role="alert" className="text-sm text-destructive">{t('error')}</p>
        ) : !data ? (
          <p role="status" className="text-sm text-muted-foreground">{t('loading')}</p>
        ) : data.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('empty')}</p>
        ) : (
          <ul className="divide-y overflow-hidden rounded-xl border">
            {data.map((backup) => (
              <li key={backup.id} className="grid items-start gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-medium">{formatDate(backup.createdAt)}</p>
                  <p className="break-all font-mono text-xs text-muted-foreground">{backup.id}</p>
                </div>
                <div className="min-w-0 space-y-1">
                  <p className="break-all text-sm">{[backup.host, backup.database].filter(Boolean).join(' · ') || '—'}</p>
                  <p className="text-xs text-muted-foreground">{t('sqlSize', { size: formatSize(backup.sizeBytes) })}</p>
                </div>
                <div>
                  <Badge variant={backup.integrity === 'verified' ? 'outline' : 'destructive'}>
                    {t(backup.integrity === 'verified' ? 'verified' : 'invalid')}
                  </Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
