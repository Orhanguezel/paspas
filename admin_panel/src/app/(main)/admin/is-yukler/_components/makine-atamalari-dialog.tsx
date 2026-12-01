'use client';

import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { getApiErrorMessage } from '@/integrations/api-error';
import { useControlledTransferAdminMutation, useUpdateIsYukuAdminMutation } from '@/integrations/endpoints/admin/erp/is_yukler_admin.endpoints';
import { useAtaOperasyonAdminMutation, useKuyrukCikarAdminMutation, useListAtanmamisAdminQuery } from '@/integrations/endpoints/admin/erp/makine_havuzu_admin.endpoints';
import type { IsYukuDto } from '@/integrations/shared/erp/is_yukler.types';

type Machine = { id: string; ad: string };
type Selection = { kind: 'assign'; id: string; name: string } |
  { kind: 'move' | 'remove' | 'reorder'; job: IsYukuDto; name: string };
const number = new Intl.NumberFormat('tr-TR');

export default function MakineAtamalariDialog({ open, onOpenChange, machines, jobs, draft }: {
  open: boolean; onOpenChange: (open: boolean) => void; machines: Machine[]; jobs: IsYukuDto[];
  draft?: { job: IsYukuDto; target: string; position: number } | null;
}) {
  const { currentData: unassigned, isFetching, isError } = useListAtanmamisAdminQuery(undefined, { skip: !open });
  const [assign] = useAtaOperasyonAdminMutation();
  const [remove] = useKuyrukCikarAdminMutation();
  const [move] = useUpdateIsYukuAdminMutation();
  const [transfer] = useControlledTransferAdminMutation();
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
    setMachine('');
    setPosition(1);
    setReason('');
    setStopped(false);
  }

  async function apply() {
    if (!selection || busy) return;
    setBusy(true);
    try {
      if (selection.kind === 'assign') {
        await assign({ emirOperasyonId: selection.id, makineId: machine }).unwrap();
      } else if (job?.durum === 'bekliyor' && selection.kind === 'remove') {
        await remove(job.kuyrukId).unwrap();
      } else if (job && paused && job.revision != null && stopped) {
        await transfer({ id: job.kuyrukId, sourceMakineId: job.makineId, makineId: machine,
          revision: job.revision, produced: job.uretilenMiktar, scrap: job.fireMiktar,
          reason, physicalStopConfirmed: true }).unwrap();
      } else if (job?.durum === 'bekliyor') {
        await move({ id: job.kuyrukId, body: selection.kind === 'reorder' ? { sira: position } : { makineId: machine, sira: position } }).unwrap();
      } else {
        return;
      }
      setSelection(null);
      toast.success('Makine ataması güncellendi.');
    } catch (error) {
      toast.error(getApiErrorMessage(error) ?? 'Makine ataması güncellenemedi.');
    } finally {
      setBusy(false);
    }
  }

  const needsTarget = selection?.kind === 'assign' || selection?.kind === 'move';
  const canApply = selection && !running && (!needsTarget || machine) &&
    (selection.kind === 'assign' || job) && (!paused || (stopped && reason.trim() && job?.revision != null));

  return (
    <Dialog open={open} onOpenChange={(value) => {
      if (busy) return;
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
                  <select className="rounded-md border bg-background p-2" value={machine} onChange={(event) => setMachine(event.target.value)}>
                    <option value="">Makine seçin</option>
                    {machines.filter((target) => target.id !== job?.makineId).map((target) => <option key={target.id} value={target.id}>{target.ad}</option>)}
                  </select>
                </Label>}
                {job?.durum === 'bekliyor' && (selection.kind === 'move' || selection.kind === 'reorder') && <Label className="grid gap-2">Hedef sıra
                  <Input type="number" min={1} value={position} onChange={(event) => setPosition(Math.max(1, Number(event.target.value) || 1))} />
                </Label>}
                {paused && <>
                  <p className="text-sm">Kalan iş hedef kuyruğun sonuna eklenir. Başlatma Operatör ekranında yapılır.</p>
                  <Label className="flex items-center gap-2"><Checkbox checked={stopped} onCheckedChange={(value) => setStopped(value === true)} /> Fiziksel duruşu ve kayıtlı son miktarları doğruladım</Label>
                  <Label className="grid gap-2">Devir gerekçesi<Textarea value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} /></Label>
                </>}
                {machine && <p className="text-sm">Hedefteki açık işler {jobs.filter((item) => item.makineId === machine && ['bekliyor', 'calisiyor', 'duraklatildi'].includes(item.durum)).map((item) => item.emirNo).join(', ') || 'yok'}.</p>}
                <p className="text-sm text-muted-foreground">Yeni bitiş ve montaj etkisi önizlemede belirsiz. Plan takvime göre yeniden hesaplanır.</p>
              </>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setSelection(null)} disabled={busy}>Vazgeç</Button>
              <Button disabled={!canApply || busy} onClick={() => void apply()}>Uygula</Button>
            </div>
          </section>
        ) : <>
          <Input aria-label="Emir veya operasyon ara" placeholder="Emir veya operasyon ara" value={search} onChange={(event) => setSearch(event.target.value)} />
          <div className="grid gap-4 md:grid-cols-2">
            <section className="grid content-start gap-2">
              <h3 className="font-semibold">Atanmamış operasyonlar</h3>
              {isFetching && !unassigned && <p>Yükleniyor…</p>}
              {isError && <p role="alert">Atanmamış operasyonlar yüklenemedi.</p>}
              {(unassigned ?? []).filter((op) => matches([op.emirNo, op.operasyonAdi, op.urunAd].join(' '))).map((op) => (
                <article key={op.id} className="rounded-md border p-3">
                  <h4 className="font-medium">{op.operasyonAdi}</h4>
                  <p className="text-sm">{op.emirNo} · Hedef {number.format(op.planlananMiktar)} · Montaj {op.montaj ? 'Evet' : 'Hayır'}</p>
                  <Button size="sm" variant="outline" onClick={() => choose({ kind: 'assign', id: op.id, name: op.operasyonAdi })}>Makineye ata</Button>
                </article>
              ))}
            </section>
            <section className="grid content-start gap-2">
              <h3 className="font-semibold">Makine kuyrukları</h3>
              {jobs.filter((item) => ['bekliyor', 'calisiyor', 'duraklatildi'].includes(item.durum) &&
                matches([item.emirNo, item.operasyonAdi, item.makineAd].join(' '))).map((item) => (
                <article key={item.kuyrukId} className="rounded-md border p-3">
                  <h4 className="font-medium">{item.operasyonAdi ?? item.urunAd}</h4>
                  <p className="text-sm">{item.emirNo} · {item.makineAd} · Sıra {item.sira}</p>
                  <div className="flex flex-wrap gap-2">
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
            </section>
          </div>
        </>}
      </DialogContent>
    </Dialog>
  );
}
