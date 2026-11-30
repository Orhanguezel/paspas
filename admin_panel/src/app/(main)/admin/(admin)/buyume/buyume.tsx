'use client';

import { getErrorMessage } from '@/integrations/shared/growth/growth-errors';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Activity, ListTodo, Plus, Target } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { SidePanel, SidePanelBody, SidePanelHeader } from './growth-ui';
import { useStatusQuery } from '@/integrations/hooks';
import { normalizeMeFromStatus } from '@/integrations/shared';
import { useLocaleContext } from '@/i18n/LocaleProvider';
import { useGetGrowthAdminQuery, useMeasureGrowthAdminMutation } from '@/integrations/endpoints/admin/growth-admin-endpoints';
import {
  formatGrowthDay, groupGrowthTasks, growthDaysBetween, nextGrowthTarget,
  type GrowthJournalEntry, type GrowthTask, type GrowthTaskInput,
} from '@/integrations/shared/growth/growth-model';
import { GrowthPage, GrowthPageHeader, GrowthTabs, GrowthEmpty } from './growth-layout';
import { buildTranslator } from '@/i18n/translation-utils';
import growthCopy from './growth-copy.json';
import { GrowthTiles } from './_components/growth-tiles';
import { GrowthChart } from './_components/growth-chart';
import { StoryTab } from './_components/story-tab';
import { TasksTab } from './_components/tasks-tab';
import { MeasurementsTab } from './_components/measurements-tab';
import { JournalForm } from './_components/journal-form';
import { TaskForm } from './_components/task-form';
import { TargetForm } from './_components/target-form';
import { TrafficTab } from './_components/traffic-tab';
import { CompetitorsTab } from './_components/competitors-tab';

const growthT = buildTranslator({ translations: { tr: growthCopy }, locales: ["tr"], fallbackChain: ["tr"] });

type Editing = { kind: 'target' } | { kind: 'note'; entry?: GrowthJournalEntry } | { kind: 'task'; task?: GrowthTask; initial?: Partial<GrowthTaskInput> } | null;
const TABS = ['hikaye', 'gorevler', 'olcumler', 'kaynaklar', 'rakipler'] as const;

/**
 * Büyüme günlüğü: hedefe giden yolun tek sayfası. Üstte son ölçüm ve sıradaki ara hedef, grafikte günlük seri;
 * sekmelerde tarihli hikâye (günlük + ölçümler), gün gün görevler ve ölçüm arşivi.
 */
export default function Buyume() {
  const t = growthT;
  const { t: adminT } = useLocaleContext();
  const tc: typeof growthT = (key, params, fallback) => adminT('admin.erp.common.' + key, params, fallback ?? ({ loading: 'Yükleniyor…', edit: 'Düzenle', delete: 'Sil', cancel: 'Vazgeç', saveFailed: 'İşlem kaydedilemedi.' } as Record<string, string>)[key]);
  const params = useSearchParams();
  const [tab, setActiveTab] = useState<(typeof TABS)[number]>(() => TABS.find((x) => x === params.get('tab')) ?? 'hikaye');
  const { data: status } = useStatusQuery();
  const canEdit = Boolean(normalizeMeFromStatus(status)?.isAdmin);
  const canDelete = canEdit;
  const { data, isLoading, isError, refetch } = useGetGrowthAdminQuery();
  const [measure, { isLoading: measuring }] = useMeasureGrowthAdminMutation();
  const [editing, setEditing] = useState<Editing>(null);

  const today = data?.today ?? new Date().toISOString().slice(0, 10);
  const latest = data?.measurements[0];
  const target = data ? nextGrowthTarget(data.targets, today) : null;
  const tasks = groupGrowthTasks(data?.tasks ?? [], today);
  const summary = !target ? '' : target.targetDate >= today
    ? t('summary', { date: formatGrowthDay(target.targetDate), days: growthDaysBetween(today, target.targetDate) })
    : t('summaryDone', { date: formatGrowthDay(target.targetDate) });

  async function runMeasure() {
    try { await measure().unwrap(); toast.success(t('toasts.measured')); }
    catch (e) { toast.error(getErrorMessage(e, tc('saveFailed'))); }
  }
  useEffect(() => {
    const syncTab = () => setActiveTab(TABS.find((x) => x === new URLSearchParams(window.location.search).get('tab')) ?? 'hikaye');
    window.addEventListener('popstate', syncTab);
    return () => window.removeEventListener('popstate', syncTab);
  }, []);

  const setTab = (v: string) => {
    const next = TABS.find((x) => x === v);
    if (!next) return;
    setActiveTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', next);
    window.history.replaceState(window.history.state, '', url);
  };

  return (
    <GrowthPage>
      <GrowthPageHeader
        title={t('title')}
        description={isLoading ? tc('loading') : summary}
        actions={canEdit ? <>
          <Button size="sm" variant="outline" disabled={!data} onClick={() => setEditing({ kind: "target" })}><Target /> Hedef belirle</Button>
          <Button size="sm" variant="outline" onClick={runMeasure} disabled={measuring || !data?.providers.searchConsole} title={data?.providers.searchConsole ? undefined : "Promats Search Console bağlantısı yapılandırılmamış"}><Activity /> {measuring ? t('measuring') : t('measure')}</Button>
          <Button size="sm" variant="outline" disabled={!data} onClick={() => setEditing({ kind: 'task' })}><ListTodo /> {t('addTask')}</Button>
          <Button size="sm" disabled={!data} onClick={() => setEditing({ kind: 'note' })}><Plus /> {t('addNote')}</Button>
        </> : null}
      />
      {isLoading && <p role="status" className="text-sm text-muted-foreground">Büyüme günlüğü yükleniyor…</p>}
      {data && !data.providers.searchConsole && <p className="text-sm text-muted-foreground">Yeni Search Console ölçümü için Promats bağlantısı gerekiyor. Önceki ölçümleri arşivde görebilirsiniz.</p>}
      {isError ? <GrowthEmpty title="Büyüme günlüğü yüklenemedi">
        <Button onClick={() => void refetch()} variant="outline">Yeniden dene</Button>
      </GrowthEmpty> : null}
      {data && tab !== 'kaynaklar' ? (
        <GrowthTiles latest={latest} target={target} openCount={tasks.openCount} overdueCount={tasks.overdueCount} onTasks={() => setTab('gorevler')} t={t} />
      ) : null}
      {data ? <Tabs value={tab} onValueChange={setTab}>
        <GrowthTabs sekmeler={[
          { deger: 'hikaye', etiket: t('tabs.story') },
          { deger: 'gorevler', etiket: t('tabs.tasks'), sayac: tasks.openCount },
          { deger: 'olcumler', etiket: t('tabs.measurements') },
          { deger: 'kaynaklar', etiket: 'Kaynaklar' },
          { deger: 'rakipler', etiket: t('tabs.competitors') },
        ]} />
        <TabsContent value="hikaye" className="mt-4 space-y-4">
          <GrowthChart latest={latest} target={target} today={today} t={t} />
          <StoryTab canEdit={canEdit} canDelete={canDelete} journal={data?.journal ?? []} measurements={data?.measurements ?? []} onEdit={(entry) => setEditing({ kind: 'note', entry })} t={t} tc={tc} />
        </TabsContent>
        <TabsContent value="gorevler" className="mt-4">
          <TasksTab canEdit={canEdit} canDelete={canDelete} groups={tasks.groups} closed={tasks.closed} today={today} onEdit={(task) => setEditing({ kind: 'task', task })} t={t} tc={tc} />
        </TabsContent>
        <TabsContent value="olcumler" className="mt-4 space-y-4">
          <GrowthChart latest={latest} target={target} today={today} t={t} />
          <MeasurementsTab measurements={data?.measurements ?? []} loading={isLoading} t={t} tc={tc} />
        </TabsContent>
        <TabsContent value="kaynaklar" className="mt-4"><TrafficTab /></TabsContent>
        <TabsContent value="rakipler" className="mt-4">
          <CompetitorsTab canEdit={canEdit} canDelete={canDelete} queries={latest?.data?.topQueries} onCreateTask={(initial) => setEditing({ kind: 'task', initial })} />
        </TabsContent>
      </Tabs> : null}
      <SidePanel open={canEdit && editing != null} onClose={() => setEditing(null)} size="md">
        <SidePanelHeader
          title={editing?.kind === 'target' ? 'Büyüme hedefi' : editing?.kind === 'task' ? t('form.taskTitle') : t('form.noteTitle')}
          subtitle={editing?.kind === 'target' ? 'Büyüme hedefi' : editing?.kind === 'task' ? t('form.taskHint') : t('form.noteHint')}
        />
        <SidePanelBody>
          {editing?.kind === 'target' ? <TargetForm target={target} today={today} onDone={() => setEditing(null)} /> : editing?.kind === 'task'
            ? <TaskForm key={editing.task?.id ?? editing.initial?.title ?? 'new'} task={editing.task} initial={editing.initial} closeAfterSave={Boolean(editing.initial)} today={today} onDone={() => setEditing(null)} t={t} tc={tc} />
            : editing?.kind === 'note'
              ? <JournalForm key={editing.entry?.id ?? 'new'} entry={editing.entry} today={today} onDone={() => setEditing(null)} t={t} tc={tc} />
              : null}
        </SidePanelBody>
      </SidePanel>
    </GrowthPage>
  );
}
