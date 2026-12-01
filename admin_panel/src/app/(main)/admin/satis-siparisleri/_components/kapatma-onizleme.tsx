'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { getApiErrorMessage } from '@/integrations/api-error';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useCloseSalesOrderAdminMutation, useGetKapatmaOnizlemeAdminQuery, type KapatmaUretimKarari } from '@/integrations/endpoints/admin/erp/satis_siparisleri_admin.endpoints';

function miktar(value: number, unit: string | null) {
  return [value.toLocaleString('tr-TR', { maximumFractionDigits: 4 }), unit === 'takim' ? 'takım' : unit].filter(Boolean).join(' ');
}

const statuses: Record<string, string> = {
  atanmamis: 'Atanmamış', planlandi: 'Planlandı', uretimde: 'Üretimde',
  montaj_bekliyor: 'Montaj bekliyor', tamamlandi: 'Tamamlandı', iptal: 'İptal',
  bekliyor: 'Bekliyor', calisiyor: 'Çalışıyor', onaylandi: 'Onaylandı', duraklatildi: 'Duraklatıldı',
};

export default function KapatmaOnizleme({ id, open, onOpenChange }: {
  id: string; open: boolean; onOpenChange: (open: boolean) => void;
}) {
  const { currentData, isFetching, isError, refetch } = useGetKapatmaOnizlemeAdminQuery(
    id, { skip: !open, refetchOnMountOrArgChange: true },
  );
  const [reason, setReason] = useState('');
  const [closeOrder, { isLoading: closing }] = useCloseSalesOrderAdminMutation();
  const [reasonType, setReasonType] = useState('');
  const [decisions, setDecisions] = useState<Record<string, KapatmaUretimKarari>>({});
  const [cancelShipments, setCancelShipments] = useState(false);
  const production = currentData?.openProduction ?? [];
  const hasBalance = currentData?.kalemler.some((line) => line.bakiye > 0) ?? false;
  const fullReason = [reasonType, reason.trim()].filter(Boolean).join(' · ');
  function running(job: (typeof production)[number]) {
    return job.acikKuyruk.some((row) => row.durum === 'calisiyor') ||
      job.operasyonlar.some((row) => ['calisiyor', 'uretimde'].includes(row.durum));
  }
  function paused(job: (typeof production)[number]) {
    return job.acikKuyruk.some((row) => row.durum === 'duraklatildi') ||
      job.operasyonlar.some((row) => row.durum === 'duraklatildi' ||
        (row.gercekBaslangic && !row.gercekBitis && !['tamamlandi', 'iptal'].includes(row.durum)));
  }
  function choose(choice: KapatmaUretimKarari) {
    setDecisions((current) => ({ ...current, [choice.id]: choice }));
  }
  const blocked = production.some((job) => {
    const choice = decisions[job.id];
    if (!choice) return true;
    if (choice.action === 'iptal') return running(job) || (paused(job) && !choice.stopConfirmed);
    if (choice.action === 'stok') return choice.amount <= 0 || Math.abs(choice.amount - (job.planlanan - job.gerceklesen)) > 0.00005;
    const target = currentData?.targets.find((item) => item.id === choice.lineId && item.productId === job.mamulId);
    return !target || choice.amount <= 0 || choice.amount > Math.min(target.free, job.transferLimit);
  }) || (Boolean(currentData?.bekleyenSevkler.length) && !cancelShipments);
  const reasonMissing = hasBalance && (!reasonType || (reasonType === 'Diğer' && !reason.trim()));
  async function submit() {
    if (!currentData || isFetching || blocked || reasonMissing || closing) return;
    try {
      await closeOrder({ id, reason: fullReason || 'Tam sevk', version: currentData.version,
        decisions: production.map((job) => decisions[job.id]), cancelShipments }).unwrap();
      toast.success('Sipariş kapatıldı.');
      setReason('');
      setReasonType('');
      setDecisions({});
      setCancelShipments(false);
      onOpenChange(false);
    } catch (error) {
      toast.error(getApiErrorMessage(error) ?? 'Sipariş kapatılamadı.');
      setDecisions({});
      void refetch();
    }
  }

  return (
    <Dialog open={open} onOpenChange={(value) => {
      if (closing) return;
      if (!value) {
        setReason('');
        setReasonType('');
        setDecisions({});
        setCancelShipments(false);
      }
      onOpenChange(value);
    }}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Sipariş kapatma önizlemesi {currentData?.siparisNo && '· ' + currentData.siparisNo}</DialogTitle>
          <DialogDescription>Kalem bakiyelerini ve bağlı işleri inceleyin.</DialogDescription>
        </DialogHeader>
        {isFetching && <p role="status" className="text-sm text-muted-foreground">Güncel kayıtlar yükleniyor…</p>}
        {isError && <p role="alert" className="text-sm text-destructive">Önizleme yüklenemedi. <Button variant="link" onClick={() => refetch()}>Yeniden dene</Button></p>}
        {!isError && currentData && <>
          {currentData.kapanis && <p className="rounded border p-3 text-sm">Kapatma gerekçesi {currentData.kapanis.reason}</p>}
          <div className="grid gap-3">
            {currentData.kalemler.map((line) => (
              <section key={line.id} className="min-w-0 rounded-lg border p-3">
                <h3 className="font-semibold">{line.urunAd ?? 'Ürün kaydı yok'} {line.urunKod && <span className="text-xs font-normal text-muted-foreground">· {line.urunKod}</span>}</h3>
                <dl className="my-2 grid grid-cols-3 gap-2 text-sm">
                  <div><dt className="text-muted-foreground">Sipariş</dt><dd>{miktar(line.siparisMiktari, line.birim)}</dd></div>
                  <div><dt className="text-muted-foreground">Gerçek sevk</dt><dd>{miktar(line.sevkMiktari, line.birim)}</dd></div>
                  <div><dt className="text-muted-foreground">{currentData.kapanis ? 'İptal edilen bakiye' : 'Teslim bakiyesi'}</dt><dd className="font-semibold">{
                    currentData.kapanis ? miktar(currentData.kapanis.lines?.find((item) => item.id === line.id)?.iptalEdilenMiktar ?? 0, line.birim) : miktar(line.bakiye, line.birim)
                  }</dd></div>
                </dl>
                {line.uretim.length > 0 && <details>
                  <summary className="cursor-pointer text-sm font-medium">Bağlı üretim emirleri ({line.uretim.length})</summary>
                  {line.uretim.map((emir) => (
                    <div key={emir.id} className="mt-2 space-y-1 rounded-md bg-muted p-2 text-sm">
                      <p className="font-medium">{emir.emirNo} · {statuses[emir.durum] ?? emir.durum}</p>
                      {emir.urunAd && <p>{emir.urunAd} {emir.urunKod && '· ' + emir.urunKod}</p>}
                      <p>Bu kaleme tahsis {miktar(emir.tahsis, line.birim)} · Diğer siparişlere tahsis {emir.digerSiparisTahsisi.toLocaleString('tr-TR')}</p>
                      <p>Emir genelinde gerçekleşen {miktar(emir.gerceklesen, emir.birim)} / {miktar(emir.planlanan, emir.birim)}</p>
                      {emir.kayitliMamul > 0 && <p>Stok hareketlerinden doğrulanan mamul girişi {miktar(emir.kayitliMamul, line.birim)}</p>}
                      {emir.operasyonlar.map((op) => <p key={op.id} className="text-xs text-muted-foreground">
                        {[op.ad, op.makine, op.urunKod, statuses[op.durum] ?? op.durum].filter(Boolean).join(' · ')} · {miktar(op.gerceklesen, op.birim)} / {miktar(op.planlanan, op.birim)} · Fire {miktar(op.fire, op.birim)}
                      </p>)}
                      {emir.rezervasyonlar.length > 0 && <p className="text-xs text-muted-foreground">Emre bağlı malzeme rezervasyonları · {emir.rezervasyonlar.map((r) => [r.urunAd, miktar(r.miktar, r.birim)].filter(Boolean).join(' ')).join(', ')}</p>}
                    </div>
                  ))}
                </details>}
              </section>
            ))}
          </div>
          <section>
            <h3 className="font-semibold">Bekleyen sevk emirleri</h3>
            {currentData.bekleyenSevkler.length ? <ul className="mt-2 space-y-1 text-sm">
              {currentData.bekleyenSevkler.map((sevk) => <li key={sevk.id}>
                {[sevk.emirNo, sevk.urunAd, statuses[sevk.durum] ?? sevk.durum, miktar(sevk.miktar, sevk.birim)].filter(Boolean).join(' · ')}
              </li>)}
            </ul> : <p className="text-sm text-muted-foreground">Bekleyen sevk emri yok.</p>}
          </section>
          {currentData.isActive && !['taslak', 'kapali', 'iptal'].includes(currentData.durum) && (
            <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
              {production.map((job) => {
                const choice = decisions[job.id];
                const remaining = Math.max(0, job.planlanan - job.gerceklesen);
                const targets = (currentData.targets ?? []).filter((line) => line.productId === job.mamulId);
                return <fieldset key={job.id} className="grid gap-2 rounded-md border p-3 text-sm">
                  <legend className="px-1 font-medium">{job.emirNo} · {statuses[job.durum] ?? job.durum}</legend>
                  <p>Kalan üretim {miktar(remaining, job.birim)} · Bu siparişin tahsisi {job.tahsis.toLocaleString('tr-TR')}</p>
                  <Label className="grid gap-2">Üretim kararı
                    <select className="rounded border bg-background p-2" value={choice?.action ?? ''} onChange={(event) => {
                      const action = event.target.value;
                      if (action === 'iptal') choose({ id: job.id, action });
                      if (action === 'stok') choose({ id: job.id, action, amount: 0 });
                      if (action === 'tahsis') choose({ id: job.id, action, lineId: '', amount: 0 });
                      if (!action) setDecisions((state) => Object.fromEntries(Object.entries(state).filter(([id]) => id !== job.id)));
                    }}>
                      <option value="">Karar seçin</option>
                      <option value="iptal">Kalan işi iptal et</option>
                      <option value="stok" disabled={!remaining}>Stok için devam et</option>
                      <option value="tahsis" disabled={!job.transferLimit || !targets.length}>Başka siparişe tahsis et</option>
                    </select>
                  </Label>
                  {choice?.action === 'iptal' && running(job) && <p>Operatör son adet ve fireyi kaydedip işi duraklatmalı. <Link className="underline" href="/admin/operator">Operatör ekranını aç</Link></p>}
                  {choice?.action === 'iptal' && !running(job) && paused(job) && <Label className="flex items-center gap-2">
                    <Checkbox checked={choice.stopConfirmed ?? false} onCheckedChange={(value) => choose({ ...choice, stopConfirmed: value === true })} />
                    Fiziksel duruşu ve kayıtlı son üretim ile fireyi doğruladım
                  </Label>}
                  {choice?.action === 'iptal' && job.digerSiparisTahsisi > 0 && <p>Bu siparişin tahsisi kaldırılır. Ortak üretim diğer siparişler için kalır.</p>}
                  {choice?.action === 'stok' && <Label className="flex items-center gap-2">
                    <Checkbox checked={choice.amount === remaining} onCheckedChange={(value) => choose({ ...choice, amount: value === true ? remaining : 0 })} />
                    Kalan {miktar(remaining, job.birim)} üretimin stok için devamını onaylıyorum
                  </Label>}
                  {choice?.action === 'tahsis' && <>
                    <Label className="grid gap-2">Hedef sipariş kalemi
                      <select className="rounded border bg-background p-2" value={choice.lineId} onChange={(event) => choose({ ...choice, lineId: event.target.value, amount: 0 })}>
                        <option value="">Sipariş seçin</option>
                        {targets.map((line) => <option key={line.id} value={line.id}>{line.number} · {line.customer} · Boş tahsis {line.free.toLocaleString('tr-TR')}</option>)}
                      </select>
                    </Label>
                    <Label className="grid gap-2">Tahsis edilecek miktar
                      <Input type="number" step="0.0001" min="0.0001" max={Math.min(job.transferLimit, targets.find((line) => line.id === choice.lineId)?.free ?? 0)}
                        value={choice.amount || ''} onChange={(event) => choose({ ...choice, amount: Number(event.target.value) })} />
                    </Label>
                  </>}
                </fieldset>;
              })}
              {currentData.bekleyenSevkler.length > 0 && <Label className="flex items-center gap-2">
                <Checkbox checked={cancelShipments} onCheckedChange={(value) => setCancelShipments(value === true)} />
                Listelenen sevk edilmemiş planları iptal et ve ayrılan stoğu serbest bırak
              </Label>}
              {hasBalance && <Label className="grid gap-2">Kapatma gerekçesi
                <select className="rounded border bg-background p-2" value={reasonType} onChange={(event) => setReasonType(event.target.value)}>
                  <option value="">Gerekçe seçin</option>
                  {['Müşteriyle miktar revizyonu', 'Konteyner kapasitesi', 'Müşteri iptali', 'Diğer'].map((value) => <option key={value}>{value}</option>)}
                </select>
              </Label>}
              <Label className="grid gap-2">Kapatma açıklaması
                <Textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={420} required={reasonType === 'Diğer'} />
              </Label>
              <Button type="submit" disabled={reasonMissing || blocked || isFetching || closing}>
                {hasBalance ? 'Kalanı iptal et ve siparişi kapat' : 'Siparişi kapat'}
              </Button>
            </form>
          )}
        </>}
      </DialogContent>
    </Dialog>
  );
}
