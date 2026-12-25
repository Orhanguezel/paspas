'use client';
import { machineSortName, orderMachineGroups } from '@/integrations/shared/erp/machine-display-order';
import { machineLabel } from '@/lib/erp/machine-label';
import { operationAmounts } from '@/lib/erp/operation-amounts';
import { quantityValues } from '@/components/queue-estimate';
import { dilimSaati, fabrikaBugunu, gunEkle, gunEtiketi, gunlukMiktar, ilerlemeYuzdesi, PANO_GUN_SECENEKLERI, panoKartlari, type PanoKarti } from './gunluk-pano';
import { baslamadi, isBitisi, musteriEtiketi, netKalanSaat, saatMetni, urunBasligi, yukOrani } from './is-yuku-karti';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import MakineAtamalariDialog from './makine-atamalari-dialog';

import {
  ChevronLeft,
  ChevronRight,
  RefreshCcw,
  Wrench,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocaleContext } from '@/i18n/LocaleProvider';
import {
  useGetIsYukuGunlukPlanAdminQuery,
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

const kompaktKart = 'block rounded-md border text-foreground transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-ring';

function PanoKartGorunumu({ kart }: { kart: PanoKarti }) {
  const { item } = kart;
  const { baslik } = urunBasligi(item);
  const { unit, target, produced, remaining } = quantityValues(operationAmounts(item));
  const amount = (value: number) => `${value.toLocaleString('tr-TR')} ${unit}`;
  const href = `/admin/uretim-emirleri/${item.uretimEmriId}`;
  if (kart.tur === 'aktif') {
    const yuzde = ilerlemeYuzdesi(produced, target);
    const end = isBitisi(item);
    return <li>
      <Link href={href} aria-label={`${baslik} üretim detayı`}
        className={`${kompaktKart} space-y-1.5 border-[var(--state-success-border)] bg-[var(--state-success-soft)] p-3`}>
        <div className="flex items-start gap-2">
          <p className="min-w-0 flex-1 wrap-anywhere text-base font-semibold">{baslik}</p>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--state-success-border)] bg-background px-2 py-0.5 text-xs font-semibold text-[color:var(--panel-success-ink)]">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-[var(--state-success)]" />
            Çalışıyor
          </span>
        </div>
        <p className="flex justify-between gap-2 text-sm tabular-nums">
          <span><span className="font-semibold">{produced.toLocaleString('tr-TR')}</span> / {amount(target)}</span>
          <span className="font-semibold">%{yuzde}</span>
        </p>
        <div role="progressbar" aria-label="Üretim ilerlemesi" aria-valuemin={0} aria-valuemax={100} aria-valuenow={yuzde}
          className="h-1.5 w-full overflow-hidden rounded-full bg-background">
          <div className="h-full rounded-full bg-[var(--state-success)]" style={{ width: `${yuzde}%` }} />
        </div>
        <p className="flex flex-wrap justify-between gap-x-2 text-xs tabular-nums">
          <span>Kalan: {amount(remaining)}</span>
          <span>Planlanan bitiş: {end ? fmtDate(end) : 'Bitiş belirsiz'}</span>
        </p>
      </Link>
    </li>;
  }
  return <li>
    <Link href={href} aria-label={`${baslik} üretim detayı`}
      className={`${kompaktKart} space-y-0.5 border-[var(--state-info-border)] bg-[var(--state-info-soft)] p-2`}>
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 wrap-anywhere text-sm font-medium">{baslik}</p>
        <span className="shrink-0 whitespace-nowrap text-sm font-bold tabular-nums">
          {amount(kart.tur === 'plan' ? gunlukMiktar(remaining, kart.dilim) : remaining)}
        </span>
      </div>
      <p className="text-xs text-muted-foreground tabular-nums">
        {kart.tur === 'plan' ? dilimSaati(kart.dilim) : item.durum === 'duraklatildi' ? 'Duraklatıldı · Bitiş belirsiz' : 'Planlanan tarih belirsiz'}
      </p>
    </Link>
  </li>;
}

function GunlukUretimPanosu({ groups, items, makineId }: { groups: MakineGrubu[]; items: IsYukuDto[]; makineId?: string }) {
  const bugun = fabrikaBugunu();
  const [baslangic, setBaslangic] = useState(bugun);
  const [gun, setGun] = useState<number>(PANO_GUN_SECENEKLERI[0]);
  const { currentData: plan, isFetching } = useGetIsYukuGunlukPlanAdminQuery(
    { baslangic, gun, ...(makineId ? { makineId } : {}) },
    { pollingInterval: 30_000, refetchOnFocus: true },
  );
  const kartlar = useMemo(() => panoKartlari(items, plan, bugun), [items, plan, bugun]);
  const calismaGunleri = useMemo(() => new Map((plan?.makineler ?? []).flatMap((machine) =>
    machine.gunler.map((day) => [`${machine.makineId}|${day.tarih}`, day.calisir] as const))), [plan]);
  const tarihler = Array.from({ length: gun }, (_, index) => gunEkle(baslangic, index));

  return <div className="space-y-2">
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="icon" className="size-8" aria-label="Önceki günler" onClick={() => setBaslangic(gunEkle(baslangic, -gun))}>
        <ChevronLeft className="size-4" />
      </Button>
      <Button variant={baslangic === bugun ? 'secondary' : 'outline'} size="sm" className="h-8 text-xs" onClick={() => setBaslangic(bugun)}>Bugün</Button>
      <Button variant="outline" size="icon" className="size-8" aria-label="Sonraki günler" onClick={() => setBaslangic(gunEkle(baslangic, gun))}>
        <ChevronRight className="size-4" />
      </Button>
      <Input type="date" aria-label="Başlangıç tarihi" className="h-8 w-40 text-xs" value={baslangic}
        onChange={(event) => { if (event.target.value) setBaslangic(event.target.value); }} />
      <div role="group" aria-label="Gösterilen gün sayısı" className="flex gap-1">
        {PANO_GUN_SECENEKLERI.map((option) => <Button key={option} size="sm" className="h-8 text-xs"
          variant={gun === option ? 'secondary' : 'outline'} aria-pressed={gun === option} onClick={() => setGun(option)}>
          {option} gün
        </Button>)}
      </div>
      {isFetching && <span className="text-xs text-muted-foreground">Plan güncelleniyor…</span>}
    </div>
    <div role="region" aria-label="Günlük üretim planı" tabIndex={0} className="max-h-[75dvh] overflow-auto rounded-lg border">
      <table className="w-full border-separate border-spacing-0 text-left">
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 top-0 z-20 min-w-28 border-b border-r bg-muted px-3 py-2 text-xs font-semibold">Tarih</th>
            {groups.map((group) => <th key={group.makineId} scope="col" className="sticky top-0 z-10 min-w-64 border-b border-r p-0 align-top font-normal">
              <MakineGrubuBasligi group={group} board />
            </th>)}
          </tr>
        </thead>
        <tbody>
          {tarihler.map((tarih) => {
            const etiket = gunEtiketi(tarih);
            const today = tarih === bugun;
            return <tr key={tarih} aria-current={today ? 'date' : undefined}>
              <th scope="row" className={`sticky left-0 z-10 border-b border-r px-3 py-2 align-top text-sm ${today ? 'border-l-4 border-l-primary bg-accent font-bold' : 'bg-background font-medium'}`}>
                <div className="tabular-nums">{etiket.tarih}</div>
                <div className="text-xs font-normal capitalize text-muted-foreground">{today ? `Bugün · ${etiket.gun}` : etiket.gun}</div>
              </th>
              {groups.map((group) => {
                const list = kartlar(group.makineId, tarih);
                const calisir = calismaGunleri.get(`${group.makineId}|${tarih}`);
                return <td key={group.makineId} className={`border-b border-r p-1.5 align-top ${calisir === false ? 'bg-muted' : today ? 'bg-accent/40' : ''}`}>
                  {calisir === false && !list.length && <p className="p-1 text-center text-xs text-muted-foreground">Çalışma yok</p>}
                  {!!list.length && <ol className="space-y-1.5">
                    {list.map((kart) => <PanoKartGorunumu key={`${kart.tur}:${kart.item.kuyrukId}`} kart={kart} />)}
                  </ol>}
                </td>;
              })}
            </tr>;
          })}
        </tbody>
      </table>
    </div>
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
      ) : board ? <GunlukUretimPanosu groups={localGroups} items={localGroups.flatMap((group) => group.items)}
          makineId={selectedMachine !== 'hepsi' ? selectedMachine : undefined} /> : <IsYukuListesi groups={localGroups} />}
    </div>
  );
}
