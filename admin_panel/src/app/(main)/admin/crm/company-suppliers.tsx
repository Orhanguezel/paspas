'use client';

import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { formatCrmDate } from './takip/task-outcome';
import { useSaveCompanySupplierMutation, type CompanySupplier } from '@/integrations/endpoints/admin/erp/crm_company_desk.endpoints';

export default function CompanySuppliers({ id, suppliers, showEvidence = false }: { id: string; suppliers: CompanySupplier[]; showEvidence?: boolean }) {
  const [editor, setEditor] = useState<CompanySupplier | 'new' | null>(null);
  const [saveSupplier, saving] = useSaveCompanySupplierMutation();
  const current = editor === 'new' ? null : editor;
  const importsFromTurkey = suppliers.some(item => item.import_confirmed && item.country.toLocaleLowerCase('tr-TR') === 'türkiye');

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name) ?? '').trim();
    try {
      await saveSupplier({ id, supplierId: current?.id, body: {
        supplierName: field('supplier'), country: field('country'), product: field('product'),
        importConfirmed: form.has('importConfirmed'), sourceLabel: field('source') || null, observedAt: field('date') || null,
      } }).unwrap();
      setEditor(null);
      toast.success('Tedarikçi kaydedildi.');
    } catch (error) {
      const status = (error as { status?: number })?.status;
      toast.error(status === 409 ? 'Bu tedarikçi ve ürün daha önce kaydedilmiş.' : 'Tedarikçi kaydedilemedi.');
    }
  }

  return (
    <Card className={showEvidence ? 'gap-2 rounded-lg py-3 shadow-none' : undefined}>
      <CardHeader className={showEvidence ? 'flex flex-row items-center justify-between gap-2 px-3' : 'flex flex-row items-center justify-between gap-2 pb-2'}>
        <CardTitle className="text-sm">Kimden, ne alıyor?</CardTitle>
        <Button type="button" size="sm" variant="outline" onClick={() => setEditor('new')}>Tedarikçi ekle</Button>
      </CardHeader>
      <CardContent className={showEvidence ? 'space-y-3 px-3' : 'space-y-3'}>
        {importsFromTurkey && <p className="text-sm font-medium">Türkiye’den belgelenen alım kaydı var.</p>}
        {suppliers.map(item => (
          <div key={item.id} className={'flex flex-wrap items-start justify-between gap-2 border-b pb-2' + (showEvidence ? '' : ' text-sm')}>
            <div className="min-w-0 break-words">
              <p><strong>{item.supplier_name}</strong> · {item.country} → {item.product}</p>
              {(item.source_label || item.observed_at) && (
                showEvidence ? <p className="text-xs text-muted-foreground">{[item.source_label, item.observed_at && formatCrmDate(item.observed_at, true)].filter(Boolean).join(' · ')}</p>
                : <details className="text-xs text-muted-foreground">
                  <summary className="cursor-pointer">Kaynak ve tarih</summary>
                  <p>{[item.source_label, item.observed_at].filter(Boolean).join(' · ')}</p>
                </details>
              )}
            </div>
            <Button type="button" size="sm" variant="ghost" aria-label={`${item.supplier_name} · ${item.product} düzenle`} onClick={() => setEditor(item)}>Düzenle</Button>
          </div>
        ))}
        {editor && (
          <form key={current?.id ?? 'new'} onSubmit={save} className="grid gap-3 rounded-md border p-3 text-sm sm:grid-cols-2">
            <label>Tedarikçi firma<Input name="supplier" required maxLength={160} defaultValue={current?.supplier_name} /></label>
            <label>Ülke<Input name="country" required maxLength={80} defaultValue={current?.country} /></label>
            <label>Ürün<Input name="product" required maxLength={180} defaultValue={current?.product} /></label>
            <label>Bilginin tarihi<Input name="date" type="date" defaultValue={current?.observed_at ?? ''} /></label>
            <label className="sm:col-span-2">Kaynak<Input name="source" maxLength={255} defaultValue={current?.source_label ?? ''} /></label>
            <label className="flex items-center gap-2 sm:col-span-2">
              <input name="importConfirmed" type="checkbox" defaultChecked={Boolean(current?.import_confirmed)} /> İthalat olduğu doğrulandı
            </label>
            <div className="flex gap-2 sm:col-span-2">
              <Button size="sm" type="submit" disabled={saving.isLoading}>Kaydet</Button>
              <Button size="sm" type="button" variant="ghost" disabled={saving.isLoading} onClick={() => setEditor(null)}>Vazgeç</Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
