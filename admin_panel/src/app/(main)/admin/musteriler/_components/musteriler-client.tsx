'use client';

// =============================================================
// FILE: src/app/(main)/admin/musteriler/_components/musteriler-client.tsx
// Paspas ERP — Müşteriler liste sayfası
// =============================================================

import dynamic from 'next/dynamic';
import { useRef, useState, useEffect } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useStatusQuery } from '@/integrations/hooks';
import { normalizeMeFromStatus } from '@/integrations/shared';
const EnrichmentPanel = dynamic(() => import('./enrichment-panel'));
import { Plus, RefreshCcw, Pencil, Trash2, Search, Eye, X } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useLocaleContext } from '@/i18n/LocaleProvider';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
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

import {
  useListMusterilerAdminQuery,
  useDeleteMusteriAdminMutation,
} from '@/integrations/endpoints/admin/erp/musteriler_admin.endpoints';
import type { MusteriDto } from '@/integrations/shared/erp/musteriler.types';
import MusteriForm from './musteri-form';
import CompanyWorkspace from '../../crm/company-workspace';
import SourcePackagePanel from '../../crm/source-package-panel';
import MusteriDetayClient from '../[id]/_components/musteri-detay-client';

function formatHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url.replace(/^https?:\/\//, '').replace(/^www\./, '');
  }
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
  const [crmView, setCrmView] = useState<'musteriler'|'adaylar'>(() => { const view = searchParams.get('gorunum'); return (!view && crmMode) || view === 'adaylar' || view === 'arastirmalar' ? 'adaylar' : 'musteriler'; });
  useEffect(() => { const view = searchParams.get('gorunum'); setCrmView((!view && crmMode) || view === 'adaylar' || view === 'arastirmalar' ? 'adaylar' : 'musteriler'); }, [searchParams, crmMode]);
  const [enrichmentMode, setEnrichmentMode] = useState<'search' | 'import' | null>(() => searchParams.has('is') || searchParams.has('bilgi') || searchParams.has('tamamla') ? 'search' : null);
  const [selectedCompanies, setSelectedCompanies] = useState<string[]>(() => searchParams.get('tamamla') ? [searchParams.get('tamamla')!] : []);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<MusteriDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MusteriDto | null>(null);
  const listScroll = useRef(0);
  const [selectedId, setSelectedId] = useState<string | null>(() => /^[0-9a-f-]{36}$/i.test(searchParams.get('firma') ?? '') ? searchParams.get('firma') : null);

  function openCompany(id: string) {
    if (crmMode) listScroll.current = window.scrollY;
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
    requestAnimationFrame(() => window.scrollTo(0, listScroll.current));
  }

  const queryParams = {
    ...(search ? { search } : {}),
    ...(turFilter ? { tur: turFilter } : {}),
    gorunum: crmView,
    limit: 500,
  };
  const { data, isLoading, isFetching, refetch } = useListMusterilerAdminQuery(
    Object.keys(queryParams).length > 0 ? queryParams : undefined,
  );
  const [deleteMusteri, deleteState] = useDeleteMusteriAdminMutation();

  const items = data?.items ?? [];
  const showTradeColumns = crmView === 'musteriler';
  const columnCount = 8 + Number(canEnrich) + (showTradeColumns ? 2 : 0);
  const eligible = items.filter(m => m.tur === 'musteri');
  const allSelected = eligible.length > 0 && eligible.every(m => selectedCompanies.includes(m.id));
  const toggleCompany = (id: string) => setSelectedCompanies(ids => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]);
  const selectVisible = () => setSelectedCompanies(allSelected ? [] : eligible.map(m => m.id));
  const changeView = (view: 'musteriler' | 'adaylar') => {
    setCrmView(view); setSelectedCompanies([]); setEnrichmentMode(null);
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

  return (
    <>
    {crmMode && selectedId && <CompanyWorkspace key={selectedId} id={selectedId} onBack={closeCompany} />}
    <div hidden={Boolean(crmMode && selectedId)} className="min-w-0 max-w-full space-y-4 overflow-x-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">
            Firmalar
          </h1>
          <p className="text-sm text-muted-foreground">
            {data?.total ?? 0} {crmView === 'adaylar' ? 'aday ve araştırılan firma' : 'müşteri'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCcw className={`size-4${isFetching ? ' animate-spin' : ''}`} />
          </Button>
          {canEnrich && <><Button variant="outline" size="sm" onClick={() => setEnrichmentMode('import')}>Excel'den ekle</Button><Button size="sm" variant='outline' onClick={openEnrichment} disabled={!eligible.length}>Eksik bilgileri doldur</Button></>}
          <Button size="sm" onClick={openCreate}>
            <Plus className="mr-1 size-4" /> Yeni firma
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Firma görünümleri">
        {([['musteriler','Müşteriler'],['adaylar','Adaylar ve Araştırmalar']] as const).map(([value,label]) => <Button key={value} size="sm" variant={crmView===value?'default':'outline'} role="tab" aria-selected={crmView===value} onClick={()=>changeView(value)}>{label}</Button>)}
      </div>

      {crmView === 'adaylar' && <SourcePackagePanel canImport={canEnrich} />}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative max-w-sm flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder={t('admin.erp.musteriler.searchPlaceholder')}
            value={search}
            onChange={(e) => { setSearch(e.target.value); setSelectedCompanies([]); }}
          />
        </div>
        <Select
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
        </Select>
      </div>

      {canEnrich && <div className="flex flex-wrap items-center gap-3 rounded-md border bg-muted/[var(--panel-appearance-color-opacity-dc934fe30)] px-3 py-2 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" aria-label="Listedeki müşteri firmalarının tümünü seç" checked={allSelected} disabled={!eligible.length} onChange={selectVisible} className="size-4 accent-primary" />Listedeki {eligible.length} firmayı seç</label>
        <span className="text-muted-foreground">{selectedCompanies.length} firma seçili</span>
        {selectedCompanies.length > 0 && <Button variant="ghost" size="sm" onClick={() => setSelectedCompanies([])}>Seçimi kaldır</Button>}
        <span className="text-xs text-muted-foreground">Firma veritabanı → e-posta havuzu → internet</span>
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

      <MusteriForm open={formOpen} onClose={() => setFormOpen(false)} musteri={editing} />

      {!crmMode && selectedId && <div className="fixed inset-0 z-[90] bg-slate-950/[var(--panel-appearance-color-opacity-28fdae8de)]" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedId(null); }}><aside role="dialog" aria-modal="true" aria-label="Firma 360 detayı" className="absolute inset-y-0 right-0 w-full max-w-[var(--panel-appearance-max-w-3c719bbe3)] overflow-x-hidden overflow-y-auto bg-slate-50 p-4 shadow-2xl sm:p-6"><div className="mb-4 flex items-center justify-between"><h2 className="text-xl font-black">Firma 360</h2><Button variant="outline" size="icon" onClick={() => setSelectedId(null)} aria-label="Kapat"><X className="size-4"/></Button></div><MusteriDetayClient id={selectedId} embedded /></aside></div>}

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
