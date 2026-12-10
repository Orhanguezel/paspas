'use client';

import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useCompanyCustomsLastCheckQuery, useSearchCompanyCustomsMutation, type CustomsRow } from '@/integrations/endpoints/admin/erp/crm_company_data.endpoints';

const format = new Intl.NumberFormat('tr-TR');
const statusLabels = { matched: 'Kayıt bulundu', review: 'Firma kimliği incelenecek', not_found: 'Taranan kaynakta kayıt bulunamadı' };

function Rows({ entries }: { entries: CustomsRow[] }) {
  return <div className="overflow-auto"><table className="w-full min-w-[42rem] text-left text-sm">
    <thead><tr>{['Tarih', 'Tedarikçi', 'Çıkış ülkesi', 'Kaynaktaki ürün açıklaması', 'GTİP', 'Miktar', 'Kaynak']
      .map(label => <th key={label} scope="col" className="p-2 font-medium">{label}</th>)}</tr></thead>
    <tbody>{entries.map(row => <tr key={row.id} className="border-t align-top">
      <td className="p-2">{row.date ?? row.period ?? 'Belirtilmemiş'}</td>
      <td className="p-2">{row.seller ?? 'Belirtilmemiş'}</td>
      <td className="p-2">{row.origin ?? 'Belirtilmemiş'}</td>
      <td className="p-2">{row.description ?? 'Belirtilmemiş'}</td>
      <td className="p-2">{row.hsCode ?? '—'}</td>
      <td className="p-2">{row.quantity == null ? 'Belirtilmemiş' : `${format.format(row.quantity)} · ${row.quantityUnit ?? 'Birim belirtilmemiş'}`}</td>
      <td className="p-2">{row.source ?? 'Gümrük veri havuzu'}<span className="block text-xs">{row.sourceReference ?? row.id}</span></td>
    </tr>)}</tbody>
  </table></div>;
}

export default function CompanyCustoms({ id }: { id: string }) {
  const last = useCompanyCustomsLastCheckQuery(id);
  const [search, request] = useSearchCompanyCustomsMutation();
  const [page, setPage] = useState(0);
  const [filters, setFilters] = useState<Record<string, string | number>>({});
  const result = request.data;
  const status = result?.status ?? last.currentData?.summary?.status;
  const checkedAt = result?.checkedAt ?? last.currentData?.checkedAt;
  const recent = result?.latestDate ?? last.currentData?.summary?.latestDate;
  function run(query: Record<string, string | number>, offset: number) {
    setPage(offset);
    void search({ id, filters: { ...query, offset, limit: 20 } });
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = Object.fromEntries([...new FormData(event.currentTarget).entries()].flatMap(([key, val]) =>
      typeof val === 'string' && val.trim() ? [[key, val.trim()]] : []));
    setFilters(query);
    run(query, 0);
  }
  return <section aria-label="Gümrük kayıtları" className="space-y-3 rounded-lg border p-3">
    <h3 className="text-sm font-semibold">Gümrük kayıtları</h3>
    {status && <p role="status">{statusLabels[status]} · {result?.matchedCount ?? last.currentData?.summary?.matched ?? 0} eşleşme · {result?.reviewCount ?? last.currentData?.summary?.review ?? 0} inceleme</p>}
    {checkedAt && <p className="text-xs text-muted-foreground">Son sorgu {new Date(checkedAt).toLocaleString('tr-TR')}{recent ? ` · Son sevkiyat ${recent}` : ''}</p>}
    {!!result?.origins?.length && <p className="text-sm">Çıkış ülkeleri {result.origins.join(', ')}</p>}
    {!!result?.sellers?.length && <p className="text-sm">Tedarikçiler {result.sellers.join(', ')}</p>}
    <form onSubmit={submit} className="space-y-2">
      <details>
        <summary className="cursor-pointer">Sorgu filtreleri</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {([['seller', 'Tedarikçi'], ['product', 'Ürün'], ['hsCode', 'GTİP'], ['origin', 'Çıkış ülkesi'], ['from', 'Başlangıç'], ['to', 'Bitiş']] as const)
            .map(([key, label]) => <label key={key} className="text-sm">{label}<Input name={key}
              type={key === 'from' || key === 'to' ? 'date' : 'text'} /></label>)}
        </div>
      </details>
      <Button type="submit" size="sm" disabled={request.isLoading}>Gümrük kayıtlarını sorgula</Button>
    </form>
    {request.isError && <p role="alert" className="text-destructive">Gümrük sorgusu tamamlanamadı.</p>}
    {!!result?.matched.length && <Rows entries={result.matched} />}
    {!!result?.review.length && <details><summary className="cursor-pointer">Kimliği incelenecek kayıtlar ({result.reviewCount})</summary><Rows entries={result.review} /></details>}
    {result?.truncated && <p className="text-sm">Kapsamı daraltarak diğer kayıtları sorgulayabilirsiniz.</p>}
    {result && (page > 0 || Math.max(result.matchedCount, result.reviewCount) > 20) && <div className="flex gap-2">
      <Button size="sm" variant="outline" disabled={page === 0 || request.isLoading} onClick={() => run(filters, page - 20)}>Önceki</Button>
      <Button size="sm" variant="outline" disabled={page + 20 >= Math.max(result.matchedCount, result.reviewCount) || request.isLoading} onClick={() => run(filters, page + 20)}>Sonraki</Button>
    </div>}
  </section>;
}
