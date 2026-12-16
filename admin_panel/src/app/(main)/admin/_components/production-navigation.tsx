'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { useStatusQuery } from '@/integrations/hooks';
import { canAccessAdminPath, type PanelRole } from '@/navigation/permissions';

type ProductionView = 'orders' | 'list' | 'board' | 'gantt';

export function ProductionNavigation({ view }: { view: ProductionView }) {
  const { data } = useStatusQuery();
  const roles = (data?.user?.roles ?? []) as PanelRole[];
  const orders = '/admin/uretim-emirleri';
  const workloads = '/admin/is-yukler';
  const gantt = '/admin/gantt';
  const canViewOrders = canAccessAdminPath(roles, orders);
  const canViewWorkloads = canAccessAdminPath(roles, workloads);
  const canViewGantt = canAccessAdminPath(roles, gantt);

  if (!canViewOrders && !canViewWorkloads) return null;

  return <div className="mb-4 space-y-2">
    <h1 className="text-xl font-semibold">Üretim Yönetimi</h1>
    <nav aria-label="Üretim yönetimi" className="flex flex-wrap gap-2">
      {canViewOrders && <Button asChild variant={view === 'orders' ? 'secondary' : 'outline'}>
        <Link href={orders} aria-current={view === 'orders' ? 'page' : undefined}>Üretim Emirleri</Link>
      </Button>}
      {canViewWorkloads && <Button asChild variant={view !== 'orders' ? 'secondary' : 'outline'}>
        <Link href={workloads} aria-current={view !== 'orders' ? 'true' : undefined}>Makine İş Yükleri</Link>
      </Button>}
    </nav>
    {view !== 'orders' && canViewWorkloads && <nav aria-label="İş yükü görünümü" className="flex flex-wrap gap-2">
      <Button asChild size="sm" variant={view === 'list' ? 'secondary' : 'ghost'}>
        <Link href={workloads} aria-current={view === 'list' ? 'page' : undefined}>Liste</Link>
      </Button>
      <Button asChild size="sm" variant={view === 'board' ? 'secondary' : 'ghost'}>
        <Link href={workloads + '?gorunum=pano'} aria-current={view === 'board' ? 'page' : undefined}>Pano</Link>
      </Button>
      {canViewGantt && <Button asChild size="sm" variant={view === 'gantt' ? 'secondary' : 'ghost'}>
        <Link href={gantt} aria-current={view === 'gantt' ? 'page' : undefined}>Gantt</Link>
      </Button>}
    </nav>}
  </div>;
}
