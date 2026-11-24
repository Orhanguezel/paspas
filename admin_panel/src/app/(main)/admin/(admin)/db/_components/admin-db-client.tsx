'use client';

import { useState } from 'react';
import { Activity, Database, Lightbulb } from 'lucide-react';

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
        <div className="min-w-0 space-y-5">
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
                  <PopoverContent align="start" className="w-80">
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

          <Tabs value={section} onValueChange={setSection} className="gap-4">
            <TabsList aria-label={t('sections.label')} className="h-auto max-w-full flex-wrap justify-start">
              <TabsTrigger value="overview" className="px-3"><Activity aria-hidden="true" /> {t('sections.overview')}</TabsTrigger>
              <TabsTrigger value="operations" className="px-3"><Database aria-hidden="true" /> {t('sections.operations')}</TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="min-w-0 space-y-5">
              <ServerResources enabled={!adminSkip && section === 'overview'} />
              <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <AutomaticBackupsCard adminSkip={adminSkip} />
                <DbInfoCard />
              </div>
            </TabsContent>

            <TabsContent value="operations" forceMount className="space-y-4 data-[state=inactive]:hidden">
              <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">{t('fullDbActions')}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <FullDbHeader />
                    <FullDbImportPanel />
                  </CardContent>
                </Card>
                <DbRecentAudit />
              </div>
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">{t('manualBackups')}</CardTitle>
                </CardHeader>
                <CardContent>
                  <SnapshotsPanel adminSkip={adminSkip || section !== 'operations'} />
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      )}
    </AdminDbAuthGate>
  );
}
