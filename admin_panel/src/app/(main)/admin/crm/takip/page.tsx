'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { type CrmTask, type TaskView, useCrmTasksQuery } from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';
import { formatCrmDate } from './task-outcome';
import TaskDetailSheet from './task-detail-sheet';

const views: Array<[TaskView, string]> = [
  ['today', 'Bugün'], ['overdue', 'Geciken'], ['waiting', 'Müşteriden beklenen'],
  ['unscheduled', 'Sonraki adım yok'], ['all', 'Tüm görevler'],
];

export default function FollowUpPage() {
  const params = useSearchParams();
  const companyId = params.get('firma');
  const [taskView, setTaskView] = useState<TaskView>(companyId ? 'all' : 'today');
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<CrmTask>();
  const [detailOpen, setDetailOpen] = useState(false);
  const trigger = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { currentData: data, isFetching, isError, refetch } = useCrmTasksQuery({ taskView, offset, companyId: companyId ?? undefined });

  return (
    <main className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold outline-none">Görev ve Takip</h1>
        <Button variant="outline" asChild className="min-h-11"><Link href={companyId ? `/admin/crm?firma=${companyId}` : '/admin/crm'}>Firmalara dön</Link></Button>
      </div>
      <div className="flex flex-wrap gap-2" aria-label="Görev görünümü">
        {views.map(([value, label]) => (
          <Button key={value} className="min-h-11" variant={value === taskView ? 'default' : 'outline'} aria-pressed={taskView === value} onClick={() => { setTaskView(value); setOffset(0); }}>{label}</Button>
        ))}
      </div>
      {isFetching && !data && <p role="status">Görevler yükleniyor…</p>}
      {isError && <p role="alert">Görevler yüklenemedi. <Button variant="link" onClick={() => refetch()}>Yeniden dene</Button></p>}
      {data?.items.length === 0 && <p className="rounded-xl border bg-card p-5 text-muted-foreground">Bu görünümde görev bulunamadı.</p>}
      <ul className="space-y-2">
        {data?.items.map(task => (
          <li key={task.id} className="relative rounded-xl border bg-card text-card-foreground">
            <button type="button" aria-haspopup="dialog" aria-label={task.subject + ' görevini aç'}
              className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl p-4 text-start hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              onClick={event => {
                trigger.current = event.currentTarget;
                setSelected(task);
                setDetailOpen(true);
              }}>
              <span className="min-w-0 space-y-1">
                <span className="line-clamp-2 break-words font-semibold">{task.subject}</span>
                <span className="flex flex-wrap gap-2 text-sm">
                  <span>{task.owner_name || 'Sorumlu atanmamış'}</span>
                  <span>{formatCrmDate(task.due_at)}</span>
                </span>
                {task.result && <span className="line-clamp-1 break-words text-sm">{task.result}</span>}
              </span>
              <span className="flex items-center gap-2">
                <Badge variant="outline">{task.done ? 'Tamamlandı' : task.waiting_on_customer ? 'Müşteride' : 'Bizde'}</Badge>
                <ChevronRight className="size-4" aria-hidden="true" />
              </span>
            </button>
            {(task.company_id || task.ref_type === 'firsat') && (
              <div className="flex flex-wrap gap-3 border-t px-4 py-2 text-sm">
                {task.company_id && <Link className="break-words underline" href={`/admin/crm?firma=${task.company_id}`}>{task.company_name || 'Firma kartı'}</Link>}
                {task.ref_type === 'firsat' && task.ref_id && <Link className="break-words underline" href={`/admin/firsat?firsat=${task.ref_id}`}>{task.deal_title || 'Satış fırsatı'}</Link>}
              </div>
            )}
          </li>
        ))}
      </ul>
      {data && data.total > 30 && (
        <div className="flex items-center gap-2">
          <Button variant="outline" disabled={!offset} onClick={() => setOffset(offset - 30)}>Önceki</Button>
          <span className="text-sm">{offset + 1}–{Math.min(offset + 30, data.total)} / {data.total}</span>
          <Button variant="outline" disabled={offset + 30 >= data.total} onClick={() => setOffset(offset + 30)}>Sonraki</Button>
        </div>
      )}
      <TaskDetailSheet task={selected} open={detailOpen} onOpenChange={setDetailOpen} returnFocus={() => trigger.current?.isConnected ? trigger.current : heading.current} />
    </main>
  );
}
