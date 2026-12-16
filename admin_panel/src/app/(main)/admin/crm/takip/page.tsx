'use client';

import { GmailConnection } from "./gmail-connection";
import { CorporateMailConnection } from "./corporate-mail-connection";
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Ellipsis } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { type CrmTask, type TaskView, useCrmDealsQuery, useCrmTasksQuery } from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';
import type { TaskIntent } from './task-outcome';
import TaskDetailSheet, { compactTaskTitle, plannedTaskDate, taskStatus } from './task-detail-sheet';

const views: Array<[TaskView, string]> = [
  ['today', 'Bugün'], ['overdue', 'Geciken'], ['upcoming', 'Yaklaşan'], ['waiting', 'Karşı taraftan beklenen'],
  ['all', 'Tümü'], ['unscheduled', 'Tarihi belirlenmeyen'],
];
const pageSize = 30;

export default function FollowUpPage() {
  const params = useSearchParams();
  const companyId = params.get('firma') ?? undefined;
  const filter = params.get('gorunum');
  const missing = filter === 'eksik';
  const taskView = views.find(([key]) => key === filter)?.[0] ?? (companyId ? 'all' : 'today');
  const offset = Math.min(30000, Math.max(0, Number.parseInt(params.get('bas') ?? '0', 10) || 0));
  const [selected, setSelected] = useState<{ task: CrmTask; intent: TaskIntent }>();
  const [detailOpen, setDetailOpen] = useState(false);
  const trigger = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const scrollKey = 'crm-takip-scroll:' + params.toString();
  const tasks = useCrmTasksQuery({ taskView, offset: missing ? 0 : offset, companyId });
  const gaps = useCrmDealsQuery({ followupMissing: true, musteriId: companyId, limit: missing ? pageSize : 1, offset: missing ? offset : 0 });
  const { currentData: data, isFetching, isError, refetch } = missing ? gaps : tasks;
  const counts = (tasks.currentData ?? tasks.data)?.counts;

  useEffect(() => {
    if (!data) return;
    const saved = sessionStorage.getItem(scrollKey);
    if (saved === null) return;
    document.querySelector('[data-slot="admin-content"]')?.scrollTo(0, Number(saved));
    sessionStorage.removeItem(scrollKey);
  }, [data, scrollKey]);

  function rememberScroll() {
    const content = document.querySelector('[data-slot="admin-content"]');
    if (content) sessionStorage.setItem(scrollKey, String(content.scrollTop));
  }

  function selectView(view: string, start = 0) {
    const search = new URLSearchParams(params.toString());
    search.set('gorunum', view);
    if (start) search.set('bas', String(start));
    else search.delete('bas');
    window.history.replaceState(null, '', '?' + search.toString());
  }

  function openTask(task: CrmTask, intent: TaskIntent, element?: HTMLElement) {
    trigger.current = element ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setSelected({ task, intent });
    setDetailOpen(true);
  }

  return <main className="min-w-0 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold outline-none">Görev ve Takip</h1>
      <Button variant="outline" asChild><Link href={companyId ? `/admin/crm?firma=${companyId}` : '/admin/crm'} onClick={rememberScroll}>Firmalara dön</Link></Button>
    </div>
    <GmailConnection />
    <CorporateMailConnection />
    <div className="flex flex-wrap gap-2" aria-label="Görev görünümü">
      {views.map(([value, label]) => <Button key={value} size="sm" variant={!missing && value === taskView ? 'default' : 'outline'}
        aria-pressed={!missing && taskView === value} onClick={() => selectView(value)}>
        {label}{counts && <span className="tabular-nums opacity-80">{counts[value]}</span>}
      </Button>)}
      <Button size="sm" variant={missing ? 'default' : 'outline'} aria-pressed={missing} onClick={() => selectView('eksik')}>Sonraki adım yok{gaps.currentData && <span className="tabular-nums opacity-80">{gaps.currentData.total}</span>}</Button>
    </div>
    {isFetching && !data && <p role="status">Kayıtlar yükleniyor…</p>}
    {isError && <p role="alert">Kayıtlar yüklenemedi. <Button variant="link" onClick={() => void refetch()}>Yeniden dene</Button></p>}
    {data?.items.length === 0 && <p className="rounded-lg border bg-card p-4 text-muted-foreground">{missing ? 'Sonraki adımı eksik fırsat bulunamadı.' : 'Bu görünümde görev bulunamadı.'}</p>}
    {missing ? <section aria-label="Takibi eksik fırsatlar" className="space-y-2">
      <p className="text-sm text-muted-foreground">Sonraki adımı ve açık görevi bulunmayan fırsatlar.</p>
      {gaps.currentData?.items.map(deal => <div key={deal.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border bg-card px-3 py-2 text-sm">
        {deal.musteri_id && <Link className="break-words underline" onClick={rememberScroll} href={`/admin/crm?firma=${deal.musteri_id}`}>{deal.musteri_adi || 'Firma kartı'}</Link>}
        <Link className="break-words font-medium underline" onClick={rememberScroll} href={`/admin/firsat?firsat=${deal.id}`}>{deal.title}</Link>
      </div>)}
    </section> : Boolean(tasks.currentData?.items.length) && <div className="rounded-lg border bg-card">
      <div aria-hidden="true" className="hidden grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_minmax(7rem,.7fr)_minmax(6rem,.7fr)_auto] gap-3 border-b bg-muted px-3 py-2 text-xs font-medium text-muted-foreground lg:grid">
        <span>Firma / Yetkili</span><span>Yapılacak iş</span><span>Planlanan tarih</span><span>Sıra kimde</span><span className="w-44">İşlem</span>
      </div>
      <ul aria-label="Görevler" className="divide-y">
        {tasks.currentData?.items.map(task => {
          const closed = Boolean(task.done || task.task_resolution === 'cancelled');
          return <li key={task.id} className="grid grid-cols-2 items-start gap-x-3 gap-y-2 px-3 py-2.5 text-sm lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_minmax(7rem,.7fr)_minmax(6rem,.7fr)_auto]">
            <div className="col-span-2 min-w-0 lg:col-span-1">
              {task.company_id ? <Link className="break-words font-medium underline" onClick={rememberScroll} href={`/admin/crm?firma=${task.company_id}`}>{task.company_name || 'Firma kartı'}</Link> : <span className="text-muted-foreground">Firma belirtilmedi</span>}
              {task.contact_name && <p className="break-words text-xs text-muted-foreground">{task.contact_name}</p>}
              {task.ref_type === 'firsat' && task.ref_id && <Link className="block truncate text-xs underline" onClick={rememberScroll} href={`/admin/firsat?firsat=${task.ref_id}`}>{task.deal_title || 'Fırsat'}</Link>}
            </div>
            <div className="col-span-2 min-w-0 lg:col-span-1">
              <button type="button" className="line-clamp-2 break-words text-left font-medium hover:underline" aria-haspopup="dialog"
                onClick={event => openTask(task, 'detail', event.currentTarget)}>{compactTaskTitle(task.subject)}</button>
              {task.needs_clarification ? <p className="text-xs text-muted-foreground">Görev netleştirilmeli</p> : null}
              <p className="truncate text-xs text-muted-foreground">Sorumlu {task.owner_name || 'atanmamış'}</p>
            </div>
            <p className="tabular-nums">{plannedTaskDate(task)}</p>
            <div><Badge variant="outline">{taskStatus(task)}</Badge></div>
            <div className="col-span-2 flex min-w-0 flex-wrap items-center gap-1 lg:col-span-1 lg:w-44">
              <Button size="sm" variant="outline" onClick={event => openTask(task, closed ? 'detail' : 'completed', event.currentTarget)}>{closed ? 'Sonuç geçmişi' : 'Sonuç kaydet'}</Button>
              {!closed && <>
                <Button size="sm" variant="ghost" onClick={event => openTask(task, 'rescheduled', event.currentTarget)}>Ertele</Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" aria-label="Görev işlemleri" className="size-8"><Ellipsis /></Button></DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => openTask(task, 'edit')}>Düzenle</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => openTask(task, 'cancelled')}>İptal et</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>}
            </div>
          </li>;
        })}
      </ul>
    </div>}
    {data && (data.total > pageSize || offset > 0) && <div className="flex items-center gap-2">
      <Button variant="outline" disabled={!offset} onClick={() => selectView(missing ? 'eksik' : taskView, offset - pageSize)}>Önceki</Button>
      <span className="text-sm">{data.items.length ? `${offset + 1}–${Math.min(offset + pageSize, data.total)} / ${data.total}` : `0 / ${data.total}`}</span>
      <Button variant="outline" disabled={offset + pageSize >= data.total} onClick={() => selectView(missing ? 'eksik' : taskView, offset + pageSize)}>Sonraki</Button>
    </div>}
    <TaskDetailSheet task={selected?.task} intent={selected?.intent ?? 'detail'} open={detailOpen} onOpenChange={setDetailOpen}
      returnFocus={() => trigger.current?.isConnected ? trigger.current : heading.current} />
  </main>;
}
