'use client';
import { machineSortName, orderMachineGroups } from '@/integrations/shared/erp/machine-display-order';
import { machineLabel } from '@/lib/erp/machine-label';
import { QueueEstimate, ForecastEnd, QuantitySummary } from '@/components/queue-estimate';

import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCcw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useListGanttAdminQuery } from '@/integrations/endpoints/admin/erp/gantt_admin.endpoints';
import type { GanttBarDto, GanttBlockDto } from '@/integrations/shared/erp/gantt.types';

const DAY = 86_400_000;
type Range = 1 | 3 | 7;
const STATUS: Record<string, { label: string; className: string }> = {
  tamamlandi: { label: 'Tamamlandı', className: 'border-emerald-300 bg-emerald-100 text-emerald-900' },
  calisiyor: { label: 'Çalışıyor', className: 'border-blue-300 bg-blue-100 text-blue-900' },
  bekliyor: { label: 'Sırada', className: 'border-slate-300 bg-slate-100 text-slate-800' },
  duraklatildi: { label: 'Duraklatıldı', className: 'border-orange-300 bg-orange-100 text-orange-900' },
  iptal: { label: 'İptal', className: 'border-rose-300 bg-rose-100 text-rose-900' },
};
function startOfDay(value: Date) { const result = new Date(value); result.setHours(0, 0, 0, 0); return result; }
function addDays(value: Date, days: number) { return new Date(value.getTime() + days * DAY); }
function iso(value: Date) { return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`; }
function asDate(value: string | null) { if (!value) return null; const date = new Date(value); return Number.isNaN(date.getTime()) ? null : date; }
function fmt(value: string | null) { const date = asDate(value); return date ? date.toLocaleString('tr-TR', {timeZone:'Europe/Istanbul',  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'; }
function pct(value: Date, start: Date, end: Date) { return ((value.getTime() - start.getTime()) / (end.getTime() - start.getTime())) * 100; }
function clipped(start: Date, end: Date, rangeStart: Date, rangeEnd: Date) {
  const visibleStart = new Date(Math.max(start.getTime(), rangeStart.getTime()));
  const visibleEnd = new Date(Math.min(end.getTime(), rangeEnd.getTime()));
  if (visibleEnd <= visibleStart) return null;
  return { left: Math.max(0, pct(visibleStart, rangeStart, rangeEnd)), width: Math.max(.5, pct(visibleEnd, rangeStart, rangeEnd) - pct(visibleStart, rangeStart, rangeEnd)), before: start < rangeStart, after: end > rangeEnd };
}
function isOpen(item: GanttBarDto) { return !['tamamlandi', 'iptal'].includes(item.durum); }
/** Açık işler makine sırasıyla önce, bitenler sonra gelir. */
function orderedItems(items: GanttBarDto[]) { return [...items.filter(isOpen).sort((a, b) => a.sira - b.sira), ...items.filter((item) => !isOpen(item))]; }
function countLabel(items: GanttBarDto[]) { const open = items.filter(isOpen).length; const done = items.length - open; return done ? `${open} açık · ${done} biten iş` : `${open} açık iş`; }
function blockClass(block: GanttBlockDto) { return block.tip === 'durus' ? 'bg-orange-100/[var(--panel-appearance-color-opacity-af0a16397)]' : block.tip === 'tatil' ? 'bg-rose-50' : 'bg-slate-100/[var(--panel-appearance-color-opacity-f39dda099)]'; }

export default function GanttClient() {
  const [range, setRange] = useState<Range>(3);
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()));
  const [showDone, setShowDone] = useState(true);
  const [hovered, setHovered] = useState<GanttBarDto | null>(null);
  const [pinned, setPinned] = useState<GanttBarDto | null>(null);
  const rangeEnd = addDays(anchor, range);
  const { data, isLoading, isFetching, refetch } = useListGanttAdminQuery({ baslangic: iso(anchor), bitis: iso(addDays(rangeEnd, -1)) }, { pollingInterval: 30_000, refetchOnFocus: true });
  const groups = orderMachineGroups(
    (data?.items ?? [])
      .map(group => ({ ...group, items: orderedItems(group.items).filter(item => showDone || isOpen(item)) }))
      .filter(group => group.items.length > 0),
    group => machineSortName(group.makineKod, group.makineAd),
  );
  const allItems = groups.flatMap((group) => group.items);
  const selected = pinned ?? hovered;
  const detail = allItems.find(item => item.kuyrukId === selected?.kuyrukId) ?? allItems[0] ?? null;
  const ticks = useMemo(() => {
    const values: Array<{ at: Date; label: string }> = [];
    const stepHours = range === 1 ? 3 : range === 3 ? 6 : 24;
    for (let cursor = new Date(anchor); cursor <= rangeEnd; cursor = new Date(cursor.getTime() + stepHours * 3_600_000)) {
      values.push({ at: cursor, label: stepHours === 24 ? cursor.toLocaleDateString('tr-TR', { weekday: 'short', day: 'numeric', month: 'short' }) : cursor.toLocaleString('tr-TR', {timeZone:'Europe/Istanbul',  weekday: range === 3 ? 'short' : undefined, day: range === 3 ? 'numeric' : undefined, hour: '2-digit', minute: '2-digit' }) });
    }
    return values;
  }, [anchor, range, rangeEnd]);
  const now = new Date();
  const nowVisible = now >= anchor && now <= rangeEnd;
  const minTimelineWidth = range === 1 ? 720 : range === 3 ? 960 : 1120;

  return <div className="space-y-4 p-4 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-2xl font-semibold tracking-tight">Gantt Planı</h1><p className="text-sm text-muted-foreground">Makineye atanmış açık işlerin tümü sırasıyla listelenir; gün seçimi yalnız zaman çizelgesini değiştirir.</p></div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border p-1">{([1, 3, 7] as Range[]).map((value) => <Button key={value} size="sm" variant={range === value ? 'default' : 'ghost'} onClick={() => { setRange(value); setAnchor(startOfDay(new Date())); }}>{value === 1 ? '1 gün' : value === 3 ? '3 gün' : '1 hafta'}</Button>)}</div>
        <Button size="icon" variant="outline" aria-label="Önceki dönem" onClick={() => setAnchor(addDays(anchor, -range))}><ChevronLeft className="size-4" /></Button>
        <Button variant="outline" onClick={() => setAnchor(startOfDay(new Date()))}>Bugün</Button>
        <Button size="icon" variant="outline" aria-label="Sonraki dönem" onClick={() => setAnchor(addDays(anchor, range))}><ChevronRight className="size-4" /></Button>
        <Button size="icon" variant="outline" aria-label="Yenile" onClick={() => refetch()}><RefreshCcw className={`size-4 ${isFetching ? 'animate-spin' : ''}`} /></Button>
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-4 rounded-lg border bg-card px-3 py-2 text-xs">
      {Object.values(STATUS).slice(0, 3).map((status) => <span key={status.label} className="flex items-center gap-1.5"><span className={`size-3 rounded-sm border ${status.className}`} />{status.label}</span>)}
      <span className="flex items-center gap-1.5"><span className="size-3 rounded-sm bg-slate-100 ring-[length:var(--panel-appearance-ring-93e20626b)] ring-slate-200" />Çalışma dışı zaman</span>
      <label className="flex cursor-pointer items-center gap-1.5"><input type="checkbox" className="size-4" checked={showDone} onChange={(event) => setShowDone(event.target.checked)} />Tamamlananları göster</label>
      <span className="ml-auto font-medium">{anchor.toLocaleDateString('tr-TR')} – {addDays(rangeEnd, -1).toLocaleDateString('tr-TR')}</span>
    </div>
    <Card className="overflow-hidden"><CardContent className="p-0"><div className="overflow-x-auto" role="region" aria-label="Gantt çizelgesi"><div style={{ minWidth: 250 + minTimelineWidth }}>
      <div className="grid border-b bg-muted/[var(--panel-appearance-color-opacity-b322f5a71)]" style={{ gridTemplateColumns: `250px minmax(${minTimelineWidth}px,1fr)` }}><div className="sticky left-0 z-30 border-r bg-muted/[var(--panel-appearance-color-opacity-b322f5a71)] p-3 font-medium">Makine / Üretim işi</div><div className="relative h-14">{ticks.map((tick) => <div key={tick.at.toISOString()} className="absolute inset-y-0 border-l px-1 pt-2 text-[length:var(--panel-appearance-text-6d3b65a0d)] text-muted-foreground" style={{ left: `${pct(tick.at, anchor, rangeEnd)}%` }}>{tick.label}</div>)}</div></div>
      {isLoading ? <div className="p-8 text-center text-sm text-muted-foreground">Plan yükleniyor…</div> : groups.length === 0 ? <div className="p-8 text-center text-sm text-muted-foreground">Bu tarih aralığında planlanmış iş yok.</div> : groups.map((group) => <div key={group.makineId}>
        <div className="sticky left-0 z-20 border-b border-l-4 border-l-primary bg-muted px-3 py-3 text-xl font-bold">{machineLabel(group.makineKod, group.makineAd)}<span className="ml-2 text-sm font-normal text-muted-foreground">{countLabel(group.items)}</span></div>
        {group.items.map((item) => { const start = asDate(item.baslangicTarihi); const end = asDate(item.bitisTarihi); const rect = start && end ? clipped(start, end, anchor, rangeEnd) : null; const later = start ? start >= rangeEnd : false; const earlier = start ? start < anchor : false; const style = STATUS[item.durum] ?? STATUS.bekliyor; return <div key={item.kuyrukId} className="grid border-b" style={{ gridTemplateColumns: `250px minmax(${minTimelineWidth}px,1fr)` }}>
          <button className={`sticky left-0 z-20 border-r p-3 text-left font-normal text-black hover:bg-slate-100 focus:outline-none focus:ring-[length:var(--panel-appearance-ring-747614001)] focus:ring-inset focus:ring-primary ${detail?.kuyrukId === item.kuyrukId ? 'bg-blue-50' : 'bg-white'}`} onMouseEnter={() => !pinned && setHovered(item)} onFocus={() => !pinned && setHovered(item)} onClick={() => setPinned((current) => current?.kuyrukId === item.kuyrukId ? null : item)}><span className="block truncate">{item.urunAd ?? item.operasyonAdi ?? 'Üretim işi'}</span><span className="block text-xs">{item.emirNo} · {(item.miktarHesabi?.hesaplanabilir?item.miktarHesabi.hedefTakim:item.planlananMiktar).toLocaleString('tr-TR')} {item.birim??'adet'}</span>{item.sureAsildi && <span className="block text-xs border-l-2 border-amber-500 pl-1">Planlanan süre aşıldı</span>}{item.tahminAciklama && !item.tahminiBitis && <span className="block text-xs border-l-2 border-amber-500 pl-1">Bitiş belirsiz</span>}</button>
          <div className="relative h-[var(--panel-appearance-h-6def4995e)] overflow-hidden bg-background">{ticks.map((tick) => <span key={tick.at.toISOString()} className="absolute inset-y-0 border-l border-slate-100" style={{ left: `${pct(tick.at, anchor, rangeEnd)}%` }} />)}
            {group.blocks.map((block) => { const blockStart = asDate(block.baslangicTarihi); const blockEnd = asDate(block.bitisTarihi); const blockRect = blockStart && blockEnd ? clipped(blockStart, blockEnd, anchor, rangeEnd) : null; return blockRect ? <span key={block.id} aria-label={block.etiket} className={`absolute inset-y-0 ${blockClass(block)}`} style={{ left: `${blockRect.left}%`, width: `${blockRect.width}%` }} /> : null; })}
            {rect && <button aria-label={`${item.emirNo} ${style.label}`} className={`absolute top-4 h-9 overflow-hidden rounded-md border px-2 text-left text-xs font-normal text-black! shadow-sm focus:outline-none focus:ring-[length:var(--panel-appearance-ring-747614001)] focus:ring-primary ${style.className} ${detail?.kuyrukId === item.kuyrukId ? 'ring-[length:var(--panel-appearance-ring-747614001)] ring-primary' : ''}`} style={{ left: `${rect.left}%`, width: `${rect.width}%`, minWidth: 8 }} onMouseEnter={() => !pinned && setHovered(item)} onFocus={() => !pinned && setHovered(item)} onClick={() => setPinned((current) => current?.kuyrukId === item.kuyrukId ? null : item)}><span className="block truncate text-black">{rect.before ? '◀ ' : ''}{style.label} · {item.emirNo}{rect.after ? ' ▶' : ''}</span></button>}
            {!rect && (start ? <button aria-label={`${item.emirNo} işinin tarihine git`} className={`absolute top-4 z-10 h-9 rounded-md border border-dashed bg-background px-2 text-xs text-black hover:bg-slate-100 focus:outline-none focus:ring-[length:var(--panel-appearance-ring-747614001)] focus:ring-primary ${later ? 'right-2' : 'left-2'}`} onClick={() => { setAnchor(startOfDay(start)); setPinned(item); }}>{earlier ? '◀ ' : ''}{fmt(item.baslangicTarihi)} → {end ? fmt(item.bitisTarihi) : 'bitiş belirsiz'}{later ? ' ▶' : ''}</button> : <span className="absolute left-2 top-6 text-xs text-muted-foreground">Tarih henüz belli değil</span>)}
            {nowVisible && <span className="absolute inset-y-0 z-10 w-px bg-[var(--panel-danger-ink)]" style={{ left: `${pct(now, anchor, rangeEnd)}%` }}><span className="absolute left-1 top-0 whitespace-nowrap text-[length:var(--panel-appearance-text-38cb6b4a2)] rounded-sm bg-background px-1 font-medium text-[color:var(--panel-danger-ink)]">Şimdi: {now.toLocaleTimeString('tr-TR', {timeZone:'Europe/Istanbul',  hour: '2-digit', minute: '2-digit' })}</span></span>}
          </div></div>; })}
      </div>)}</div></div></CardContent></Card>
    <Card><CardHeader><CardTitle className="text-base">Seçili iş detayı</CardTitle></CardHeader><CardContent>{!detail ? <p className="text-sm text-muted-foreground">Bir iş satırına dokunun veya klavyeyle odaklanın.</p> : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div><p className="text-xs text-muted-foreground">İş / ürün</p><p className="font-medium">{detail.urunAd ?? '—'}</p><p className="text-xs text-muted-foreground">{detail.urunKod ?? 'Kod yok'} · {detail.emirNo}</p></div>
      <div className="sm:col-span-2"><Badge className={STATUS[detail.durum]?.className}>{STATUS[detail.durum]?.label ?? detail.durum}</Badge><div className="mt-3"><QuantitySummary item={detail}/></div></div>
      <ForecastEnd value={detail.tahminiBitis}/>
      <div><p className="text-sm text-muted-foreground">Gerçek başlangıç</p><p className="text-base font-medium">{fmt(detail.gercekBaslangic ?? null)}</p></div>
      <div className="sm:col-span-2 lg:col-span-3"><p className="text-sm text-muted-foreground">Son kaydedilen üretime göre tahmin</p><details className="mt-2 text-sm"><summary className="cursor-pointer">Kaydedilmiş plan ve hesap ayrıntıları</summary><p>Planlanan zaman: {fmt(detail.planlananBaslangicTarihi)} → {fmt(detail.planlananBitisTarihi)}</p><p>Termin: {fmt(detail.terminTarihi)}</p><QueueEstimate {...detail}/></details></div>
      <dl className="grid gap-x-6 gap-y-3 border-t pt-4 text-base sm:col-span-2 sm:grid-cols-[12rem_1fr] lg:col-span-4"><dt className="text-muted-foreground">Ne yapılacak?</dt><dd className="font-semibold">{detail.urunAd ?? detail.operasyonAdi ?? 'Üretim'}</dd><dt className="text-muted-foreground">Kimin için?</dt><dd>{detail.musteriOzet ?? detail.siparisNo ?? 'Stok üretimi'}</dd><dt className="text-muted-foreground">Ne zaman bitecek?</dt><dd className="font-semibold">{detail.tahminiBitis ? fmt(detail.tahminiBitis) : 'Bitiş belirsiz'}</dd></dl>

    </div>}</CardContent></Card>
  </div>;
}
