'use client';

import type { ReactNode } from 'react';
import { useCompanySourceQuery, type SourceItem } from '@/integrations/endpoints/admin/erp/crm_source.endpoints';
import { SourceValues } from './source-values';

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
    <SourceValues value={fields} />
  </li>)}</ul>;
  return rows.length <= 6 ? content : <details><summary className="mb-2 cursor-pointer text-sm">Tüm kayıtları göster ({rows.length})</summary>{content}</details>;
}

const box = 'min-w-0 space-y-3 rounded-xl border bg-card p-5';

type ProductGroup = 'PROMATS' | 'MEFATECH' | 'WOGEN';
type CategoryLinks = Partial<Record<ProductGroup, string[]>>;
function categoryLinks(companies: SourceItem[], field: string) {
  return [...new Set(companies.map(item => sourceValues(item)[field])
    .filter((value): value is string => typeof value === 'string')
    .map(value => value.trim()).filter(value => /^https?:\/\/[^\s<>]+$/i.test(value)))];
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
        {Object.keys(sales).length > 0 && <SourceValues value={sales} />}
        <Records records={distribution} titleField="Konu" fields={['Bulgu', 'Bilginin niteliği', 'Kaynak bağlantısı']} />
        <Records records={channels} titleField="Platform" fields={['Kanal türü', 'Mağaza/profil linki', 'Kanıt/örnek ilan linki', 'Doğrulama durumu']} />
        {!Object.keys(sales).length && !channels.length && !query.isError && <p className="text-sm text-muted-foreground">{query.isLoading ? 'Kaynak kayıtları yükleniyor…' : 'Satış kanalı ve ölçek bilgisi kayıtlı değil.'}</p>}
      </section>
      <section className={box}>
        <h2 className="text-lg font-semibold">Ürün gamı</h2>
        {Object.keys(range).length > 0 && <SourceValues value={range} />}
        <Records records={products} titleField="Marka / model" fields={['Satış platformu', 'Ürün linki', 'PROMATS benzerliği', 'Kontrol tarihi']} />
        <div className="space-y-3 border-t pt-3">
          <h3 className="text-sm font-semibold">Bize uygun ürünler</h3>
          {productInterest(links)}
        </div>
      </section>
    </div>
    <section className={box}>
      <h2 className="text-lg font-semibold">Tedarik ve markalar</h2>
      {suppliers}
      {Object.keys(sourcing).length > 0 && <div className="space-y-2">
        <p className="text-sm font-medium">Firma beyanı ve geçmiş araştırma</p>
        <SourceValues value={sourcing} />
      </div>}
      <Records records={brands} titleField="Tedarikçi" fields={['İlişki türü', 'Doğrudanlık', 'Kanıt türü', 'Güncellik', 'Kontrol tarihi', 'Not / belirsizlik']} />
    </section>
    {Object.keys(summaries).length > 0 && <details className={box}>
      <summary className="cursor-pointer text-sm font-medium">Kaynaklardaki firma özeti</summary>
      <SourceValues value={summaries} />
    </details>}
  </>;
}
