'use client';

import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  useFirmaAdayCrmMutation, useFirmaAdayDurumMutation, useFirmaAdaylarQuery,
  useFirmaProfilQuery, useFirmaProfilTaraMutation, type FirmaAday,
} from '@/integrations/endpoints/admin/erp/firma_bulma.endpoints';

type Filter = 'pending' | 'crm_aktarildi' | 'elenmis';
const pending = (item: FirmaAday) => item.durum === 'aday' || item.durum === 'nitelikli';
const canSelect = (item: FirmaAday) => pending(item) && !item.crmMusteriId && !item.crmEslesmeAdedi;
const errorText = (error: unknown) => (error as { data?: { error?: { message?: string } } })?.data?.error?.message ?? 'İşlem tamamlanamadı.';

export default function CrmAdayArastirma({ onOpen }: { onOpen: (id: string) => void }) {
  const [filter, setFilter] = useState<Filter>('pending');
  const profile = useFirmaProfilQuery();
  const queue = useFirmaAdaylarQuery(filter === 'pending' ? 'tumu' : filter);
  const [scan, scanning] = useFirmaProfilTaraMutation();
  const [transfer] = useFirmaAdayCrmMutation();
  const [changeStatus, changing] = useFirmaAdayDurumMutation();
  const [selected, setSelected] = useState<string[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const [failures, setFailures] = useState<string[]>([]);
  const items = queue.currentData?.items ?? [];
  const shown = items.filter(item => filter === 'pending' ? pending(item) : item.durum === filter);
  const chosen = shown.filter(item => selected.includes(item.id) && canSelect(item));

  async function transferChosen() {
    setTransferring(true);
    const errors: string[] = [];
    let done = 0;
    for (const item of chosen) {
      try { await transfer(item.id).unwrap(); done++; }
      catch (error) { errors.push(`${item.firmaAdi} · ${errorText(error)}`); }
    }
    setFailures(errors);
    setSelected([]);
    setConfirm(false);
    setTransferring(false);
    if (done) toast.success(`${done} aday CRM’de kayıtlı.`);
  }

  return (
    <section aria-label="Yeni firma araştırması" className="space-y-3 rounded-xl border bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold">Yeni firma araştırması</h2>
          <p className="text-sm text-muted-foreground">
            {profile.data?.hsKodlari.length ? `HS ${profile.data.hsKodlari.join(', ')} · ${profile.data.hedefUlkeler.join(', ') || 'Hedef ülke seçin'}` : 'Tarama için Firma Bulma’da ürün ve hedef pazar kriterlerini belirleyin.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline"><Link href="/admin/firma-bulma">Tarama kriterlerini düzenle</Link></Button>
          <Button size="sm" disabled={!profile.data?.hsKodlari.length || !profile.data?.hedefUlkeler.length || scanning.isLoading || transferring} onClick={async () => {
            try { const result = await scan({ limit: 5 }).unwrap(); toast.success(`${result.bulunan} firma bulundu.`); }
            catch (error) { toast.error(errorText(error)); }
          }}>{scanning.isLoading ? 'Gümrük kayıtları taranıyor…' : 'Gümrükte firma ara'}</Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {(['pending','crm_aktarildi','elenmis'] as const).map((key) => <Button key={key} size="sm" variant={filter === key ? 'secondary' : 'outline'} aria-pressed={filter === key} disabled={transferring} onClick={() => { setFilter(key); setSelected([]); }}>
          {key === 'pending' ? 'İnceleme bekleyen' : key === 'crm_aktarildi' ? 'Aktarılan' : 'Elenen'}
        </Button>)}
        {chosen.length > 0 && <Button size="sm" onClick={() => setConfirm(true)}>Seçilenleri aday olarak ekle ({chosen.length})</Button>}
      </div>
      {queue.isError && <p role="alert" className="text-sm text-destructive">Firma araştırma kuyruğu açılamadı.</p>}
      {queue.isLoading && <p role="status" className="text-sm">Sonuçlar yükleniyor…</p>}
      {!queue.isLoading && !queue.isError && !shown.length && <p className="text-sm text-muted-foreground">Bu görünümde sonuç yok.</p>}
      {failures.length > 0 && <ul role="alert" className="space-y-1 text-sm text-destructive">{failures.map(message => <li key={message}>{message}</li>)}</ul>}
      <ul className="max-h-[55vh] divide-y overflow-y-auto">
        {shown.map(item => <li key={item.id} className="flex flex-wrap items-start gap-3 py-3 text-sm">
          {filter === 'pending' && <input type="checkbox" className="mt-1 size-4" aria-label={`${item.firmaAdi} firmasını seç`} disabled={!canSelect(item) || transferring}
            checked={selected.includes(item.id) && canSelect(item)} onChange={event => setSelected(values => event.target.checked ? [...values,item.id] : values.filter(id => id !== item.id))} />}
          <div className="min-w-0 flex-1 break-words">
            <strong>{item.firmaAdi}</strong>{item.ulke && <span className="ml-2 text-muted-foreground">{item.ulke}</span>}
            <p className="text-muted-foreground">{item.uygunlukNedenleri[0] ?? `${item.sevkiyatSayisi} gümrük kaydı`}</p>
            <p className="text-xs text-muted-foreground">{item.kaynak.join(' · ')}</p>
            {!item.crmMusteriId && !!item.crmEslesmeAdedi && <p className="text-xs font-medium">CRM’de {item.crmEslesmeAdedi} aynı unvanlı kayıt var. Eşleşmeyi firma kartından kontrol edin.</p>}
            {filter !== 'pending' && item.updatedAt && <p className="text-xs text-muted-foreground">Son işlem {new Date(item.updatedAt.replace(' ', 'T')).toLocaleDateString('tr-TR')}</p>}
          </div>
          {item.crmMusteriId
            ? <Button variant="outline" size="sm" onClick={() => onOpen(item.crmMusteriId!)}>Firma kartını aç</Button>
            : <Button variant="ghost" size="sm" disabled={changing.isLoading || transferring} onClick={async () => {
              try { await changeStatus({id:item.id,durum:filter === 'elenmis' ? 'aday' : 'elenmis'}).unwrap(); setSelected(values => values.filter(id => id !== item.id)); }
              catch (error) { toast.error(errorText(error)); }
            }}>{filter === 'elenmis' ? 'İncelemeye geri al' : 'Ele'}</Button>}
        </li>)}
      </ul>
      <Dialog open={confirm} onOpenChange={open => !transferring && setConfirm(open)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Seçilenleri aday olarak ekle</DialogTitle><DialogDescription>{chosen.length} firma CRM’ye aday olarak kaydedilecek.</DialogDescription></DialogHeader>
          <ul className="max-h-48 list-disc overflow-y-auto pl-5 text-sm">{chosen.map(item => <li key={item.id}>{item.firmaAdi}{item.ulke ? ` · ${item.ulke}` : ''}</li>)}</ul>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" disabled={transferring} onClick={() => setConfirm(false)}>Vazgeç</Button>
            <Button disabled={!chosen.length || transferring} onClick={() => void transferChosen()}>{transferring ? 'Aktarılıyor…' : 'Aktarımı onayla'}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
