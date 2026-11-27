'use client';

import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { useAddCompanyActivityMutation, usePlanCompanyContactMutation, useAddCompanyResearchMutation, useCompanyDeskQuery, useCompleteCompanyActivityMutation, useSaveCompanyProductMutation, useSaveCompanyProfileMutation } from '@/integrations/endpoints/admin/erp/crm_company_desk.endpoints';
import {useCrmEnrichmentFirmQuery} from '@/integrations/endpoints/admin/erp/crm_enrichment.endpoints';
import CrmGtipMatches from './crm-gtip-matches';
import CompanySuppliers from './company-suppliers';
import CompanyContacts, { CompanyWhatsapp } from './company-contacts';
import TaskOutcome, { formatCrmDate } from './takip/task-outcome';
import { contactChannels, type ContactChannel } from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';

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
  const [addActivity] = useAddCompanyActivityMutation();
  const [planContact] = usePlanCompanyContactMutation();
  const [completeActivity] = useCompleteCompanyActivityMutation();
  const [finding, setFinding] = useState('');
  const [source, setSource] = useState('');
  const [sourceType, setSourceType] = useState<'research' | 'customer_statement'>('research');
  const [taskSubject, setTaskSubject] = useState('');
  const [taskDate, setTaskDate] = useState('');
  const [taskContact, setTaskContact] = useState('');
  const [taskTopic, setTaskTopic] = useState('');
  const [taskChannel, setTaskChannel] = useState<ContactChannel>('call');
  const [actualSubject, setActualSubject] = useState('');
  const [actualResult, setActualResult] = useState('');
  const [actualContact, setActualContact] = useState('');
  const [actualChannel, setActualChannel] = useState<'call'|'meeting'|'email'|'whatsapp'>('email');
  const [busy, setBusy] = useState(false);
  const [customsOpen, setCustomsOpen] = useState(false);

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    try { await action(); toast.success(success); refetch(); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Kayıt yapılamadı.'); }
    finally { setBusy(false); }
  }
  if (isLoading) return <p className="text-sm text-muted-foreground">İhracat masası yükleniyor…</p>;
  if (isError || !data) return <p className="text-sm text-destructive">Firma araştırma bilgileri açılamadı.</p>;
  const imported = data.activities.filter(a => a.type === 'task' && a.result?.startsWith('Kaynak durumu:'));
  const planned = data.activities.filter(a => a.type === 'task' && !a.done);
  const actual = data.activities.filter(a => ['call', 'email', 'meeting', 'whatsapp'].includes(a.type));
  const outcomes = data.activities.filter(a => a.type === 'task' && a.done && !a.result?.startsWith('Kaynak durumu:'));
  const profile = !section || section === 'profile';
  const research = !section || section === 'research';
  const followup = !section || section === 'followup';

  return <div className="min-w-0 space-y-4">
    {!section && <p className="text-sm text-muted-foreground">Araştırma bulguları, müşteri beyanları, kişiler ve ürün ilgisi bu firma kartına bağlıdır. Taslak, gönderilmiş mesaj ve yanıt ayrı olaylardır.</p>}
    {!section && <Button variant="outline" asChild><a href={"/admin/musteriler?gorunum=arastirmalar&tamamla="+id}>Bu firmanın bilgilerini doldur</a></Button>}
    {research && (section ?
      <section className="rounded-xl border bg-card p-4">
        <h2 className="text-lg font-semibold">Gümrük ve İthalat Kayıtları</h2>
        <details className="mt-2" onToggle={event => setCustomsOpen(event.currentTarget.open)}><summary className="cursor-pointer text-sm">Olası eşleşmeler</summary>{customsOpen && <CrmGtipMatches key={id} id={id} />}</details>
      </section> : <CrmGtipMatches key={id} id={id} />)}
    {profile && enriched.data&&<Card><CardHeader><CardTitle>Firma kimliği ve bilgi kaynakları</CardTitle></CardHeader><CardContent className="flex flex-col gap-3"><p>{enriched.data.identity.legal_name} · {enriched.data.identity.country_code??'Ülke eksik'} · {enriched.data.identity.domain??'Alan adı eksik'}</p>{enriched.data.evidence.length>0?<details><summary>Alan geçmişini göster ({enriched.data.evidence.length})</summary>{enriched.data.evidence.map(e=><div key={e.id} className="border-b py-3"><p>{({email:'E-posta',telefon:'Telefon',website_url:'Web sitesi',adres:'Adres',ilgili_kisi:'İlgili kişi',country_code:'Ülke kodu',country_label:'Ülke',legal_name:'Unvan',domain:'Alan adı'} as Record<string,string>)[e.field_name]??e.field_name}: {e.after_value}</p><p className="text-sm text-muted-foreground">Önceki: {e.before_value??'Boş'} · {e.source.url?<a className="underline" href={e.source.url} target="_blank" rel="noreferrer">{e.source.label}</a>:e.source.label} · {e.source.observedAt.slice(0,10)}</p></div>)}</details>:<p className="text-sm text-muted-foreground">Henüz onaylanmış alan değişikliği yok.</p>}</CardContent></Card>}

    {profile && <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Firma profili</CardTitle></CardHeader><CardContent><form key={data.profile?.buyer_type ?? 'new'} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto]" onSubmit={event=>{event.preventDefault();const form=new FormData(event.currentTarget);run(()=>saveProfile({id,body:{buyerType:String(form.get('buyerType')||'').trim()||null,companyNote:String(form.get('companyNote')||'').trim()||null}}).unwrap(),'Firma profili kaydedildi.');}}><Input name="buyerType" defaultValue={data.profile?.buyer_type ?? ''} placeholder="Alıcı tipi (ör. distribütör)" /><Input name="companyNote" defaultValue={data.profile?.company_note ?? ''} placeholder="Firma özeti" /><Button size="sm" disabled={busy}>Kaydet</Button></form></CardContent></Card>}
    {followup && <div className="grid gap-4 lg:grid-cols-3">
      {groups.map(group => {
        const product = data.products.find(p => p.product_group === group.id);
        return <Card key={group.id}><CardHeader className="pb-2"><CardTitle className="text-sm">{group.label}</CardTitle></CardHeader><CardContent className="space-y-2 text-sm">
          {section === 'followup' && product && <Button variant="outline" asChild>
            <Link href={`/admin/firsat?firma=${id}&urunIlgisi=${product.id}`}>Satış fırsatı aç</Link>
          </Button>}
          <form key={product?.id ?? 'new'} className="space-y-2" onSubmit={event=>{event.preventDefault();const form=new FormData(event.currentTarget);run(()=>saveProduct({id,body:{productGroup:group.id,interestStatus:String(form.get('interestStatus')) as 'unknown'|'possible'|'confirmed'|'not_interested',currentSupplier:String(form.get('currentSupplier')||'').trim()||null,blocker:String(form.get('blocker')||'').trim()||null,purchaseTiming:String(form.get('purchaseTiming')||'').trim()||null,evidenceNote:String(form.get('evidenceNote')||'').trim()||null}}).unwrap(),'Ürün ilgisi kaydedildi.');}}>
          <select className={fieldClass} name="interestStatus" aria-label={`${group.id} ilgi durumu`} defaultValue={product?.interest_status ?? 'unknown'}>
            <option value="unknown">İlgi bilinmiyor</option><option value="possible">Olası uygunluk</option><option value="confirmed">Doğrulanmış ilgi</option><option value="not_interested">İlgilenmiyor</option>
          </select>
          <Input name="currentSupplier" defaultValue={product?.current_supplier ?? ''} placeholder="Mevcut tedarikçi" /><Input name="blocker" defaultValue={product?.blocker ?? ''} placeholder="Engel" /><Input name="purchaseTiming" defaultValue={product?.purchase_timing ?? ''} placeholder="Alım zamanı" /><Input name="evidenceNote" defaultValue={product?.evidence_note ?? ''} placeholder="İlgi kanıtı / açıklama" /><Button size="sm" variant="outline" disabled={busy}>Kaydet</Button>
          </form>
        </CardContent></Card>;
      })}
    </div>}
    <div className="grid gap-4">
      {profile && <CompanySuppliers id={id} suppliers={data.suppliers ?? []} />}
      {profile && <CompanyContacts id={id} contacts={data.contacts} />}
      {profile && <Card><CardContent className="p-4"><CompanyWhatsapp id={id} phone={data.company.telefon} details={data.profile} /></CardContent></Card>}
      {research && <Card><CardHeader><CardTitle className="text-sm">Araştırmalar ({data.research.length})</CardTitle></CardHeader><CardContent className="space-y-3">
        {data.research.map(r => <div key={r.id} className="rounded-md border p-2 text-sm"><div className="mb-1 flex flex-wrap gap-1"><Badge variant="outline">{r.information_type === 'research' ? 'Araştırma' : 'Müşteri beyanı'}</Badge><Badge variant="secondary">{r.verification_status === 'verified' ? 'Doğrulandı' : r.verification_status === 'disputed' ? 'Çelişkili' : 'Doğrulanmadı'}</Badge></div><p>{r.finding}</p><p className="mt-1 text-xs text-muted-foreground">Kaynak: {r.source_url ? <a href={r.source_url} target="_blank" rel="noreferrer" className="underline">{r.source_label || r.source_url}</a> : r.source_label || 'Belirtilmedi'}{r.observed_at ? ` · ${r.observed_at.slice(0,10)}` : ''}</p></div>)}
        <select className={fieldClass} value={sourceType} onChange={e=>setSourceType(e.target.value as typeof sourceType)}><option value="research">Araştırma bulgusu</option><option value="customer_statement">Müşterinin söylediği</option></select>
        <textarea className={fieldClass} rows={3} placeholder="Bulgu veya müşteri beyanı" value={finding} onChange={e=>setFinding(e.target.value)} />
        <Input placeholder="Kaynak URL veya görüşme açıklaması" value={source} onChange={e=>setSource(e.target.value)} />
        <Button size="sm" disabled={busy || !finding.trim() || !source.trim()} onClick={()=>run(async()=>{await addResearch({id,body:{finding:finding.trim(),informationType:sourceType,...(source.startsWith('https://')?{sourceUrl:source.trim()}:{sourceLabel:source.trim()}),verificationStatus:'unverified'}}).unwrap();setFinding('');setSource('');},'Araştırma kaydedildi.')}>Bulgu ekle</Button>
      </CardContent></Card>}
    </div>
    {followup && <div className="grid gap-4 lg:grid-cols-2">
      <Card><CardHeader><CardTitle className="text-sm">Gerçekleşen temaslar ve sonuçlar</CardTitle></CardHeader><CardContent className="space-y-3">
        {actual.map(a=><div key={a.id} className="rounded-md border p-2 text-sm"><strong>{a.subject}</strong><p className="text-xs text-muted-foreground">{a.channel ? contactChannels[a.channel] : a.type} · {formatCrmDate(a.occurred_at ?? a.created_at)}{a.contact_name ? ` · ${a.contact_name}` : ''}{a.topic ? ` · ${a.topic}` : ''}{a.body ? ` · ${a.body}` : ''}</p><p>{a.result || 'Sonuç kaydı yok'}</p></div>)}
        <div className="grid gap-2 sm:grid-cols-2"><select className={fieldClass} aria-label="Temas kanalı" value={actualChannel} onChange={e=>setActualChannel(e.target.value as typeof actualChannel)}><option value="email">E-posta</option><option value="whatsapp">WhatsApp</option><option value="call">Telefon</option><option value="meeting">Toplantı</option></select><Input placeholder="Görüşülen kişi" value={actualContact} onChange={e=>setActualContact(e.target.value)} /></div><Input placeholder="Görüşme konusu" value={actualSubject} onChange={e=>setActualSubject(e.target.value)} /><Input placeholder="Gerçekleşen sonuç" value={actualResult} onChange={e=>setActualResult(e.target.value)} />
        <Button size="sm" disabled={busy||!actualSubject.trim()||!actualResult.trim()||!actualContact.trim()} onClick={()=>run(async()=>{await addActivity({id,body:{type:actualChannel,subject:actualSubject.trim(),body:actualContact.trim(),result:actualResult.trim()}}).unwrap();setActualSubject('');setActualResult('');setActualContact('');},'Temas kaydedildi.')}>Sonuç işle</Button>
      </CardContent></Card>
      <Card><CardHeader><CardTitle className="text-sm">Planlanan sonraki işler</CardTitle></CardHeader><CardContent className="space-y-3">
        {imported.length > 0 && <details><summary className="cursor-pointer">Kaynak CRM takip planları ({imported.length})</summary>
          {imported.map(task => <div key={task.id} className="border-t py-2 text-sm"><strong>{task.subject}</strong><p>{task.result}</p></div>)}
        </details>}
        {outcomes.length > 0 && <details><summary className="cursor-pointer">Tamamlanan takipler ({outcomes.length})</summary>
          {outcomes.map(task => <div key={task.id} className="border-t py-2 text-sm"><strong>{task.subject}</strong><p>{task.result || 'Sonuç kaydı yok'}</p></div>)}
        </details>}
        {planned.filter(a => section === 'followup' || a.channel).map(a => (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
            <div>
              <span className="font-medium">{a.subject}</span>
              <p className="text-xs text-muted-foreground">{[a.contact_name, a.topic, a.channel && contactChannels[a.channel], a.due_at && formatCrmDate(a.due_at)].filter(Boolean).join(' · ')}</p>
            </div>
            <TaskOutcome id={a.id} subject={a.subject} />
          </div>
        ))}
        {section !== 'followup' && planned.filter(a => !a.channel).map(a=><div key={a.id} className="rounded-md border p-2 text-sm"><strong>{a.subject}</strong><p className="text-xs text-muted-foreground">{a.due_at ? new Date(a.due_at).toLocaleString('tr-TR') : 'Tarih belirlenmedi'}</p><div className="mt-2 flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={()=>run(()=>completeActivity({companyId:id,activityId:a.id,result:'Tamamlandı'}).unwrap(),'Takip tamamlandı.')}>Tamamlandı</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>run(()=>completeActivity({companyId:id,activityId:a.id,result:'Sonuç alınamadı'}).unwrap(),'Sonuç alınamadı kaydedildi.')}>Sonuç alınamadı</Button></div></div>)}
        <Input aria-label="Sonraki adım" placeholder="Sonraki adım" maxLength={255} value={taskSubject} onChange={e=>setTaskSubject(e.target.value)} />
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-sm">Görüşülecek yetkili
            <select className={fieldClass} value={taskContact} onChange={e=>setTaskContact(e.target.value)}>
              <option value="">Genel</option>
              {data.contacts.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
            </select>
          </label>
          <label className="text-sm">Kanal
            <select className={fieldClass} value={taskChannel} onChange={e=>setTaskChannel(e.target.value as ContactChannel)}>
              {Object.entries(contactChannels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label className="text-sm">Konu (isteğe bağlı)<Input value={taskTopic} maxLength={255} onChange={e=>setTaskTopic(e.target.value)} /></label>
          <label className="text-sm">Takip tarihi (Türkiye saati)<Input type="datetime-local" value={taskDate} onChange={e=>setTaskDate(e.target.value)} /></label>
        </div>
        <Button size="sm" disabled={busy||!taskSubject.trim()||!taskDate} onClick={()=>run(async()=>{
          await planContact({id,body:{nextAction:taskSubject.trim(),plannedAt:new Date(taskDate+'+03:00').toISOString(),channel:taskChannel,topic:taskTopic.trim()||null,contactId:taskContact||null}}).unwrap();
          setTaskSubject('');setTaskDate('');setTaskContact('');setTaskTopic('');
        },'Takip planlandı.')}>Takip planla</Button>
      </CardContent></Card>
    </div>}
  </div>;
}
