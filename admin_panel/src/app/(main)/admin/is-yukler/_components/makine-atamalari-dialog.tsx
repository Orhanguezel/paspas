'use client';

import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { ArrowDown, ArrowUp, LockKeyhole } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { getApiErrorMessage } from '@/integrations/api-error';
import {
  useApplyMachineAssignmentsAdminMutation, useListIsYukleriAdminQuery, usePreviewMachineAssignmentsAdminMutation,
  type MachineAssignmentDraft, type MachineAssignmentPreview, type MachineTransferConfirmation,
} from '@/integrations/endpoints/admin/erp/is_yukler_admin.endpoints';
import { useListAtanmamisAdminQuery } from '@/integrations/endpoints/admin/erp/makine_havuzu_admin.endpoints';
import type { IsYukuDto } from '@/integrations/shared/erp/is_yukler.types';

import { operationAmounts } from '@/lib/erp/operation-amounts';
import { assemblyPair, pendingAssemblyDefault, selectAssembly } from './assembly-selection';
import type { AssemblyCard } from './assembly-selection';

type Machine = { id: string; ad: string };
type Card = AssemblyCard & {
  machine: string | null; name: string; order: string; product: string | null; code: string | null;
  status: string; planned: number;
  unit: string; start?: string | null; end?: string | null;
};
type Stop = MachineAssignmentPreview['stops'][number];
type TransferInput = { reason: string; confirmed: boolean; revision: number; produced: number; scrap: number };
const activeStates = ['bekliyor', 'calisiyor', 'duraklatildi'];
const number = new Intl.NumberFormat('tr-TR');
const date = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' });
const emptyDraft: MachineAssignmentDraft = { moves: [], assembly: [] };
const formatDate = (value?: string | null) => value ? date.format(new Date(value)) : 'Belirsiz';
const queueKey = (machine: string | null) => machine ?? '';

function projectQueues(cards: Card[], moves: MachineAssignmentDraft['moves']) {
  const groups = new Map<string, Card[]>();
  for (const card of cards) {
    const key = queueKey(card.machine);
    const group = groups.get(key) ?? [];
    group.push(card);
    groups.set(key, group);
  }
  for (const move of moves) {
    const card = cards.find((item) => item.id === move.id);
    if (!card) continue;
    const source = groups.get(queueKey(card.machine)) ?? [];
    const sourceIndex = source.findIndex((item) => item.id === card.id);
    if (sourceIndex >= 0) source.splice(sourceIndex, 1);
    const key = queueKey(move.target);
    const target = groups.get(key) ?? [];
    const locked = move.target ? target.filter((row) => row.locked && row.machine === move.target).length : 0;
    target.splice(Math.max(locked, move.position - 1), 0, card);
    groups.set(key, target);
  }
  return groups;
}

export default function MakineAtamalariDialog({
  open, onOpenChange, machines, jobs: initialJobs,
}: { open: boolean; onOpenChange: (open: boolean) => void; machines: Machine[]; jobs: IsYukuDto[] }) {
  const unassignedQuery = useListAtanmamisAdminQuery(undefined, { skip: !open, refetchOnMountOrArgChange: true });
  const scheduleQuery = useListIsYukleriAdminQuery(undefined, { skip: !open, refetchOnMountOrArgChange: true });
  const [loadPreview] = usePreviewMachineAssignmentsAdminMutation();
  const [applyDraft, { isLoading: saving }] = useApplyMachineAssignmentsAdminMutation();
  const [draft, setDraft] = useState(emptyDraft);
  const [review, setReview] = useState<{ draft: MachineAssignmentDraft; result?: MachineAssignmentPreview; error?: string }>();
  const [confirmations, setConfirmations] = useState<Record<string, TransferInput>>({});
  const [refresh, setRefresh] = useState(0);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [dragging, setDragging] = useState<Card | null>(null);
  const [dropSlot, setDropSlot] = useState('');
  const applyLock = useRef(false);

  const changed = draft.moves.length + draft.assembly.length;
  const preview = review?.draft === draft ? review.result : undefined;
  const previewError = review?.draft === draft ? review.error : undefined;
  const calculating = changed > 0 && !preview && !previewError;
  const cards = useMemo<Card[]>(() => [
    ...(unassignedQuery.currentData ?? []).map((op) => ({
      id: op.id, machine: null, name: op.operasyonAdi, order: op.emirNo, product: op.mamulAd, code: op.urunKod,
      unassigned: true, locked: false, status: 'Atanmamış', assembly: op.montaj, planned: op.planlananMiktar, produced: 0,
      unit: op.operasyonBirim === 'takim' ? 'takım' : op.operasyonBirim ?? 'adet', assemblyContext: op.assemblyContext,
    })),
    ...(scheduleQuery.currentData?.items ?? initialJobs).filter((job) => !job.bosMakine && activeStates.includes(job.durum))
      .sort((a, b) => Number(a.durum === 'bekliyor') - Number(b.durum === 'bekliyor') || a.sira - b.sira)
      .map((job) => ({
        id: job.kuyrukId, machine: job.makineId, name: job.operasyonAdi ?? job.urunAd ?? job.emirNo,
        order: job.emirNo, product: job.mamulAd, code: job.urunKod, unassigned: false, locked: job.durum !== 'bekliyor',
        status: job.durum === 'calisiyor' ? 'Çalışıyor' : job.durum === 'duraklatildi' ? 'Duraklatıldı' : 'Bekliyor',
        assembly: job.montaj, assemblyContext: job.assemblyContext, planned: job.planlananMiktar, produced: operationAmounts(job).uretilenMiktar,
        unit: operationAmounts(job).birim ?? 'adet', start: job.durum === 'bekliyor' ? job.tahminiBaslangic : job.gercekBaslangic, end: job.tahminiBitis,
      })),
  ], [initialJobs, scheduleQuery.currentData, unassignedQuery.currentData]);
  const groups = useMemo(() => projectQueues(cards, draft.moves), [cards, draft.moves]);

  useEffect(() => {
    if (!open || !changed) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const result = await loadPreview(draft).unwrap();
        if (active) setReview({ draft, result });
      } catch (error) {
        if (active) setReview({ draft, error: getApiErrorMessage(error) ?? 'Taslak hesaplanamadı.' });
      }
    }, 350);
    return () => { active = false; window.clearTimeout(timer); };
  }, [open, changed, draft, loadPreview, refresh]);

  useEffect(() => {
    if (!changed) return;
    function warnOnExit(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', warnOnExit);
    return () => window.removeEventListener('beforeunload', warnOnExit);
  }, [changed]);

  function close() {
    if (applyLock.current) return;
    if (changed && !window.confirm('Kaydedilmemiş değişiklikler var. Taslaktan vazgeçilsin mi?')) return;
    onOpenChange(false);
  }

  function place(card: Card, machine: string | null, position: number) {
    if ((card.locked && (!machine || machine === card.machine)) || (card.unassigned && !machine)) {
      if (card.unassigned && !machine) undoMove(card);
      return;
    }
    const original = projectQueues(cards, []).get(queueKey(machine)) ?? [];
    if (machine === card.machine && original.findIndex(row => row.id === card.id) === position - 1) {
      undoMove(card);
      return;
    }
    setDraft((current) => ({
      ...current,
      moves: [
        ...current.moves.filter((move) => move.id !== card.id),
        { id: card.id, unassigned: card.unassigned, target: machine, position },
      ],
    }));
  }

  function undoMove(card: Card) {
    setDraft((current) => ({ ...current, moves: current.moves.filter((move) => move.id !== card.id) }));
  }

  function setAssembly(card: Card, enabled: boolean) {
    setDraft((current) => ({ ...current, assembly: selectAssembly(cards, current.assembly, card, enabled) }));
  }

  async function refreshPlan() {
    setReview(undefined);
    await Promise.allSettled([unassignedQuery.refetch(), scheduleQuery.refetch()]);
    setRefresh((value) => value + 1);
  }

  function inputFor(stop: Stop) {
    const input = confirmations[stop.id];
    return input?.revision === stop.revision && input.produced === stop.produced && input.scrap === stop.scrap
      ? input : { reason: '', confirmed: false, revision: stop.revision, produced: stop.produced, scrap: stop.scrap };
  }

  function reset() {
    setDraft(emptyDraft);
    setConfirmations({});
    setReview(undefined);
    setDragging(null);
    setDropSlot('');
  }

  async function apply() {
    if (applyLock.current || !preview || preview.stops.some((stop) => stop.running || !inputFor(stop).confirmed || !inputFor(stop).reason.trim())) return;
    applyLock.current = true;
    const payload: MachineTransferConfirmation[] = preview.stops.map((stop) => ({
      id: stop.id, revision: stop.revision, produced: stop.produced, scrap: stop.scrap,
      physicalStopConfirmed: true, reason: inputFor(stop).reason,
    }));
    try {
      await applyDraft({ draft, version: preview.version, confirmations: payload }).unwrap();
      reset();
      toast.success('Makine atamaları kaydedildi.');
      onOpenChange(false);
    } catch (error) {
      toast.error(getApiErrorMessage(error) ?? 'Değişiklikler kaydedilemedi.');
      await refreshPlan();
    } finally {
      applyLock.current = false;
    }
  }

  function drop(event: DragEvent, machine: string | null, index: number, rows: Card[]) {
    if (!dragging || saving) return;
    event.preventDefault();
    event.stopPropagation();
    const oldIndex = rows.findIndex((card) => card.id === dragging.id);
    place(dragging, machine, index + 1 - Number(oldIndex >= 0 && oldIndex < index));
    setDragging(null);
    setDropSlot('');
  }

  function renderColumn(machine: Machine | null) {
    const machineId = machine?.id ?? null;
    const key = queueKey(machineId);
    const rows = groups.get(key) ?? [];
    const query = search.trim().toLocaleLowerCase('tr-TR');
    const columnName = machine?.ad ?? 'Atanmamış operasyonlar';
    const lockedCount = machine ? rows.filter((card) => card.locked && card.machine === machineId).length : 0;
    function slot(index: number) {
      if (!dragging || saving || index < lockedCount || (dragging.locked && (!machineId || dragging.machine === machineId))) return null;
      const slotKey = `${key}:${index}`;
      return <div key={slotKey} aria-hidden="true"
        className={`grid h-4 content-center ${dropSlot === slotKey ? 'bg-primary/10' : ''}`}
        onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDropSlot(slotKey); }}
        onDragLeave={() => setDropSlot((value) => value === slotKey ? '' : value)}
        onDrop={(event) => drop(event, machineId, index, rows)}>
        <span className={`mx-2 rounded-full ${dropSlot === slotKey ? 'h-1 bg-primary' : 'h-px bg-border'}`} />
      </div>;
    }
    return <section key={key} aria-label={columnName} className="w-full min-w-0 shrink-0 rounded-lg border bg-muted/25 p-3 sm:w-[min(22rem,84vw)]">
      <h3 className="sticky top-0 z-10 mb-3 flex items-start justify-between gap-2 rounded-md bg-muted px-2 py-1.5 font-semibold">{columnName}<span className="shrink-0 text-sm text-muted-foreground">{rows.length} iş</span></h3>
      <div className="space-y-2" onDragOver={(event) => { if (dragging && !saving && (!dragging.locked || (machineId && machineId !== dragging.machine))) event.preventDefault(); }}
        onDrop={(event) => drop(event, machineId, rows.length, rows)}>
        {rows.map((card, index) => {
          if (query && ![card.name, card.order, card.product, card.code].some((value) => value?.toLocaleLowerCase('tr-TR').includes(query))) return null;
          const movement = draft.moves.find((item) => item.id === card.id);
          const assembly = draft.assembly.find((item) => item.id === card.id);
          const pair = assemblyPair(cards, card);
          const defaultCard = pendingAssemblyDefault(cards, card);
          const pairHasSelection = pair && draft.assembly.some((flag) => flag.id === pair.left.id || flag.id === pair.right.id);
          const assemblyEnabled = assembly?.enabled ?? card.assembly;
          const counterpart = pair && (pair.left.id === card.id ? pair.right : pair.left);
          const time = preview?.times[card.id];
          const isChanged = Boolean(movement || assembly || time);
          return <div key={card.id}>
            {slot(index)}
            <article draggable={!saving}
              onDragStart={(event) => {
                event.dataTransfer.setData('text/plain', card.id);
                event.dataTransfer.effectAllowed = 'move';
                setDragging(card);
              }}
              onDragEnd={() => { setDragging(null); setDropSlot(''); }}
              className={`space-y-2 rounded-lg border bg-card p-3 ${isChanged ? 'border-primary ring-1 ring-primary/25' : ''} ${card.locked ? 'border-l-4 border-l-amber-500' : ''}`}>
              <h4 className="break-words text-base font-semibold leading-snug">{card.name}</h4>
              <p className="break-words text-xs text-muted-foreground">{[card.order, card.product, card.code].filter(Boolean).join(' · ')}</p>
              <p className="flex items-center gap-1 text-sm">
                {card.locked && <LockKeyhole aria-label="Kilitli iş" className="size-4" />}
                {movement
                  ? <span className="font-medium text-primary">{movement.target ? 'Taslak atama' : 'Taslak çıkarma'}</span>
                  : card.status}
              </p>
              <dl className="grid grid-cols-3 gap-1 text-sm">
                {[['Hedef', card.planned], ['Üretilen', card.produced], ['Kalan', Math.max(0, card.planned - card.produced)]].map(([label, amount]) => (
                  <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="whitespace-nowrap tabular-nums">{number.format(Number(amount))} {card.unit}</dd></div>
                ))}
              </dl>
              {machineId && <p className={`text-xs ${time ? 'font-medium text-primary' : 'text-muted-foreground'}`}>
                {movement && calculating ? 'Planlanan tarihler hesaplanıyor…' : <>
                  {card.locked ? 'Gerçek başlangıç' : 'Planlanan başlangıç'} {formatDate(card.locked ? card.start : (time?.start ?? card.start))}<br />
                  Planlanan bitiş {formatDate(time ? time.end : card.end)}
                  {time && card.end && time.end !== card.end && <span className="block font-normal text-muted-foreground">Önceki bitiş {formatDate(card.end)}</span>}
                </>}
              </p>}
              <Label className="flex items-center gap-2 text-sm">
                <Checkbox checked={assemblyEnabled} disabled={card.locked || card.produced > 0 || counterpart?.locked || Boolean(counterpart?.produced) || Boolean(card.assemblyContext && !pair) || saving}
                  onCheckedChange={(value) => setAssembly(card, value === true)} />
                Montaj {assemblyEnabled ? 'Evet' : 'Hayır'}
              </Label>
              {defaultCard === card && !pairHasSelection && <Button size="sm" type="button" variant="outline"
                disabled={saving} onClick={() => setAssembly(card, true)}>Montajı yalnız sola al</Button>}
              <details className="text-sm">
                <summary className="cursor-pointer rounded-sm py-1 font-medium focus-visible:outline-2 focus-visible:outline-primary">Atama işlemleri</summary>
                <div className="mt-2 grid gap-2">
                  <Label className="grid gap-1">
                    {card.locked ? 'Devir hedefi' : 'Makineye taşı'}
                    <select className="w-full rounded-md border bg-background p-2" aria-label={`${card.name} hedef makinesi`}
                      value="" disabled={saving} onChange={(event) => {
                        const next = event.target.value;
                        if (next) place(card, next, (groups.get(next)?.length ?? 0) + 1);
                      }}>
                      <option value="">Makine seçin</option>
                      {machines.filter((target) => target.id !== machineId && (!card.locked || target.id !== card.machine))
                        .map((target) => <option key={target.id} value={target.id}>{target.ad}</option>)}
                    </select>
                  </Label>
                  <div className="flex flex-wrap gap-1">
                    {machineId && (!card.locked || movement) && <>
                      <Button type="button" size="sm" variant="outline" aria-label={`${card.name} öne al`}
                        disabled={saving || index <= lockedCount} onClick={() => place(card, machineId, index)}><ArrowUp />Öne al</Button>
                      <Button type="button" size="sm" variant="outline" aria-label={`${card.name} arkaya al`}
                        disabled={saving || index >= rows.length - 1} onClick={() => place(card, machineId, index + 2)}><ArrowDown />Arkaya al</Button>
                    </>}
                    {machineId && !card.locked && <Button type="button" size="sm" variant="outline" disabled={saving}
                      onClick={() => place(card, null, 1)}>Atamayı kaldır</Button>}
                    {movement && <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={() => undoMove(card)}>Taşımayı geri al</Button>}
                  </div>
                </div>
              </details>
            </article>
          </div>;
        })}
        {slot(rows.length)}
        {!rows.length && <p className="rounded border border-dashed p-3 text-sm text-muted-foreground">Kuyruk boş</p>}
      </div>
    </section>;
  }

  const changedIds = new Set([...draft.moves, ...draft.assembly].map((item) => item.id));
  const affected = Object.keys(preview?.times ?? {}).filter((id) => !changedIds.has(id)).length;
  const ready = preview && preview.stops.every((stop) => !stop.running && inputFor(stop).confirmed && inputFor(stop).reason.trim());
  return <Dialog open={open} onOpenChange={(value) => { if (!value) close(); }}>
    <DialogContent className="flex h-[92dvh] w-[calc(100%-1rem)] max-w-none flex-col gap-3 p-3 sm:max-w-[min(96rem,calc(100%-2rem))] sm:p-5">
      <DialogHeader className="pr-8">
        <DialogTitle>Makine Atamalarını Düzenle</DialogTitle>
        <DialogDescription>Operasyonları kuyruklara sürükleyin veya karttaki atama işlemlerini kullanın.</DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap gap-2">
        <Input className="sm:max-w-72" aria-label="Emir veya operasyon ara" placeholder="Emir veya operasyon ara"
          value={search} onChange={(event) => setSearch(event.target.value)} />
        <select className="rounded-md border bg-background px-2 text-sm" aria-label="Makine filtresi" value={filter}
          onChange={(event) => setFilter(event.target.value)}>
          <option value="">Tüm makineler</option>
          {machines.map((machine) => <option key={machine.id} value={machine.id}>{machine.ad}</option>)}
        </select>
      </div>
      {(unassignedQuery.isError || scheduleQuery.isError) && <p role="alert" className="text-sm text-destructive">Operasyonlar yüklenemedi.</p>}
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto pb-2 sm:flex-row sm:items-start"
        aria-label="Makine atama taslağı" role="region" tabIndex={0}>
        {renderColumn(null)}
        {machines.filter((machine) => !filter || machine.id === filter).map(renderColumn)}
      </div>
      {preview?.material.length ? <details className="max-h-24 overflow-auto rounded-md border px-3 py-2 text-sm">
        <summary className="cursor-pointer font-medium">Aşamalara göre eksik malzeme</summary>
        {preview.material.map((order) => <p key={order.number}>{order.number}: {order.items.map((item) =>
          `${item.stage ?? 'Üretim'} · ${item.urunAd} · ihtiyaç ${number.format(item.gerekliMiktar)} · eksik ${number.format(item.eksikMiktar)} ${item.birim ?? ''}`).join(', ')}</p>)}
      </details> : null}
      {preview?.stops.length ? <section className="max-h-[28dvh] space-y-3 overflow-auto rounded-md border p-3" aria-label="Kontrollü üretim devri">
        {preview.stops.map((stop) => {
          const card = cards.find((item) => item.id === stop.id);
          const input = inputFor(stop);
          const update = (patch: Partial<TransferInput>) => setConfirmations((current) => ({
            ...current, [stop.id]: { ...input, ...patch },
          }));
          return <div key={stop.id} className="space-y-2 text-sm">
            <h4 className="font-medium">{card?.name} · {stop.running ? 'Çalışıyor' : 'Duraklatıldı'}</h4>
            <p>Üretilen {number.format(stop.produced)} · Fire {number.format(stop.scrap)} · Kalan {number.format(Math.max(0, (card?.planned ?? 0) - stop.produced))}</p>
            <p>Gerçek başlangıç {formatDate(stop.started)} · Duruş {formatDate(stop.stopped)}</p>
            {stop.running ? <p>Son adet ve fireyi kaydedip işi duraklatın. <a className="underline" href="/admin/operator" target="_blank" rel="noreferrer">Operatör ekranını aç</a></p> : <>
              <Label className="flex items-center gap-2"><Checkbox checked={input.confirmed} disabled={saving}
                onCheckedChange={(value) => update({ confirmed: value === true })} /> Fiziksel duruşu ve son miktarları doğruladım</Label>
              <Label className="grid gap-1">Devir gerekçesi
                <Textarea value={input.reason} maxLength={500} disabled={saving} onChange={(event) => update({ reason: event.target.value })} />
              </Label>
            </>}
          </div>;
        })}
      </section> : null}
      {previewError && <p role="alert" className="text-sm text-destructive">{previewError}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <p role="status" className="text-sm text-muted-foreground">
          {calculating ? 'Taslak hesaplanıyor…' : changed ? `${changedIds.size} operasyon değişti${affected ? ` · ${affected} diğer işin tarihi etkilendi` : ''}` : 'Kaydedilecek değişiklik yok'}
        </p>
        <div className="flex flex-wrap gap-2">
          {changed > 0 && <Button type="button" variant="ghost" disabled={saving || calculating} onClick={() => void refreshPlan()}>Güncel işleri yükle</Button>}
          <Button type="button" variant="outline" disabled={saving || !changed} onClick={reset}>Değişiklikleri sıfırla</Button>
          <Button type="button" variant="ghost" disabled={saving} onClick={close}>Kapat</Button>
          <Button type="button" disabled={!ready || saving} onClick={() => void apply()}>{saving ? 'Uygulanıyor…' : 'Değişiklikleri uygula'}</Button>
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}
