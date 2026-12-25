'use client';
import { machineSortName, orderMachineGroups } from '@/integrations/shared/erp/machine-display-order';
import { machineLabel } from '@/lib/erp/machine-label';
import { operationAmounts } from '@/lib/erp/operation-amounts';
import { ForecastEnd, QuantitySummary, quantityValues } from '@/components/queue-estimate';
import { baslamadi, isBitisi, musteriEtiketi, netKalanSaat, saatMetni, urunBasligi, yukOrani } from './is-yuku-karti';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import MakineAtamalariDialog from './makine-atamalari-dialog';

import {
  RefreshCcw,
  Wrench,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocaleContext } from '@/i18n/LocaleProvider';
import {
  useListIsYukleriAdminQuery,
} from '@/integrations/endpoints/admin/erp/is_yukler_admin.endpoints';
import { useListMakinelerAdminQuery } from '@/integrations/endpoints/admin/erp/makine_havuzu_admin.endpoints';
import { IS_YUKU_DURUM_LABELS, type IsYukuDto } from '@/integrations/shared/erp/is_yukler.types';

type MakineGrubu = {
  makineId: string;
  makineKod: string;
  makineAd: string;
  items: IsYukuDto[];
};


function fmtDate(value: string | null) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('tr-TR', {timeZone:'Europe/Istanbul',  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

const orderText = 'text-black font-normal [&_p]:text-black [&_p]:font-normal';

function IsYukuKarti({ item }: { item: IsYukuDto }) {
  const isRunning = item.durum === 'calisiyor';
  const compact = baslamadi(item);
  const { baslik, altBaslik } = urunBasligi(item);
  const { unit, target, produced, remaining } = quantityValues(operationAmounts(item));
  const amount = (value: number) => `${value.toLocaleString('tr-TR')} ${unit}`;
  const surface = isRunning
    ? 'border-[var(--state-success-border)] bg-[var(--state-success-soft)] p-3'
    : item.durum === 'tamamlandi'
      ? 'bg-muted p-2'
      : 'bg-card p-2';
  const end = isBitisi(item);

  return (
    <li>
      <Link
        href={`/admin/uretim-emirleri/${item.uretimEmriId}`}
        aria-label={`${baslik} üretim detayı`}
        className={`block space-y-1 rounded-md border text-foreground transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-ring ${surface}`}
      >
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className={`wrap-anywhere font-medium ${isRunning ? 'text-base' : 'text-sm'}`}>{baslik}</p>
            {altBaslik && <p className="wrap-anywhere text-xs">{altBaslik}</p>}
            <p className="wrap-anywhere text-xs text-muted-foreground">{musteriEtiketi(item.musteriAd)}</p>
          </div>
          {compact ? (
            <span className="shrink-0 whitespace-nowrap text-sm font-bold tabular-nums">{amount(target)}</span>
          ) : (
            <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border bg-background px-2 py-0.5 text-xs font-semibold ${isRunning ? 'border-[var(--state-success-border)] text-[color:var(--panel-success-ink)]' : 'text-muted-foreground'}`}>
              {isRunning && <span aria-hidden="true" className="size-1.5 rounded-full bg-[var(--state-success)]" />}
              {IS_YUKU_DURUM_LABELS[item.durum] ?? item.durum}
            </span>
          )}
        </div>
        {item.montaj && <Badge variant="secondary"><Wrench className="size-3" /> Montaj</Badge>}
        {!compact && (
          <dl className="grid grid-cols-3 gap-x-2 text-sm tabular-nums">
            <div><dt className="text-xs text-muted-foreground">Toplam</dt><dd className="font-bold">{amount(target)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Üretilen</dt><dd>{amount(produced)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Kalan</dt><dd>{amount(remaining)}</dd></div>
          </dl>
        )}
        <p className="flex flex-wrap justify-between gap-x-2 text-xs text-muted-foreground tabular-nums">
          <span>Planlanan bitiş: {end ? fmtDate(end) : 'Bitiş belirsiz'}</span>
          <span>Net kalan: {saatMetni(netKalanSaat(item))}</span>
        </p>
      </Link>
    </li>
  );
}

function MakineGrubuBasligi({ group, board = false, loadPercent }: { group: MakineGrubu; board?: boolean; loadPercent?: number }) {
  const calisanSayisi = group.items.filter((item) => item.durum === 'calisiyor').length;
  const bitisBelirsiz = group.items.some(item => item.tahminAciklama && !item.tahminiBitis);
  const sonIsBitis = group.items.reduce((latest, item) => {
    const end = isBitisi(item);
    if (!end) return latest;
    if (!latest) return end;
    return new Date(end) > new Date(latest) ? end : latest;
  }, null as string | null);

  return (<div className="flex flex-wrap items-center gap-2 border-b border-l-4 border-l-primary bg-muted px-3 py-3">
        <span className="text-xl font-bold">{group.makineAd}</span>
        <div className="ml-auto flex flex-wrap items-center gap-3 text-xs">
          <div className="text-center">
            <div className="text-muted-foreground">İş</div>
            <div className="font-semibold tabular-nums">{group.items.length}</div>
          </div>
          {(board || loadPercent !== undefined) && <div className="text-center">
            <div className="text-muted-foreground">Aktif</div>
            <div className="font-semibold tabular-nums text-[color:var(--panel-success-ink)]">{calisanSayisi}</div>
          </div>}
          <div className="text-center">
            <div className="text-muted-foreground">Net kalan süre</div>
            <div className="font-semibold tabular-nums whitespace-nowrap">{saatMetni(grupNetKalanSaat(group))}</div>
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
        {loadPercent !== undefined && (
          <div
            role="meter"
            aria-label="Göreli iş yükü"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={loadPercent}
            className="h-1.5 w-full overflow-hidden rounded-full bg-background"
          >
            <div className="h-full rounded-full bg-primary" style={{ width: `${loadPercent}%` }} />
          </div>
        )}
      </div>);
}

function grupNetKalanSaat(group: MakineGrubu) {
  return group.items.reduce((sum, item) => sum + netKalanSaat(item), 0);
}

function IsYukuPanosu({ groups }: { groups: MakineGrubu[] }) {
  return <div role="region" aria-label="Makine panosu" tabIndex={0} className="grid max-w-full grid-cols-[repeat(auto-fit,minmax(min(100%,21rem),1fr))] gap-3 pb-2">
    {groups.map(group => <section key={group.makineId} aria-label={group.makineAd} className="min-w-0 rounded-lg border">
      <MakineGrubuBasligi group={group} board />
      <ol className="space-y-2 p-2">
        {!group.items.length && <li className="p-3 text-center text-sm text-muted-foreground">Kuyruk boş</li>}
        {group.items.map(item => <li key={item.kuyrukId} className={`space-y-2 rounded-md border bg-white p-2 ${orderText}`}>
          <Link href={`/admin/uretim-emirleri/${item.uretimEmriId}`} className="block break-words text-base text-black font-normal hover:underline">
            {item.operasyonAdi ?? item.urunAd ?? item.emirNo}
          </Link>
          <p className="break-words text-xs">{[item.emirNo, item.mamulAd].filter(Boolean).join(' · ')}</p>
          <div className="flex flex-wrap gap-1">
            <Badge variant="outline" className="font-normal text-black">{IS_YUKU_DURUM_LABELS[item.durum] || (item.durum === 'calisiyor' ? 'Çalışıyor' : item.durum === 'duraklatildi' ? 'Duraklatıldı' : 'Bekliyor')}</Badge>
            {item.montaj && <Badge variant="secondary">Montaj</Badge>}
          </div>
          <QuantitySummary item={operationAmounts(item)} />
          <ForecastEnd value={item.tahminiBitis} />
        </li>)}
      </ol>
    </section>)}
  </div>;
}

function MakineGrubuPanel({ group, loadPercent }: { group: MakineGrubu; loadPercent: number }) {
  return (
    <section aria-label={group.makineAd} className="flex min-w-0 flex-col rounded-lg border">
      <MakineGrubuBasligi group={group} loadPercent={loadPercent} />
      {group.items.length === 0 ? (
        <div className="py-4 text-center text-xs text-muted-foreground">Kuyruk boş</div>
      ) : (
        <ol className="space-y-1.5 p-2">
          {group.items.map((item) => <IsYukuKarti key={item.kuyrukId} item={item} />)}
        </ol>
      )}
    </section>
  );
}

function IsYukuListesi({ groups }: { groups: MakineGrubu[] }) {
  const hours = groups.map(grupNetKalanSaat);
  const highest = Math.max(0, ...hours);
  return (
    <div role="region" aria-label="Makine iş yükleri listesi" tabIndex={0} className="grid max-h-[70dvh] auto-cols-[minmax(17rem,1fr)] grid-flow-col items-start gap-3 overflow-auto pb-2">
      {groups.map((group, index) => <MakineGrubuPanel key={group.makineId} group={group} loadPercent={yukOrani(hours[index] ?? 0, highest)} />)}
    </div>
  );
}

export default function IsYukleriClient({ board = false }: { board?: boolean }) {
  const { t } = useLocaleContext();
  const [makineId, setMakineId] = useState('hepsi');
  const [editAssignments, setEditAssignments] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);
  const { data: makineler, isLoading: makinelerLoading, refetch: refetchMakineler } = useListMakinelerAdminQuery({}, { refetchOnMountOrArgChange: true });
  const visibleMachines = useMemo(() => (makineler?.items ?? [])
    .filter((machine) => machine.isActive && machine.durum === 'aktif' && machine.isYuklerindeGoster)
    .map((machine) => ({ id: machine.id, kod: machine.kod, sortName: machineSortName(machine.kod, machine.ad), ad: machineLabel(machine.kod, machine.ad) })), [makineler?.items]);
  const selectedMachine = visibleMachines.some((machine) => machine.id === makineId) ? makineId : 'hepsi';
  const params = {
    ...(selectedMachine !== 'hepsi' ? { makineId: selectedMachine } : {}),
    ...(showCompleted ? { tamamlananlariGoster: true } : {}),
  };

  const { currentData: data, isLoading, isFetching, refetch } = useListIsYukleriAdminQuery(
    Object.keys(params).length > 0 ? params : undefined,
    { pollingInterval: 30_000, refetchOnFocus: true },
  );
  const localGroups = useMemo<MakineGrubu[]>(() => orderMachineGroups(
    visibleMachines,
    machine => machine.sortName,
  ).filter((machine) => selectedMachine === 'hepsi' || machine.id === selectedMachine)
    .map((machine) => ({
      makineId: machine.id,
      makineKod: machine.kod,
      makineAd: machine.ad,
      items: (data?.items ?? [])
        .filter((item) => item.makineId === machine.id && !item.bosMakine)
        .sort((a, b) => {
          const priority = (state: string) => state === 'calisiyor' || state === 'duraklatildi' ? 0 : state === 'bekliyor' ? 1 : 2;
          return priority(a.durum) - priority(b.durum) || a.sira - b.sira;
        }),
    })), [data?.items, selectedMachine, visibleMachines]);
  const summary = useMemo(() => {
    const groups = localGroups.length;
    const totalJobs = localGroups.reduce((sum, group) => sum + group.items.length, 0);
    const activeJobs = localGroups.reduce(
      (sum, group) => sum + group.items.filter((item) => item.durum === 'calisiyor').length,
      0,
    );
    return { groups, totalJobs, activeJobs };
  }, [localGroups]);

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
          <Button size="sm" onClick={() => setEditAssignments(true)}>Makine Atamalarını Düzenle</Button>
          <Select value={selectedMachine} onValueChange={setMakineId}>
            <SelectTrigger className="h-8 w-48 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="hepsi">Tüm Makineler</SelectItem>
              {visibleMachines.map((m) => (
                <SelectItem key={m.id} value={m.id}>{m.ad}</SelectItem>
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

          <Button variant="outline" size="icon" className="size-8" aria-label="İş yüklerini yenile" onClick={() => { void refetch(); void refetchMakineler(); }} disabled={isFetching}>
            <RefreshCcw className={isFetching ? 'size-3.5 animate-spin' : 'size-3.5'} />
          </Button>
        </div>
      </div>

      {editAssignments && <MakineAtamalariDialog open={editAssignments} onOpenChange={setEditAssignments}
        machines={visibleMachines}
        jobs={(data?.items ?? []).filter((item) => !item.bosMakine)} />}

      {/* İçerik */}
      {isLoading || makinelerLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : localGroups.length === 0 ? (
        <div className="rounded-lg border border-dashed py-12 text-center text-muted-foreground text-sm">
          {t('admin.erp.isYukler.notFound')}
        </div>
      ) : board ? <IsYukuPanosu groups={localGroups} /> : <IsYukuListesi groups={localGroups} />}
    </div>
  );
}
