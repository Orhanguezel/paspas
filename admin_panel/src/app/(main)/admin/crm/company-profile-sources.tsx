'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useSaveCompanyProfileMutation } from '@/integrations/endpoints/admin/erp/crm_company_desk.endpoints';
import { useCompanySourceQuery, type SourceItem } from '@/integrations/endpoints/admin/erp/crm_source.endpoints';
import { SourceValues } from './source-values';
import CompanyCustoms from './company-customs';

function sourceValues(item: SourceItem): Record<string, unknown> {
  const values = item.payload?.values ?? item.payload?.data?.company;
  return values && typeof values === 'object' && !Array.isArray(values) ? values : {};
}

const sellFields = ['Ülke', 'Bölge', 'Satış kanalları', 'Dağıtım ağı (firma beyanı)', 'Depo alanı m² (firma beyanı)', 'Altex ürün sayısı (ilan)'];
const rangeFields = ['Ana faaliyet / ürün gamı', 'Paspas kategori kapsamı', 'İlgili ürün grupları', 'Paspas kategori linki', 'Kış ürünleri kategori linki'];
const supplyFields = ['Tedarik ülkeleri', 'Paspas grubu / markalar', 'Tedarikçi / marka özeti (eski not)'];

function selectedFields(records: SourceItem[], fields: string[]) {
  return Object.fromEntries(fields.flatMap(field => {
    const values = [...new Set(records.map(item => sourceValues(item)[field])
      .filter((value): value is string | number => typeof value === 'number' || typeof value === 'string' && !!value.trim()))];
    return values.length > 0 ? [[field, values.length === 1 ? values[0] : values]] : [];
  }));
}

function titleOf(item: SourceItem, key: string) {
  const value = sourceValues(item)[key];
  return typeof value === 'string' && value.trim() ? value : item.label;
}

function Records({ records, fields, titleField }: { records: SourceItem[]; fields: string[]; titleField: string }) {
  const rows = records.map(item => ({ item, fields: selectedFields([item], fields) }))
    .filter(row => Object.keys(row.fields).length);
  if (!rows.length) return null;
  const content = <ul className="space-y-2">{rows.map(({ item, fields }) => <li key={item.id} className="rounded-lg border p-3">
    <h3 className="mb-1 text-sm font-medium">{titleOf(item, titleField)}</h3>
    <SourceValues value={fields} compact />
  </li>)}</ul>;
  return rows.length <= 3 ? content : <details><summary className="mb-2 cursor-pointer text-sm">Tüm kayıtları göster ({rows.length})</summary>{content}</details>;
}

const box = 'min-w-0 space-y-3 rounded-lg border bg-card p-4 text-[15px] leading-5';

type ProductGroup = 'PROMATS' | 'MEFATECH' | 'WOGEN';
type CategoryLinks = Partial<Record<ProductGroup, string[]>>;
function categoryLinks(companies: SourceItem[], field: string) {
  return [...new Set(companies.map(item => sourceValues(item)[field])
    .filter((value): value is string => typeof value === 'string')
    .map(value => value.trim()).filter(value => /^https?:\/\/[^\s<>]+$/i.test(value)))];
}

export function CompanyProfileText({ id, storedSummary }: { id: string; storedSummary?: string | null }) {
  const source = useCompanySourceQuery(id);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const [save, state] = useSaveCompanyProfileMutation();
  const companies = source.currentData?.items.filter(item => item.kind === 'company') ?? [];
  const summaries = selectedFields(companies, ['Firma özeti / notlar', 'Firma genel bilgisi']);
  const sourceText = summaries['Firma özeti / notlar'] ?? summaries['Firma genel bilgisi'];
  const summary = storedSummary ?? (Array.isArray(sourceText) ? sourceText.join('\n\n') : String(sourceText ?? ''));

  function edit(value: boolean) {
    setError('');
    setEditing(value);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get('companySummary') ?? '').trim();
    try {
      await save({ id, body: { companySummary: text } }).unwrap();
      edit(false);
    } catch (reason) {
      setError((reason as { status?: number })?.status === 403 ?
        'Firma özetini düzenleme yetkiniz yok.' : 'Firma özeti kaydedilemedi.');
    }
  }

  return <section aria-label="Firma özeti" className="min-w-0 space-y-3 rounded-lg border bg-card p-4 text-[15px] leading-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">Firma özeti</h2>
      {!editing && <Button type="button" size="sm" variant="outline" onClick={() => edit(true)}>Düzenle</Button>}
    </div>
    {editing ? <form onSubmit={submit} className="space-y-2">
      <label className="block space-y-1">Firma özeti
        <Textarea name="companySummary" defaultValue={summary} rows={6} maxLength={10000} />
      </label>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={state.isLoading}>Kaydet</Button>
        <Button type="button" size="sm" variant="outline" disabled={state.isLoading} onClick={() => edit(false)}>Vazgeç</Button>
      </div>
    </form> : <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
      {summary || (source.isLoading ? 'Firma özeti yükleniyor…' : source.isError ? 'Firma özeti okunamadı.' : 'Firma özeti eklenmedi.')}
    </p>}
  </section>;
}

export function CompanyProfileSources({ id, productInterest, suppliers }: { id: string; productInterest: (links: CategoryLinks) => ReactNode; suppliers: ReactNode }) {
  const query = useCompanySourceQuery(id);
  const records = query.currentData?.items ?? [];
  const companies = records.filter(record => record.kind === 'company');
  const channels = records.filter(record => record.kind === 'sales_channel');
  const products = records.filter(record => record.kind === 'research_product');
  const brands = records.filter(record => record.kind === 'supplier_relation');
  const distribution = records.filter(record => record.kind === 'source' && sourceValues(record).Konu === 'Dağıtım ve markalar');
  const sales = selectedFields(companies, sellFields);
  const range = selectedFields(companies, rangeFields);
  const sourcing = selectedFields(companies, supplyFields);
  const summaries = selectedFields(companies, ['Firma özeti / notlar', 'Firma genel bilgisi']);
  const links: CategoryLinks = {
    PROMATS: categoryLinks(companies, 'Paspas kategori linki'),
    MEFATECH: categoryLinks(companies, 'Kış ürünleri kategori linki'),
  };
  return <>
    {query.isError && <p role="alert" className="text-sm text-destructive">Firmaya bağlı kaynak kayıtları yüklenemedi.</p>}
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <section className={box}>
        <h2 className="text-lg font-semibold">Satış kanalları ve ölçek</h2>
        {Object.keys(sales).length > 0 && <SourceValues value={sales} compact />}
        <Records records={distribution} titleField="Konu" fields={['Bulgu', 'Bilginin niteliği', 'Kaynak bağlantısı']} />
        <Records records={channels} titleField="Platform" fields={['Kanal türü', 'Mağaza/profil linki', 'Kanıt/örnek ilan linki', 'Doğrulama durumu']} />
        {!Object.keys(sales).length && !channels.length && !query.isError && <p className="text-sm text-muted-foreground">{query.isLoading ? 'Kaynak kayıtları yükleniyor…' : 'Satış kanalı ve ölçek bilgisi kayıtlı değil.'}</p>}
      </section>
      <section className={box}>
        <h2 className="text-lg font-semibold">Ürün gamı</h2>
        {Object.keys(range).length > 0 && <SourceValues value={range} compact />}
        <div className="space-y-3 border-t pt-3">
          <h3 className="text-sm font-semibold">Bize uygun ürünler</h3>
          {productInterest(links)}
        </div>
        {products.length > 0 && <details>
          <summary className="cursor-pointer">Örnek ürünler ({products.length})</summary>
          <div className="mt-2"><Records records={products} titleField="Marka / model"
            fields={['Satış platformu', 'Ürün linki', 'PROMATS benzerliği', 'Kontrol tarihi']} /></div>
        </details>}
      </section>
    </div>
    <section className={box}>
      <h2 className="text-lg font-semibold">Tedarik</h2>
      {suppliers}
      <CompanyCustoms key={id} id={id} />
      {Object.keys(sourcing).length > 0 && <div className="space-y-2">
        <p className="text-sm font-medium">Firma beyanı ve geçmiş araştırma</p>
        <SourceValues value={sourcing} compact />
      </div>}
    </section>
    {brands.length > 0 && <section className={box}>
      <h2 className="text-lg font-semibold">Markalar ve ticari ilişkiler</h2>
      <Records records={brands} titleField="Tedarikçi"
        fields={['İlişki türü', 'Doğrudanlık', 'Kanıt türü', 'Güncellik', 'Kontrol tarihi', 'Not / belirsizlik']} />
    </section>}
    {Object.keys(summaries).length > 0 && <details className={box}>
      <summary className="cursor-pointer text-sm font-medium">Kaynaklardaki firma özeti</summary>
      <SourceValues value={summaries} />
    </details>}
  </>;
}
