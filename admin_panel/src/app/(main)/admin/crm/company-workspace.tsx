'use client';

import { useRef, useState } from 'react';
import type { MusteriDto } from '@/integrations/shared/erp/musteriler.types';
import { useCompanyDeskQuery } from '@/integrations/endpoints/admin/erp/crm_company_desk.endpoints';
import { useCrmOpenTasksQuery, type CrmTask } from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';
import CompanyContacts, { CompanyWhatsapp, phoneLink } from './company-contacts';
import { companyContactValues, latestCompanyContact, nextCompanyTask, primaryCompanyContact } from './company-profile-summary';
import TaskDetailSheet, { plannedTaskDate } from './takip/task-detail-sheet';
import { formatCrmDate } from './takip/task-outcome';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useGetMusteriAdminQuery } from '@/integrations/endpoints/admin/erp/musteriler_admin.endpoints';
import { useCrmEnrichmentFirmQuery } from '@/integrations/endpoints/admin/erp/crm_enrichment.endpoints';
import CompanyCardHeader, { companyStatus } from '../_components/company-card-header';
import MusteriDetayClient from '../musteriler/[id]/_components/musteri-detay-client';
import CompanyReconciliation from './company-reconciliation';
import CompanyDesk from './company-desk';
import CompanySourcePanel from './company-source-panel';
import { CompanyProfileText } from './company-profile-sources';
import CompanyStructuredProfile from './company-structured-profile';

const surface = 'min-w-0 rounded-lg border bg-card p-4';

export default function CompanyWorkspace({ id, onBack, onEdit }: {
  id: string;
  onBack: () => void;
  onEdit: (company: MusteriDto) => void;
}) {
  const { currentData: company, isFetching, isError, refetch } = useGetMusteriAdminQuery(id);
  const { currentData: enriched } = useCrmEnrichmentFirmQuery(id);
  const desk = useCompanyDeskQuery(id);
  const tasks = useCrmOpenTasksQuery({ id, refType: 'musteri' });
  const [selectedTask, setSelectedTask] = useState<CrmTask>();
  const taskButton = useRef<HTMLButtonElement>(null);
  const last = latestCompanyContact(desk.currentData?.activities ?? []);
  const next = nextCompanyTask(tasks.currentData ?? []);
  const phones = companyContactValues(company?.telefon ?? null);
  const emails = companyContactValues(company?.email ?? null);
  const code = enriched?.identity?.country_code;
  const country = code && /^[A-Z]{2}$/.test(code) ? new Intl.DisplayNames(['tr'], { type: 'region' }).of(code) : code;
  return (
    <section aria-label="Firma çalışma alanı" className="min-w-0 space-y-5 rounded-xl bg-muted/[var(--panel-appearance-color-opacity-aa57740de)] p-3 font-[family-name:var(--panel-appearance-font-2af683de1)] sm:p-6">
      {!company && <Button variant="outline" size="sm" onClick={onBack}><ArrowLeft data-icon="inline-start" /> Firmalara dön</Button>}
      {isFetching && !company && <p role="status">Firma yükleniyor…</p>}
      {isError && <p role="alert">Firma açılamadı. <Button variant="link" onClick={() => refetch()}>Yeniden dene</Button></p>}
      {company && (
        <>
          <CompanyCardHeader name={company.ad} code={company.kod} country={country} buyerType={desk.currentData?.profile?.buyer_type} status={companyStatus(company)}
            actions={<Button variant="outline" size="sm" onClick={onBack}><ArrowLeft data-icon="inline-start" /> Firmalara dön</Button>} />
          <Tabs key={id} defaultValue="profil" className="min-w-0">
            <TabsList className="sticky top-0 z-10 flex h-auto w-full flex-wrap justify-start gap-1 border bg-card p-1">
              <TabsTrigger className="min-h-11 flex-none" value="profil">Firma Profili</TabsTrigger>
              <TabsTrigger className="min-h-11 flex-none" value="arastirma">Araştırma</TabsTrigger>
              <TabsTrigger className="min-h-11 flex-none" value="takip">Görüşmeler ve Takip</TabsTrigger>
            </TabsList>
            <TabsContent value="profil" className="space-y-4">
              <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <CompanyProfileText id={id} storedSummary={desk.currentData?.profile?.company_summary} />
                <CompanyStructuredProfile id={id} contacts={desk.currentData?.contacts ?? []}
                  onSaved={() => { void desk.refetch(); void refetch(); }} />
                <section className="min-w-0 rounded-lg border bg-card p-4">
                  <h2 className="mb-3 text-lg font-semibold">Son temas ve sonraki adım</h2>
                  <div className="grid gap-3 text-[15px] leading-5">
                    <div className="min-w-0">
                      <p className="font-medium">Son gerçekleşen temas</p>
                      {last ? <>
                        <p className="break-words">{formatCrmDate(last.occurred_at || last.created_at)} · {last.subject}</p>
                        {last.result && <p className="whitespace-pre-wrap break-words">{last.result}</p>}
                      </> : <p>{desk.isError ? 'Temas bilgisi yüklenemedi.' : desk.currentData ? 'Gerçekleşen temas yok.' : 'Temas bilgisi yükleniyor…'}</p>}
                    </div>
                    <div className="min-w-0">
                      <p className="font-medium">Sonraki açık görev</p>
                      {next ? <>
                        <p className="break-words">{next.subject}</p>
                        <p>{plannedTaskDate(next)} · {next.owner_name || 'Sorumlu atanmadı'}</p>
                        <Button ref={taskButton} size="sm" variant="outline" className="mt-2" onClick={() => setSelectedTask(next)}>Görevi aç</Button>
                      </> : <p>{tasks.isError ? 'Görevler yüklenemedi.' : tasks.currentData ? 'Açık görev yok.' : 'Görevler yükleniyor…'}</p>}
                    </div>
                  </div>
                </section>
              </div>
              <div className="grid items-start gap-4 lg:grid-cols-2">
                <section className={surface}>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold">İletişim</h2>
                    <Button variant="outline" size="sm" onClick={() => onEdit(company)}>İletişimi düzenle</Button>
                  </div>
                  <dl className="grid gap-4 text-[15px] sm:grid-cols-2">
                    {[
                      ['Yasal unvan', enriched?.identity?.legal_name || company.ad],
                      ['Adres', company.adres],
                      ['Web sitesi', company.websiteUrl && /^https?:\/\//i.test(company.websiteUrl)
                        ? <a href={company.websiteUrl} target="_blank" rel="noreferrer" className="underline">Firmanın web sitesi</a> : company.websiteUrl],
                    ].filter(([, value]) => Boolean(value)).map(([label, value]) => (
                      <div key={String(label)} className="min-w-0">
                        <dt className="text-muted-foreground">{label}</dt>
                        <dd className="break-words">{value}</dd>
                      </div>
                    ))}
                    {phones.length > 0 && <div>
                      <dt className="text-muted-foreground">Telefon</dt>
                      {phones.map((phone) => <dd key={phone}>{phoneLink(phone)}</dd>)}
                    </div>}
                    {emails.length > 0 && <div className="min-w-0">
                      <dt className="text-muted-foreground">E-posta</dt>
                      {emails.map((email) => <dd key={email} className="break-words">
                        <a href={'mailto:' + encodeURIComponent(email).replace('%40', '@')} className="underline">{email}</a>
                      </dd>)}
                    </div>}
                  </dl>
                  {desk.currentData && <CompanyWhatsapp id={id} phone={company.telefon} details={desk.currentData.profile} profile />}
                </section>
                {desk.currentData ? <CompanyContacts id={id} contacts={desk.currentData.contacts} profile
                    primaryContactId={primaryCompanyContact(company.ilgiliKisi, desk.currentData.contacts)?.id} />
                  : <section className={surface}><h2 className="text-lg font-semibold">Yetkililer</h2>
                    <p>{desk.isError ? 'Yetkililer yüklenemedi.' : 'Yetkililer yükleniyor…'}</p></section>}
              </div>
              <TaskDetailSheet task={selectedTask} intent="detail" open={Boolean(selectedTask)}
                onOpenChange={(open) => { if (!open) setSelectedTask(undefined); }} returnFocus={() => taskButton.current} />
              <CompanyDesk id={id} section="profile" />
            </TabsContent>
            <TabsContent value="arastirma" className="space-y-4">
              <CompanyDesk id={id} section="research" />
              <details className={surface}>
                <summary className="cursor-pointer font-medium">Kaynak ve değişiklik geçmişi</summary>
                <div className="mt-4 space-y-3"><CompanyReconciliation id={id} /><CompanySourcePanel id={id} /></div>
              </details>
            </TabsContent>
            <TabsContent value="takip" className="space-y-4">
              <CompanyDesk id={id} section="followup" />
              {company.musteriDurumu !== 'aday' && <details className={surface}><summary className="cursor-pointer font-medium">Teklif, talep ve sipariş geçmişi</summary>
                <div className="mt-4"><MusteriDetayClient id={id} commercialOnly /></div>
              </details>}
            </TabsContent>
          </Tabs>
        </>
      )}
    </section>
  );
}
