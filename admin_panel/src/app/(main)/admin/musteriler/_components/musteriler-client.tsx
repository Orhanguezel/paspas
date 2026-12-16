'use client';

// =============================================================
// FILE: src/app/(main)/admin/musteriler/_components/musteriler-client.tsx
// Paspas ERP — Müşteriler liste sayfası
// =============================================================

import { ResearchSelection } from './research-selection';
import CrmAdayArastirma from './crm-aday-arastirma';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRef, useState, useEffect } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useStatusQuery } from '@/integrations/hooks';
import { normalizeMeFromStatus } from '@/integrations/shared';
const EnrichmentPanel = dynamic(() => import('./enrichment-panel'));
import { Plus, RefreshCcw, Pencil, Trash2, Search, Eye, Ellipsis } from 'lucide-react';
import { toast } from 'sonner';
import { useBatchCompanyCustomsMutation } from '@/integrations/endpoints/admin/erp/crm_company_data.endpoints';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useLocaleContext } from '@/i18n/LocaleProvider';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Sheet, SheetBody, SheetContent, SheetTitle } from '@/components/ui/sheet';

import {
  useListMusterilerAdminQuery,
  useDeleteMusteriAdminMutation,
} from '@/integrations/endpoints/admin/erp/musteriler_admin.endpoints';
import { useCompanyResearchListQuery } from '@/integrations/endpoints/admin/erp/crm_company_desk.endpoints';
import type { CrmFirmaOzeti, MusteriDto } from '@/integrations/shared/erp/musteriler.types';
import MusteriForm from './musteri-form';
import CompanyWorkspace from '../../crm/company-workspace';
import CompanyQuickActions, { type CompanyQuickAction } from '../../crm/company-quick-actions';
import SourcePackagePanel from '../../crm/source-package-panel';
import MusteriDetayClient from '../[id]/_components/musteri-detay-client';

function formatHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url.replace(/^https?:\/\//, '').replace(/^www\./, '');
  }
}

type FirmaGorunumu = 'aktif_ve_adaylar' | 'tumu' | 'musteriler' | 'adaylar' | 'arastirmalar';
const takipDurumuEtiketleri = { aktif: 'Aktif', beklemede: 'Beklemede', pasif: 'Pasif' };

function firmaGorunumu(value: string | null, crmMode: boolean): FirmaGorunumu {
  if (value === 'musteriler' || value === 'adaylar') return value;
  if (value === 'arastirmalar') return crmMode ? value : 'adaylar';
  if (crmMode) return value === 'tumu' ? 'tumu' : 'aktif_ve_adaylar';
  return 'musteriler';
}

const contactLabels = { mutual: 'Karşılıklı görüşme', one_way: 'Tek yönlü temas', none: 'Temas yok' } as const;
const contactColors = { mutual: 'bg-emerald-500', one_way: 'bg-amber-500', none: 'bg-slate-400' } as const;
const unavailable = <span className="text-slate-400" title="Bilgi girilmedi"><span aria-hidden="true">—</span><span className="sr-only">Bilgi girilmedi</span></span>;
const tableHead = 'h-9 whitespace-normal px-3 text-xs leading-4 font-semibold text-slate-600';
const detailCell = 'hidden px-3 py-2 align-top whitespace-normal break-words leading-5 lg:table-cell';

function CrmTemas({ overview }: { overview?: CrmFirmaOzeti }) {
  const status = overview?.contactStatus;
  if (!status && !overview?.nextFollowup) return unavailable;
  return (
    <div className="flex flex-col gap-0.5">
      {status && <span className="flex items-baseline gap-1.5">
        <span aria-hidden="true" className={'size-1.5 shrink-0 rounded-full ' + contactColors[status]} />{contactLabels[status]}
      </span>}
      {overview?.nextFollowup && <span className="text-xs whitespace-nowrap text-slate-600">
        Takip <time className="font-medium tabular-nums">{new Date(overview.nextFollowup).toLocaleDateString('tr-TR')}</time>
      </span>}
    </div>
  );
}

function CrmIthalat({ value }: { value: CrmFirmaOzeti['worldImport'] }) {
  if (!value) return unavailable;
  return <Badge variant={value === 'yes' ? 'secondary' : 'outline'}
    className={value === 'yes' ? 'bg-emerald-50 text-emerald-800' : 'border-slate-200 text-slate-600'}>
    {value === 'yes' ? 'Evet' : 'Hayır'}
  </Badge>;
}


const promatsInterestLabels = {
  unknown: 'Bilinmiyor', possible: 'Olası', confirmed: 'Doğrulandı', not_interested: 'İlgilenmiyor',
} as const;

function CrmUrunGami({ overview }: { overview?: CrmFirmaOzeti }) {
  if (!overview?.matSale && !overview?.matCoverage && !overview?.productGroups?.length && !overview?.promatsInterest) return unavailable;
  return <div className="space-y-1">
    {(overview.matSale || overview.matCoverage) && <p className="font-medium">
      {overview.matSale === 'yes' ? 'Paspas satıyor' : overview.matSale === 'no' ? 'Paspas satmıyor' : 'Paspas kapsamı'}
      {overview.matCoverage && <span className="block font-normal">{overview.matCoverage}</span>}
    </p>}
    {!!overview.productGroups?.length && <ul aria-label="İlgili ürün grupları" className="flex flex-wrap gap-1">
      {overview.productGroups.map(group => <li key={group}><Badge variant="outline" className="h-auto whitespace-normal">{group}</Badge></li>)}
    </ul>}
    {(overview.matSale || overview.matCoverage || !!overview.productGroups?.length) && <p className="text-xs text-slate-600">Kaynak kaydı</p>}
    {overview.promatsInterest && <p className="text-xs text-slate-600">PROMATS alım ilgisi · {promatsInterestLabels[overview.promatsInterest]}</p>}
  </div>;
}

function CrmSatisKanallari({ firm }: { firm: MusteriDto }) {
  const website = firm.websiteUrl && /^https?:\/\/[^\s<>]+$/i.test(firm.websiteUrl) ? firm.websiteUrl : null;
  const marketplaces = firm.crmOzet?.marketplaces ?? [];
  const channels = (firm.crmOzet?.salesChannels ?? []).filter(channel => !website || channel.toLocaleLowerCase('tr') !== 'kendi sitesi');
  if (!website && !marketplaces.length && !channels.length) return unavailable;
  return <ul className="flex flex-wrap gap-x-2 gap-y-1">
    {website && <li><a href={website} title={formatHost(website)} target="_blank" rel="noreferrer" className="underline">Kendi sitesi</a></li>}
    {marketplaces.map(({ name, url }) => <li key={url}><a href={url} target="_blank" rel="noreferrer" className="underline">{name}</a></li>)}
    {channels.map(channel => <li key={channel}>{channel}</li>)}
  </ul>;
}

function CrmIthalatOzeti({ overview }: { overview?: CrmFirmaOzeti }) {
  return <dl className="space-y-1">
    <div className="flex flex-wrap items-baseline gap-x-1.5"><dt>Dünyadan</dt><dd><CrmIthalat value={overview?.worldImport ?? null} /></dd></div>
    <div className="flex flex-wrap items-baseline gap-x-1.5"><dt>Türkiye’den</dt><dd><CrmIthalat value={overview?.turkeyImport ?? null} /></dd></div>
    {(overview?.worldImport || overview?.turkeyImport) && <div className="text-xs text-slate-600"><dt className="sr-only">Bilginin niteliği</dt><dd>Kaynak kaydı</dd></div>}
  </dl>;
}

function CrmFirmaListesi({
  firms, loading, showType, selection, selected, onToggle, onOpen, onEdit, onDelete, onQuickAction,
}: {
  firms: MusteriDto[];
  loading: boolean;
  showType: boolean;
  selection: boolean;
  selected: string[];
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
  onEdit: (firm: MusteriDto) => void;
  onDelete: (firm: MusteriDto) => void;
  onQuickAction: (firm: MusteriDto, action: CompanyQuickAction) => void;
}) {
  const columns = 8 + Number(selection);
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900">
      <Table aria-label="CRM firmaları" className="table-fixed">
        <TableHeader className="bg-slate-100/75">
          <TableRow className="border-slate-200">
            {selection && <TableHead scope="col" className={tableHead + ' w-9 px-2'}><span className="sr-only">Firma seçimi</span></TableHead>}
            <TableHead scope="col" className={tableHead + ' pl-3'}>Firma</TableHead>
            <TableHead scope="col" className={tableHead + ' hidden w-[18%] lg:table-cell'}>Ürün gamı ve ilgi</TableHead>
            <TableHead scope="col" className={tableHead + ' hidden w-[13%] lg:table-cell'}>Ana yetkili</TableHead>
            <TableHead scope="col" className={tableHead + ' hidden w-[12%] lg:table-cell'}>Profil / Ölçek</TableHead>
            <TableHead scope="col" className={tableHead + ' hidden w-[12%] lg:table-cell'}>Satış kanalları</TableHead>
            <TableHead scope="col" className={tableHead + ' hidden w-[14%] lg:table-cell'}>İthalat</TableHead>
            <TableHead scope="col" className={tableHead + ' hidden w-[13%] lg:table-cell'}>Temas / Takip</TableHead>
            <TableHead scope="col" className={tableHead + ' w-10 px-1'}><span className="sr-only">İşlemler</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading ? <TableRow><TableCell colSpan={columns} className="p-3"><Skeleton className="h-10" /></TableCell></TableRow> :
            !firms.length ? <TableRow><TableCell colSpan={columns} className="p-5 text-center text-sm text-slate-600">Bu görünümde firma bulunamadı.</TableCell></TableRow> :
            firms.map((firm) => {
              const overview = firm.crmOzet;
              const selectedFirm = selected.includes(firm.id);
              const profile = [overview?.profile, overview?.scale].filter(Boolean).join(' · ');
              const metadata = [overview?.country, firm.kod, showType ? (firm.musteriDurumu === 'aday' ? 'Aday' : 'Müşteri') : null, overview?.source].filter(Boolean).join(' · ');
              const takip = firm.crmTakip && takipDurumuEtiketleri[firm.crmTakip.durum];
              return (
                <TableRow key={firm.id} className="border-slate-200 even:bg-slate-50/60 hover:bg-slate-100 data-[state=selected]:bg-slate-100" data-state={selectedFirm ? 'selected' : undefined}>
                  {selection && <TableCell className="px-2 py-2 text-center align-top">
                    <input type="checkbox" aria-label={firm.ad + ' firmasını seç'} checked={selectedFirm} onChange={() => onToggle(firm.id)} className="mt-0.5 size-4 accent-primary" />
                  </TableCell>}
                  <TableCell className="px-3 py-2 align-top whitespace-normal [overflow-wrap:anywhere]">
                    <button type="button" className="block text-left leading-5 font-semibold hover:underline" onClick={() => onOpen(firm.id)}>{firm.ad}</button>
                    {metadata && <p className="text-xs leading-4 text-slate-600">{metadata}</p>}
                    {takip && <p className="text-xs leading-4 text-slate-600">Takip durumu {takip}</p>}
                    <dl className="mt-2 grid gap-2 text-sm leading-5 lg:hidden">
                      <div><dt className="font-medium">Ürün gamı ve ilgi</dt><dd><CrmUrunGami overview={overview} /></dd></div>
                      {(firm.ilgiliKisi || overview?.contactTitle) && <div><dt className="font-medium">Ana yetkili</dt>
                        <dd>{[firm.ilgiliKisi, overview?.contactTitle].filter(Boolean).join(' · ')}</dd></div>}
                      {profile && <div><dt className="font-medium">Profil / Ölçek</dt><dd>{profile}</dd></div>}
                      {(firm.websiteUrl || overview?.marketplaces?.length || overview?.salesChannels?.length) ? <div><dt className="font-medium">Satış kanalları</dt><dd><CrmSatisKanallari firm={firm} /></dd></div> : null}
                      {overview?.priority != null && <div><dt className="font-medium">Öncelik</dt><dd>{overview.priority}/100</dd></div>}
                      <div><dt className="font-medium">İthalat</dt><dd><CrmIthalatOzeti overview={overview} /></dd></div>
                      {(overview?.contactStatus || overview?.nextFollowup) && <div><dt className="font-medium">Temas / Takip</dt><dd><CrmTemas overview={overview} /></dd></div>}
                    </dl>
                  </TableCell>
                  <TableCell className={detailCell}><CrmUrunGami overview={overview} /></TableCell>
                  <TableCell className={detailCell}>
                    {firm.ilgiliKisi || (!overview?.contactTitle && unavailable)}
                    {overview?.contactTitle && <div className="text-xs leading-4 text-slate-600">{overview.contactTitle}</div>}
                  </TableCell>
                  <TableCell className={detailCell}>
                    {overview?.profile || (!overview?.scale && unavailable)}
                    {overview?.scale && <div className="text-xs leading-4 text-slate-600">{overview.scale}</div>}
                    {overview?.priority != null && <div className="text-xs leading-4 text-slate-600">Öncelik {overview.priority}/100</div>}
                  </TableCell>
                  <TableCell className={detailCell}><CrmSatisKanallari firm={firm} /></TableCell>
                  <TableCell className={detailCell}><CrmIthalatOzeti overview={overview} /></TableCell>
                  <TableCell className={detailCell}><CrmTemas overview={overview} /></TableCell>
                  <TableCell className="px-1 py-1.5 text-center align-top">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={firm.ad + ' işlemleri'}><Ellipsis /></Button></DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => onQuickAction(firm, 'task')}>Görev ekle</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => onQuickAction(firm, 'deal')}>Satış fırsatı ekle</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => onEdit(firm)}>Düzenle</DropdownMenuItem>
                        <DropdownMenuItem className="text-destructive" onSelect={() => onDelete(firm)}>Sil</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              );
            })}
        </TableBody>
      </Table>
    </div>
  );
}

function CrmArastirmaCalismaAlani({ canImport, onOpen }: { canImport: boolean; onOpen: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const { currentData, isFetching, isError } = useCompanyResearchListQuery(search);
  return (
    <section className="space-y-4">
      {canImport && <CrmAdayArastirma onOpen={onOpen} />}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" asChild><Link href="/admin/firma-bulma">Firma bulma ekranını aç</Link></Button>
        <SourcePackagePanel canImport={canImport} />
      </div>
      <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); setSearch(query.trim()); }}>
        <Input aria-label="Araştırma kayıtlarında ara" value={query} onChange={(event) => setQuery(event.target.value)} className="w-full max-w-md bg-white" placeholder="Firma veya bulgu ara" />
        <Button type="submit" variant="outline">Ara</Button>
      </form>
      {isError ? <p role="alert" className="text-sm text-destructive">Araştırma kayıtları yüklenemedi.</p> :
        isFetching ? <p role="status" className="text-sm">Araştırma kayıtları yükleniyor…</p> :
        currentData?.length ? <ul className="divide-y rounded-xl border border-slate-200 bg-white">
          {currentData.map((record) => <li key={record.id} className="p-3">
            <button type="button" onClick={() => onOpen(record.customer_id)} className="text-left text-sm font-semibold hover:underline">{record.company_name}</button>
            <span className="ml-2 text-xs text-slate-600">{record.company_code}</span>
            <details className="mt-1 text-sm">
              <summary className="cursor-pointer">{record.source_label || 'Araştırma bulgusu'}</summary>
              <p className="mt-1 whitespace-pre-wrap break-words">{record.finding}</p>
            </details>
          </li>)}
        </ul> : <p className="text-sm">Bu aramada araştırma kaydı yok.</p>}
    </section>
  );
}

export default function MusterilerClient({ crmMode = false }: { crmMode?: boolean }) {
  const { t } = useLocaleContext();
  const searchParams = useSearchParams();
  const router = useRouter(), pathname = usePathname();
  const { data: status } = useStatusQuery();
  const canEnrich = Boolean(normalizeMeFromStatus(status)?.isAdmin);
  // URL'de tur parametresi yoksa varsayılan olarak sadece müşterileri göster
  const initialTur = searchParams.get('tur') ?? 'musteri';
  const [search, setSearch] = useState('');
  const [turFilter, setTurFilter] = useState(initialTur);
  const viewFromUrl = searchParams.get('gorunum');
  const [crmView, setCrmView] = useState(() => firmaGorunumu(viewFromUrl, crmMode));
  useEffect(() => { setCrmView(firmaGorunumu(viewFromUrl, crmMode)); }, [viewFromUrl, crmMode]);
  const [activityFilter, setActivityFilter] = useState('');
  const [crmFilters, setCrmFilters] = useState({ country: '', source: '', profile: '', contactStatus: '' });
  const [selectMode, setSelectMode] = useState(() => searchParams.has('tamamla'));
  const [enrichmentMode, setEnrichmentMode] = useState<'search' | 'import' | null>(() => searchParams.has('is') || searchParams.has('bilgi') || searchParams.has('tamamla') ? 'search' : null);
  const [selectedCompanies, setSelectedCompanies] = useState<string[]>(() => searchParams.get('tamamla') ? [searchParams.get('tamamla')!] : []);
  const [lookupCustoms] = useBatchCompanyCustomsMutation();
  const [customsBusy, setCustomsBusy] = useState(false);
  const [customsSummary, setCustomsSummary] = useState('');
  async function bulkCustomsLookup() {
    setCustomsBusy(true);
    setCustomsSummary('');
    const counts = { matched: 0, review: 0, not_found: 0, failed: 0 };
    try {
      for (let index = 0; index < selectedCompanies.length; index += 5) {
        const ids = selectedCompanies.slice(index, index + 5);
        try {
          const result = await lookupCustoms(ids).unwrap();
          for (const key of Object.keys(counts) as Array<keyof typeof counts>) counts[key] += result.counts[key];
        } catch { counts.failed += ids.length; }
      }
      setCustomsSummary(`${counts.matched} bulundu · ${counts.review} inceleme · ${counts.not_found} sonuçsuz · ${counts.failed} sorgu hatası`);
    } finally { setCustomsBusy(false); }
  }
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<MusteriDto | null>(null);
  const [quickAction, setQuickAction] = useState<{ firm: MusteriDto; type: CompanyQuickAction } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MusteriDto | null>(null);
  const listScroll = useRef(0);
  const companyTrigger = useRef<HTMLElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(() => /^[0-9a-f-]{36}$/i.test(searchParams.get('firma') ?? '') ? searchParams.get('firma') : null);

  function openCompany(id: string) {
    if (crmMode) listScroll.current = window.scrollY;
    else companyTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSelectedId(id);
    if (crmMode) window.scrollTo(0, 0);
  }

  function closeCompany() {
    setSelectedId(null);
    if (searchParams.has('firma')) {
      const next = new URLSearchParams(searchParams.toString());
      next.delete('firma');
      router.replace(next.size ? pathname + '?' + next.toString() : pathname, { scroll: false });
    }
    if (crmMode) requestAnimationFrame(() => window.scrollTo(0, listScroll.current));
  }

  const queryParams = {
    ...(search ? { search } : {}),
    ...(crmMode && activityFilter ? { isActive: activityFilter === 'true' } : {}),
    ...(crmMode ? { tur: 'musteri', crmOzet: true } : turFilter ? { tur: turFilter } : {}),
    ...(crmMode
      ? crmView === 'adaylar' ? { musteriDurumu: 'aday' }
        : crmView === 'musteriler' || crmView === 'aktif_ve_adaylar' ? { gorunum: crmView } : {}
      : { gorunum: crmView === 'adaylar' ? 'adaylar' as const : 'musteriler' as const }),
    limit: 500,
  };
  const { currentData: data, isLoading, isFetching, isError, refetch } = useListMusterilerAdminQuery(
    queryParams, { skip: crmMode && crmView === 'arastirmalar' },
  );
  const [deleteMusteri, deleteState] = useDeleteMusteriAdminMutation();

  const rows = data?.items ?? [];
  const filterLabels = { country: 'Ülke', source: 'Kaynak', profile: 'Profil', contactStatus: 'Temas' } as const;
  const filterKeys = Object.keys(filterLabels) as Array<keyof typeof filterLabels>;
  const items = crmMode ? rows.filter((row) => filterKeys.every((key) => !crmFilters[key] || row.crmOzet?.[key] === crmFilters[key])) : rows;
  const showType = crmView === 'tumu' || crmView === 'aktif_ve_adaylar';
  const showTradeColumns = crmView === 'musteriler';
  const columnCount = 8 + Number(canEnrich) + (showTradeColumns ? 2 : 0);
  const eligible = items.filter(m => m.tur === 'musteri');
  const allSelected = eligible.length > 0 && eligible.every(m => selectedCompanies.includes(m.id));
  const toggleCompany = (id: string) => setSelectedCompanies(ids => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]);
  const selectVisible = () => setSelectedCompanies(allSelected ? [] : eligible.map(m => m.id));
  const changeView = (view: FirmaGorunumu) => {
    setCrmView(view);
    if (view !== 'arastirmalar') setSelectedCompanies([]);
    setSelectMode(false);
    if (!crmMode) setCrmFilters({ country: '', source: '', profile: '', contactStatus: '' });
    setEnrichmentMode(null);
    const next = new URLSearchParams(searchParams.toString()); next.set('gorunum', view);
    for (const key of ['is', 'bilgi', 'tamamla']) next.delete(key);
    router.replace(pathname + '?' + next.toString(), { scroll: false });
  };
  const openEnrichment = () => {
    setEnrichmentMode('search');
  };

  function openCreate() { setEditing(null); setFormOpen(true); }
  function openEdit(m: MusteriDto) { setEditing(m); setFormOpen(true); }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await deleteMusteri(deleteTarget.id).unwrap();
      toast.success(t('admin.erp.common.deleted', { item: t('admin.erp.musteriler.singular') }));
    } catch (err: any) {
      const msg = err?.data?.error?.message;
      const reasons = err?.data?.error?.reasons as string[] | undefined;
      const turkceHata = msg === 'musteri_bagimliligi_var'
        ? `Bu müşteri silinemez: ${reasons?.join(', ') ?? 'ilişkili kayıtlar mevcut'}.`
        : undefined;
      toast.error(turkceHata ?? msg ?? t('admin.erp.common.deleteFailed'));
    } finally {
      setDeleteTarget(null);
    }
  }

  const research = crmMode && crmView === 'arastirmalar';
  const companyTabs: Array<[FirmaGorunumu, string]> = crmMode
    ? [['aktif_ve_adaylar', 'Aktif ve Adaylar'], ['tumu', 'Tümü'], ['musteriler', 'Müşteriler'], ['adaylar', 'Adaylar']]
    : [['musteriler', 'Müşteriler'], ['adaylar', 'Adaylar ve Araştırmalar']];
  const listLoading = isLoading || (isFetching && !data);
  return (
    <>
    {quickAction && <CompanyQuickActions id={quickAction.firm.id} name={quickAction.firm.ad} action={quickAction.type}
      onClose={() => setQuickAction(null)} />}
    {crmMode && selectedId && <CompanyWorkspace key={selectedId} id={selectedId} onBack={closeCompany} onEdit={openEdit} />}
    <div hidden={Boolean(crmMode && selectedId)} className={crmMode ? 'min-w-0 max-w-full space-y-3 rounded-xl bg-[#f5f7f5] p-3 text-slate-900 sm:p-4' : 'min-w-0 max-w-full space-y-4 overflow-x-hidden'}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">
            {research ? 'Araştırmalar' : 'Firmalar'}
          </h1>
          {!research && data && <p className="text-sm text-muted-foreground">
            {crmMode && filterKeys.some((key) => crmFilters[key]) ? items.length : data.total} {crmView === 'adaylar' ? (crmMode ? 'aday' : 'aday ve araştırılan firma') : showType ? 'firma' : 'müşteri'}
          </p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {crmMode && <Button variant="outline" size="sm" onClick={() => changeView(research ? 'tumu' : 'arastirmalar')}>{research ? 'Firmalara dön' : 'Firma araştır'}</Button>}
          {!research && <><Button variant="outline" size="sm" aria-label="Yenile" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCcw className={`size-4${isFetching ? ' animate-spin' : ''}`} />
          </Button>
          {canEnrich && <><Button variant="outline" size="sm" onClick={() => {
            if (crmMode) changeView('arastirmalar');
            setEnrichmentMode('import');
          }}>Excel'den ekle</Button>{crmMode ? (
            <Button size="sm" variant="outline" aria-pressed={selectMode} onClick={() => { setSelectMode(!selectMode); setSelectedCompanies([]); }}>
              {selectMode ? 'Seçimi bitir' : 'Firmaları seç'}
            </Button>
          ) : <Button size="sm" variant="outline" onClick={openEnrichment} disabled={!eligible.length}>Eksik bilgileri doldur</Button>}</>}
          <Button size="sm" onClick={openCreate}>
            <Plus className="mr-1 size-4" /> Yeni firma
          </Button></>}
        </div>
      </div>

      {research ? <div className="space-y-4">
        {canEnrich && <div className="flex flex-wrap gap-2">
          <Button type="button" variant={enrichmentMode ? "outline" : "default"} onClick={() => setEnrichmentMode('import')}>Liste yükle ve incele</Button>
          <Button variant="outline" asChild><Link href="/admin/firma-bulma">Firma Bulma</Link></Button>
        </div>}
        {canEnrich && enrichmentMode && <EnrichmentPanel ids={[]} mode="import"
          onClose={() => setEnrichmentMode(null)} onApplied={() => setSelectedCompanies([])} />}
        {canEnrich && <ResearchSelection initial={selectedCompanies} onOpen={openCompany} />}
        <CrmArastirmaCalismaAlani canImport={canEnrich} onOpen={openCompany} />
      </div> : <>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Firma görünümleri">
        {companyTabs.map(([value, label]) => <Button key={value} size="sm" variant={crmView === value ? 'default' : 'outline'} className={crmMode && crmView === value ? 'bg-[#dce9df] text-[#203e2f] hover:bg-[#cdded2]' : undefined} role="tab" aria-selected={crmView === value} onClick={() => changeView(value)}>{label}</Button>)}
      </div>

      {!crmMode && crmView === 'adaylar' && <SourcePackagePanel canImport={canEnrich} />}
      <div className={crmMode ? 'grid items-center gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(12rem,1.7fr)_repeat(5,minmax(0,1fr))]' : 'flex flex-wrap items-center gap-3'}>
        <div className={crmMode ? 'relative min-w-0 sm:col-span-2 xl:col-span-1' : 'relative max-w-sm flex-1'}>
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            aria-label="Firma ara"
            className="pl-9"
            placeholder={t('admin.erp.musteriler.searchPlaceholder')}
            value={search}
            onChange={(e) => { setSearch(e.target.value); setSelectedCompanies([]); }}
          />
        </div>
        {crmMode && filterKeys.map((key) => {
          const values = [...new Set(
            [crmFilters[key], ...rows.map((firm) => firm.crmOzet?.[key])].filter((value): value is string => Boolean(value)),
          )].sort((a, b) => a.localeCompare(b, 'tr'));
          return (
            <select key={key} aria-label={filterLabels[key]} className="h-9 w-full min-w-0 rounded-md border border-slate-200 bg-white px-2 text-sm text-slate-900"
              value={crmFilters[key]}
              onChange={(event) => { setCrmFilters((current) => ({ ...current, [key]: event.target.value })); setSelectedCompanies([]); }}>
              <option value="">{filterLabels[key]}</option>
              {values.map((value) => <option key={value} value={value}>{key === 'contactStatus' ? contactLabels[value as keyof typeof contactLabels] : value}</option>)}
            </select>
          );
        })}
        {crmMode && (
          <select aria-label="Aktiflik" className="h-9 w-full min-w-0 rounded-md border border-slate-200 bg-white px-2 text-sm text-slate-900"
            value={activityFilter}
            onChange={(event) => { setActivityFilter(event.target.value); setSelectedCompanies([]); }}>
            <option value="">Tüm aktiflik durumları</option>
            <option value="true">Aktif</option>
            <option value="false">Pasif</option>
          </select>
        )}
        {!crmMode && <Select
          value={turFilter || 'all'}
          onValueChange={(v) => { setTurFilter(v === 'all' ? '' : v); setSelectedCompanies([]); }}
        >
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('admin.erp.musteriler.filterAll')}</SelectItem>
            <SelectItem value="musteri">{t('admin.erp.musteriler.types.musteri')}</SelectItem>
            <SelectItem value="tedarikci">{t('admin.erp.musteriler.types.tedarikci')}</SelectItem>
          </SelectContent>
        </Select>}
      </div>

      {canEnrich && (!crmMode || selectMode) && <div className="flex flex-wrap items-center gap-3 rounded-md border bg-muted/[var(--panel-appearance-color-opacity-dc934fe30)] px-3 py-2 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" aria-label="Listedeki müşteri firmalarının tümünü seç" checked={allSelected} disabled={!eligible.length} onChange={selectVisible} className="size-4 accent-primary" />Listedeki {eligible.length} firmayı seç</label>
        <span className="text-muted-foreground">{selectedCompanies.length} firma seçili</span>
        {selectedCompanies.length > 0 && <Button variant="ghost" size="sm" onClick={() => setSelectedCompanies([])}>Seçimi kaldır</Button>}
        {crmMode ? <Button size="sm" variant="outline" onClick={openEnrichment} disabled={!selectedCompanies.length}>Eksik bilgileri doldur</Button> : <span className="text-xs text-muted-foreground">Firma veritabanı → e-posta havuzu → internet</span>}
        {crmMode && <Button size="sm" variant="outline" onClick={() => void bulkCustomsLookup()}
          disabled={!selectedCompanies.length || customsBusy}>{customsBusy ? 'Firmalar sorgulanıyor…' : 'Seçilenlerde gümrük sorgula'}</Button>}
        {crmMode && customsSummary && <p role="status" className="w-full">{customsSummary}</p>}
      </div>}
      {canEnrich && enrichmentMode && (
        <Dialog open onOpenChange={open => { if (!open) setEnrichmentMode(null); }}>
          <DialogContent className="max-h-[min(85vh,740px)] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>{enrichmentMode === 'search' ? 'Eksik bilgileri doldur' : 'Excel’den firma ekle'}</DialogTitle>
              <DialogDescription>{selectedCompanies.length} firma seçili</DialogDescription>
            </DialogHeader>
            <EnrichmentPanel key={enrichmentMode} ids={selectedCompanies} mode={enrichmentMode} onClose={() => setEnrichmentMode(null)} onApplied={() => { setSelectedCompanies([]); refetch(); }} />
          </DialogContent>
        </Dialog>
      )}

      {crmMode ? (
        isError ? <p role="alert" className="text-sm text-destructive">Firmalar yüklenemedi.</p> :
          <CrmFirmaListesi firms={items} loading={listLoading} showType={showType} selection={canEnrich && selectMode} selected={selectedCompanies}
            onToggle={toggleCompany} onOpen={openCompany} onEdit={openEdit} onDelete={setDeleteTarget} onQuickAction={(firm, type) => setQuickAction({ firm, type })} />
      ) : <>
      <div className="grid gap-3 xl:hidden sm:grid-cols-2">
        {isLoading && Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-40" />)}
        {!isLoading && items.length === 0 && <p className="text-sm text-muted-foreground">{t('admin.erp.musteriler.notFound')}</p>}
        {!isLoading && items.map((m) => <article key={m.id} className="min-w-0 rounded-md border bg-card p-3 shadow-sm">
          <div className="flex min-w-0 items-start justify-between gap-2">
            <div className="flex min-w-0 items-start gap-2">{canEnrich && <input type="checkbox" aria-label={`${m.ad} firmasını seç`} checked={selectedCompanies.includes(m.id)} disabled={m.tur !== 'musteri'} onChange={() => toggleCompany(m.id)} className="mt-1 size-4 shrink-0 accent-primary" />}<div className="min-w-0"><h2 className="break-words font-semibold">{m.ad}</h2><p className="break-all font-mono text-xs text-muted-foreground">Firma ID: {m.kod}</p></div></div>
            <Badge variant={m.musteriDurumu === 'aday' ? 'outline' : m.tur === 'tedarikci' ? 'secondary' : 'default'} className="shrink-0">{m.musteriDurumu === 'aday' ? 'Aday' : m.musteriDurumu === 'pasif' ? 'Pasif firma' : t(`admin.erp.musteriler.types.${m.tur}`)}</Badge>
          </div>
          <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
            <dt className="text-muted-foreground">İlgili kişi</dt><dd className="min-w-0 break-words">{m.ilgiliKisi ?? '—'}</dd>
            <dt className="text-muted-foreground">Telefon</dt><dd className="min-w-0 break-all">{m.telefon ?? '—'}</dd>
            <dt className="text-muted-foreground">E-posta</dt><dd className="min-w-0 break-all">{m.email ?? '—'}</dd>
            <dt className="text-muted-foreground">Web sitesi</dt><dd className="min-w-0 break-all">{m.websiteUrl ? <a href={m.websiteUrl} target="_blank" rel="noreferrer" className="text-primary underline">{formatHost(m.websiteUrl)}</a> : '—'}</dd>
            {m.musteriDurumu !== 'aday' && <><dt className="text-muted-foreground">Bayi segmenti</dt><dd className="min-w-0 break-words">{m.bayiSegment ? t(`admin.erp.musteriler.segments.${m.bayiSegment}`) : '—'}</dd>
            <dt className="text-muted-foreground">İskonto</dt><dd>{m.iskonto > 0 ? `%${m.iskonto}` : '—'}</dd></>}
          </dl>
          <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">
            <Button variant="outline" size="sm" onClick={() => openCompany(m.id)}><Eye className="mr-1 size-4" />Detay</Button>
            <Button variant="outline" size="sm" onClick={() => openEdit(m)}><Pencil className="mr-1 size-4" />Düzenle</Button>
            <Button variant="outline" size="sm" className="text-destructive" onClick={() => setDeleteTarget(m)}><Trash2 className="mr-1 size-4" />Sil</Button>
          </div>
        </article>)}
      </div>
      <div className="hidden w-full min-w-0 max-w-full overflow-x-auto rounded-md border xl:block">
        <Table className="table-fixed">
          <colgroup>{canEnrich && <col className="w-[var(--panel-appearance-w-461a6b36b)]" />}<col className="w-[var(--panel-appearance-w-23ec5e7f2)]" /><col className="w-[var(--panel-appearance-w-d9d689c78)]" /><col className="w-[var(--panel-appearance-w-011fbf3ab)]" /><col className="w-[var(--panel-appearance-w-f9c014bef)]" /><col className="w-[var(--panel-appearance-w-3ccce1f4d)]" /><col className="w-[var(--panel-appearance-w-1137d6133)]" /><col className="w-[var(--panel-appearance-w-f9c014bef)]" />{showTradeColumns && <><col className="w-[var(--panel-appearance-w-23ec5e7f2)]" /><col className="w-[var(--panel-appearance-w-d9d689c78)]" /></>}<col className="w-[var(--panel-appearance-w-7f147472f)]" /></colgroup>
          <TableHeader>
            <TableRow>
              {canEnrich && <TableHead><span className="sr-only">Firma seçimi</span></TableHead>}
              <TableHead>Firma ID</TableHead>
              <TableHead>Durum</TableHead>
              <TableHead>{t('admin.erp.musteriler.columns.ad')}</TableHead>
              <TableHead>{t('admin.erp.musteriler.columns.ilgiliKisi')}</TableHead>
              <TableHead>{t('admin.erp.musteriler.columns.telefon')}</TableHead>
              <TableHead>{t('admin.erp.musteriler.columns.email')}</TableHead>
              <TableHead>{t('admin.erp.musteriler.columns.website')}</TableHead>
              {showTradeColumns && <><TableHead className="whitespace-normal leading-tight">{t('admin.erp.musteriler.columns.bayiSegment')}</TableHead>
              <TableHead className="text-right">{t('admin.erp.musteriler.columns.iskonto')}</TableHead></>}
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && Array.from({ length: 5 }).map((_, i) => (
              <TableRow key={i}>
                {Array.from({ length: columnCount }).map((__, j) => (
                  <TableCell key={j}><Skeleton className="h-4 w-full" /></TableCell>
                ))}
              </TableRow>
            ))}

            {!isLoading && items.length === 0 && (
              <TableRow>
                <TableCell colSpan={columnCount} className="py-10 text-center text-sm text-muted-foreground">
                  {t('admin.erp.musteriler.notFound')}
                </TableCell>
              </TableRow>
            )}

            {!isLoading && items.map((m) => (
              <TableRow key={m.id} data-state={selectedCompanies.includes(m.id) ? "selected" : undefined}>
                {canEnrich && <TableCell><input type="checkbox" aria-label={`${m.ad} firmasını seç`} checked={selectedCompanies.includes(m.id)} disabled={m.tur !== 'musteri'} onChange={() => toggleCompany(m.id)} className="size-4 accent-primary" /></TableCell>}
                <TableCell className="break-all whitespace-normal font-mono text-xs">{m.kod}</TableCell>
                <TableCell>
                  <Badge variant={m.musteriDurumu === 'aday' ? 'outline' : m.tur === 'tedarikci' ? 'secondary' : 'default'} className={m.musteriDurumu === 'aday' ? 'border-amber-400 bg-amber-50 text-amber-700' : ''}>
                    {m.musteriDurumu === 'aday' ? 'Aday' : m.musteriDurumu === 'pasif' ? 'Pasif firma' : t(`admin.erp.musteriler.types.${m.tur}`)}
                  </Badge>
                </TableCell>
                <TableCell className="break-words whitespace-normal font-medium">{m.ad}</TableCell>
                <TableCell className="break-words whitespace-normal">{m.ilgiliKisi ?? '—'}</TableCell>
                <TableCell className="break-all whitespace-normal">{m.telefon ?? '—'}</TableCell>
                <TableCell className="break-all whitespace-normal">{m.email ?? '—'}</TableCell>
                <TableCell className="break-all whitespace-normal">
                  {m.websiteUrl ? (
                    <a className="text-primary hover:underline" href={m.websiteUrl} target="_blank" rel="noreferrer">
                      {formatHost(m.websiteUrl)}
                    </a>
                  ) : '—'}
                </TableCell>
                {showTradeColumns && <><TableCell className="break-words whitespace-normal">
                  {m.bayiSegment ? (
                    <Badge variant="outline">{t(`admin.erp.musteriler.segments.${m.bayiSegment}`)}</Badge>
                  ) : '—'}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {m.iskonto > 0 ? `%${m.iskonto}` : '—'}
                </TableCell></>}
                <TableCell>
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="icon-sm" aria-label={`${m.ad} detayını aç`} onClick={() => openCompany(m.id)}><Eye className="size-4" /></Button>
                    <Button variant="ghost" size="icon-sm" aria-label={`${m.ad} düzenle`} onClick={() => openEdit(m)}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`${m.ad} sil`}
                      className="text-destructive hover:text-destructive"
                      onClick={() => setDeleteTarget(m)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      </>}
      </>}
      <MusteriForm open={formOpen} onClose={() => setFormOpen(false)} musteri={editing} crmMode={crmMode} onOpenCompany={crmMode ? openCompany : undefined} />

      {!crmMode && <Sheet open={Boolean(selectedId)} onOpenChange={(open) => { if (!open) closeCompany(); }}>
        <SheetContent aria-describedby={undefined} returnFocus={() => companyTrigger.current}>
          <SheetTitle className="sr-only">Firma 360 detayı</SheetTitle>
          {selectedId && <SheetBody><MusteriDetayClient id={selectedId} embedded /></SheetBody>}
        </SheetContent>
      </Sheet>}

      <AlertDialog open={!!deleteTarget} onOpenChange={(v) => !v && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('admin.erp.musteriler.deleteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('admin.erp.common.deleteDescriptionIrreversible', { name: deleteTarget?.ad ?? '' })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('admin.common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={deleteState.isLoading}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/[var(--panel-appearance-color-opacity-883caeb7c)]"
            >
              {deleteState.isLoading ? t('admin.erp.common.deleting') : t('admin.common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
    </>
  );
}
