'use client';

import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { getErrorMessage } from '@/integrations/shared/growth/growth-errors';
import { useAddGrowthCompetitorAdminMutation, useDeleteGrowthCompetitorAdminMutation, useGetGrowthCompetitorsAdminQuery, useScanGrowthCompetitorsAdminMutation } from '@/integrations/endpoints/admin/growth-admin-endpoints';
import type { GrowthTaskInput, GrowthPageRow } from '@/integrations/shared/growth/growth-model';
import { GrowthCard, GrowthCardHeader, GrowthEmpty, GrowthTableWrap } from '../growth-layout';

export function CompetitorsTab({ queries = [], onCreateTask, canEdit, canDelete }: {
  canEdit: boolean; canDelete: boolean;
  queries?: readonly GrowthPageRow[]; onCreateTask: (initial: Partial<GrowthTaskInput>) => void;
}) {
  const { data, isLoading, isError } = useGetGrowthCompetitorsAdminQuery();
  const [add, { isLoading: adding }] = useAddGrowthCompetitorAdminMutation();
  const [remove, { isLoading: removing }] = useDeleteGrowthCompetitorAdminMutation();
  const [open, setOpen] = useState(false);
  const [scan, { data: results, isLoading: scanning }] = useScanGrowthCompetitorsAdminMutation();

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try { await scan(String(form.get('query'))).unwrap(); }
    catch (error) { toast.error(getErrorMessage(error, 'Rakip taraması tamamlanamadı.')); }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await add({ name: String(form.get('name')), url: String(form.get('url')), observation: String(form.get('observation')) }).unwrap();
      setOpen(false);
    } catch (error) {
      toast.error(getErrorMessage(error, 'Rakip kaydedilemedi.'));
    }
  }

  async function deleteRecord(id: number) {
    if (!window.confirm('Bu rakip gözlemi silinsin mi?')) return;
    try { await remove(id).unwrap(); }
    catch (error) { toast.error(getErrorMessage(error, 'Rakip kaydı silinemedi.')); }
  }

  return <div className="space-y-4">
    <GrowthCard>
      <GrowthCardHeader title="Google rakip taraması" description="Türkiye, Türkçe, ilk 10 organik sonuç. Sorgu seçimi son Search Console ölçümünden gelir." />
      <div className="space-y-3 p-4">
        {canEdit ? <form onSubmit={search} className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1">Arama sorgusu<Input name="query" list={queries.length ? 'growth-serp-queries' : undefined} required minLength={2} maxLength={200} /></label>
          {queries.length ? <datalist id="growth-serp-queries">{queries.map(({ key }) => <option key={key} value={key} />)}</datalist> : null}
          <Button type="submit" disabled={scanning}>{scanning ? 'Taranıyor…' : 'Google’da tara'}</Button>
        </form> : null}
        {results ? <GrowthTableWrap>
          <Table>
            <caption className="text-left p-2">{results.query} · {new Date(results.measuredAt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })}</caption>
            <TableHeader><TableRow><TableHead>Sıra</TableHead><TableHead>Sayfa</TableHead><TableHead>Görev</TableHead></TableRow></TableHeader>
            <TableBody>{results.rows.length ? results.rows.map((row) => <TableRow key={`${row.position}:${row.url}`}>
              <TableCell>{row.position}</TableCell>
              <TableCell><a href={row.url} target="_blank" rel="noopener noreferrer" className="break-words underline">{row.title}</a><p>{row.domain}{row.own ? ' · Kendi sitemiz' : ''}</p></TableCell>
              <TableCell>{canEdit && !row.own ? <Button variant="outline" size="sm" onClick={() => onCreateTask({
                title: `Rakip incelemesi · ${results.query} · ${row.domain}`.slice(0, 240),
                detail: `Google Türkiye · Organik sıra ${row.position} · ${results.measuredAt}\n${row.url}`,
              })}>Görev oluştur</Button> : null}</TableCell>
            </TableRow>) : <TableRow><TableCell colSpan={3}>Organik sonuç yok.</TableCell></TableRow>}</TableBody>
          </Table>
        </GrowthTableWrap> : null}
      </div>
    </GrowthCard>
    <GrowthCard>
    <GrowthCardHeader title="Rakip gözlemleri" description="Kaynak bağlantısı ve gözlem kaydedin. Gözlemi bir büyüme görevine dönüştürebilirsiniz."
      actions={canEdit ? <Button variant="outline" onClick={() => setOpen(!open)}>{open ? 'Vazgeç' : 'Gözlem ekle'}</Button> : null} />
    <div className="space-y-3 p-4">
      {canEdit && open ? <form onSubmit={save} className="grid gap-3">
        <label className="grid gap-1">Rakip adı<Input name="name" required minLength={2} maxLength={200} /></label>
        <label className="grid gap-1">Kaynak adresi<Input name="url" type="url" required maxLength={512} /></label>
        <label className="grid gap-1">Gözlem<Textarea name="observation" required minLength={2} maxLength={5000} /></label>
        <Button type="submit" disabled={adding}>Kaydet</Button>
      </form> : null}
      {isLoading || isError || !data?.length ? <GrowthEmpty title={isLoading ? 'Rakipler yükleniyor' : isError ? 'Rakipler okunamadı' : 'Henüz rakip gözlemi yok'} /> : null}
      {data?.map((item) => <GrowthCard key={item.id}>
        <GrowthCardHeader title={item.name} />
        <div className="space-y-2 p-4">
          <p className="whitespace-pre-wrap break-words">{item.observation}</p>
          <a className="break-all underline" href={item.url} target="_blank" rel="noopener noreferrer">{item.url}</a>
          <div className="flex flex-wrap gap-2">
            {canEdit ? <Button variant="outline" onClick={() => onCreateTask({ title: `Rakip incelemesi · ${item.name}`.slice(0, 240), detail: `${item.url}\n\n${item.observation}`.slice(0, 5000) })}>Görev oluştur</Button> : null}
            {canDelete ? <Button variant="ghost" disabled={removing} onClick={() => void deleteRecord(item.id)}>Sil</Button> : null}
          </div>
        </div>
      </GrowthCard>)}
    </div>
  </GrowthCard></div>;
}
