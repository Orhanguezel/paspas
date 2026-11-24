'use client';

import { useState } from 'react';
import { Activity, DatabaseBackup, History, Lightbulb, Upload } from 'lucide-react';

import { AdminDbAuthGate } from './admin-db-auth-gate';
import { DbInfoCard } from './db-info-card';
import { AutomaticBackupsCard } from './automatic-backups-card';
import { ServerResources } from './server-resources';
import { DbRecentAudit } from './db-recent-audit';

import { FullDbHeader } from '../fullDb/full-db-header';
import { FullDbImportPanel } from '../fullDb/full-db-import-panel';
import { SnapshotsPanel } from '../fullDb/snapshots-panel';

import { useAdminT } from '@/app/(main)/admin/_components/common/useAdminT';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export function AdminDbClient() {
  const t = useAdminT('admin.db');
  const [section, setSection] = useState('overview');

  return (
    <AdminDbAuthGate>
      {({ adminSkip }) => (
        <div className="w-full min-w-0 max-w-7xl space-y-5">
          {/* Page Header */}
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{t('title')}</h1>

                {/* Help Popover */}
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="ghost" size="sm" className="size-8 p-0">
                      <Lightbulb className="size-4 text-muted-foreground" />
                      <span className="sr-only">{t('help.pageTitle')}</span>
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)]">
                    <div className="space-y-3">
                      <p className="text-sm font-semibold">{t('help.dbAdmin')}</p>
                      <ul className="space-y-2 text-sm text-muted-foreground">
                        <li>
                          <span className="font-medium text-foreground">{t('fullDbActions')}</span> ·{' '}
                          {t('help.fullDbDesc')}
                        </li>
                        <li>
                          <span className="font-medium text-foreground">{t('manualBackups')}</span> ·{' '}
                          {t('help.snapshotDesc')}
                        </li>
                      </ul>
                    </div>
                  </PopoverContent>
                </Popover>
              </div>

              <p className="text-sm text-muted-foreground">{t('description')}</p>
            </div>
          </div>

          <Tabs value={section} onValueChange={setSection} className="min-w-0 gap-4">
            <TabsList
              aria-label={t('sections.label')}
              className="grid h-auto w-full grid-cols-2 gap-1 sm:w-fit sm:grid-cols-4"
            >
              <TabsTrigger value="overview" className="px-2"><Activity aria-hidden="true" /> {t('sections.overview')}</TabsTrigger>
              <TabsTrigger value="backups" className="px-2"><DatabaseBackup aria-hidden="true" /> {t('sections.backups')}</TabsTrigger>
              <TabsTrigger value="import" className="px-2"><Upload aria-hidden="true" /> {t('sections.import')}</TabsTrigger>
              <TabsTrigger value="history" className="px-2"><History aria-hidden="true" /> {t('sections.history')}</TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="min-w-0 space-y-4">
              <ServerResources enabled={!adminSkip && section === 'overview'} />
              <DbInfoCard />
            </TabsContent>

            <TabsContent value="backups" forceMount className="min-w-0 max-w-5xl space-y-4 data-[state=inactive]:hidden">
              {section === 'backups' && <AutomaticBackupsCard adminSkip={adminSkip} />}
              <FullDbHeader />
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">{t('manualBackups')}</CardTitle>
                </CardHeader>
                <CardContent>
                  <SnapshotsPanel adminSkip={adminSkip || section !== 'backups'} />
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="import" forceMount className="min-w-0 max-w-5xl data-[state=inactive]:hidden">
              <FullDbImportPanel />
            </TabsContent>

            <TabsContent value="history" className="min-w-0 max-w-5xl">
              <DbRecentAudit />
            </TabsContent>
          </Tabs>
        </div>
      )}
    </AdminDbAuthGate>
  );
}
