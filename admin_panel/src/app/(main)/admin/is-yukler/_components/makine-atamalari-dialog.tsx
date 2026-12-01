'use client';

import { useState, type DragEvent } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { getApiErrorMessage } from '@/integrations/api-error';
import { useControlledTransferAdminMutation, useListIsYukleriAdminQuery, useQueueChangePreviewAdminMutation, useUpdateIsYukuAdminMutation, type QueueChangePreview } from '@/integrations/endpoints/admin/erp/is_yukler_admin.endpoints';
import { useAtaOperasyonAdminMutation, useKuyrukCikarAdminMutation, useListAtanmamisAdminQuery } from '@/integrations/endpoints/admin/erp/makine_havuzu_admin.endpoints';
import type { IsYukuDto } from '@/integrations/shared/erp/is_yukler.types';

type Machine = { id: string; ad: string };
type Selection = { kind: 'assign'; id: string; name: string } |
  { kind: 'move' | 'remove' | 'reorder'; job: IsYukuDto; name: string };
const number = new Intl.NumberFormat('tr-TR');
const date = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' });
function formatDate(value: string | null) {
  return value ? date.format(new Date(value)) : 'Belirsiz';
}

export default function MakineAtamalariDialog({ open, onOpenChange, machines, jobs: initialJobs, draft }: {
  open: boolean; onOpenChange: (open: boolean) => void; machines: Machine[]; jobs: IsYukuDto[];
  draft?: { job: IsYukuDto; target: string; position: number } | null;
}) {
  const { currentData: unassigned, isFetching, isError } = useListAtanmamisAdminQuery(undefined, { skip: !open });
  const { currentData: schedule } = useListIsYukleriAdminQuery(undefined, { skip: !open });
  const jobs = (schedule?.items ?? initialJobs).filter((row) => !row.bosMakine);
  const [dragging, setDragging] = useState<Selection | null>(null);
  const [machineFilter, setMachineFilter] = useState('');
  const [assign] = useAtaOperasyonAdminMutation();
  const [remove] = useKuyrukCikarAdminMutation();
  const [move] = useUpdateIsYukuAdminMutation();
  const [transfer] = useControlledTransferAdminMutation();
  const [loadPreview, { isLoading: previewLoading }] = useQueueChangePreviewAdminMutation();
  const [preview, setPreview] = useState<QueueChangePreview | null>(null);
  const [selection, setSelection] = useState<Selection | null>(() => draft ? {
    kind: draft.job.makineId === draft.target ? 'reorder' : 'move', job: draft.job, name: draft.job.operasyonAdi ?? draft.job.emirNo,
  } : null);
  const [search, setSearch] = useState('');
  const [machine, setMachine] = useState(draft?.target ?? '');
  const [position, setPosition] = useState(draft?.position ?? 1);
  const [reason, setReason] = useState('');
  const [stopped, setStopped] = useState(false);
  const [busy, setBusy] = useState(false);
  const selectedJob = selection && 'job' in selection ? selection.job : null;
  const job = selectedJob ? jobs.find((item) => item.kuyrukId === selectedJob.kuyrukId) : null;
  const paused = job?.durum === 'duraklatildi';
  const running = job?.durum === 'calisiyor';
  const query = search.trim().toLocaleLowerCase('tr-TR');
  const matches = (value: string) => value.toLocaleLowerCase('tr-TR').includes(query);

  function choose(value: Selection) {
    setSelection(value);
    setPreview(null);
    setMachine('');
    setPosition(1);
    setReason('');
    setStopped(false);
  }

  function handleDrop(event: DragEvent, target: string, position: number) {
    event.preventDefault();
    event.stopPropagation();
    if (!dragging) return;
    if (dragging.kind === 'assign' && target) {
      choose(dragging);
    } else if ('job' in dragging) {
      const job = dragging.job;
      if (!target && job.durum !== 'bekliyor') {
        toast.error('Başlamış üretim için önce kontrollü devir adımını kullanın.');
        return;
      }
      if (job.makineId === target && job.durum !== 'bekliyor') return;
      const kind = !target ? 'remove' : job.makineId === target ? 'reorder' : 'move';
      choose({ ...dragging, kind });
    } else {
      return;
    }
    setMachine(target);
    setPosition(position);
    setDragging(null);
  }

  function startDrag(event: DragEvent, item: Selection) {
    event.dataTransfer.setData('text/plain', item.name);
    event.dataTransfer.effectAllowed = 'move';
    setDragging(item);
  }

  async function preparePreview() {
    if (!selection || (selection.kind !== 'assign' && !job)) return;
    try {
      setPreview(await loadPreview({
        id: selection.kind === 'assign' ? selection.id : job!.kuyrukId,
        kind: selection.kind,
        ...(machine && selection.kind !== 'reorder' ? { target: machine } : {}),
        ...(selection.kind !== 'remove' ? { position } : {}),
      }).unwrap());
    } catch (error) {
      setPreview(null);
      toast.error(getApiErrorMessage(error) ?? 'Etki önizlemesi yüklenemedi.');
    }
  }

  async function apply() {
    if (!selection || !preview || busy) return;
    setBusy(true);
    try {
      if (selection.kind === 'assign') {
        await assign({ emirOperasyonId: selection.id, makineId: machine, position: preview.position, version: preview.version }).unwrap();
      } else if (job?.durum === 'bekliyor' && selection.kind === 'remove') {
        await remove({ id: job.kuyrukId, version: preview.version }).unwrap();
      } else if (job && paused && job.revision != null && stopped) {
        await transfer({ id: job.kuyrukId, sourceMakineId: job.makineId, makineId: machine,
          revision: job.revision, produced: job.uretilenMiktar, scrap: job.fireMiktar,
          reason, physicalStopConfirmed: true, position: preview.position, version: preview.version }).unwrap();
      } else if (job?.durum === 'bekliyor') {
        await move({ id: job.kuyrukId, body: selection.kind === 'reorder' ? { sira: preview.position, version: preview.version } : { makineId: machine, sira: preview.position, version: preview.version } }).unwrap();
      } else {
        return;
      }
      setSelection(null);
      setPreview(null);
      toast.success('Makine ataması güncellendi.');
    } catch (error) {
      setPreview(null);
      toast.error(getApiErrorMessage(error) ?? 'Makine ataması güncellenemedi.');
    } finally {
      setBusy(false);
    }
  }

  const needsTarget = selection?.kind === 'assign' || selection?.kind === 'move';
  const canPreview = selection && !running && (!needsTarget || machine) && (selection.kind === 'assign' || job);
  const canApply = canPreview && preview && (!paused || (stopped && reason.trim() && job?.revision != null));

  return (
    <Dialog open={open} onOpenChange={(value) => {
      if (busy || previewLoading) return;
      if (!value) setSelection(null);
      onOpenChange(value);
    }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Makine Atamalarını Düzenle</DialogTitle>
          <DialogDescription>Atama ve sıra değişikliklerini uygulamadan önce inceleyin.</DialogDescription>
        </DialogHeader>
        {selection ? (
          <section className="grid gap-3">
            <h3 className="font-medium">{selection.name}</h3>
            {job && <p className="text-sm">{job.emirNo} · {job.makineAd} · Hedef {number.format(job.planlananMiktar)} · Üretilen {number.format(job.uretilenMiktar)} · Fire {number.format(job.fireMiktar)} · Kalan {number.format(Math.max(0, job.planlananMiktar - job.uretilenMiktar))}</p>}
            {running ? <p className="text-sm">Önce gerçek son adet ve fireyi kaydedip işi duraklatın. <Link className="underline" href="/admin/operator">Operatör ekranını aç</Link></p> : (
              <>
                {needsTarget && <Label className="grid gap-2">Hedef makine
                  <select className="rounded-md border bg-background p-2" value={machine} disabled={previewLoading || busy} onChange={(event) => { setMachine(event.target.value); setPreview(null); }}>
                    <option value="">Makine seçin</option>
                    {machines.filter((target) => target.id !== job?.makineId).map((target) => <option key={target.id} value={target.id}>{target.ad}</option>)}
                  </select>
                </Label>}
                {selection.kind !== 'remove' && <Label className="grid gap-2">Hedef sıra
                  <Input type="number" min={1} value={position} max={10000} disabled={previewLoading || busy} onChange={(event) => { setPosition(Math.min(10000, Math.max(1, Math.trunc(Number(event.target.value)) || 1))); setPreview(null); }} />
                </Label>}
                {paused && <>
                  <p className="text-sm">Devredilen işin başlatılması Operatör ekranından yapılır.</p>
                  <Label className="flex items-center gap-2"><Checkbox checked={stopped} onCheckedChange={(value) => setStopped(value === true)} /> Fiziksel duruşu ve kayıtlı son miktarları doğruladım</Label>
                  <Label className="grid gap-2">Devir gerekçesi<Textarea value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} /></Label>
                </>}
                {preview && <section className="grid gap-2 rounded-md border p-3 text-sm" aria-label="Planlama etkisi">
                  <h4 className="font-medium">Planlama etkisi</h4>
                  {selection.kind !== 'remove' && <p>Uygulanacak sıra {preview.position}</p>}
                  {preview.material.length > 0 && <p role="status">Eksik malzeme {preview.material.map((item) =>
                    `${item.urunAd} (${number.format(item.eksikMiktar)})`).join(', ')}</p>}
                  <ul className="space-y-2">{preview.jobs.map((item) => <li key={item.id}>
                    <p className="font-medium">{item.name} · {item.number} · {item.machine}</p>
                    <p>Önceki bitiş {formatDate(item.before)} · Yeni tahmini bitiş {formatDate(item.after)}</p>
                  </li>)}</ul>
                  {preview.assembly && <div>
                    <p>Montaj hazırlığı {formatDate(preview.assembly.before)} → {formatDate(preview.assembly.after)}</p>
                    <p>Montaj bitiş tahmini {formatDate(preview.assembly.finishBefore)} → {formatDate(preview.assembly.finishAfter)}</p>
                    {preview.assembly.operations.length > 0 && <p>Bağlı operasyonlar {preview.assembly.operations.map((op) => `${op.number} · ${op.name}`).join(', ')}</p>}
                  </div>}
                </section>}
              </>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setSelection(null)} disabled={busy || previewLoading}>Vazgeç</Button>
              <Button variant="outline" disabled={!canPreview || busy || previewLoading} onClick={() => void preparePreview()}>
                {previewLoading ? 'Hesaplanıyor…' : 'Etkiyi önizle'}
              </Button>
              <Button disabled={!canApply || busy || previewLoading} onClick={() => void apply()}>Uygula</Button>
            </div>
          </section>
        ) : <>
          <Input aria-label="Emir veya operasyon ara" placeholder="Emir veya operasyon ara" value={search} onChange={(event) => setSearch(event.target.value)} />
          <Label className="grid gap-1">Makine filtresi
            <select className="rounded border bg-background p-2" value={machineFilter} onChange={(event) => setMachineFilter(event.target.value)}>
              <option value="">Tüm makineler</option>
              {machines.map((item) => <option key={item.id} value={item.id}>{item.ad}</option>)}
            </select>
          </Label>
          <div className="grid gap-4 md:grid-cols-2">
            <section className="grid content-start gap-2" onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => handleDrop(event, '', 1)}>
              <h3 className="font-semibold">Atanmamış operasyonlar</h3>
              {isFetching && !unassigned && <p>Yükleniyor…</p>}
              {isError && <p role="alert">Atanmamış operasyonlar yüklenemedi.</p>}
              {(unassigned ?? []).filter((op) => matches([op.emirNo, op.operasyonAdi, op.urunAd].join(' '))).map((op) => (
                <article key={op.id} className="rounded-md border p-3" draggable
                  onDragStart={(event) => startDrag(event, { kind: 'assign', id: op.id, name: op.operasyonAdi })}
                  onDragEnd={() => setDragging(null)}>
                  <h4 className="font-medium">{op.operasyonAdi}</h4>
                  <p className="text-sm">{op.emirNo} · Hedef {number.format(op.planlananMiktar)} · Montaj {op.montaj ? 'Evet' : 'Hayır'}</p>
                  <Button size="sm" variant="outline" onClick={() => choose({ kind: 'assign', id: op.id, name: op.operasyonAdi })}>Makineye ata</Button>
                </article>
              ))}
            </section>
            <section className="grid content-start gap-2">
              <h3 className="font-semibold">Makine kuyrukları</h3>
              {machines.filter((target) => !machineFilter || target.id === machineFilter).map((target) => {
                const queue = jobs.filter((item) => item.makineId === target.id &&
                  ['bekliyor', 'calisiyor', 'duraklatildi'].includes(item.durum));
                return <section key={target.id} className="grid gap-2 rounded-md border p-2"
                  onDragOver={(event) => event.preventDefault()} onDrop={(event) => handleDrop(event, target.id, queue.length + 1)}>
                  <h4 className="font-medium">{target.ad} · {queue.length} iş</h4>
                  {queue.filter((item) => matches([item.emirNo, item.operasyonAdi, item.makineAd].join(' '))).map((item) => (
                    <article key={item.kuyrukId} className="rounded-md border p-3" draggable
                      onDragStart={(event) => startDrag(event, { kind: 'move', job: item, name: item.operasyonAdi ?? item.emirNo })}
                      onDragEnd={() => setDragging(null)} onDrop={(event) => handleDrop(event, target.id, item.sira)}>
                      <h5 className="font-medium">{item.operasyonAdi ?? item.urunAd}</h5>
                      <p className="text-sm">{item.emirNo} · Sıra {item.sira} · {item.durum === 'calisiyor' ? 'Çalışıyor' : item.durum === 'duraklatildi' ? 'Duraklatıldı' : 'Bekliyor'}</p>
                      <p className="text-sm">Hedef {number.format(item.planlananMiktar)} · Üretilen {number.format(item.uretilenMiktar)} · Kalan {number.format(Math.max(0, item.planlananMiktar - item.uretilenMiktar))} · Montaj {item.montaj ? 'Evet' : 'Hayır'}</p>
                      <div className="my-2 flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" onClick={() => choose({ kind: 'move', job: item, name: 'Başka makineye aktar' })}>
                          {item.durum === 'calisiyor' ? 'Duraklat ve başka makineye aktar' : 'Başka makineye aktar'}
                        </Button>
                        {item.durum === 'bekliyor' && <>
                          <Button size="sm" variant="outline" onClick={() => choose({ kind: 'remove', job: item, name: 'Atamayı kaldır' })}>Atamayı kaldır</Button>
                          <Button size="sm" variant="outline" onClick={() => choose({ kind: 'reorder', job: item, name: 'Sırayı değiştir' })}>Sırayı değiştir</Button>
                        </>}
                      </div>
                    </article>
                  ))}
                </section>;
              })}
            </section>
          </div>
        </>}
      </DialogContent>
    </Dialog>
  );
}
