'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  Plus,
  RefreshCcw,
  Search,
  Trash2,
  Pencil,
  Loader2,
  LayoutGrid,
  List,
  Folder,
  Download,
  CheckSquare,
  Square,
} from 'lucide-react';

import { cn } from '@/lib/utils';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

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

import type { StorageAsset, StorageListQuery } from '@/integrations/shared';
import {
  useListAssetsAdminQuery,
  useDeleteAssetAdminMutation,
  useBulkDeleteAssetsAdminMutation,
  useListFoldersAdminQuery,
} from '@/integrations/hooks';
import { useAdminT } from '@/app/(main)/admin/_components/common/useAdminT';

import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { storageFileUrl, StorageFilePreview, StorageThumbnail } from './storage-preview';

const PAGE_SIZE = 30;
const EMPTY_ASSETS: StorageAsset[] = [];
type ViewMode = 'list' | 'grid';

type Filters = {
  search: string;
  bucket: string;
  folder: string;
  mime: string;
};

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
}

function fmtDate(val: string | null | undefined) {
  if (!val) return '-';
  try {
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleString('tr-TR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(val);
  }
}

export default function AdminStorageClient() {
  const router = useRouter();
  const t = useAdminT('admin.storage');

  function getErrMsg(e: unknown): string {
    const anyErr = e as any;
    return (
      anyErr?.data?.error?.message ||
      anyErr?.data?.message ||
      anyErr?.message ||
      t('errorFallback')
    );
  }

  const [filters, setFilters] = React.useState<Filters>({
    search: '',
    bucket: 'all',
    folder: 'all',
    mime: 'all',
  });

  const [view, setView] = React.useState<ViewMode>('list');
  const [page, setPage] = React.useState(1);
  const [preview, setPreview] = React.useState<StorageAsset | null>(null);
  const previewTrigger = React.useRef<HTMLButtonElement | null>(null);
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());

  // Build query params
  const queryParams = React.useMemo((): StorageListQuery => {
    return {
      q: filters.search || undefined,
      bucket: filters.bucket !== 'all' ? filters.bucket : undefined,
      folder: filters.folder !== 'all' ? filters.folder : undefined,
      mime: filters.mime !== 'all' ? filters.mime : undefined,
      sort: 'created_at',
      order: 'desc',
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    };
  }, [filters, page]);

  // RTK Query
  const {
    currentData: result,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useListAssetsAdminQuery(queryParams);

  const { data: folders = [] } = useListFoldersAdminQuery();

  const [deleteAsset] = useDeleteAssetAdminMutation();
  const [bulkDeleteAssets] = useBulkDeleteAssetsAdminMutation();

  const items = result?.items ?? EMPTY_ASSETS;
  const total = result?.total || 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  React.useEffect(() => {
    if (result && page > pageCount) setPage(pageCount);
  }, [page, pageCount, result]);

  // Delete dialog state
  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false);
  const [itemToDelete, setItemToDelete] = React.useState<StorageAsset | null>(null);

  const updateFilter = <K extends keyof Filters>(key: K, value: Filters[K]) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setSelectedIds(new Set());
    setPage(1);
  };

  function changePage(next: number) {
    setSelectedIds(new Set());
    setPage(next);
  }

  function openPreview(item: StorageAsset, trigger: HTMLButtonElement) {
    previewTrigger.current = trigger;
    setPreview(item);
  }

  const handleSelectAll = () => {
    if (items.every((item) => selectedIds.has(item.id))) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((item) => item.id)));
    }
  };

  const handleSelectItem = (id: string) => {
    const newSelected = new Set(selectedIds);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setSelectedIds(newSelected);
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) {
      toast.error(t('list.selectFileError'));
      return;
    }

    try {
      await bulkDeleteAssets({ ids: Array.from(selectedIds) }).unwrap();
      toast.success(t('list.filesDeleted', { count: selectedIds.size }));
      setSelectedIds(new Set());
      refetch();
    } catch (err) {
      toast.error(getErrMsg(err));
    }
  };

  const handleEdit = (item: StorageAsset) => {
    router.push(`/admin/storage/${item.id}`);
  };

  const handleDeleteClick = (item: StorageAsset) => {
    setItemToDelete(item);
    setDeleteDialogOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!itemToDelete) return;

    try {
      await deleteAsset({ id: itemToDelete.id }).unwrap();
      toast.success(t('list.fileDeleted'));
      setDeleteDialogOpen(false);
      setItemToDelete(null);
      setSelectedIds((current) => {
        const next = new Set(current);
        next.delete(itemToDelete.id);
        return next;
      });
      refetch();
    } catch (err) {
      toast.error(getErrMsg(err));
    }
  };

  const busy = isLoading || (isFetching && !result);
  const hasSelection = selectedIds.size > 0;

  // Unique buckets from items
  const buckets = React.useMemo(() => {
    const set = new Set(items.map((item) => item.bucket).filter(Boolean));
    if (filters.bucket !== 'all') set.add(filters.bucket);
    return Array.from(set);
  }, [filters.bucket, items]);

  const allSelected = items.length > 0 && items.every((item) => selectedIds.has(item.id));

  function renderSelection(item: StorageAsset) {
    const selected = selectedIds.has(item.id);
    return (
      <Button
        variant="ghost" size="icon-sm"
        aria-label={t('list.selectFile', { name: item.name })}
        aria-pressed={selected}
        onClick={() => handleSelectItem(item.id)}
      >
        {selected ? <CheckSquare className="size-4" /> : <Square className="size-4" />}
      </Button>
    );
  }

  function renderActions(item: StorageAsset) {
    return (
      <div className="flex items-center justify-end gap-0.5">
        <Button variant="ghost" size="icon-sm" asChild>
          <a href={storageFileUrl(item)} download={item.name} target="_blank" rel="noopener noreferrer" aria-label={t('list.downloadTitle')} title={t('list.downloadTitle')}>
            <Download className="size-4" />
          </a>
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label={t('list.editButton')} title={t('list.editButton')} onClick={() => handleEdit(item)}>
          <Pencil className="size-4" />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label={t('list.deleteButton')} title={t('list.deleteButton')} onClick={() => handleDeleteClick(item)}>
          <Trash2 className="size-4" />
        </Button>
      </div>
    );
  }

  return (
    <>
      <div className="space-y-6">
        {/* Header */}
        <Card>
          <CardHeader>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1.5">
                <h1 className="text-lg font-semibold">{t('list.title')}</h1>
                <CardDescription>
                  {t('list.description')}
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                {hasSelection && (
                  <Button
                    variant="destructive"
                    onClick={handleBulkDelete}
                    disabled={busy}
                    className="gap-2"
                  >
                    <Trash2 className="size-4" />
                    {t('list.deleteSelected', { count: selectedIds.size })}
                  </Button>
                )}
                <Button
                  onClick={() => router.push('/admin/storage/new')}
                  disabled={busy}
                  className="gap-2"
                >
                  <Plus className="size-4" />
                  {t('list.uploadButton')}
                </Button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {/* Filters */}
            <div className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_auto]">
              {/* Search */}
              <div className="min-w-0 space-y-2 sm:col-span-2 xl:col-span-1">
                <Label htmlFor="search" className="text-sm">
                  {t('list.searchLabel')}
                </Label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="search"
                    type="search"
                    placeholder={t('list.searchPlaceholder')}
                    value={filters.search}
                    onChange={(e) => updateFilter('search', e.target.value)}
                    className="pl-9"
                  />
                </div>
              </div>

              {/* Bucket */}
              <div className="space-y-2">
                <Label htmlFor="bucket" className="text-sm">
                  {t('list.bucketLabel')}
                </Label>
                <Select
                  value={filters.bucket}
                  onValueChange={(value) => updateFilter('bucket', value)}
                  disabled={busy}
                >
                  <SelectTrigger id="bucket" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t('list.allOption')}</SelectItem>
                    {buckets.map((b) => (
                      <SelectItem key={b} value={b}>
                        {b}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Folder */}
              <div className="space-y-2">
                <Label htmlFor="folder" className="text-sm">
                  <div className="flex items-center gap-1.5">
                    <Folder className="size-3.5" />
                    {t('list.folderLabel')}
                  </div>
                </Label>
                <Select
                  value={filters.folder}
                  onValueChange={(value) => updateFilter('folder', value)}
                  disabled={busy}
                >
                  <SelectTrigger id="folder" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t('list.allOption')}</SelectItem>
                    {folders.filter(Boolean).map((f) => (
                      <SelectItem key={f} value={f}>
                        {f}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {/* MIME Filter */}
              <div className="space-y-2">
                <Label htmlFor="mime" className="text-sm">
                  {t('list.fileTypeLabel')}
                </Label>
                <Select
                  value={filters.mime}
                  onValueChange={(value) => updateFilter('mime', value)}
                  disabled={busy}
                >
                  <SelectTrigger id="mime" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t('list.allOption')}</SelectItem>
                    <SelectItem value="image/">{t('list.imageType')}</SelectItem>
                    <SelectItem value="video/">{t('list.videoType')}</SelectItem>
                    <SelectItem value="audio/">{t('list.audioType')}</SelectItem>
                    <SelectItem value="application/pdf">{t('list.pdfType')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-end">
                <Button
                  variant="outline"
                  onClick={() => refetch()}
                  disabled={busy}
                  className="gap-2"
                >
                  <RefreshCcw
                    className={cn('size-4', isFetching && 'animate-spin')}
                  />
                  {t('list.refreshButton')}
                </Button>
              </div>
            </div>

            {/* Info */}
            <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
              <span>
                {t('list.totalFiles', { total })}
                {hasSelection && ` • ${t('list.selectedCount', { count: selectedIds.size })}`}
              </span>
              {isFetching && (
                <div className="flex items-center gap-2">
                  <Loader2 className="size-4 animate-spin" />
                  <span>{t('list.loading')}</span>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <ToggleGroup
            type="single" variant="outline" size="sm" value={view}
            aria-label={t('list.viewMode')}
            onValueChange={(value) => { if (value === 'grid' || value === 'list') setView(value); }}
          >
            <ToggleGroupItem value="list"><List className="size-4" /> {t('list.listView')}</ToggleGroupItem>
            <ToggleGroupItem value="grid"><LayoutGrid className="size-4" /> {t('list.gridView')}</ToggleGroupItem>
          </ToggleGroup>
          <Button variant="ghost" size="sm" disabled={busy || !items.length} aria-pressed={allSelected} onClick={handleSelectAll}>
            {allSelected ? <CheckSquare className="size-4" /> : <Square className="size-4" />}
            {t('list.selectVisible')}
          </Button>
        </div>

        {isError || busy || !items.length ? (
          <div className="rounded-xl border bg-card px-4 py-12 text-center text-sm text-muted-foreground" role={isError ? 'alert' : 'status'}>
            {t(isError ? 'list.loadError' : busy ? 'list.loading' : 'list.noFiles')}
          </div>
        ) : view === 'list' ? (
          <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
            <Table className="table-fixed">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10"><span className="sr-only">{t('list.selectVisible')}</span></TableHead>
                  <TableHead>{t('list.fileColumn')}</TableHead>
                  <TableHead className="hidden w-28 md:table-cell">{t('list.bucketColumn')}</TableHead>
                  <TableHead className="hidden w-32 lg:table-cell">{t('list.folderColumn')}</TableHead>
                  <TableHead className="hidden w-24 text-right sm:table-cell">{t('list.sizeColumn')}</TableHead>
                  <TableHead className="hidden w-36 xl:table-cell">{t('list.dateColumn')}</TableHead>
                  <TableHead className="w-28 text-right">{t('list.actionsColumn')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.id} data-state={selectedIds.has(item.id) ? 'selected' : undefined}>
                    <TableCell className="p-0 pl-1">{renderSelection(item)}</TableCell>
                    <TableCell>
                      <button
                        type="button" aria-haspopup="dialog" aria-label={t('list.previewFile', { name: item.name })}
                        onClick={(event) => openPreview(item, event.currentTarget)}
                        className="flex w-full min-w-0 items-center gap-2 rounded text-left hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
                          <StorageThumbnail key={item.url} item={item} />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate font-medium" title={item.name}>{item.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">{item.mime.split('/')[1] || item.mime} · {formatBytes(item.size)}</span>
                        </span>
                      </button>
                    </TableCell>
                    <TableCell className="hidden truncate md:table-cell"><Badge variant="outline">{item.bucket}</Badge></TableCell>
                    <TableCell className="hidden truncate text-muted-foreground lg:table-cell">{item.folder || t('list.rootFolder')}</TableCell>
                    <TableCell className="hidden text-right sm:table-cell">{formatBytes(item.size)}</TableCell>
                    <TableCell className="hidden text-muted-foreground xl:table-cell">{fmtDate(item.created_at)}</TableCell>
                    <TableCell className="px-1">{renderActions(item)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <ul className="grid gap-3 min-[380px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
            {items.map((item) => (
              <li key={item.id} className={cn('relative min-w-0 overflow-hidden rounded-xl border bg-card', selectedIds.has(item.id) && 'border-primary ring-1 ring-primary')}>
                <button
                  type="button" aria-haspopup="dialog" aria-label={t('list.previewFile', { name: item.name })}
                  className="group block w-full min-w-0 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                  onClick={(event) => openPreview(item, event.currentTarget)}
                >
                  <span className="flex aspect-[4/3] items-center justify-center overflow-hidden bg-muted/70 p-2 transition-colors group-hover:bg-muted">
                    <StorageThumbnail key={item.url} item={item} />
                  </span>
                  <span className="block min-w-0 px-3 pt-3">
                    <span className="block truncate text-sm font-semibold group-hover:text-primary" title={item.name}>{item.name}</span>
                    <span className="mt-1 block truncate text-xs text-muted-foreground">{item.mime.split('/')[1] || item.mime} · {formatBytes(item.size)}</span>
                  </span>
                </button>
                <span className="absolute top-2 left-2 rounded-md border bg-card">{renderSelection(item)}</span>
                <div className="flex flex-wrap items-center justify-between gap-1 px-2 py-2">
                  <Badge className="max-w-full truncate" variant="outline">{item.folder || item.bucket}</Badge>
                  {renderActions(item)}
                </div>
              </li>
            ))}
          </ul>
        )}

        {result && pageCount > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">{t('list.pageNumber', { page, pageCount })}</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1 || isFetching} onClick={() => changePage(page - 1)}>{t('list.previousPage')}</Button>
              <Button variant="outline" size="sm" disabled={page >= pageCount || isFetching} onClick={() => changePage(page + 1)}>{t('list.nextPage')}</Button>
            </div>
          </div>
        )}
      </div>

      <Sheet open={!!preview} onOpenChange={(open) => { if (!open) setPreview(null); }}>
        <SheetContent returnFocus={() => previewTrigger.current}>
          <SheetHeader>
            <SheetTitle>{preview?.name ?? t('detail.previewTitle')}</SheetTitle>
            <SheetDescription>
              {preview ? `${preview.mime.split('/')[1] || preview.mime} · ${formatBytes(preview.size)} · ${preview.folder || preview.bucket}` : t('detail.previewTitle')}
            </SheetDescription>
          </SheetHeader>
          {preview && <SheetBody><StorageFilePreview key={preview.id} item={preview} /></SheetBody>}
        </SheetContent>
      </Sheet>

      {/* Delete Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('list.deleteConfirmTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('list.deleteConfirmDescription', { name: itemToDelete?.name || t('list.defaultFileName') })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('list.cancelButton')}</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteConfirm}>{t('list.deleteButton')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
