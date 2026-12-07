'use client';

import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { useAddCompanyResearchMutation, useCompanyDeskQuery, useSaveCompanyProductMutation, useSaveCompanyProfileMutation } from '@/integrations/endpoints/admin/erp/crm_company_desk.endpoints';
import {useCrmEnrichmentFirmQuery} from '@/integrations/endpoints/admin/erp/crm_enrichment.endpoints';
import CrmGtipMatches from './crm-gtip-matches';
import CompanySuppliers from './company-suppliers';
import { CompanyProfileSources } from './company-profile-sources';
import CompanyContacts, { CompanyWhatsapp } from './company-contacts';
import { formatCrmDate } from './takip/task-outcome';
import { contactChannels, useCrmCompanyCommunicationsQuery, useCrmDealsQuery, useCrmOpenTasksQuery, type CrmActivity } from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';

import CompanyResearch from './company-research';
import CompanyMail, { CompanyMailReplies } from './company-mail';
import CompanyQuickActions from './company-quick-actions';
import { CrmActivityForm, CrmActivityHistory, CrmOpenTaskList } from './workspace-activities';
import TaskDetailSheet, { plannedTaskDate } from './takip/task-detail-sheet';
import { nextCompanyTask } from './company-profile-summary';

const interestLabels = { unknown: 'İlgi bilinmiyor', possible: 'Olası uygunluk', confirmed: 'Doğrulanmış ilgi', not_interested: 'İlgilenmiyor' };
const groups = [
  { id: 'PROMATS', label: 'PROMATS · Oto paspas' },
  { id: 'MEFATECH', label: 'MEFATECH · Kar zinciri / SMARTPALET' },
  { id: 'WOGEN', label: 'WOGEN · Motosiklet topcase' },
] as const;
const fieldClass = 'w-full rounded-md border bg-background px-3 py-2 text-sm';

export default function CompanyDesk({ id, section }: { id: string; section?: 'profile' | 'research' | 'followup' }) {
  const { data, isLoading, isError, refetch } = useCompanyDeskQuery(id);
  const enriched=useCrmEnrichmentFirmQuery(id, { skip: section === 'followup' });
  const [addResearch] = useAddCompanyResearchMutation();
  const [saveProduct] = useSaveCompanyProductMutation();
  const [saveProfile] = useSaveCompanyProfileMutation();
  const followup = !section || section === 'followup';
  const deals = useCrmDealsQuery({ musteriId: id, limit: 500 }, { skip: !followup });
  const tasks = useCrmOpenTasksQuery({ id, refType: 'musteri' }, { skip: !followup });
  const communications = useCrmCompanyCommunicationsQuery(id, { skip: !followup });
  const [historyTask, setHistoryTask] = useState<string>();
  const [dialog, setDialog] = useState<'task' | 'interaction' | 'note' | 'deal' | 'mail' | null>(null);
  const [editingNote, setEditingNote] = useState(false);
  const [editingGroup, setEditingGroup] = useState<string | null>(null);
  const [finding, setFinding] = useState('');
  const [source, setSource] = useState('');
  const [sourceType, setSourceType] = useState<'research' | 'customer_statement'>('research');
  const [busy, setBusy] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    try { await action(); toast.success(success); refetch(); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Kayıt yapılamadı.'); }
    finally { setBusy(false); }
  }
  if (isLoading) return <p className="text-sm text-muted-foreground">İhracat masası yükleniyor…</p>;
  if (isError || !data) return <p className="text-sm text-destructive">Firma araştırma bilgileri açılamadı.</p>;
  const history = data.activities.filter(item => item.type !== 'task');
  const finishedTasks = data.activities.filter(item => item.type === 'task' && (item.done || item.task_resolution === 'cancelled'));
  const upcoming = nextCompanyTask(tasks.currentData ?? []);
  const actual = data.activities.filter((item) => ['call', 'email', 'meeting', 'whatsapp'].includes(item.type));
  const last = actual[0];
  const lastConversation = actual.find((item) => item.interaction_kind === 'contact' || (item.interaction_kind !== 'attempt' && item.result));
  const research = !section || section === 'research';

  const productGroups = (categoryLinks: Partial<Record<typeof groups[number]['id'], string[]>> = {}, visibility?: 'known') => groups.map(group => {
        const product = data.products.find(p => p.product_group === group.id);
        const editing = editingGroup === group.id;
        if ((section === 'profile' || visibility === 'known') && !product) return null;
        return <Card key={group.id}><CardHeader className="pb-2"><CardTitle className="text-sm">{group.label}</CardTitle></CardHeader><CardContent className="space-y-2 text-sm">
          <p className="font-medium">{interestLabels[product?.interest_status ?? 'unknown']}</p>
          {product && <dl className="grid gap-1">
            {[['Mevcut tedarikçi', product.current_supplier], ['Engel', product.blocker], ['Alım zamanı', product.purchase_timing]]
              .filter(([, value]) => value).map(([label, value]) => <div key={label}><dt className="inline text-muted-foreground">{label} </dt><dd className="inline">{value}</dd></div>)}
          </dl>}
          {product?.evidence_note && <p className="whitespace-pre-wrap break-words">{product.evidence_note}</p>}
          {(categoryLinks[group.id] ?? []).map((url, index) => <a key={url} href={url} target="_blank" rel="noreferrer" className="block w-fit text-sm underline">
            Firmanın kategori sayfası{(categoryLinks[group.id]?.length ?? 0) > 1 ? ` ${index + 1}` : ''}
          </a>)}
          <div className="flex flex-wrap gap-2">
            {product && <Button size="sm" variant="outline" asChild><Link href={`/admin/firsat?firma=${id}&urunIlgisi=${product.id}`}>Satış fırsatı aç</Link></Button>}
            {!editing && <Button size="sm" variant="outline" onClick={() => setEditingGroup(group.id)}>Düzenle</Button>}
          </div>
          {editing && <form key={product?.id ?? 'new'} className="space-y-2" onSubmit={event=>{event.preventDefault();const form=new FormData(event.currentTarget);run(async()=>{ await saveProduct({id,body:{productGroup:group.id,interestStatus:String(form.get('interestStatus')) as 'unknown'|'possible'|'confirmed'|'not_interested',currentSupplier:String(form.get('currentSupplier')||'').trim()||null,blocker:String(form.get('blocker')||'').trim()||null,purchaseTiming:String(form.get('purchaseTiming')||'').trim()||null,evidenceNote:String(form.get('evidenceNote')||'').trim()||null}}).unwrap(); setEditingGroup(null); },'Ürün ilgisi kaydedildi.');}}>
          <select className={fieldClass} name="interestStatus" aria-label={`${group.id} ilgi durumu`} defaultValue={product?.interest_status ?? 'unknown'}>
            <option value="unknown">İlgi bilinmiyor</option><option value="possible">Olası uygunluk</option><option value="confirmed">Doğrulanmış ilgi</option><option value="not_interested">İlgilenmiyor</option>
          </select>
          <Input name="currentSupplier" defaultValue={product?.current_supplier ?? ''} placeholder="Mevcut tedarikçi" /><Input name="blocker" defaultValue={product?.blocker ?? ''} placeholder="Engel" /><Input name="purchaseTiming" defaultValue={product?.purchase_timing ?? ''} placeholder="Alım zamanı" /><Input name="evidenceNote" defaultValue={product?.evidence_note ?? ''} placeholder="İlgi kanıtı / açıklama" /><div className="flex gap-2"><Button size="sm" disabled={busy}>Kaydet</Button><Button size="sm" type="button" variant="outline" onClick={() => setEditingGroup(null)}>Vazgeç</Button></div>
          </form>}
        </CardContent></Card>;
      });

  return <div className="min-w-0 space-y-4">
    {!section && <p className="text-sm text-muted-foreground">Araştırma bulguları, müşteri beyanları, kişiler ve ürün ilgisi bu firma kartına bağlıdır. Taslak, gönderilmiş mesaj ve yanıt ayrı olaylardır.</p>}
    {research && <CompanyResearch id={id} onApplied={() => { void refetch(); void enriched.refetch(); }}/>}
    {research && <CrmGtipMatches key={id} id={id} />}
    {research && enriched.data&&<Card><CardHeader><CardTitle>Firma kimliği ve bilgi kaynakları</CardTitle></CardHeader><CardContent className="flex flex-col gap-3"><p>{enriched.data.identity.legal_name} · {enriched.data.identity.country_code??'Ülke eksik'} · {enriched.data.identity.domain??'Alan adı eksik'}</p>{enriched.data.evidence.length>0?<details><summary>Alan geçmişini göster ({enriched.data.evidence.length})</summary>{enriched.data.evidence.map(e=><div key={e.id} className="border-b py-3"><p>{({email:'E-posta',telefon:'Telefon',website_url:'Web sitesi',adres:'Adres',ilgili_kisi:'İlgili kişi',country_code:'Ülke kodu',country_label:'Ülke',legal_name:'Unvan',domain:'Alan adı'} as Record<string,string>)[e.field_name]??e.field_name}: {e.after_value}</p><p className="text-sm text-muted-foreground">Önceki: {e.before_value??'Boş'} · {e.source.url?<a className="underline" href={e.source.url} target="_blank" rel="noreferrer">{e.source.label}</a>:e.source.label} · {e.source.observedAt.slice(0,10)}</p></div>)}</details>:<p className="text-sm text-muted-foreground">Henüz onaylanmış alan değişikliği yok.</p>}</CardContent></Card>}

    {!section && <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Firma profili</CardTitle></CardHeader><CardContent><form key={data.profile?.buyer_type ?? 'new'} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto]" onSubmit={event=>{event.preventDefault();const form=new FormData(event.currentTarget);run(()=>saveProfile({id,body:{buyerType:String(form.get('buyerType')||'').trim()||null,companyNote:String(form.get('companyNote')||'').trim()||null}}).unwrap(),'Firma profili kaydedildi.');}}><Input name="buyerType" defaultValue={data.profile?.buyer_type ?? ''} placeholder="Alıcı tipi (ör. distribütör)" /><Input name="companyNote" defaultValue={data.profile?.company_note ?? ''} placeholder="Firma özeti" /><Button size="sm" disabled={busy}>Kaydet</Button></form></CardContent></Card>}
    <div className="grid gap-4">
      {!section && <CompanySuppliers id={id} suppliers={data.suppliers ?? []} />}
      {!section && <CompanyContacts id={id} contacts={data.contacts} />}
      {!section && <Card><CardContent className="p-4"><CompanyWhatsapp id={id} phone={data.company.telefon} details={data.profile} /></CardContent></Card>}
      {research && <Card><CardHeader><CardTitle className="text-sm">Kaynaklar ve manuel bulgular</CardTitle></CardHeader><CardContent className="space-y-3">
        <details className="rounded-md border p-3"><summary className="cursor-pointer">Kayıtlı bulgular ({data.research.length})</summary>
        {data.research.map(r => <div key={r.id} className="rounded-md border p-2 text-sm"><div className="mb-1 flex flex-wrap gap-1"><Badge variant="outline">{r.information_type === 'research' ? 'Araştırma' : 'Müşteri beyanı'}</Badge><Badge variant="secondary">{r.verification_status === 'verified' ? 'Doğrulandı' : r.verification_status === 'disputed' ? 'Çelişkili' : 'Doğrulanmadı'}</Badge></div><p>{r.finding}</p><p className="mt-1 text-xs text-muted-foreground">Kaynak: {r.source_url ? <a href={r.source_url} target="_blank" rel="noreferrer" className="underline">{r.source_label || r.source_url}</a> : r.source_label || 'Belirtilmedi'}{r.observed_at ? ` · ${r.observed_at.slice(0,10)}` : ''}</p></div>)}
        </details>
        <Button type="button" variant="outline" size="sm" onClick={() => setManualOpen(!manualOpen)} aria-expanded={manualOpen}>Manuel bilgi ekle</Button>
        {manualOpen && <div className="space-y-2">
        <select aria-label="Bilgi türü" className={fieldClass} value={sourceType} onChange={e=>setSourceType(e.target.value as typeof sourceType)}><option value="research">Araştırma bulgusu</option><option value="customer_statement">Müşterinin söylediği</option></select>
        <textarea className={fieldClass} rows={3} placeholder="Bulgu veya müşteri beyanı" value={finding} onChange={e=>setFinding(e.target.value)} />
        <Input placeholder="Kaynak URL veya görüşme açıklaması" value={source} onChange={e=>setSource(e.target.value)} />
        <Button size="sm" disabled={busy || !finding.trim() || !source.trim()} onClick={()=>run(async()=>{await addResearch({id,body:{finding:finding.trim(),informationType:sourceType,...(source.startsWith('https://')?{sourceUrl:source.trim()}:{sourceLabel:source.trim()}),verificationStatus:'unverified'}}).unwrap();setFinding('');setSource('');},'Araştırma kaydedildi.')}>Bulgu ekle</Button>
        </div>}
      </CardContent></Card>}
    </div>
    {section === 'profile' && <CompanyProfileSources id={id} productInterest={productGroups}
      suppliers={<CompanySuppliers id={id} suppliers={data.suppliers ?? []} showEvidence />} />}
    {followup && <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="min-w-0 space-y-4">
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <h2 className="text-lg font-semibold">Nerede kaldık?</h2>
        {editingNote ? <form className="space-y-2" onSubmit={(event) => {
          event.preventDefault();
          const note = String(new FormData(event.currentTarget).get('companyNote') ?? '').trim();
          void run(async () => { await saveProfile({ id, body: { companyNote: note || null } }).unwrap(); setEditingNote(false); }, 'Kısa not kaydedildi.');
        }}>
          <label className="block text-sm">Kısa not<Textarea maxLength={5000} rows={3} name="companyNote" defaultValue={data.profile?.company_note ?? ''} /></label>
          <div className="flex gap-2"><Button size="sm" disabled={busy}>Kaydet</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setEditingNote(false)}>Vazgeç</Button></div>
        </form> : <div className="flex flex-wrap justify-between gap-2">
          <div className="min-w-0 flex-1 text-sm"><p className="font-medium">Kısa not</p>
            <p className="whitespace-pre-wrap break-words">{data.profile?.company_note || 'Kısa not eklenmedi.'}</p>
          </div><Button size="sm" variant="outline" onClick={() => setEditingNote(true)}>Kısa notu düzenle</Button>
        </div>}
        {last && <div className="text-sm">
          <p className="font-medium">{last.interaction_kind === 'attempt' ? 'Son temas denemesi' : 'Son kayıtlı temas'}</p>
          <p>{[last.subject, last.occurred_at && formatCrmDate(last.occurred_at), last.contact_name, last.channel && contactChannels[last.channel]].filter(Boolean).join(' · ')}</p>
          {last.result && <p className="whitespace-pre-wrap">{last.result}</p>}
        </div>}
        {upcoming && <div className="text-sm">
          <p className="font-medium">Sonraki açık görev</p>
          <Button type="button" variant="link" className="h-auto p-0" onClick={() => setHistoryTask(upcoming.id)}>{upcoming.subject}</Button>
          <p>{[plannedTaskDate(upcoming), upcoming.deal_title].filter(Boolean).join(' · ')}</p>
        </div>}
        {lastConversation && lastConversation.id !== last?.id && <div className="text-sm">
          <p className="font-medium">Son görüşmenin sonucu</p>
          <p>{[lastConversation.subject, lastConversation.occurred_at && formatCrmDate(lastConversation.occurred_at), lastConversation.contact_name].filter(Boolean).join(' · ')}</p>
          {lastConversation.result && <p className="whitespace-pre-wrap">{lastConversation.result}</p>}
        </div>}
      </section>
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <h3 className="font-semibold">Açık görevler</h3>
        {tasks.currentData ? <CrmOpenTaskList tasks={tasks.currentData} /> :
          <p role={tasks.isError ? 'alert' : 'status'} className="text-sm">{tasks.isError ? 'Görevler yüklenemedi.' : 'Görevler yükleniyor…'}</p>}
      </section>
      <section className="space-y-2 rounded-xl border bg-card p-4">
        <h3 className="font-semibold">Görev geçmişi</h3>
        {finishedTasks.length > 0 ? <CrmActivityHistory items={finishedTasks.map(item => ({
          ...item, task_resolution: item.task_resolution as CrmActivity['task_resolution'],
        }))} onOpenTask={setHistoryTask} /> : <p className="text-sm text-muted-foreground">Kapanan görev yok.</p>}
      </section>
      </div>
      <div className="min-w-0 space-y-4" aria-label="İletişim ve takip">
        <section className="space-y-3 rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">İletişim ve takip</h2>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setDialog('mail')}>E-posta hazırla</Button>
              <Button size="sm" variant="outline" onClick={() => setDialog('interaction')}>İletişim kaydet</Button>
              <Button size="sm" variant="outline" onClick={() => setDialog('note')}>İç not ekle</Button>
              <Button size="sm" onClick={() => setDialog('task')}>Görev planla</Button>
            </div>
          </div>
          {dialog === 'mail' && <CompanyMail customerId={id} onClose={() => setDialog(null)} />}
        </section>
        <section className="rounded-xl border bg-card p-4">
          <h3 className="mb-2 font-semibold">İletişim geçmişi</h3>
          <CompanyMailReplies customerId={id} />
          {communications.isError && <p role="alert" className="text-sm">Yazışma kayıtları yüklenemedi. <Button type="button" size="sm" variant="link" onClick={() => void communications.refetch()}>Yeniden dene</Button></p>}
          {communications.isLoading && <p role="status" className="text-sm">Yazışma kayıtları yükleniyor…</p>}
          <CrmActivityHistory items={history.map((item) => ({ ...item, task_resolution: item.task_resolution as CrmActivity['task_resolution'] }))}
            communications={communications.currentData} onOpenTask={setHistoryTask} />
        </section>
      </div>
      <div className="space-y-3 xl:col-span-2">
      <section className="space-y-2 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap justify-between gap-2"><h2 className="font-semibold">Satış fırsatları</h2>
          <Button size="sm" variant="outline" onClick={() => setDialog('deal')}>Satış fırsatı ekle</Button></div>
        {deals.isError && <p role="alert" className="text-sm">Fırsatlar yüklenemedi.</p>}
        {deals.currentData?.items.length === 0 && <p className="text-sm text-muted-foreground">Bu firmaya bağlı satış fırsatı yok.</p>}
        <ul className="divide-y">{deals.currentData?.items.map((deal) => <li key={deal.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
          <Link className="font-medium underline" href={`/admin/firsat?firsat=${deal.id}`}>{deal.title}</Link><Badge variant="outline">{deal.stage_name}</Badge>
        </li>)}</ul>
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">Ürün grupları</h2>
        <div className="grid gap-3 md:grid-cols-3">
          {productGroups({}, 'known')}
        </div>
        <details className="rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-medium">Tüm ürün grupları</summary>
          <div className="mt-3 grid gap-3 md:grid-cols-3">{productGroups()}</div>
        </details>
      </section>
      </div>
    </div>}
    <TaskDetailSheet taskId={historyTask} intent="detail" open={Boolean(historyTask)}
      onOpenChange={open => { if (!open) setHistoryTask(undefined); }} returnFocus={() => null} />
    {(dialog === 'task' || dialog === 'interaction' || dialog === 'note') && <CrmActivityForm target={{ id, refType: 'musteri' }} companyName={data.company.ad}
      contacts={data.contacts} opportunities={deals.currentData?.items.filter((deal) => ['open', 'on_hold'].includes(deal.status))}
      mode={dialog === 'task' ? 'task' : 'interaction'} initialKind={dialog === 'interaction' ? 'contact' : 'note'} onClose={() => setDialog(null)} />}
    {dialog === 'deal' && <CompanyQuickActions id={id} name={data.company.ad} action="deal" onClose={() => setDialog(null)} />}
  </div>;
}
