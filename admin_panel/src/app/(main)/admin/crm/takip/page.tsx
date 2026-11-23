'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { type TaskView, useCrmTasksQuery } from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';
import TaskOutcome, { formatCrmDate } from './task-outcome';

const views: Array<[TaskView, string]> = [
  ['today', 'Bugün'], ['overdue', 'Geciken'], ['waiting', 'Müşteriden beklenen'],
  ['unscheduled', 'Sonraki adım yok'], ['all', 'Tüm görevler'],
];

export default function FollowUpPage() {
  const params = useSearchParams();
  const companyId = params.get('firma');
  const [taskView, setTaskView] = useState<TaskView>(companyId ? 'all' : 'today');
  const [offset, setOffset] = useState(0);
  const { currentData: data, isFetching, isError, refetch } = useCrmTasksQuery({ taskView, offset, companyId: companyId ?? undefined });

  return (
    <main className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Görev ve Takip</h1>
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
          <li key={task.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
            <div className="min-w-0 space-y-1">
              <h2 className="break-words font-semibold">{task.subject}</h2>
              <p className="flex flex-wrap gap-2 text-sm text-muted-foreground">
                {task.company_id && <Link className="underline" href={`/admin/crm?firma=${task.company_id}`}>{task.company_name}</Link>}
                {task.ref_type === 'firsat' && <Link className="underline" href={`/admin/firsat?firsat=${task.ref_id}`}>{task.deal_title}</Link>}
                <span>{task.owner_name || 'Sorumlu atanmamış'}</span><span>{formatCrmDate(task.due_at)}</span>
              </p>
              {task.result && <p className="break-words text-sm">{task.result}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{task.done ? 'Tamamlandı' : task.waiting_on_customer ? 'Müşteride' : 'Bizde'}</Badge>
              <TaskOutcome id={task.id} subject={task.subject} done={Boolean(task.done)} />
            </div>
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
    </main>
  );
}
