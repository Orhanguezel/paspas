'use client';

import { useListAdminAuditLogsQuery } from '@/integrations/hooks';
import { useAdminT } from '@/app/(main)/admin/_components/common/useAdminT';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';

const dateTime = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'short' });

export function DbRecentAudit() {
  const t = useAdminT('admin.db.audit');
  const { data, isLoading, isError } = useListAdminAuditLogsQuery({
    resource: 'db',
    limit: 10,
    order: 'desc',
  });
  const items = data?.items ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('title')}</CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div role="status" aria-label={t('loading')} className="space-y-2">
            {[1, 2, 3].map((row) => <Skeleton key={row} className="h-14 w-full" />)}
          </div>
        ) : isError ? (
          <p role="alert" className="text-sm text-destructive">{t('error')}</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('noData')}</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {items.map((log) => (
              <li key={log.id} className="space-y-1.5 px-4 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 break-words text-sm font-medium">
                    {log.activity_text || t('unknownAction')}
                  </p>
                  <Badge variant={log.success ? 'secondary' : 'destructive'}>
                    {t(log.success ? 'success' : 'failed')}
                  </Badge>
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="min-w-0 break-all">{log.actor_name || log.actor_email || t('unknownActor')}</span>
                  <time dateTime={log.created_at}>{dateTime.format(new Date(log.created_at))}</time>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
