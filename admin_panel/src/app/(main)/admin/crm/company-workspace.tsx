'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useGetMusteriAdminQuery } from '@/integrations/endpoints/admin/erp/musteriler_admin.endpoints';
import { useCrmEnrichmentFirmQuery } from '@/integrations/endpoints/admin/erp/crm_enrichment.endpoints';
import { useCrmDealsQuery } from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';
import MusteriDetayClient from '../musteriler/[id]/_components/musteri-detay-client';
import CompanyReconciliation from './company-reconciliation';
import CompanyDesk from './company-desk';
import CompanySourcePanel from './company-source-panel';

const surface = 'min-w-0 rounded-xl border bg-card p-5';

function LinkedDeals({ id }: { id: string }) {
  const { data, isLoading, isError } = useCrmDealsQuery({ musteriId: id });
  return (
    <section className={surface}>
      <h2 className="mb-3 text-lg font-semibold">Satış fırsatları</h2>
      {isLoading && <p>Fırsatlar yükleniyor…</p>}
      {isError && <p role="alert">Fırsatlar yüklenemedi.</p>}
      {data?.items.length === 0 && <p className="text-muted-foreground">Bu firmaya bağlı satış fırsatı yok.</p>}
      <ul className="divide-y">
        {data?.items.map((deal) => (
          <li key={deal.id} className="flex flex-wrap justify-between gap-2 py-3">
            <div>
              <Link className="font-medium underline-offset-4 hover:underline" href={`/admin/firsat?firsat=${deal.id}`}>{deal.title}</Link>
              {deal.next_action && <p className="text-sm text-muted-foreground">{deal.next_action}</p>}
            </div>
            <Badge variant="outline">{deal.stage_name}</Badge>
          </li>
        ))}
      </ul>
      <Button className="mt-3 min-h-11" variant="outline" asChild><Link href={`/admin/crm/takip?firma=${id}`}>Görev ve Takip</Link></Button>
    </section>
  );
}

export default function CompanyWorkspace({ id, onBack }: { id: string; onBack: () => void }) {
  const { currentData: company, isFetching, isError, refetch } = useGetMusteriAdminQuery(id);
  const { currentData: enriched } = useCrmEnrichmentFirmQuery(id);
  const code = enriched?.identity?.country_code;
  const country = code && /^[A-Z]{2}$/.test(code) ? new Intl.DisplayNames(['tr'], { type: 'region' }).of(code) : code;
  return (
    <section aria-label="Firma çalışma alanı" className="min-w-0 space-y-5 rounded-xl bg-muted/[var(--panel-appearance-color-opacity-aa57740de)] p-3 font-[family-name:var(--panel-appearance-font-2af683de1)] sm:p-6">
      <Button variant="outline" className="min-h-11" onClick={onBack}><ArrowLeft className="size-4" /> Firmalara dön</Button>
      {isFetching && !company && <p role="status">Firma yükleniyor…</p>}
      {isError && <p role="alert">Firma açılamadı. <Button variant="link" onClick={() => refetch()}>Yeniden dene</Button></p>}
      {company && (
        <>
          <header className={surface}>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="break-words text-2xl font-semibold">{company.ad}</h1>
              <Badge variant="outline">{company.musteriDurumu === 'aday' ? 'Aday' : company.musteriDurumu === 'pasif' ? 'Pasif müşteri' : 'Müşteri'}</Badge>
            </div>
            <p className="mt-2 break-words text-sm text-muted-foreground">{[country, company.kod].filter(Boolean).join(' · ')}</p>
          </header>
          <Tabs key={id} defaultValue="profil" className="min-w-0">
            <TabsList className="sticky top-0 z-10 flex h-auto w-full flex-wrap justify-start gap-1 border bg-card p-1">
              <TabsTrigger className="min-h-11 flex-none" value="profil">Firma Profili</TabsTrigger>
              <TabsTrigger className="min-h-11 flex-none" value="arastirma">Araştırma</TabsTrigger>
              <TabsTrigger className="min-h-11 flex-none" value="takip">Görüşmeler ve Takip</TabsTrigger>
            </TabsList>
            <TabsContent value="profil" className="space-y-4">
              <section className={surface}>
                <h2 className="mb-3 text-lg font-semibold">İletişim</h2>
                <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {[
                    ['Adres', company.adres],
                    ['Web sitesi', company.websiteUrl && /^https?:\/\//i.test(company.websiteUrl)
                      ? <a href={company.websiteUrl} target="_blank" rel="noreferrer" className="underline">{company.websiteUrl}</a> : company.websiteUrl],
                    ['Ana yetkili', company.ilgiliKisi],
                    ['Telefon', company.telefon && /^\+?[0-9 ().-]+$/.test(company.telefon)
                      ? <a href={'tel:' + company.telefon.replace(/[^0-9+]/g, '')} className="underline">{company.telefon}</a> : company.telefon],
                    ['E-posta', company.email ? <a href={'mailto:' + company.email} className="underline">{company.email}</a> : null],
                  ].filter(([, value]) => Boolean(value)).map(([label, value]) => (
                    <div key={String(label)} className="min-w-0">
                      <dt className="text-sm text-muted-foreground">{label}</dt>
                      <dd className="break-words">{value || '—'}</dd>
                    </div>
                  ))}
                </dl>

              </section>
              <CompanyDesk id={id} section="profile" />
            </TabsContent>
            <TabsContent value="arastirma" className="space-y-4">
              <CompanySourcePanel id={id} mode="research" />
              <CompanyDesk id={id} section="research" />
            </TabsContent>
            <TabsContent value="takip" className="space-y-4">
              <LinkedDeals id={id} />
              <CompanyDesk id={id} section="followup" />
              {company.musteriDurumu !== 'aday' && <details className={surface}><summary className="cursor-pointer font-medium">Teklif, talep ve sipariş geçmişi</summary>
                <div className="mt-4"><MusteriDetayClient id={id} commercialOnly /></div>
              </details>}
            </TabsContent>
          </Tabs>
          <details className={surface}>
            <summary className="cursor-pointer font-medium">Kaynak ve değişiklik geçmişi</summary>
            <div className="mt-4 space-y-3"><CompanyReconciliation id={id} /><CompanySourcePanel id={id} /></div>
          </details>
        </>
      )}
    </section>
  );
}
