'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import {
  enrichmentError, useCrmPreviewReconciliationMutation, useCrmReconciliationQuery,
  type Job, type ReconciliationValue,
} from '@/integrations/endpoints/admin/erp/crm_enrichment.endpoints';
import { JobReview } from '../musteriler/_components/enrichment-panels';

const labels: Record<string, string> = {
  legal_name: 'Yasal unvan', country_code: 'Ülke', domain: 'Alan adı', website_url: 'Web sitesi',
  telefon: 'Firma telefonu', email: 'Firma e-postası', adres: 'Adres', ilgili_kisi: 'Yetkili adı',
};

export default function CompanyReconciliation({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<ReconciliationValue[]>([]);
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState('');
  const query = useCrmReconciliationQuery(id, { skip: !open });
  const [preview, state] = useCrmPreviewReconciliationMutation();
  const data = query.currentData;

  async function prepare() {
    setError('');
    try {
      setJob(await preview({ customerId: id, selected: selected.map(({ field, value, sourceRef }) => ({ field, value, sourceRef })) }).unwrap());
    } catch (problem) { setError(enrichmentError(problem)); }
  }

  return (
    <Dialog open={open} onOpenChange={value => { setOpen(value); setSelected([]); setJob(null); setError(''); }}>
      <DialogTrigger asChild><Button variant="outline" className="min-h-11">Kimlik ve iletişim kaynaklarını karşılaştır</Button></DialogTrigger>
      <DialogContent className="max-h-[var(--panel-appearance-max-h-58bca2bcd)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Kimlik ve iletişim kontrolü</DialogTitle>
          <DialogDescription>Mevcut firma alanlarını bağlı kaynaklarla karşılaştırın. Seçimler önce bir önizleme oluşturur.</DialogDescription>
        </DialogHeader>
        {query.isFetching && !data && <p role="status">Kaynaklar yükleniyor…</p>}
        {query.isError && <p role="alert">Kaynaklar okunamadı. <Button variant="link" onClick={() => query.refetch()}>Yeniden dene</Button></p>}
        {data && !job && <>
          {data.alternatives.length === 0 && <p>Bağlı kaynaklarda farklı firma alanı bulunmadı.</p>}
          <ul className="divide-y rounded-md border">
            {data.alternatives.map(row => (
              <li key={[row.sourceSystem, row.sourceRef, row.field, row.value].join(':')} className="space-y-1 p-3 text-sm">
                <label className="flex items-start gap-2 font-medium">
                  {row.field !== 'ilgili_kisi' && <input type="checkbox"
                    checked={selected.some(item => item === row)}
                    onChange={event => setSelected(items => event.target.checked ? [...items.filter(item => item.field !== row.field), row] : items.filter(item => item !== row))} />}
                  {labels[row.field] ?? row.field}
                </label>
                <p>ERP’de {row.before ?? '—'}</p><p className="break-words">Kaynakta {row.value}</p>
                <p className="text-muted-foreground">Kaynak {row.sourceRef} · {row.before ? 'Kontrol gerekiyor' : 'Boş alan önerisi'}</p>
              </li>
            ))}
          </ul>
          {(data.people.length > 0 || data.contacts.length > 0) && <details className="rounded-md border p-3">
            <summary className="cursor-pointer">Yetkili adlarını karşılaştır</summary>
            <p className="py-2 text-sm">ERP ana yetkili {data.currentContactName || '—'}. Kişi eşleştirmesi ayrı değerlendirilir.</p>
            {data.contacts.map(person => <p key={person.id} className="text-sm">ERP kaydı · {person.name}{person.title ? ` · ${person.title}` : ''}</p>)}
            {data.people.map(person => <p key={person.id} className="text-sm">{person.sourceRef} · {person.name}{person.title ? ` · ${person.title}` : ''}</p>)}
          </details>}
          <Button disabled={!selected.length || state.isLoading} onClick={prepare}>Seçilen değerleri önizle</Button>
        </>}
        {error && <p role="alert">{error}</p>}
        {job && <JobReview key={job.id} job={job} onApplied={() => { setJob(null); setSelected([]); void query.refetch(); }} />}
      </DialogContent>
    </Dialog>
  );
}
