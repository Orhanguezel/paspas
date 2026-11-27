'use client';

import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Factory } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { productionUnitLabel } from '@/lib/production-unit';
import { useListMakinelerAdminQuery } from '@/integrations/endpoints/admin/erp/makine_havuzu_admin.endpoints';
import { useGetVardiyaAnaliziAdminQuery, type UretimKaydiOzet } from '@/integrations/endpoints/admin/erp/vardiya_analizi_admin.endpoints';
import VardiyaAnaliziClient from '../../vardiya-analizi/_components/vardiya-analizi-client';

type Period = '3' | '7';
type Shift = 'gunduz' | 'gece';
type Selection = { day: string; shift?: Shift; machineId?: string };

const SHIFTS = [{ key: 'gunduz', label: 'Gündüz' }, { key: 'gece', label: 'Gece' }] as const;
const EMPTY_RECORDS: UretimKaydiOzet[] = [];
const FACTORY_TIME_ZONE = 'Europe/Istanbul';

function dateKey(date: Date) {
  return date.toLocaleDateString('sv-SE', { timeZone: FACTORY_TIME_ZONE });
}

function dayLabel(day: string) {
  return new Date(day + 'T12:00:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', weekday: 'short' });
}

function recordTime(value: string) {
  return new Date(value).toLocaleString('tr-TR', { timeZone: FACTORY_TIME_ZONE, dateStyle: 'short', timeStyle: 'short' });
}

function dayRange(today: string, count: number) {
  const end = Date.parse(today + 'T00:00:00Z');
  return Array.from({ length: count }, (_, index) => new Date(end - (count - 1 - index) * 86_400_000).toISOString().slice(0, 10));
}

function RenderRecords({ records }: { records: UretimKaydiOzet[] }) {
  if (!records.length) return <p className="text-sm text-muted-foreground">Bu kapsamda üretim kaydı yok.</p>;

  return (
    <div className="space-y-4">
      {[...new Set(records.map((record) => record.makineId))].map((machineId) => {
        const byMachine = records.filter((record) => record.makineId === machineId);
        return (
          <div key={machineId}>
            <h3 className="mb-2 flex items-center gap-2 font-medium"><Factory className="size-4" />{byMachine[0].makineAd}</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {byMachine.map((record) => (
                <details key={record.id} className="rounded-lg border p-3">
                  <summary className="cursor-pointer list-none">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-medium">{record.kayitUrunAd ?? record.urunAd}</p>
                        <p className="text-xs text-muted-foreground">{[record.kayitUrunKod ?? record.urunKod, record.emirNo, record.vardiyaAdi ?? SHIFTS.find((shift) => shift.key === record.vardiyaSinifi)?.label].filter(Boolean).join(' · ')}</p>
                      </div>
                      <Badge variant="secondary">{record.netMiktar.toLocaleString('tr-TR')} {productionUnitLabel(record.urunBirim)}</Badge>
                    </div>
                  </summary>
                  <div className="mt-3 grid gap-1 border-t pt-2 text-xs text-muted-foreground">
                    <div>Kayıt zamanı {recordTime(record.baslangic)}</div>
                    {record.vardiyaBaslangic && <div>Vardiya başlangıcı {recordTime(record.vardiyaBaslangic)}</div>}
                    {record.vardiyaBitis && <div>Vardiya bitişi {recordTime(record.vardiyaBitis)}</div>}
                    <div>Fire {record.fireMiktar.toLocaleString('tr-TR')} {productionUnitLabel(record.urunBirim)}</div>
                    {record.operatorAd && <div>Operatör {record.operatorAd}</div>}
                  </div>
                </details>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function UretimOzetiClient({ initialTab }: { initialTab: 'uretim' | 'vardiya' }) {
  const [tab, setTab] = useState(initialTab);
  const [period, setPeriod] = useState<Period>('7');
  const [selection, setSelection] = useState<Selection | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const saved = window.localStorage.getItem('uretim-ozeti-period');
    if (saved === '3' || saved === '7') setPeriod(saved);
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const today = dateKey(new Date(now));
  const days = useMemo(() => dayRange(today, Number(period)), [today, period]);
  const { currentData: data, isFetching, isError } = useGetVardiyaAnaliziAdminQuery({
    baslangicTarih: days[0],
    bitisTarih: days.at(-1),
    makineTakvimi: 'true',
  }, { pollingInterval: 60_000 });
  const { data: machineData } = useListMakinelerAdminQuery({});
  const machines = (machineData?.items ?? []).filter((machine) => machine.isYuklerindeGoster);
  const records = data?.uretimKayitlari ?? EMPTY_RECORDS;

  const recordsByCell = useMemo(() => {
    const cells = new Map<string, UretimKaydiOzet[]>();
    for (const record of records) {
      if (!record.vardiyaSinifi || !record.makineId) continue;
      const key = [record.makineId, record.vardiyaGunu, record.vardiyaSinifi].join(':');
      const cell = cells.get(key);
      if (cell) cell.push(record);
      else cells.set(key, [record]);
    }
    return cells;
  }, [records]);

  const unclassified = records.filter((record) => !record.vardiyaSinifi);
  const selectedRecords = selection ? records.filter((record) =>
    record.vardiyaGunu === selection.day &&
    (!selection.shift || record.vardiyaSinifi === selection.shift) &&
    (!selection.machineId || record.makineId === selection.machineId)) : EMPTY_RECORDS;

  const selectedTitle = selection
    ? [selection.machineId ? machines.find((m) => m.id === selection.machineId)?.ad : 'Tüm makineler',
        dayLabel(selection.day), SHIFTS.find((shift) => shift.key === selection.shift)?.label ?? 'Tüm vardiyalar'].filter(Boolean).join(' · ')
    : 'Üretim kayıtları';

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div><h1 className="text-2xl font-semibold tracking-tight">Üretim Özeti</h1><p className="text-sm text-muted-foreground">Gerçekleşen üretimi vardiya ve makine bazında okuyun.</p></div>
      <Tabs value={tab} onValueChange={(value) => setTab(value as typeof tab)}>
        <TabsList><TabsTrigger value="uretim">Gerçekleşen Üretim</TabsTrigger><TabsTrigger value="vardiya">Vardiya Analizi</TabsTrigger></TabsList>
        <TabsContent value="uretim" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(['3', '7'] as const).map((value) => <Button key={value} size="sm" variant={period === value ? 'default' : 'outline'} onClick={() => { setPeriod(value); setSelection(null); window.localStorage.setItem('uretim-ozeti-period', value); }}>{value === '3' ? 'Son 3 gün' : 'Son 7 gün'}</Button>)}
            <span className="ml-auto text-sm text-muted-foreground">{dayLabel(days[0])} – {dayLabel(days.at(-1)!)}</span>
          </div>
          {isError && <p role="alert" className="text-sm text-destructive">Üretim kayıtları yüklenemedi.</p>}
          {unclassified.length > 0 && (
            <details className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-slate-900">
              <summary className="cursor-pointer text-sm font-medium">{unclassified.length} üretim kaydının gündüz/gece dağılımı doğrulanamadı.</summary>
              <div className="mt-2"><RenderRecords records={unclassified} /></div>
            </details>
          )}
          <Card className="overflow-hidden">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="min-w-[var(--panel-appearance-min-w-828a3e491)] w-full border-collapse text-sm">
                  <thead>
                    <tr>
                      <th rowSpan={2} className="sticky left-0 z-20 min-w-36 border bg-background p-3 text-left sm:min-w-48">Makine</th>
                      {days.map((day) => <th key={day} colSpan={2} className="border p-0"><button className="w-full p-2 hover:bg-muted" onClick={() => setSelection({ day })}>{dayLabel(day)}</button></th>)}
                    </tr>
                    <tr>{days.flatMap((day) => SHIFTS.map((shift) => <th key={day + shift.key} className="border p-0"><button className="w-full p-2 text-xs hover:bg-muted" onClick={() => setSelection({ day, shift: shift.key })}>{shift.label}</button></th>))}</tr>
                  </thead>
                  <tbody>
                    {machines.map((machine) => (
                      <tr key={machine.id}>
                        <th className="sticky left-0 z-10 border bg-background p-3 text-left font-medium">{machine.ad}<span className="block text-xs font-normal text-muted-foreground">{machine.kod}</span></th>
                        {days.flatMap((day) => SHIFTS.map((shift) => {
                          const cellRecords = recordsByCell.get([machine.id, day, shift.key].join(':')) ?? EMPTY_RECORDS;
                          const plan = data?.makineVardiyaTakvimi?.[machine.id]?.[day];
                          const plannedShift = plan?.filter((slot) => slot.vardiyaSinifi === shift.key) ?? [];
                          const closed = !!plan && !plannedShift.length && plan.every((slot) => slot.vardiyaSinifi !== null);
                          const current = plannedShift.some((slot) => now >= Date.parse(slot.baslangic) && now < Date.parse(slot.bitis));
                          const future = plannedShift.length > 0
                            ? plannedShift.every((slot) => now < Date.parse(slot.baslangic))
                            : day > today;
                          const totals = new Map<string, number>();
                          for (const record of cellRecords) totals.set(record.urunBirim, (totals.get(record.urunBirim) ?? 0) + record.netMiktar);
                          const products = new Set(cellRecords.map((record) => record.kayitUrunKod ?? record.urunKod ?? record.urunAd)).size;
                          const label = !data ? '—' : closed ? 'Çalışma yok' : future ? '—' : current ? 'Henüz kayıt yok' : 'Kayıt yok';
                          return (
                            <td key={day + shift.key} className="border p-1 align-top">
                              <button type="button"
                                className={cn('min-h-20 w-full rounded-md border p-2 text-left transition hover:ring-1 hover:ring-primary',
                                  totals.size ? 'bg-background text-foreground' : closed || future || !data ? 'bg-muted/40 text-muted-foreground' : 'bg-amber-50 text-amber-950 dark:bg-amber-950/35 dark:text-amber-100',
                                  current && 'border-blue-500')}
                                onClick={() => setSelection({ day, shift: shift.key, machineId: machine.id })}>
                                {totals.size ? <>
                                  {current && <span className="block text-xs">Şu ana kadar</span>}
                                  {[...totals].map(([unit, total]) => <span key={unit} className="block whitespace-nowrap text-lg font-semibold tabular-nums">{total.toLocaleString('tr-TR')} {productionUnitLabel(unit)}</span>)}
                                  <span className="block text-xs text-muted-foreground">{products} ürün</span>
                                  {closed && <span className="block text-xs text-muted-foreground">Takvim dışında</span>}
                                </> : <span className="text-sm">{label}</span>}
                              </button>
                            </td>
                          );
                        }))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {isFetching && !data && <p className="p-4 text-sm text-muted-foreground">Üretim kayıtları yükleniyor…</p>}
            </CardContent>
          </Card>
          {selection && (
            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2 text-base"><CalendarDays className="size-4" />{selectedTitle}</CardTitle></CardHeader>
              <CardContent><RenderRecords records={selectedRecords} /></CardContent>
            </Card>
          )}
        </TabsContent>
        <TabsContent value="vardiya"><VardiyaAnaliziClient /></TabsContent>
      </Tabs>
    </div>
  );
}
