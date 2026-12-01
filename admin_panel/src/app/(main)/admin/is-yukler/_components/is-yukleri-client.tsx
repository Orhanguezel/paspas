'use client';
import { QueueEstimate, ForecastEnd, QuantitySummary } from '@/components/queue-estimate';

import { useEffect, useMemo, useState } from 'react';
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

function ListRow({ item }: { item: IsYukuDto }) {
  const isRunning = item.durum === 'calisiyor';
  const isDone = item.durum === 'tamamlandi';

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
    <div className={`flex items-center gap-2 rounded-md border px-3 py-2 text-sm leading-normal ${rowBorder}`}>
      {/* Sıra */}
      <span className="w-5 shrink-0 text-center font-mono text-xs text-muted-foreground">{item.sira}</span>

      {/* Emir No */}
      <Link
        href={`/admin/uretim-emirleri/${item.uretimEmriId}`}
        className="shrink-0 whitespace-nowrap font-mono text-xs font-medium hover:underline"
      >
        {item.emirNo}
      </Link>

      {/* Orta: Ürün adı + Operasyon adı — boşluğu dolduran alan */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="min-w-0 break-words text-base font-semibold">
            {item.operasyonAdi ?? item.urunAd ?? item.mamulAd ?? '—'}
          </span>
          {item.montaj && (
            <Badge variant="secondary" className="shrink-0 px-1.5 py-0 text-[length:var(--panel-appearance-text-38cb6b4a2)] gap-0.5 bg-amber-100 text-amber-800 border-amber-300">
              <Wrench className="size-3" />
              Montaj
            </Badge>
          )}
        </div>
        <p className="break-words text-xs text-muted-foreground">{[item.mamulAd, item.urunKod].filter(Boolean).join(' · ')}</p>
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

function machineLabel(code: string, name: string) {
  return code === 'Enjeksiyon 1' || code === 'Enjeksiyon 2' ? `${code} — ${name}` : name;
}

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
        <span className="text-sm font-semibold">{group.makineAd}</span>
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
  return <div role="region" aria-label="Makine panosu" tabIndex={0} className="grid max-w-full grid-cols-[repeat(auto-fit,minmax(min(100%,21rem),1fr))] gap-3 pb-2">
    {groups.map(group => <section key={group.makineId} aria-label={group.makineAd} className="min-w-0 rounded-lg border">
      <MakineGrubuBasligi group={group} />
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
      <div className="space-y-0.5 p-1.5">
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
  const params = {
    ...(makineId !== 'hepsi' ? { makineId } : {}),
    ...(showCompleted ? { tamamlananlariGoster: true } : {}),
  };

  const { data, isLoading, isFetching, refetch } = useListIsYukleriAdminQuery(
    Object.keys(params).length > 0 ? params : undefined,
    { pollingInterval: 30_000, refetchOnFocus: true },
  );
  const { data: makineler } = useListMakinelerAdminQuery({});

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
      .map((machine) => ({ makineId: machine.id, makineKod: machine.kod, makineAd: machineLabel(machine.kod, machine.ad) }));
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

          <Button variant="outline" size="icon" className="size-8" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCcw className={isFetching ? 'size-3.5 animate-spin' : 'size-3.5'} />
          </Button>
        </div>
      </div>

      {editAssignments && <MakineAtamalariDialog open={editAssignments} onOpenChange={setEditAssignments}
        machines={(makineler?.items ?? []).filter((machine) => machine.isActive && machine.durum === 'aktif')
          .map((machine) => ({ id: machine.id, ad: machineLabel(machine.kod, machine.ad) }))}
        jobs={(data?.items ?? []).filter((item) => !item.bosMakine)} />}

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
        <div className="space-y-3">
          {localGroups.map((group) => <MakineGrubuPanel key={group.makineId} group={group} />)}
        </div>
      )}
    </div>
  );
}
