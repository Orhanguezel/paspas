'use client';

import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useFirmaUrunGtipQuery } from '@/integrations/endpoints/admin/erp/firma_bulma.endpoints';
import {
  type QuoteCurrency, type QuotePolicy, type QuoteUnitCost, quoteCurrencies,
  useFirmaTeklifKurallariQuery, useFirmaTeklifKurallariKaydetMutation,
} from '@/integrations/endpoints/admin/erp/firma_kurulumu.endpoints';

const select = 'w-full rounded-md border border-input bg-background px-3 py-2 text-sm';
const costKey = (row: QuoteUnitCost) => JSON.stringify([row.productId, row.unit.toLowerCase(), row.date]);
const blankCost = () => ({ productId: '', unit: 'adet', currency: 'TRY' as QuoteCurrency, date: '', amount: 0 });

export function QuotePolicyEditor() {
  const { data, isLoading, isError, refetch } = useFirmaTeklifKurallariQuery();
  const [reset, setReset] = useState(0);
  return <section className="space-y-4 rounded-2xl border bg-card p-5 text-card-foreground shadow-sm">
    <h2 className="font-bold">Marj ve onay eşikleri</h2>
    {isLoading && <p role="status">Teklif kuralları yükleniyor…</p>}
    {isError && <p role="alert">Teklif kuralları yüklenemedi. <Button type="button" variant="link" onClick={() => void refetch()}>Tekrar dene</Button></p>}
    {data && <QuotePolicyForm key={reset} initial={data} onReload={async () => {
      const refreshed = await refetch();
      if (refreshed.data) setReset((value) => value + 1);
    }}/>}
  </section>;
}

function QuotePolicyForm({ initial, onReload }: {
  initial: { policy: QuotePolicy; revision: string }; onReload: () => Promise<void>;
}) {
  const [policy, setPolicy] = useState(initial.policy);
  const [revision, setRevision] = useState(initial.revision);
  const [draftCost, setDraftCost] = useState(blankCost);
  const [costOpen, setCostOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [stale, setStale] = useState(false);
  const [save, state] = useFirmaTeklifKurallariKaydetMutation();
  const { data: products, isError: productsError } = useFirmaUrunGtipQuery();
  const productLabels = new Map((products?.items ?? []).map((product) => [product.id, `${product.kod} · ${product.ad}`]));
  const update = <K extends keyof QuotePolicy>(field: K, value: QuotePolicy[K]) => setPolicy((current) => ({ ...current, [field]: value }));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    try {
      const stored = await save({ policy, revision }).unwrap();
      setPolicy(stored.policy);
      setRevision(stored.revision);
      toast.success('Teklif kuralları kaydedildi.');
    } catch (reason) {
      const detail = reason as { status?: number; data?: { error?: { message?: string } } };
      setStale(detail.status === 409);
      setError(detail.data?.error?.message ?? 'Teklif kuralları kaydedilemedi.');
    }
  }

  function addCost() {
    const next = { ...draftCost, unit: draftCost.unit.trim() };
    if (!next.productId || !next.date || !next.unit || next.amount <= 0) {
      setError('Ürün, birim, maliyet, para birimi ve geçerlilik tarihini girin.');
      return;
    }
    const key = costKey(next);
    update('unitCosts', [...policy.unitCosts.filter((item) => costKey(item) !== key), next]);
    setDraftCost(blankCost());
    setCostOpen(false);
    setError(undefined);
  }

  return <form onSubmit={submit} className="space-y-4">
    <p className="text-sm text-muted-foreground">Sıfır, ilgili sınırı kapatır. Marj vergi ve nakliye hariç, iskonto sonrası ürün tutarından hesaplanır.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1 text-sm">Asgari kâr marjı (%)<Input type="number" min={0} max={100} step="0.01" value={policy.minimumMargin} onChange={(event) => update('minimumMargin', Number(event.target.value))}/></label>
      <label className="space-y-1 text-sm">Onay eşiği<Input type="number" min={0} max={1_000_000_000} step="0.01" value={policy.approvalThreshold} onChange={(event) => update('approvalThreshold', Number(event.target.value))}/></label>
      <label className="space-y-1 text-sm">Eşik para birimi
        <select className={select} required={policy.approvalThreshold > 0} value={policy.thresholdCurrency ?? ''} onChange={(event) => update('thresholdCurrency', (event.target.value || null) as QuoteCurrency | null)}>
          <option value="">Seçin</option>{quoteCurrencies.map((code) => <option key={code}>{code}</option>)}
        </select>
      </label>
      <label className="space-y-1 text-sm">Eşik için esas tutar
        <select className={select} value={policy.thresholdBase} onChange={(event) => update('thresholdBase', event.target.value as QuotePolicy['thresholdBase'])}>
          <option value="net_products">Vergi ve nakliye hariç ürün tutarı</option><option value="total">Teklif genel toplamı</option>
        </select>
      </label>
      <label className="space-y-1 text-sm">Maliyet ve kur referans tarihi
        <select className={select} value={policy.dateBasis} onChange={(event) => update('dateBasis', event.target.value as QuotePolicy['dateBasis'])}>
          <option value="quote_date">Teklif oluşturma tarihi</option><option value="fixed_date">Sabit tarih</option>
        </select>
      </label>
      {policy.dateBasis === 'fixed_date' && <label className="space-y-1 text-sm">Sabit tarih<Input type="date" required value={policy.fixedDate ?? ''} onChange={(event) => update('fixedDate', event.target.value || null)}/></label>}
    </div>
    <section className="space-y-3 border-t pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Kayıtlı ürün birim maliyetleri</h3>
        <Button type="button" variant="outline" aria-expanded={costOpen} onClick={() => setCostOpen(!costOpen)}>{costOpen ? 'Formu kapat' : 'Maliyet ekle'}</Button>
      </div>
      <p className="text-sm text-muted-foreground">Ürün ve teklif satırının birimi için referans gününde veya öncesindeki son maliyet ve kayıtlı kur kullanılır.</p>
      {costOpen && <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm sm:col-span-2">Ürün<select className={select} value={draftCost.productId} onChange={(event) => setDraftCost({ ...draftCost, productId: event.target.value })}><option value="">Ürün seçin</option>{[...productLabels].map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        {productsError && <p role="alert">Ürün listesi yüklenemedi.</p>}
        <label className="space-y-1 text-sm">Birim<Input maxLength={16} value={draftCost.unit} onChange={(event) => setDraftCost({ ...draftCost, unit: event.target.value })}/></label>
        <label className="space-y-1 text-sm">Birim maliyet<Input type="number" min="0.000001" step="0.000001" value={draftCost.amount || ''} onChange={(event) => setDraftCost({ ...draftCost, amount: Number(event.target.value) })}/></label>
        <label className="space-y-1 text-sm">Maliyet para birimi<select className={select} value={draftCost.currency} onChange={(event) => setDraftCost({ ...draftCost, currency: event.target.value as QuoteCurrency })}>{quoteCurrencies.map((code) => <option key={code}>{code}</option>)}</select></label>
        <label className="space-y-1 text-sm">Maliyet geçerlilik tarihi<Input type="date" value={draftCost.date} onChange={(event) => setDraftCost({ ...draftCost, date: event.target.value })}/></label>
        <Button type="button" className="justify-self-start" onClick={addCost}>Maliyeti listeye ekle</Button>
      </div>}
      {policy.unitCosts.length === 0 && <p className="text-sm text-muted-foreground">Kayıtlı ürün maliyeti yok.</p>}
      <ul className="space-y-2">
        {policy.unitCosts.map((item) => <li key={costKey(item)} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
          <span className="min-w-0 flex-1 break-words"><strong>{productLabels.get(item.productId) ?? item.productId}</strong> · {item.amount.toLocaleString('tr-TR', { maximumFractionDigits: 6 })} {item.currency}/{item.unit} · {item.date}</span>
          <Button type="button" size="sm" variant="outline" onClick={() => { setDraftCost(item); setCostOpen(true); }}>Düzenle</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => update('unitCosts', policy.unitCosts.filter((row) => row !== item))}>Kaldır</Button>
        </li>)}
      </ul>
    </section>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {stale && <Button type="button" variant="outline" onClick={() => void onReload()}>Güncel kuralları yükle</Button>}
    <Button type="submit" disabled={state.isLoading || stale}>{state.isLoading ? 'Kaydediliyor…' : 'Marj ve onay kurallarını kaydet'}</Button>
  </form>;
}
