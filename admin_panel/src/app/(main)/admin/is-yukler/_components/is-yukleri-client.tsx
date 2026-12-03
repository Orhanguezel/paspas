'use client';
import { machineLabel } from '@/lib/erp/machine-label';
import { ForecastEnd, QuantitySummary } from '@/components/queue-estimate';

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
import { IS_YUKU_DURUM_BADGE, IS_YUKU_DURUM_LABELS, type IsYukuDto } from '@/integrations/shared/erp/is_yukler.types';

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

const workloadColumns = 'items-start gap-x-4 gap-y-2 px-2 md:min-w-[44rem] md:grid-cols-[minmax(14rem,2fr)_minmax(18rem,2fr)_minmax(10rem,1fr)]';

function ListRow({ item }: { item: IsYukuDto }) {
  const isRunning = item.durum === 'calisiyor';
  const isDone = item.durum === 'tamamlandi';

  const product = item.operasyonAdi || item.urunAd || item.mamulAd || '—';
  const parentProduct = item.mamulAd || item.urunAd;
  const productInfo = [parentProduct !== product ? parentProduct : null, item.urunKod].filter(Boolean).join(' · ');

  const rowBorder = isDone
    ? 'border-destructive/[var(--panel-appearance-color-opacity-b322f5a71)] bg-destructive/[var(--panel-appearance-color-opacity-d1ce334b6)] dark:border-destructive/[var(--panel-appearance-color-opacity-aa57740de)] dark:bg-destructive/[var(--panel-appearance-color-opacity-3ccce1f4d)] opacity-[var(--panel-appearance-opacity-973b372a5)]'
    : isRunning
      ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-700 dark:bg-emerald-950'
      : 'bg-background';

  return (
    <div className={`${workloadColumns} grid border-b py-1.5 text-sm last:border-b-0 ${rowBorder}`}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-mono text-muted-foreground">{item.sira}</span>
          <Link
            href={`/admin/uretim-emirleri/${item.uretimEmriId}`}
            className="wrap-anywhere font-mono font-medium hover:underline"
          >
            {item.emirNo}
          </Link>
          {item.durum !== 'bekliyor' && (
            <Badge variant={IS_YUKU_DURUM_BADGE[item.durum] ?? 'outline'}>
              {IS_YUKU_DURUM_LABELS[item.durum] ?? item.durum}
            </Badge>
          )}
          {item.montaj && <Badge variant="secondary"><Wrench className="size-3" /> Montaj</Badge>}
        </div>
        <p className="wrap-anywhere text-base font-semibold">{product}</p>
        {productInfo && <p className="wrap-anywhere text-muted-foreground">{productInfo}</p>}
      </div>
      <div className="min-w-0">
        <QuantitySummary item={{
          planlananMiktar: item.planlananMiktar,
          uretilenMiktar: item.uretilenMiktar,
          birim: item.operasyonBirim ?? item.birim,
        }} compact grouped />
      </div>
      <div className="min-w-0">
        <ForecastEnd value={item.tahminiBitis} compact grouped />
      </div>
    </div>
  );
}

function MakineGrubuBasligi({ group, board = false }: { group: MakineGrubu; board?: boolean }) {
  const calisanSayisi = group.items.filter((item) => item.durum === 'calisiyor').length;
  const bitisBelirsiz = group.items.some(item => item.tahminAciklama && !item.tahminiBitis);
  const sonIsBitis = group.items.reduce((latest, item) => {
    const end = item.tahminAciklama ? item.tahminiBitis : item.planlananBitis;
    if (!end) return latest;
    if (!latest) return end;
    return new Date(end) > new Date(latest) ? end : latest;
  }, null as string | null);

  return (<div className="flex flex-wrap items-center gap-2 border-b bg-muted/[var(--panel-appearance-color-opacity-b322f5a71)] px-3 py-1">
        <span className="text-sm font-semibold">{group.makineAd}</span>
        <div className="ml-auto flex flex-wrap items-center gap-3 text-xs">
          <div className="text-center">
            <div className="text-muted-foreground">İş</div>
            <div className="font-semibold tabular-nums">{group.items.length}</div>
          </div>
          {board && <div className="text-center">
            <div className="text-muted-foreground">Aktif</div>
            <div className="font-semibold tabular-nums text-[color:var(--panel-success-ink)]">{calisanSayisi}</div>
          </div>}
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
  return <div role="region" aria-label="Makine panosu" tabIndex={0} className="grid max-w-full grid-cols-[repeat(auto-fit,minmax(min(100%,21rem),1fr))] gap-3 pb-2">
    {groups.map(group => <section key={group.makineId} aria-label={group.makineAd} className="min-w-0 rounded-lg border">
      <MakineGrubuBasligi group={group} board />
      <ol className="space-y-2 p-2">
        {!group.items.length && <li className="p-3 text-center text-sm text-muted-foreground">Kuyruk boş</li>}
        {group.items.map(item => <li key={item.kuyrukId} className="space-y-2 rounded-md border bg-card p-2">
          <Link href={`/admin/uretim-emirleri/${item.uretimEmriId}`} className="block break-words text-base font-semibold hover:underline">
            {item.operasyonAdi ?? item.urunAd ?? item.emirNo}
          </Link>
          <p className="break-words text-xs text-muted-foreground">{[item.emirNo, item.mamulAd, item.urunKod].filter(Boolean).join(' · ')}</p>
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

function MakineGrubuPanel({ group }: { group: MakineGrubu }) {
  return (
    <section className="rounded-lg border">
      <MakineGrubuBasligi group={group} />
      <div>
        {group.items.length === 0 ? (
          <div className="py-4 text-center text-xs text-muted-foreground">Kuyruk boş</div>
        ) : group.items.map((item) => <ListRow key={item.kuyrukId} item={item} />)}
      </div>
    </section>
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
    .map((machine) => ({ id: machine.id, kod: machine.kod, ad: machineLabel(machine.kod, machine.ad) })), [makineler?.items]);
  const selectedMachine = visibleMachines.some((machine) => machine.id === makineId) ? makineId : 'hepsi';
  const params = {
    ...(selectedMachine !== 'hepsi' ? { makineId: selectedMachine } : {}),
    ...(showCompleted ? { tamamlananlariGoster: true } : {}),
  };

  const { currentData: data, isLoading, isFetching, refetch } = useListIsYukleriAdminQuery(
    Object.keys(params).length > 0 ? params : undefined,
    { pollingInterval: 30_000, refetchOnFocus: true },
  );
  const localGroups = useMemo<MakineGrubu[]>(() => visibleMachines
    .filter((machine) => selectedMachine === 'hepsi' || machine.id === selectedMachine)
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
      ) : board ? <IsYukuPanosu groups={localGroups} /> : (
        <div role="region" aria-label="Makine iş yükleri listesi" tabIndex={0} className="max-h-[70dvh] space-y-3 overflow-auto">
          <div className={`${workloadColumns} sticky top-0 z-10 hidden border bg-card py-1.5 text-sm font-medium md:grid`} aria-hidden="true">
            <span>Operasyon</span>
            <div className="grid grid-cols-3 gap-x-3">
              <span>Hedef Üretim</span><span>Üretilen</span><span>Kalan</span>
            </div>
            <span>Planlanan Bitiş</span>
          </div>
          {localGroups.map((group) => <MakineGrubuPanel key={group.makineId} group={group} />)}
        </div>
      )}
    </div>
  );
}
