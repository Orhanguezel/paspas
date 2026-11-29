'use client';
import { QueueEstimate, ForecastEnd, QuantitySummary } from '@/components/queue-estimate';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';

import {
  closestCorners,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertTriangle,
  Clock3,
  GripVertical,
  LayoutList,
  LayoutGrid,
  RefreshCcw,
  Wrench,
  User,
} from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocaleContext } from '@/i18n/LocaleProvider';
import {
  useListIsYukleriAdminQuery,
  useUpdateIsYukuAdminMutation,
} from '@/integrations/endpoints/admin/erp/is_yukler_admin.endpoints';
import { useListMakinelerAdminQuery } from '@/integrations/endpoints/admin/erp/makine_havuzu_admin.endpoints';
import { IS_YUKU_DURUM_BADGE, IS_YUKU_DURUM_LABELS, type IsYukuDto } from '@/integrations/shared/erp/is_yukler.types';

type MakineGrubu = {
  makineId: string;
  makineKod: string;
  makineAd: string;
  items: IsYukuDto[];
};

type ViewMode = 'list' | 'grid';

function fmtDate(value: string | null) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('tr-TR', {timeZone:'Europe/Istanbul',  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function fmtOnlyDate(value: string | null) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit' });
}

function fmtDuration(totalDk: number) {
  if (totalDk >= 1440) {
    const gun = Math.floor(totalDk / 1440);
    const saat = Math.floor((totalDk % 1440) / 60);
    const dakika = totalDk % 60;
    return [`${gun} gün`, saat ? `${saat} saat` : '', dakika ? `${dakika} dk` : ''].filter(Boolean).join(' ');
  }
  if (totalDk < 60) return `${totalDk}dk`;
  const s = Math.floor(totalDk / 60);
  const d = totalDk % 60;
  return d ? `${s}s ${d}dk` : `${s}s`;
}

function findGroupId(groups: MakineGrubu[], itemId: string) {
  return groups.find((g) => g.items.some((item) => item.kuyrukId === itemId))?.makineId ?? null;
}

// ─── Liste satiri (kompakt) ─────────────────────────────────

function ListRow({
  item,
  isBusy: _isBusy,
}: {
  item: IsYukuDto;
  isBusy: boolean;
}) {
  const isRunning = item.durum === 'calisiyor';
  const isDone = item.durum === 'tamamlandi';
  const isLocked = isRunning || isDone;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.kuyrukId,
    disabled: isLocked,
  });
  const style = { transform: CSS.Transform.toString(transform), transition };

  const terminRiski = Boolean(
    item.terminTarihi &&
      (item.tahminAciklama ? item.tahminiBitis : item.planlananBitis) &&
      new Date((item.tahminAciklama ? item.tahminiBitis : item.planlananBitis)!).getTime() > new Date(item.terminTarihi).getTime(),
  );

  const rowBorder = isDone
    ? 'border-destructive/[var(--panel-appearance-color-opacity-b322f5a71)] bg-destructive/[var(--panel-appearance-color-opacity-d1ce334b6)] dark:border-destructive/[var(--panel-appearance-color-opacity-aa57740de)] dark:bg-destructive/[var(--panel-appearance-color-opacity-3ccce1f4d)] opacity-[var(--panel-appearance-opacity-973b372a5)]'
    : isRunning
      ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-700 dark:bg-emerald-950'
      : 'bg-background';

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center gap-2 rounded-md border px-3 py-2 text-sm leading-normal transition ${
        isDragging ? 'opacity-[var(--panel-appearance-opacity-b4af4e0d4)]' : ''
      } ${rowBorder}`}
    >
      {/* Grip */}
      <button
        type="button"
        className={`shrink-0 ${isLocked ? 'text-muted-foreground/[var(--panel-appearance-color-opacity-aa57740de)] cursor-not-allowed' : 'text-muted-foreground hover:text-foreground'}`}
        {...attributes}
        {...(isLocked ? {} : listeners)}
      >
        <GripVertical className="size-4" />
      </button>

      {/* Sıra */}
      <span className="w-5 shrink-0 text-center font-mono text-xs text-muted-foreground">{item.sira}</span>

      {/* Emir No */}
      <Link
        href={`/admin/uretim-emirleri/${item.uretimEmriId}`}
        className="w-36 shrink-0 whitespace-nowrap font-mono font-semibold text-sm hover:underline"
      >
        {item.emirNo}
      </Link>

      {/* Orta: Ürün adı + Operasyon adı — boşluğu dolduran alan */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 min-w-0">
          {item.mamulKod && (
            <span className="hidden sm:inline shrink-0 font-mono text-xs text-muted-foreground">{item.mamulKod}</span>
          )}
          <span className="min-w-0 truncate font-bold text-base">
            {item.mamulAd ?? item.urunAd ?? '—'}
          </span>
          {item.montaj && (
            <Badge variant="secondary" className="shrink-0 px-1.5 py-0 text-[length:var(--panel-appearance-text-38cb6b4a2)] gap-0.5 bg-amber-100 text-amber-800 border-amber-300">
              <Wrench className="size-3" />
              Montaj
            </Badge>
          )}
        </div>
        {(item.taraf || item.operasyonAdi) && (
          <div className="truncate text-xs text-muted-foreground leading-tight mt-0.5">
            {item.taraf ? `${item.taraf.toLocaleUpperCase('tr-TR')} · ` : ''}{item.operasyonAdi}
          </div>
        )}
      </div>

      <div className="hidden sm:block min-w-72 flex-1"><QuantitySummary item={item}/></div>
      <div className="hidden lg:block min-w-40 flex-1"><ForecastEnd value={item.tahminiBitis}/><details className="mt-2 text-sm text-muted-foreground"><summary className="cursor-pointer">Kaydedilmiş plan ve ayrıntılar</summary><p>Plan başlangıcı: {fmtDate(item.planlananBaslangic)}</p><p>Plan bitişi: {fmtDate(item.planlananBitis)}</p><p>Net üretim süresi: {fmtDuration(item.hazirlikSuresiDk+item.planlananSureDk)}</p><QueueEstimate {...item}/></details></div>
      {/* Durum badge */}
      <div className="w-16 shrink-0 flex items-center justify-end">
        {item.durum !== 'bekliyor' && (
          <Badge variant={IS_YUKU_DURUM_BADGE[item.durum] ?? 'outline'} className="px-1.5 py-0 text-xs">
            {IS_YUKU_DURUM_LABELS[item.durum] ?? item.durum}
          </Badge>
        )}
      </div>
    </div>
  );
}

// ─── Grid kart satiri ───────────────────────────────────────

function GridRow({
  item,
  isBusy: _isBusy,
}: {
  item: IsYukuDto;
  isBusy: boolean;
}) {
  const isRunning = item.durum === 'calisiyor';
  const isDone = item.durum === 'tamamlandi';
  const isLocked = isRunning || isDone;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.kuyrukId,
    disabled: isLocked,
  });
  const style = { transform: CSS.Transform.toString(transform), transition };

  const cardBorder = isDone
    ? 'border-destructive/[var(--panel-appearance-color-opacity-b322f5a71)] bg-destructive/[var(--panel-appearance-color-opacity-d1ce334b6)] dark:border-destructive/[var(--panel-appearance-color-opacity-aa57740de)] dark:bg-destructive/[var(--panel-appearance-color-opacity-3ccce1f4d)] opacity-[var(--panel-appearance-opacity-973b372a5)]'
    : isRunning
      ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-700 dark:bg-emerald-950'
      : 'bg-background';

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`rounded-md border px-2.5 py-1.5 text-[length:var(--panel-appearance-text-6d3b65a0d)] transition ${
        isDragging ? 'opacity-[var(--panel-appearance-opacity-d2cbad71f)]' : ''
      } ${cardBorder}`}
    >
      <div className="flex items-center gap-1.5 mb-1">
        <button
          type="button"
          className={`shrink-0 ${isLocked ? 'text-muted-foreground/[var(--panel-appearance-color-opacity-aa57740de)] cursor-not-allowed' : 'text-muted-foreground hover:text-foreground'}`}
          {...attributes}
          {...(isLocked ? {} : listeners)}
        >
          <GripVertical className="size-3.5" />
        </button>
        <span className="font-mono text-muted-foreground text-[length:var(--panel-appearance-text-38cb6b4a2)]">{item.sira}</span>
        <Link href={`/admin/uretim-emirleri/${item.uretimEmriId}`} className="font-mono font-semibold hover:underline">
          {item.emirNo}
        </Link>
        {item.montaj && (
          <Badge variant="secondary" className="px-1.5 py-0.5 text-xs gap-1 bg-amber-100 text-amber-800 border-amber-300">
            <Wrench className="size-3" />
            Montaj
          </Badge>
        )}
        {item.durum !== 'bekliyor' && (
          <Badge variant={IS_YUKU_DURUM_BADGE[item.durum] ?? 'outline'} className="ml-auto px-1.5 py-0 text-[length:var(--panel-appearance-text-38cb6b4a2)]">
            {IS_YUKU_DURUM_LABELS[item.durum] ?? item.durum}
          </Badge>
        )}
      </div>
      <div className="ml-6 space-y-0.5">
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-muted-foreground text-[length:var(--panel-appearance-text-38cb6b4a2)]">{item.urunKod}</span>
          {item.operasyonAdi && <span className="font-bold text-base">{item.operasyonAdi}</span>}
        </div>
        <div className="py-3"><QuantitySummary item={item}/></div><ForecastEnd value={item.tahminiBitis}/><QueueEstimate {...item}/>

      </div>
    </div>
  );
}

// ─── Makine grubu ───────────────────────────────────────────

function MakineGrubuBasligi({ group }: { group: MakineGrubu }) {
  const calisanSayisi = group.items.filter((item) => item.durum === 'calisiyor').length;
  const bitisBelirsiz = group.items.some(item => item.tahminAciklama && !item.tahminiBitis);
  const sonIsBitis = group.items.reduce((latest, item) => {
    const end = item.tahminAciklama ? item.tahminiBitis : item.planlananBitis;
    if (!end) return latest;
    if (!latest) return end;
    return new Date(end) > new Date(latest) ? end : latest;
  }, null as string | null);

  return (<div className="flex flex-wrap items-center gap-2 border-b bg-muted/[var(--panel-appearance-color-opacity-b322f5a71)] px-3 py-1">
        <span className="font-mono text-sm font-bold text-foreground">{group.makineKod}</span>
        <span className="text-sm font-medium">{group.makineAd}</span>
        <div className="ml-auto grid grid-cols-2 items-center gap-3 text-xs sm:grid-cols-4">
          <div className="text-center">
            <div className="text-muted-foreground">İş</div>
            <div className="font-semibold tabular-nums">{group.items.length}</div>
          </div>
          <div className="text-center">
            <div className="text-muted-foreground">Aktif</div>
            <div className="font-semibold tabular-nums text-[color:var(--panel-success-ink)]">{calisanSayisi}</div>
          </div>
          <div className="text-center">
            <div className="text-muted-foreground">Net kalan süre</div>
            <div className="font-semibold tabular-nums whitespace-nowrap">{group.items.reduce((sum,item)=>sum+(item.miktarHesabi?.hesaplanabilir?item.miktarHesabi.kalanSureSaniye/3600:Math.max(0,item.planlananMiktar-item.uretilenMiktar)/Math.max(1,item.planlananMiktar)*item.planlananSureDk/60),0).toLocaleString('tr-TR',{maximumFractionDigits:2})} saat</div>
          </div>
          <div className="text-center">
            <div className="text-muted-foreground">Tahmini son bitiş</div>
            {bitisBelirsiz ? <div className="text-amber-700">Bitiş belirsiz</div> : sonIsBitis ? (
              <div className="font-semibold tabular-nums">{fmtDate(sonIsBitis)}</div>
            ) : (
              <div className="text-muted-foreground">—</div>
            )}
          </div>
        </div>
      </div>);
}

function IsYukuPanosu({ groups }: { groups: MakineGrubu[] }) {
  return <div role="region" aria-label="Makine panosu" tabIndex={0} className="flex max-w-full gap-3 overflow-x-auto pb-2">
    {groups.map(group => <section key={group.makineId} aria-label={group.makineAd} className="w-[min(20rem,85vw)] shrink-0 rounded-lg border">
      <MakineGrubuBasligi group={group} />
      <ol className="space-y-2 p-2">
        {!group.items.length && <li className="p-3 text-center text-sm text-muted-foreground">Kuyruk boş</li>}
        {group.items.map(item => <li key={item.kuyrukId} className="space-y-2 rounded-md border bg-card p-2">
          <Link href={`/admin/uretim-emirleri/${item.uretimEmriId}`} className="block break-words text-sm font-semibold hover:underline">
            {item.mamulAd ?? item.urunAd ?? item.emirNo}
          </Link>
          <p className="break-words text-xs text-muted-foreground">{[item.emirNo, item.operasyonAdi, item.taraf].filter(Boolean).join(' · ')}</p>
          <div className="flex flex-wrap gap-1">
            <Badge variant="outline">{IS_YUKU_DURUM_LABELS[item.durum] || (item.durum === 'calisiyor' ? 'Çalışıyor' : item.durum === 'duraklatildi' ? 'Duraklatıldı' : 'Bekliyor')}</Badge>
            {item.montaj && <Badge variant="secondary">Montaj</Badge>}
          </div>
          <QuantitySummary item={item} />
          <ForecastEnd value={item.tahminiBitis} />
        </li>)}
      </ol>
    </section>)}
  </div>;
}

function MakineGrubuPanel({
  group,
  isBusy,
  viewMode,
}: {
  group: MakineGrubu;
  isBusy: boolean;
  viewMode: ViewMode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `container:${group.makineId}` });
  const RowComp = viewMode === 'grid' ? GridRow : ListRow;

  return (
    <div className="rounded-lg border">
      <MakineGrubuBasligi group={group} />
      <div
        ref={setNodeRef}
        className={`p-1.5 transition ${viewMode === 'grid' ? 'space-y-1.5' : 'space-y-0.5'} ${isOver ? 'bg-primary/[var(--panel-appearance-color-opacity-d1ce334b6)]' : ''}`}
      >
        <SortableContext items={group.items.map((item) => item.kuyrukId)} strategy={verticalListSortingStrategy}>
          {group.items.length === 0 ? (
            <div className="py-4 text-center text-xs text-muted-foreground">Kuyruk boş</div>
          ) : (
            group.items.map((item) => (
              <RowComp key={item.kuyrukId} item={item} isBusy={isBusy} />
            ))
          )}
        </SortableContext>
      </div>
    </div>
  );
}

// ─── Main ────────────────────────────────────────────────────

export default function IsYukleriClient({ board = false }: { board?: boolean }) {
  const { t } = useLocaleContext();
  const [makineId, setMakineId] = useState('hepsi');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [showCompleted, setShowCompleted] = useState(false);
  const params = {
    ...(makineId !== 'hepsi' ? { makineId } : {}),
    ...(showCompleted ? { tamamlananlariGoster: true } : {}),
  };

  const { data, isLoading, isFetching, refetch } = useListIsYukleriAdminQuery(
    Object.keys(params).length > 0 ? params : undefined,
    { pollingInterval: 30_000, refetchOnFocus: true },
  );
  const { data: makineler } = useListMakinelerAdminQuery({});
  const [updateIsYuku, updateState] = useUpdateIsYukuAdminMutation();

  const [localGroups, setLocalGroups] = useState<MakineGrubu[]>([]);
  const summary = useMemo(() => {
    const groups = localGroups.length;
    const totalJobs = localGroups.reduce((sum, group) => sum + group.items.length, 0);
    const activeJobs = localGroups.reduce(
      (sum, group) => sum + group.items.filter((item) => item.durum === 'calisiyor').length,
      0,
    );
    return { groups, totalJobs, activeJobs };
  }, [localGroups]);

  useEffect(() => {
    const machineList = (makineler?.items ?? [])
      .filter(
        (machine) =>
          machine.isActive &&
          machine.durum === 'aktif' &&
          machine.isYuklerindeGoster &&
          (makineId === 'hepsi' || machine.id === makineId),
      )
      .map((machine) => ({ makineId: machine.id, makineKod: machine.kod, makineAd: machine.ad }));
    const nextGroups = machineList.map((machine) => ({
      ...machine,
      items: (data?.items ?? [])
          .filter((item) => item.makineId === machine.makineId && !item.bosMakine)
          .sort((a, b) => {
            const p = (d: string) => (d === 'calisiyor' || d === 'duraklatildi' ? 0 : d === 'bekliyor' ? 1 : 2);
            return p(a.durum) !== p(b.durum) ? p(a.durum) - p(b.durum) : a.sira - b.sira;
          }),
    }));
    setLocalGroups(nextGroups);
  }, [data?.items, makineler?.items, makineId]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const sourceGroupId = findGroupId(localGroups, String(active.id));
    if (!sourceGroupId) return;

    const overId = String(over.id);
    const targetGroupId = overId.startsWith('container:')
      ? overId.replace('container:', '')
      : findGroupId(localGroups, overId);
    if (!targetGroupId) return;

    const sourceGroup = localGroups.find((g) => g.makineId === sourceGroupId);
    const targetGroup = localGroups.find((g) => g.makineId === targetGroupId);
    if (!sourceGroup || !targetGroup) return;

    const sourceIndex = sourceGroup.items.findIndex((item) => item.kuyrukId === active.id);
    if (sourceIndex === -1) return;

    const targetIndex = overId.startsWith('container:')
      ? targetGroup.items.length
      : Math.max(targetGroup.items.findIndex((item) => item.kuyrukId === over.id), 0);

    if (sourceGroupId === targetGroupId && sourceIndex === targetIndex) return;

    const movedItem = sourceGroup.items[sourceIndex];

    if (movedItem.durum === 'calisiyor' || movedItem.durum === 'tamamlandi') {
      toast.warning('Çalışan veya tamamlanmış iş sırası değiştirilemez.');
      return;
    }

    // Same-group: prevent any move that would shift a calisiyor item's position.
    // arrayMove(arr, si, ti) shifts calisiyor when:
    //   si < ci && ti >= ci  → calisiyor shifts up
    //   si > ci && ti <= ci  → calisiyor shifts down
    if (sourceGroupId === targetGroupId) {
      const ci = sourceGroup.items.findIndex((i) => i.durum === 'calisiyor');
      if (ci !== -1) {
        if (
          (sourceIndex < ci && targetIndex >= ci) ||
          (sourceIndex > ci && targetIndex <= ci)
        ) {
          toast.warning('Çalışmakta olan üretimin konumu değiştirilemez.');
          return;
        }
      }
    }

    // Hedef grupta sabit (çalışan/tamamlanmış) işlerin önüne bırakılamaz
    const lockedCount = targetGroup.items.filter((i) => i.durum === 'calisiyor' || i.durum === 'tamamlandi').length;
    const safeTargetIndex = Math.max(targetIndex, lockedCount);

    const nextGroups = localGroups.map((g) => ({ ...g, items: [...g.items] }));
    const nextSource = nextGroups.find((g) => g.makineId === sourceGroupId);
    const nextTarget = nextGroups.find((g) => g.makineId === targetGroupId);
    if (!nextSource || !nextTarget) return;

    if (sourceGroupId === targetGroupId) {
      nextSource.items = arrayMove(nextSource.items, sourceIndex, safeTargetIndex).map((item, index) => ({
        ...item,
        sira: index + 1,
      }));
    } else {
      nextSource.items.splice(sourceIndex, 1);
      nextSource.items = nextSource.items.map((item, index) => ({ ...item, sira: index + 1 }));
      const moved = { ...movedItem, makineId: targetGroupId };
      nextTarget.items.splice(safeTargetIndex, 0, moved);
      nextTarget.items = nextTarget.items.map((item, index) => ({ ...item, sira: index + 1 }));
    }

    setLocalGroups(nextGroups);

    try {
      await updateIsYuku({
        id: movedItem.kuyrukId,
        body: { makineId: targetGroupId, sira: safeTargetIndex + 1 },
      }).unwrap();
      toast.success(
        sourceGroupId === targetGroupId
          ? t('admin.erp.isYukler.messages.reordered')
          : t('admin.erp.isYukler.messages.moved'),
      );
    } catch (error: unknown) {
      const detail =
        typeof error === 'object' &&
        error !== null &&
        'data' in error &&
        typeof error.data === 'object' &&
        error.data !== null &&
        'error' in error.data &&
        typeof error.data.error === 'object' &&
        error.data.error !== null &&
        'detail' in error.data.error &&
        typeof error.data.error.detail === 'string'
          ? error.data.error.detail
          : null;
      toast.error(detail ?? t('admin.erp.isYukler.messages.moveError'));
      const machineList = (makineler?.items ?? [])
        .filter(
          (machine) =>
            machine.isActive &&
            machine.durum === 'aktif' &&
            machine.isYuklerindeGoster &&
            (makineId === 'hepsi' || machine.id === makineId),
        )
        .map((machine) => ({ makineId: machine.id, makineKod: machine.kod, makineAd: machine.ad }));
      const rollback = machineList.map((machine) => ({
        ...machine,
        items: (data?.items ?? [])
          .filter((item) => item.makineId === machine.makineId && !item.bosMakine)
          .sort((a, b) => {
            const p = (d: string) => (d === 'calisiyor' || d === 'duraklatildi' ? 0 : d === 'bekliyor' ? 1 : 2);
            return p(a.durum) !== p(b.durum) ? p(a.durum) - p(b.durum) : a.sira - b.sira;
          }),
      }));
      setLocalGroups(rollback);
    }
  }

  return (
    <div className="space-y-3">
      {/* Header: özet + filtre + görünüm toggle tek satır */}
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-semibold text-lg">{t('admin.erp.isYukler.title')}</h1>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>{summary.groups} makine</span>
          <span>·</span>
          <span>{summary.totalJobs} iş</span>
          <span>·</span>
          <span className="text-[color:var(--panel-success-ink)]">{summary.activeJobs} aktif</span>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          <Select value={makineId} onValueChange={setMakineId}>
            <SelectTrigger className="h-8 w-48 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="hepsi">Tüm Makineler</SelectItem>
              {(makineler?.items ?? []).map((m) => (
                <SelectItem key={m.id} value={m.id}>{m.kod} — {m.ad}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            variant={showCompleted ? 'secondary' : 'outline'}
            size="sm"
            className="h-8 text-xs"
            onClick={() => setShowCompleted((v) => !v)}
          >
            {showCompleted ? 'Tümü' : 'Tamamlananları Göster'}
          </Button>

          {!board && <div className="flex rounded-md border">
            <Button
              variant={viewMode === 'list' ? 'secondary' : 'ghost'}
              size="icon"
              className="size-8 rounded-r-none"
              onClick={() => setViewMode('list')}
            >
              <LayoutList className="size-3.5" />
            </Button>
            <Button
              variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
              size="icon"
              className="size-8 rounded-l-none"
              onClick={() => setViewMode('grid')}
            >
              <LayoutGrid className="size-3.5" />
            </Button>
          </div>}

          <Button variant="outline" size="icon" className="size-8" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCcw className={isFetching ? 'size-3.5 animate-spin' : 'size-3.5'} />
          </Button>
        </div>
      </div>

      {/* İçerik */}
      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : localGroups.length === 0 ? (
        <div className="rounded-lg border border-dashed py-12 text-center text-muted-foreground text-sm">
          {t('admin.erp.isYukler.notFound')}
        </div>
      ) : board ? <IsYukuPanosu groups={localGroups} /> : (
        <DndContext sensors={sensors} collisionDetection={closestCorners} onDragEnd={handleDragEnd}>
          <div className="space-y-3">
            {localGroups.map((group) => (
              <MakineGrubuPanel
                key={group.makineId}
                group={group}
                isBusy={updateState.isLoading}
                viewMode={viewMode}
              />
            ))}
          </div>
        </DndContext>
      )}
    </div>
  );
}
