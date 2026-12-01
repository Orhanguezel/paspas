'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { getApiErrorMessage } from '@/integrations/api-error';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useCloseSalesOrderAdminMutation, useGetKapatmaOnizlemeAdminQuery } from '@/integrations/endpoints/admin/erp/satis_siparisleri_admin.endpoints';

function miktar(value: number, unit: string | null) {
  return [value.toLocaleString('tr-TR', { maximumFractionDigits: 4 }), unit === 'takim' ? 'takım' : unit].filter(Boolean).join(' ');
}

const statuses: Record<string, string> = {
  atanmamis: 'Atanmamış', planlandi: 'Planlandı', uretimde: 'Üretimde',
  montaj_bekliyor: 'Montaj bekliyor', tamamlandi: 'Tamamlandı', iptal: 'İptal',
  bekliyor: 'Bekliyor', calisiyor: 'Çalışıyor', onaylandi: 'Onaylandı',
};

export default function KapatmaOnizleme({ id, open, onOpenChange }: {
  id: string; open: boolean; onOpenChange: (open: boolean) => void;
}) {
  const { currentData, isFetching, isError, refetch } = useGetKapatmaOnizlemeAdminQuery(
    id, { skip: !open, refetchOnMountOrArgChange: true },
  );
  const [reason, setReason] = useState('');
  const [closeOrder, { isLoading: closing }] = useCloseSalesOrderAdminMutation();
  const blocked = currentData?.bekleyenSevkler.length || currentData?.kalemler.some((line) => line.uretim.some((job) =>
    !['tamamlandi', 'iptal'].includes(job.durum) ||
    job.operasyonlar.some((op) => !['tamamlandi', 'iptal'].includes(op.durum)),
  ));
  async function submit() {
    if (!currentData || isFetching || blocked || !reason.trim()) return;
    try {
      await closeOrder({ id, reason, version: currentData.version }).unwrap();
      toast.success('Sipariş kapatıldı.');
      setReason('');
      onOpenChange(false);
    } catch (error) {
      toast.error(getApiErrorMessage(error) ?? 'Sipariş kapatılamadı.');
      void refetch();
    }
  }

  return (
    <Dialog open={open} onOpenChange={(value) => {
      if (!value) setReason('');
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
          <div className="grid gap-3">
            {currentData.kalemler.map((line) => (
              <section key={line.id} className="min-w-0 rounded-lg border p-3">
                <h3 className="font-semibold">{line.urunAd ?? 'Ürün kaydı yok'} {line.urunKod && <span className="text-xs font-normal text-muted-foreground">· {line.urunKod}</span>}</h3>
                <dl className="my-2 grid grid-cols-3 gap-2 text-sm">
                  <div><dt className="text-muted-foreground">Sipariş</dt><dd>{miktar(line.siparisMiktari, line.birim)}</dd></div>
                  <div><dt className="text-muted-foreground">Gerçek sevk</dt><dd>{miktar(line.sevkMiktari, line.birim)}</dd></div>
                  <div><dt className="text-muted-foreground">Teslim bakiyesi</dt><dd className="font-semibold">{miktar(line.bakiye, line.birim)}</dd></div>
                </dl>
                {line.uretim.length > 0 && <details>
                  <summary className="cursor-pointer text-sm font-medium">Bağlı üretim emirleri ({line.uretim.length})</summary>
                  {line.uretim.map((emir) => (
                    <div key={emir.id} className="mt-2 space-y-1 rounded-md bg-muted p-2 text-sm">
                      <p className="font-medium">{emir.emirNo} · {statuses[emir.durum] ?? emir.durum}</p>
                      {emir.urunAd && <p>{emir.urunAd} {emir.urunKod && '· ' + emir.urunKod}</p>}
                      <p>Bu kaleme tahsis {miktar(emir.tahsis, line.birim)} · Diğer siparişlere tahsis {emir.digerSiparisTahsisi.toLocaleString('tr-TR')}</p>
                      <p>Emir genelinde gerçekleşen {miktar(emir.gerceklesen, emir.birim)} / {miktar(emir.planlanan, emir.birim)}</p>
                      {emir.operasyonlar.map((op) => <p key={op.id} className="text-xs text-muted-foreground">
                        {[op.ad, op.makine, op.urunKod, statuses[op.durum] ?? op.durum].filter(Boolean).join(' · ')} · {miktar(op.gerceklesen, op.birim)} / {miktar(op.planlanan, op.birim)}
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
          {blocked ? (
            <p role="status" className="text-sm">Kapatmadan önce listelenen açık üretim ve sevk işlerini sonuçlandırın.</p>
          ) : !['taslak', 'kapali', 'iptal'].includes(currentData.durum) && (
            <form className="grid gap-2" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
              <Label htmlFor="order-close-reason">Kapatma gerekçesi</Label>
              <Textarea id="order-close-reason" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} required />
              <Button type="submit" disabled={!reason.trim() || isFetching || closing}>
                {currentData.kalemler.some((line) => line.bakiye > 0) ? 'Kalanı iptal et ve siparişi kapat' : 'Siparişi kapat'}
              </Button>
            </form>
          )}
        </>}
      </DialogContent>
    </Dialog>
  );
}
