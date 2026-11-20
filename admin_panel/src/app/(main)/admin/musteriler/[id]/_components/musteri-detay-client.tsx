'use client';

import Link from 'next/link';
import { ArrowLeft, ExternalLink, RefreshCcw } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useLocaleContext } from '@/i18n/LocaleProvider';
import { useGetMusteriAdminQuery } from '@/integrations/endpoints/admin/erp/musteriler_admin.endpoints';
import { useListSatisSiparisleriAdminQuery } from '@/integrations/endpoints/admin/erp/satis_siparisleri_admin.endpoints';
import { useListTekliflerAdminQuery, useListTeklifTalepleriAdminQuery } from '@/integrations/endpoints/admin/erp/teklifler_admin.endpoints';
import { SIPARIS_DURUM_LABELS, SIPARIS_DURUM_COLORS } from '@/integrations/shared/erp/satis_siparisleri.types';
import { TALEP_DURUM_BADGE, TALEP_DURUM_LABELS, TEKLIF_DURUM_BADGE, TEKLIF_DURUM_LABELS } from '@/integrations/shared/erp/teklifler.types';
import CompanyDesk from '../../../crm/company-desk';
import CompanySourcePanel from '../../../crm/company-source-panel';

interface Props {
  id: string;
  embedded?: boolean;
}

export default function MusteriDetayClient({ id, embedded = false }: Props) {
  const { t } = useLocaleContext();
  const { data: musteri, isLoading, refetch } = useGetMusteriAdminQuery(id);
  const { data: siparisler } = useListSatisSiparisleriAdminQuery({ musteriId: id });
  const { data: teklifler } = useListTekliflerAdminQuery({ musteriId: id, limit: 100 });
  const { data: talepler } = useListTeklifTalepleriAdminQuery({ musteriId: id, limit: 100 });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <div className="grid gap-4 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-28" />
          ))}
        </div>
      </div>
    );
  }

  if (!musteri) {
    return (
      <div className="py-16 text-center text-muted-foreground">
        <p>{t('admin.erp.musteriler.notFound')}</p>
      </div>
    );
  }

  const items = siparisler?.items ?? [];

  return (
    <div className="min-w-0 max-w-full space-y-6 overflow-x-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {!embedded && <Button variant="ghost" size="icon" asChild>
            <Link href="/admin/musteriler">
              <ArrowLeft className="size-4" />
            </Link>
          </Button>}
          <div>
            <h1 className="text-lg font-semibold">{musteri.ad}</h1>
            <p className="text-sm text-muted-foreground">Firma ID: {musteri.kod}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCcw className="mr-1 size-4" />
            {t('admin.erp.common.refresh')}
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href={`/admin/satis-siparisleri?musteriId=${musteri.id}`}>
              <ExternalLink className="mr-1 size-4" />
              {t('admin.erp.musteriler.salesOrders')}
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid min-w-0 gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t('admin.erp.musteriler.summary.contact')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">{t('admin.erp.musteriler.columns.ilgiliKisi')}</span>
              <span>{musteri.ilgiliKisi ?? '—'}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">{t('admin.erp.musteriler.columns.telefon')}</span>
              <span>{musteri.telefon ?? '—'}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">{t('admin.erp.musteriler.columns.email')}</span>
              <span>{musteri.email ?? '—'}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">{t('admin.erp.musteriler.columns.website')}</span>
              {musteri.websiteUrl ? (
                <a className="inline-flex items-center gap-1 text-primary hover:underline" href={musteri.websiteUrl} target="_blank" rel="noreferrer">
                  {musteri.websiteUrl.replace(/^https?:\/\//, '').replace(/^www\./, '')}
                  <ExternalLink className="size-3" />
                </a>
              ) : <span>—</span>}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t('admin.erp.musteriler.summary.sales')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">{t('admin.erp.musteriler.summary.toplamSiparis')}</span>
              <span>{items.length}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">{t('admin.erp.musteriler.summary.acikSiparis')}</span>
              <span>{items.filter(s => !['kapali', 'iptal', 'tamamlandi'].includes(s.durum)).length}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">{t('admin.erp.musteriler.form.krediLimit')}</span>
              <span>{musteri.krediLimit > 0 ? `${musteri.krediLimit.toLocaleString('tr-TR')} ₺` : '—'}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">{t('admin.erp.musteriler.form.vadeGunu')}</span>
              <span>{musteri.vadeGunu != null ? `${musteri.vadeGunu} gün` : '—'}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t('admin.erp.musteriler.summary.status')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">{t('admin.erp.musteriler.columns.iskonto')}</span>
              <span>{musteri.iskonto > 0 ? `%${musteri.iskonto}` : '—'}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">{t('admin.erp.musteriler.columns.bayiSegment')}</span>
              <span>{musteri.bayiSegment ? t(`admin.erp.musteriler.segments.${musteri.bayiSegment}`) : '—'}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">{t('admin.erp.musteriler.form.portalStatus')}</span>
              <span>{t(`admin.erp.musteriler.portalStatuses.${musteri.portalStatus}`)}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">{t('admin.erp.musteriler.columns.durum')}</span>
              <Badge variant={musteri.musteriDurumu === 'aday' ? 'outline' : musteri.isActive ? 'default' : 'secondary'}>
                {musteri.musteriDurumu === 'aday' ? 'Aday' : musteri.musteriDurumu === 'pasif' ? 'Pasif müşteri' : 'Müşteri'}
              </Badge>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">{t('admin.erp.musteriler.form.adres')}</span>
              <span className="text-right">{musteri.adres ?? '—'}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue={embedded ? 'ihracat' : 'teklifler'} className="min-w-0 space-y-4">
        <TabsList className="flex h-auto max-w-full flex-wrap justify-start gap-1">
          <TabsTrigger value="ihracat">CRM ve araştırma</TabsTrigger>
          <TabsTrigger value="teklifler">Teklifler ({teklifler?.total ?? 0})</TabsTrigger>
          <TabsTrigger value="talepler">Talepler ({talepler?.total ?? 0})</TabsTrigger>
          <TabsTrigger value="siparisler">Siparişler ({items.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="ihracat"><div className="flex min-w-0 flex-col gap-4"><CompanySourcePanel id={id}/><CompanyDesk id={id} /></div></TabsContent>

        <TabsContent value="teklifler">
          <Card>
            <CardHeader><CardTitle className="text-sm">Teklif Geçmişi</CardTitle></CardHeader>
            <CardContent>
              {(teklifler?.items.length ?? 0) === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">Bu müşteriye ait teklif yok.</p> : (
                <Table><TableHeader><TableRow><TableHead>Teklif No</TableHead><TableHead>Revizyon</TableHead><TableHead>Durum</TableHead><TableHead>Toplam</TableHead><TableHead>Güncelleme</TableHead><TableHead className="w-20" /></TableRow></TableHeader>
                  <TableBody>{teklifler?.items.map((teklif) => <TableRow key={teklif.id}>
                    <TableCell className="font-mono">{teklif.teklifNo}</TableCell><TableCell>R{teklif.revizyonNo}</TableCell>
                    <TableCell><Badge variant={TEKLIF_DURUM_BADGE[teklif.durum]}>{TEKLIF_DURUM_LABELS[teklif.durum]}</Badge></TableCell>
                    <TableCell>{teklif.genelToplam.toLocaleString('tr-TR')} {teklif.paraBirimi}</TableCell><TableCell>{new Date(teklif.updatedAt).toLocaleDateString('tr-TR')}</TableCell>
                    <TableCell><Button variant="ghost" size="icon" asChild><Link href={`/admin/teklifler/${teklif.id}`}><ExternalLink className="size-4" /></Link></Button></TableCell>
                  </TableRow>)}</TableBody></Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="talepler">
          <Card>
            <CardHeader><CardTitle className="text-sm">Teklif Talepleri</CardTitle></CardHeader>
            <CardContent>
              {(talepler?.items.length ?? 0) === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">Bu müşteriyle eşleşen talep yok.</p> : (
                <Table><TableHeader><TableRow><TableHead>Tarih</TableHead><TableHead>Konu</TableHead><TableHead>Kaynak</TableHead><TableHead>Durum</TableHead><TableHead className="w-20" /></TableRow></TableHeader>
                  <TableBody>{talepler?.items.map((talep) => <TableRow key={talep.id}>
                    <TableCell>{new Date(talep.createdAt).toLocaleDateString('tr-TR')}</TableCell><TableCell>{talep.konu ?? '—'}</TableCell><TableCell>{talep.kaynakSayfa ?? '—'}</TableCell>
                    <TableCell><Badge variant={TALEP_DURUM_BADGE[talep.durum]}>{TALEP_DURUM_LABELS[talep.durum]}</Badge></TableCell>
                    <TableCell>{talep.teklifId && <Button variant="ghost" size="icon" asChild><Link href={`/admin/teklifler/${talep.teklifId}`}><ExternalLink className="size-4" /></Link></Button>}</TableCell>
                  </TableRow>)}</TableBody></Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="siparisler">
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t('admin.erp.musteriler.summary.publicSignals')}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm md:grid-cols-2">
          {[
            [t('admin.erp.musteriler.form.googleMapsUrl'), musteri.googleMapsUrl],
            [t('admin.erp.musteriler.form.instagramUrl'), musteri.instagramUrl],
            [t('admin.erp.musteriler.form.facebookUrl'), musteri.facebookUrl],
          ].map(([label, url]) => (
            <div key={label} className="flex justify-between gap-3">
              <span className="text-muted-foreground">{label}</span>
              {url ? (
                <a className="inline-flex items-center gap-1 text-primary hover:underline" href={url} target="_blank" rel="noreferrer">
                  {String(url).replace(/^https?:\/\//, '').replace(/^www\./, '')}
                  <ExternalLink className="size-3" />
                </a>
              ) : <span>—</span>}
            </div>
          ))}
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">{t('admin.erp.musteriler.form.publicVeriIzni')}</span>
            <Badge variant={musteri.publicVeriIzni ? 'default' : 'secondary'}>
              {musteri.publicVeriIzni ? t('admin.erp.common.active') : t('admin.erp.common.inactive')}
            </Badge>
          </div>
        </CardContent>
      </Card>
        </TabsContent>
      </Tabs>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t('admin.erp.musteriler.salesOrders')}</CardTitle>
        </CardHeader>
        <CardContent>
          {items.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">{t('admin.erp.satisSiparisleri.notFound')}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('admin.erp.satisSiparisleri.columns.siparisNo')}</TableHead>
                  <TableHead>{t('admin.erp.satisSiparisleri.columns.siparisTarihi')}</TableHead>
                  <TableHead>{t('admin.erp.satisSiparisleri.columns.termin')}</TableHead>
                  <TableHead>{t('admin.erp.satisSiparisleri.columns.durum')}</TableHead>
                  <TableHead className="w-20" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((siparis) => (
                  <TableRow key={siparis.id}>
                    <TableCell className="font-mono">{siparis.siparisNo}</TableCell>
                    <TableCell>{siparis.siparisTarihi}</TableCell>
                    <TableCell>{siparis.terminTarihi ?? '—'}</TableCell>
                    <TableCell>
                      <Badge variant={SIPARIS_DURUM_COLORS[siparis.durum] as 'default' | 'secondary' | 'destructive'}>
                        {SIPARIS_DURUM_LABELS[siparis.durum]}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Button variant="ghost" size="icon" asChild>
                        <Link href={`/admin/satis-siparisleri/${siparis.id}`}>
                          <ExternalLink className="size-4" />
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
