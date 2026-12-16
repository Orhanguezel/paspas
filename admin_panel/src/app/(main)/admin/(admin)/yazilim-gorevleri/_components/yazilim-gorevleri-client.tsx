'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Download, ExternalLink, FileSpreadsheet, Image as ImageIcon, MessageSquare,
  Mic, Paperclip, Plus, RefreshCcw, Search, Square, Upload, X,
} from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent, SheetBody, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  useCreateAssetAdminMutation, useCreatePageFeedbackMutation,
  useGetPageFeedbackQuery, useLazyListPageFeedbackQuery, useListPageFeedbackLastAuthorsQuery,
  useListPageFeedbackQuery, useListPageFeedbackWatcherCandidatesQuery, useUpdatePageFeedbackMutation,
} from '@/integrations/hooks';
import type {
  PageFeedbackAttachment, PageFeedbackPriority, PageFeedbackStatus, PageFeedbackThread,
} from '@/integrations/shared';
import { resolveMediaUrl } from '@/lib/media-url';
import { MatiMotionMark } from './mati-motion-mark';
import { attachClipboardImages } from '@/app/(main)/admin/_components/page-feedback/clipboard-images';
import { DeskPanel } from './desk-panel';
import { usePanelBrowserBack } from './use-panel-browser-back';

const PAGE_SIZE = 100;
const EMPTY_ITEMS: PageFeedbackThread[] = [];
const statusIsActive = (status: string) => status !== 'resolved' && status !== 'closed';

function lastMessage(thread: PageFeedbackThread) {
  return thread.comments.findLast((comment) => comment.messageType !== 'system');
}

const COLUMNS: Array<{ status: PageFeedbackStatus; label: string; color: string; header: string }> = [
  { status: 'open', label: 'Açık', color: 'bg-blue-500', header: 'border-[var(--state-info-border)] bg-[var(--state-info-soft)] text-[color:var(--panel-info-soft-ink)]' },
  { status: 'needs_info', label: 'Bilgi Bekliyor', color: 'bg-amber-500', header: 'border-[var(--state-warning-border)] bg-[var(--state-warning-soft)] text-[color:var(--panel-warning-soft-ink)]' },
  { status: 'in_review', label: 'İncelemede', color: 'bg-blue-500', header: 'border-[var(--state-info-border)] bg-[var(--state-info-soft)] text-[color:var(--panel-info-soft-ink)]' },
  { status: 'planned', label: 'Planlandı', color: 'bg-blue-500', header: 'border-[var(--state-info-border)] bg-[var(--state-info-soft)] text-[color:var(--panel-info-soft-ink)]' },
  { status: 'resolved', label: 'Çözüldü', color: 'bg-emerald-500', header: 'border-[var(--state-success-border)] bg-[var(--state-success-soft)] text-[color:var(--panel-success-soft-ink)]' },
  { status: 'closed', label: 'Kapandı', color: 'bg-slate-500', header: 'border-border bg-muted text-muted-foreground' },
];

function moduleName(thread: PageFeedbackThread) {
  return thread.pageTitle?.trim()
    || thread.pagePath.split('?')[0]?.split('/').filter(Boolean).at(-1)?.replaceAll('-', ' ')
    || 'Genel';
}

function sourceLabel(thread: PageFeedbackThread) {
  return thread.sourceApp === 'promats-web' ? 'Promats Web' : 'Paspas ERP';
}

function relatedUrl(thread: PageFeedbackThread) {
  const pagePath = thread.pagePath.split('::')[0] || '/';
  if (/^https?:\/\//i.test(pagePath)) return pagePath;
  if (thread.sourceApp === 'paspas') return pagePath;
  if (pagePath.startsWith('/promats')) return pagePath;
  if (pagePath.startsWith('/admin')) return '/admin/web-sayfasi';
  return `/promats${pagePath.startsWith('/') ? pagePath : `/${pagePath}`}`;
}

const STATUS_ALIASES: Record<string, PageFeedbackStatus> = {
  açık: 'open', acik: 'open', open: 'open',
  'bilgi bekliyor': 'needs_info', needs_info: 'needs_info',
  incelemede: 'in_review', in_review: 'in_review',
  planlandı: 'planned', planlandi: 'planned', planned: 'planned',
  çözüldü: 'resolved', cozuldu: 'resolved', resolved: 'resolved',
  kapandı: 'closed', kapandi: 'closed', closed: 'closed',
};

const PRIORITY_ALIASES: Record<string, PageFeedbackPriority> = {
  düşük: 'low', dusuk: 'low', low: 'low',
  normal: 'normal',
  yüksek: 'high', yuksek: 'high', high: 'high',
  kritik: 'critical', critical: 'critical',
};

function attachmentFromUrl(url: string, index: number): PageFeedbackAttachment {
  const clean = url.trim();
  const name = clean.split('/').pop()?.split('?')[0] || `ek-${index + 1}`;
  const lower = name.toLowerCase();
  const mime = /\.(png|jpe?g|gif|webp|svg)$/.test(lower)
    ? `image/${lower.endsWith('svg') ? 'svg+xml' : lower.endsWith('jpg') || lower.endsWith('jpeg') ? 'jpeg' : lower.split('.').pop()}`
    : /\.(mp3|wav|ogg|webm)$/.test(lower)
      ? `audio/${lower.split('.').pop()}`
      : 'application/octet-stream';
  return { assetId: crypto.randomUUID(), url: clean, name, mime, size: 0 };
}

export default function YazilimGorevleriClient() {
  const searchParams = useSearchParams();
  const authors = useListPageFeedbackLastAuthorsQuery();
  const candidates = useListPageFeedbackWatcherCandidatesQuery();
  const [fetchExportPage] = useLazyListPageFeedbackQuery();
  const [update] = useUpdatePageFeedbackMutation();
  const [create] = useCreatePageFeedbackMutation();
  const [uploadAsset] = useCreateAssetAdminMutation();
  const [selectedId, setSelectedId] = useState<string>();
  const [dragging, setDragging] = useState<string>();
  const draggingIdRef = useRef<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [pagePath, setPagePath] = useState('');
  const [pageTitle, setPageTitle] = useState('');
  const [sourceApp, setSourceApp] = useState<'paspas' | 'promats-web'>('promats-web');
  const [priority, setPriority] = useState<PageFeedbackPriority>('normal');
  const [files, setFiles] = useState<File[]>([]);
  const importRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recorderStreamRef = useRef<MediaStream | null>(null);
  const recorderChunksRef = useRef<Blob[]>([]);
  const [recording, setRecording] = useState(false);
  const [view, setView] = useState<'chat' | 'tasks' | 'releases'>('tasks');
  const [layout, setLayout] = useState<'board' | 'list'>('board');
  const [query, setQuery] = useState('');
  const [pathQuery, setPathQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<PageFeedbackStatus | 'all' | 'active'>('active');
  const [recentOnly, setRecentOnly] = useState(false);
  const [phaseFilter, setPhaseFilter] = useState<'all' | 'completed' | 'ongoing' | 'approval' | 'unclassified'>('all');
  const [actionFilter, setActionFilter] = useState<'all' | 'biz' | 'talep_sahibi' | 'baska' | 'kimse' | 'unclassified'>('all');
  const [releaseQuery, setReleaseQuery] = useState('');
  const [watching, setWatching] = useState(false);
  const [needsDeveloper, setNeedsDeveloper] = useState(false);
  const [assignee, setAssignee] = useState('');
  const [lastAuthor, setLastAuthor] = useState('');
  const [page, setPage] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [search, setSearch] = useState({ query: '', path: '', release: '' });
  const activeOnly = view === 'tasks' && statusFilter === 'active';
  const status = statusFilter === 'active' || statusFilter === 'all' ? undefined : statusFilter;
  const list = useListPageFeedbackQuery({
    limit: view === 'chat' ? 50 : PAGE_SIZE,
    offset: view === 'chat' ? 0 : page * PAGE_SIZE,
    sort: view === 'releases' ? 'last_solution' : 'last_activity',
    ...(view === 'tasks' ? {
      activeOnly: activeOnly || undefined,
      status,
      q: search.query || undefined,
      pagePathContains: search.path || undefined,
      last24Hours: recentOnly || undefined,
      phase: phaseFilter === 'all' ? undefined : phaseFilter,
      actionParty: actionFilter === 'all' ? undefined : actionFilter,
      watching: watching || undefined,
      needsDeveloper: needsDeveloper || undefined,
      assignedToUserId: assignee || undefined,
      lastAuthorUserId: lastAuthor || undefined,
    } : view === 'releases' ? { solutionsOnly: true, q: search.release || undefined } : {}),
  });
  const items = list.currentData?.items ?? EMPTY_ITEMS;
  const total = list.currentData?.total;
  const pageCount = Math.ceil((total ?? 0) / PAGE_SIZE);
  const releaseItems = useMemo(() => view === 'releases' ? items.flatMap((item) => item.comments
    .filter((comment) => comment.messageType === 'solution')
    .map((comment) => ({ item, comment })))
    .sort((a, b) => b.comment.createdAt.localeCompare(a.comment.createdAt)) : [], [items, view]);
  const selectedQuery = useGetPageFeedbackQuery(selectedId ?? '', { skip: !selectedId });
  const selected = selectedQuery.currentData ?? items.find((item) => item.id === selectedId);
  const closePanel = usePanelBrowserBack(Boolean(selectedId), () => setSelectedId(undefined));
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch({ query: query.trim(), path: pathQuery.trim(), release: releaseQuery.trim() });
      setPage(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query, pathQuery, releaseQuery]);
  useEffect(() => {
    if (total !== undefined && page > Math.max(0, pageCount - 1)) setPage(Math.max(0, pageCount - 1));
  }, [total, page, pageCount]);
  useEffect(() => {
    const id = searchParams.get('thread');
    if (!id) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('thread');
    window.history.replaceState(window.history.state, '', url);
    setSelectedId(id);
  }, [searchParams]);

  function chooseView(value: typeof view) {
    setView(value);
    setPage(0);
  }

  async function move(id: string, status: PageFeedbackStatus) {
    try {
      await update({ id, body: { status } }).unwrap();
      toast.success('Görev durumu güncellendi.');
    } catch {
      toast.error('Durum güncellenemedi.');
    }
  }

  function resetCreateForm() {
    setSubject('');
    setDescription('');
    setPagePath('');
    setPageTitle('');
    setSourceApp('promats-web');
    setPriority('normal');
    setFiles([]);
  }

  async function uploadFiles(input: File[]): Promise<PageFeedbackAttachment[]> {
    const attachments: PageFeedbackAttachment[] = [];
    for (const file of input) {
      const asset = await uploadAsset({
        file,
        bucket: 'page-feedback',
        folder: `software-tasks/${sourceApp}`,
        metadata: { sourceApp, usage: 'software-task', tenant: sourceApp === 'promats-web' ? 'promats' : 'paspas' },
      }).unwrap();
      attachments.push({
        assetId: asset.id,
        url: asset.url || `/uploads/${asset.path}`,
        name: asset.name || file.name,
        mime: asset.mime || file.type || 'application/octet-stream',
        size: Number(asset.size || file.size),
      });
    }
    return attachments;
  }

  async function submitTask() {
    if (!subject.trim() || !description.trim() || !pagePath.trim()) {
      toast.error('Başlık, açıklama ve ilgili sayfa linki zorunludur.');
      return;
    }
    setSaving(true);
    try {
      const attachments = await uploadFiles(files);
      await create({
        subject: subject.trim(),
        body: description.trim(),
        pagePath: pagePath.trim(),
        pageTitle: pageTitle.trim() || subject.trim(),
        sourceApp,
        priority,
        messageType: 'report',
        attachments,
      }).unwrap();
      toast.success('Yeni yazılım görevi oluşturuldu.');
      setCreateOpen(false);
      resetCreateForm();
    } catch {
      toast.error('Görev oluşturulamadı.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleRecording() {
    if (recording) {
      recorderRef.current?.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast.error('Tarayıcı ses kaydını desteklemiyor.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']
        .find((item) => MediaRecorder.isTypeSupported(item));
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      recorderStreamRef.current = stream;
      recorderRef.current = recorder;
      recorderChunksRef.current = [];
      recorder.ondataavailable = (event) => event.data.size && recorderChunksRef.current.push(event.data);
      recorder.onstop = () => {
        const type = recorder.mimeType || 'audio/webm';
        const extension = type.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(recorderChunksRef.current, { type });
        if (blob.size) setFiles((current) => [...current, new File([blob], `sesli-gorev-${Date.now()}.${extension}`, { type })]);
        stream.getTracks().forEach((track) => track.stop());
        setRecording(false);
      };
      recorder.start();
      setRecording(true);
    } catch {
      toast.error('Mikrofon izni alınamadı.');
    }
  }

  async function downloadTemplate() {
    const XLSX = await import('xlsx');
    const rows = [{
      'Görev Başlığı': 'Örnek: Ürün sayfası mobil düzenleme',
      Açıklama: 'Yapılacak işi ayrıntılı olarak yazın.',
      'İlgili Sayfa Linki': 'https://panel.avrasyaotomotiv.net/promats/tr/urunler',
      'Sayfa / Modül': 'Ürünler',
      Proje: 'Promats Web',
      Öncelik: 'Normal',
      Durum: 'Açık',
      'Ek URL’leri': 'https://ornek.com/ekran.png',
    }];
    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.json_to_sheet(rows);
    sheet['!cols'] = [28, 50, 55, 24, 18, 14, 18, 55].map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(workbook, sheet, 'Görev Şablonu');
    const info = XLSX.utils.aoa_to_sheet([
      ['Kullanım', 'Her satır bir görev oluşturur. Görev Başlığı, Açıklama ve İlgili Sayfa Linki zorunludur.'],
      ['Proje', 'Promats Web veya Paspas ERP'],
      ['Öncelik', 'Düşük, Normal, Yüksek, Kritik'],
      ['Durum', 'Açık, Bilgi Bekliyor, İncelemede, Planlandı, Çözüldü, Kapandı'],
      ['Ek URL’leri', 'Birden fazla URL için virgül veya yeni satır kullanın.'],
    ]);
    info['!cols'] = [{ wch: 20 }, { wch: 100 }];
    XLSX.utils.book_append_sheet(workbook, info, 'Açıklamalar');
    XLSX.writeFile(workbook, 'yazilim-gorevleri-sablonu.xlsx');
  }

  async function exportExcel() {
    setExporting(true);
    try {
      const XLSX = await import('xlsx');
      const exportItems: PageFeedbackThread[] = [];
      let totalRows = 0;
      do {
        const result = await fetchExportPage({ limit: 500, offset: exportItems.length }).unwrap();
        exportItems.push(...result.items);
        totalRows = result.total;
        if (!result.items.length) break;
      } while (exportItems.length < totalRows);
      const rows = exportItems.map((item) => ({
          ID: item.id,
          'Görev Başlığı': item.subject,
          Açıklama: item.comments[0]?.body || '',
          'İlgili Sayfa Linki': relatedUrl(item),
          'Sayfa / Modül': moduleName(item),
          Proje: sourceLabel(item),
          Öncelik: item.priority,
          Durum: COLUMNS.find((column) => column.status === item.status)?.label || item.status,
          'Ek URL’leri': item.comments.flatMap((comment) => comment.attachments.map((attachment) => attachment.url)).join('\n'),
          Oluşturan: item.createdByName || '',
          'Oluşturma Tarihi': new Date(item.createdAt).toLocaleString('tr-TR'),
          'Güncelleme Tarihi': new Date(item.updatedAt).toLocaleString('tr-TR'),
      }));
      const workbook = XLSX.utils.book_new();
      const sheet = XLSX.utils.json_to_sheet(rows);
      sheet['!cols'] = [38, 32, 55, 55, 24, 18, 14, 18, 60, 22, 22, 22].map((wch) => ({ wch }));
      XLSX.utils.book_append_sheet(workbook, sheet, 'Yazılım Görevleri');
      XLSX.writeFile(workbook, `yazilim-gorevleri-${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch {
      toast.error('Excel dosyası oluşturulamadı.');
    } finally {
      setExporting(false);
    }
  }

  async function importExcel(file: File | undefined) {
    if (!file) return;
    setSaving(true);
    try {
      const XLSX = await import('xlsx');
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
      let created = 0;
      const errors: string[] = [];
      for (const [index, row] of rows.entries()) {
        const taskSubject = String(row['Görev Başlığı'] ?? '').trim();
        const taskBody = String(row.Açıklama ?? '').trim();
        const taskPath = String(row['İlgili Sayfa Linki'] ?? '').trim();
        if (!taskSubject || !taskBody || !taskPath) {
          errors.push(`${index + 2}. satır: zorunlu alan eksik`);
          continue;
        }
        const project = String(row.Proje ?? '').toLocaleLowerCase('tr');
        const taskSource = project.includes('promats') ? 'promats-web' : 'paspas';
        const taskPriority = PRIORITY_ALIASES[String(row.Öncelik ?? 'normal').trim().toLocaleLowerCase('tr')] || 'normal';
        const taskStatus = STATUS_ALIASES[String(row.Durum ?? 'açık').trim().toLocaleLowerCase('tr')] || 'open';
        const attachments = String(row['Ek URL’leri'] ?? '')
          .split(/[,\n;]/).map((url) => url.trim()).filter(Boolean)
          .map(attachmentFromUrl);
        try {
          const createdTask = await create({
            subject: taskSubject,
            body: taskBody,
            pagePath: taskPath,
            pageTitle: String(row['Sayfa / Modül'] ?? taskSubject).trim(),
            sourceApp: taskSource,
            priority: taskPriority,
            messageType: 'report',
            attachments,
          }).unwrap();
          if (taskStatus !== 'open') await update({ id: createdTask.id, body: { status: taskStatus } }).unwrap();
          created += 1;
        } catch {
          errors.push(`${index + 2}. satır: kayıt oluşturulamadı`);
        }
      }
      if (created) toast.success(`${created} görev Excel’den oluşturuldu.`);
      if (errors.length) toast.error(`${errors.length} satır aktarılamadı: ${errors.slice(0, 3).join(', ')}`);
    } catch {
      toast.error('Excel dosyası okunamadı. Verilen şablonu kullanın.');
    } finally {
      setSaving(false);
      if (importRef.current) importRef.current.value = '';
    }
  }

  return (
    <div className="min-w-0 max-w-full space-y-4 overflow-x-hidden pb-8">
      <div className="rounded-2xl border bg-card px-5 py-5 sm:px-7">
        <div className="flex flex-wrap items-start gap-4">
          <MatiMotionMark />
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">Çalışma Alanı &gt; Promats Desk</p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight">Promats Desk</h1>
            <p className="mt-1 text-sm text-muted-foreground">Paspas ERP ve Promats Web sayfalarından gelen fikirleri ve sorunları takip edin; yorumları ve çözümü aynı konuşmada görün.</p>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-2" role="tablist" aria-label="Promats Desk bölümleri">
          <Button role="tab" aria-selected={view === 'chat'} variant={view === 'chat' ? 'default' : 'outline'} className={view === 'chat' ? 'bg-blue-600 text-white hover:bg-blue-700' : ''} onClick={() => chooseView('chat')}><MessageSquare className="mr-2 size-4" />Sohbet</Button>
          <Button role="tab" aria-selected={view === 'tasks'} variant={view === 'tasks' ? 'default' : 'outline'} className={view === 'tasks' ? 'bg-blue-600 text-white hover:bg-blue-700' : ''} onClick={() => chooseView('tasks')}>Görevler</Button>
          <Button role="tab" aria-selected={view === 'releases'} variant={view === 'releases' ? 'default' : 'outline'} className={view === 'releases' ? 'bg-blue-600 text-white hover:bg-blue-700' : ''} onClick={() => chooseView('releases')}>Sürüm notları</Button>
          <div className="w-full flex flex-wrap gap-2 lg:ml-auto lg:w-auto">
          <input ref={importRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={(event) => void importExcel(event.target.files?.[0])} />
          <Button variant="outline" onClick={() => void downloadTemplate()}><FileSpreadsheet className="mr-2 size-4" /> Şablon</Button>
          <Button variant="outline" onClick={() => importRef.current?.click()} disabled={saving}><Upload className="mr-2 size-4" /> Excel’den al</Button>
          <Button variant="outline" onClick={() => void exportExcel()} disabled={exporting}><Download className="mr-2 size-4" /> Excel’e aktar</Button>
          <Button variant="outline" onClick={() => void list.refetch()} disabled={list.isFetching}>
            <RefreshCcw className={`mr-2 size-4 ${list.isFetching ? 'animate-spin' : ''}`} /> Yenile
          </Button>
          <Button className="bg-blue-600 text-white hover:bg-blue-700" onClick={() => setCreateOpen(true)}><Plus className="mr-2 size-4" /> Yeni görev</Button>
          </div>
        </div>
      </div>

      {view === 'tasks' && <div className="space-y-2 rounded-2xl border bg-card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-52 flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
            <span className="sr-only">Promats Desk notlarında ara</span>
            <Input aria-label="Promats Desk notlarında ara" className="pl-9" maxLength={255} placeholder="Not no, başlık veya yorum ara" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <Input aria-label="Sayfa yolunu filtrele" maxLength={512} className="min-w-48 flex-1 sm:max-w-xs" placeholder="Sayfa yolu filtrele: /admin/..." value={pathQuery} onChange={(event) => setPathQuery(event.target.value)} />
          <div className="flex max-w-full gap-1 overflow-x-auto pb-1" aria-label="Durum filtresi">
            {([{ status: 'active', label: 'Kapanmamış' }, { status: 'all', label: 'Tümü' }, ...COLUMNS] as Array<{ status: typeof statusFilter; label: string }>).map(({ status, label }) => <button key={status} type="button" aria-pressed={statusFilter === status} onClick={() => { setStatusFilter(status); setPhaseFilter('all'); setNeedsDeveloper(false); setPage(0); }} className={`h-9 shrink-0 rounded-lg px-3 text-xs font-semibold transition-colors ${statusFilter === status ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>{label}</button>)}
          </div>
          <Button type="button" size="sm" aria-pressed={watching} variant={watching ? 'secondary' : 'outline'} onClick={() => { setWatching(!watching); setPage(0); }}>Takip ettiklerim</Button>
          <select aria-label="İş aşaması filtresi" className="h-9 max-w-full rounded-md border bg-background px-3 text-sm" value={phaseFilter} onChange={(event) => { setPhaseFilter(event.target.value as typeof phaseFilter); setStatusFilter('all'); setNeedsDeveloper(false); setPage(0); }}>
            <option value="all">Tüm aşamalar</option><option value="completed">Tamamlanan</option><option value="ongoing">Çalışma sürüyor</option><option value="approval">Test/onay bekleyen</option><option value="unclassified">Aşaması belirlenmedi</option>
          </select>
          <Button type="button" size="sm" aria-pressed={recentOnly} variant={recentOnly ? 'secondary' : 'outline'} onClick={() => { setRecentOnly(!recentOnly); setPage(0); }}>Son 24 saat</Button>
          <select aria-label="Sorumlu filtrele" className="h-9 max-w-full rounded-md border bg-background px-3 text-sm" value={assignee} onChange={(event) => { setAssignee(event.target.value); setPage(0); }}>
            <option value="">{candidates.isError ? 'Sorumlular alınamadı' : 'Tüm sorumlular'}</option>
            {candidates.data?.items.map((user) => <option key={user.userId} value={user.userId}>{user.name}</option>)}
          </select>
          <select aria-label="Son mesajı yazan" className="h-9 max-w-full rounded-md border bg-background px-3 text-sm" value={lastAuthor} onChange={(event) => { setLastAuthor(event.target.value); setPage(0); }}>
            <option value="">{authors.isError ? 'Son mesaj yazarları alınamadı' : 'Son mesajı yazan · Tümü'}</option>
            {authors.data?.items.map((user) => <option key={user.userId} value={user.userId}>{user.name}</option>)}
          </select>
          <Button type="button" size="sm" aria-pressed={needsDeveloper} variant={needsDeveloper ? 'secondary' : 'outline'} onClick={() => { if (!needsDeveloper) { setStatusFilter('active'); setPhaseFilter('all'); } setNeedsDeveloper(!needsDeveloper); setPage(0); }}>Yazılımcı müdahalesi gereken</Button>
          <select aria-label="Sıradaki aksiyon filtrele" className="h-9 max-w-full rounded-md border bg-background px-3 text-sm" value={actionFilter} onChange={(event) => { setActionFilter(event.target.value as typeof actionFilter); setPage(0); }}>
            <option value="all">Tüm aksiyonlar</option><option value="biz">Promats Desk</option><option value="talep_sahibi">Talep sahibi</option><option value="baska">Başka sorumlu</option><option value="kimse">Kimse</option><option value="unclassified">Belirlenmedi</option>
          </select>
          <div className="inline-flex rounded-lg border p-0.5" aria-label="Not görünümü">
            <Button type="button" size="sm" aria-pressed={layout === 'board'} variant={layout === 'board' ? 'secondary' : 'ghost'} onClick={() => setLayout('board')}>Pano</Button>
            <Button type="button" size="sm" aria-pressed={layout === 'list'} variant={layout === 'list' ? 'secondary' : 'ghost'} onClick={() => setLayout('list')}>Liste</Button>
          </div>
        </div>
        <p role="status" className="px-1 text-xs text-muted-foreground">
          {list.isFetching ? 'Notlar yükleniyor…' : list.isError ? 'Liste alınamadı' : `${activeOnly ? 'Kapanmamış notlar' : 'Seçili kapsam'} · ${total ?? 0} kayıt`}
          {(total ?? 0) > PAGE_SIZE && ` · Bu sayfada ${items.length} kayıt`}
        </p>
      </div>}

      {view === 'releases' && <Input aria-label="Sürüm notlarında ara" maxLength={255} placeholder="Konu, modül veya çözüm ara" value={releaseQuery} onChange={(event) => setReleaseQuery(event.target.value)} />}

      {list.isError ? <Card><p role="alert" className="p-4 text-sm text-destructive">Not listesi yüklenemedi. Yeniden deneyin.</p></Card>
        : list.isFetching && !list.currentData ? <Card><p role="status" className="p-4 text-sm text-muted-foreground">Notlar yükleniyor…</p></Card>
        : view === 'releases' ? <div className="space-y-3">
        {releaseItems.map(({ item, comment }) => <Card key={comment.id} className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><button type="button" className="text-left font-semibold hover:underline" onClick={() => setSelectedId(item.id)}>{item.subject}</button><span className="text-xs text-muted-foreground">{new Date(comment.createdAt).toLocaleString('tr-TR')}</span></div>
          <p className="text-xs text-muted-foreground">{sourceLabel(item)} · {item.pagePath} · {COLUMNS.find((column) => column.status === item.status)?.label}</p>
          <div><p className="text-xs font-semibold">İlk talep</p><p className="whitespace-pre-wrap text-sm">{item.comments.find((entry) => entry.messageType === 'report')?.body ?? item.comments[0]?.body}</p></div>
          <div><p className="text-xs font-semibold text-emerald-600">Uygulanan çözüm</p><p className="whitespace-pre-wrap text-sm">{comment.body}</p></div>
          <Button size="sm" variant="outline" onClick={() => setSelectedId(item.id)}>Tüm görüşmeleri aç</Button>
        </Card>)}
        {!releaseItems.length && <Card className="p-6 text-center text-sm text-muted-foreground">Sürüm notu bulunamadı.</Card>}
      </div> : view === 'chat' ? <Card className="space-y-2 p-3">
        <h2 className="text-sm font-semibold">Son konuşmalar</h2>
        {items.filter((item) => item.comments.length).sort((a, b) => b.lastCommentAt.localeCompare(a.lastCommentAt)).map((item) => {
          const last = lastMessage(item);
          return <button key={item.id} type="button" onClick={() => setSelectedId(item.id)} className="w-full rounded-xl border border-blue-100 p-3 text-left hover:bg-blue-50/[var(--panel-appearance-color-opacity-f35864389)]"><span className="flex items-center justify-between gap-2 text-sm font-medium"><span>{item.subject}</span><span className="text-xs text-muted-foreground">{new Date(item.lastCommentAt).toLocaleString('tr-TR')}</span></span><span className="mt-1 block line-clamp-2 text-xs text-muted-foreground">{last?.createdByName || 'Kullanıcı'}: {last?.body}</span></button>;
        })}
        {!items.length && <p className="py-6 text-center text-sm text-muted-foreground">Henüz konuşma yok.</p>}
      </Card> : layout === 'list' ? <Card className="overflow-x-auto p-2">
        <table className="w-full min-w-[var(--panel-appearance-min-w-36bfad370)] text-left text-sm"><thead className="bg-slate-100 text-xs text-muted-foreground"><tr><th className="p-3">Not no</th><th className="p-3">Başlık</th><th className="p-3">Talep sahibi</th><th className="p-3">Durum</th><th className="p-3">Yayın kanıtı</th><th className="p-3">Sıradaki aksiyon</th><th className="p-3">Son mesajı yazan</th><th className="p-3">Son işlem</th><th className="p-3">Son mesaj</th></tr></thead><tbody>{items.map((item) => { const last = lastMessage(item); return <tr key={item.id} className="border-t align-top"><td className="whitespace-nowrap p-3 font-mono text-xs">{item.id.slice(0, 8).toUpperCase()}</td><td className="min-w-52 p-3"><button type="button" className="text-left font-medium text-blue-600 hover:underline" onClick={() => setSelectedId(item.id)}>{item.subject}</button><p className="text-xs text-muted-foreground">{sourceLabel(item)} · {moduleName(item)}</p></td><td className="p-3">{item.createdByName || 'Kullanıcı'}</td><td className="whitespace-nowrap p-3">{COLUMNS.find((column) => column.status === item.status)?.label}</td><td className="max-w-48 p-3 text-xs">{item.release ? `${item.release.state === 'deployed' ? 'Yayın doğrulandı' : item.release.state === 'withdrawn' ? 'Yayından kaldırıldı' : 'Yayınlanmadı'} · ${item.release.evidence}` : 'Yayın doğrulanmadı'}</td><td className="p-3">{item.nextAction?.party === 'biz' ? 'Promats Desk' : item.nextAction?.party === 'talep_sahibi' ? 'Talep sahibi' : item.nextAction?.party === 'baska' ? 'Başka sorumlu' : item.nextAction?.party === 'kimse' ? 'Kimse' : 'Belirlenmedi'}</td><td className="p-3">{last?.createdByName || 'Kullanıcı'}</td><td className="whitespace-nowrap p-3 text-xs">{new Date(item.updatedAt).toLocaleString('tr-TR')}</td><td className="max-w-64 p-3 text-xs"><p className="line-clamp-3">{last?.body}</p></td></tr>; })}</tbody></table>
        {!items.length && <p className="p-6 text-center text-sm text-muted-foreground">Bu filtrede yazılım görevi yok.</p>}
      </Card> : <div className="min-w-0">
        <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 sm:snap-none" aria-label="Görev panosu">
          {COLUMNS.filter((column) => status ? status === column.status : !activeOnly || statusIsActive(column.status)).map((column) => {
            const cards = items.filter((item) => item.status === column.status);
            return <section key={column.status} className="w-[82vw] max-w-80 shrink-0 snap-start rounded-2xl border bg-card/60 p-2 sm:w-56 sm:max-w-none sm:grow" aria-label={column.label}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                const draggedId = event.dataTransfer.getData('text/plain') || draggingIdRef.current;
                if (draggedId) void move(draggedId, column.status);
                draggingIdRef.current = null; setDragging(undefined);
              }}>
              <div className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-sm font-medium ${column.header}`}><span>{column.label}</span><Badge variant="secondary" className="rounded-full">{cards.length}</Badge></div>
              <div className="mt-2 max-h-[65vh] min-h-32 space-y-2 overflow-y-auto pr-0.5">
                {cards.length ? cards.map((item) => {
                  const last = lastMessage(item);
                  return <article key={item.id} role="button" tabIndex={0} aria-label={`${item.subject} notunu aç`}
                    draggable onDragStart={(event) => { draggingIdRef.current = item.id; setDragging(item.id); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', item.id); }}
                    onDragEnd={() => { draggingIdRef.current = null; setDragging(undefined); }}
                    onClick={() => setSelectedId(item.id)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedId(item.id); } }}
                    className={`cursor-pointer rounded-2xl border bg-card p-3 text-left shadow-sm transition hover:border-blue-400 hover:shadow-md focus-visible:outline-none focus-visible:ring-[length:var(--panel-appearance-ring-747614001)] focus-visible:ring-blue-400 ${['high', 'critical'].includes(item.priority) ? 'border-[var(--state-danger)]' : 'border-blue-100'} ${dragging === item.id ? 'opacity-[var(--panel-appearance-opacity-d2cbad71f)]' : ''}`}>
                    <div className="flex items-start justify-between gap-1"><h3 className="line-clamp-3 text-sm font-medium leading-5">{item.subject}</h3><span className="shrink-0 text-[length:var(--panel-appearance-text-38cb6b4a2)] text-muted-foreground">{item.comments.length} yorum</span></div>
                    <p className="mt-2 line-clamp-5 break-words text-xs leading-4 text-muted-foreground">{sourceLabel(item)} · {moduleName(item)} · {item.pagePath} · Son işlem: {new Date(item.updatedAt).toLocaleString('tr-TR')} · Sıradaki: {item.nextAction?.party === 'biz' ? 'Promats Desk' : item.nextAction?.party === 'talep_sahibi' ? 'Talep sahibi' : item.nextAction?.party === 'baska' ? 'Başka sorumlu' : item.nextAction?.party === 'kimse' ? 'Kimse' : 'Belirlenmedi'} · Son mesaj: {last?.createdByName || 'Kullanıcı'} · {last?.body || ''}</p>
                    <select aria-label={`${item.subject} durumunu değiştir`} value={item.status} onClick={(event) => event.stopPropagation()} onChange={(event) => { event.stopPropagation(); void move(item.id, event.target.value as PageFeedbackStatus); }} className="mt-2 h-9 w-full rounded-lg border bg-background px-2 text-xs">{COLUMNS.map((option) => <option key={option.status} value={option.status}>{option.label}</option>)}</select>
                  </article>;
                }) : <p className="rounded-xl border border-dashed border-blue-100 bg-card px-3 py-5 text-center text-xs text-muted-foreground">Bu durumda yazılım görevi yok.</p>}
              </div>
            </section>;
          })}
        </div>
      </div>}

      {view !== 'chat' && pageCount > 1 && <div className="flex items-center justify-end gap-2" aria-label="Not sayfaları">
        <Button variant="outline" disabled={page === 0 || list.isFetching} onClick={() => setPage(page - 1)}>Önceki</Button>
        <span className="text-xs text-muted-foreground">{page + 1} / {pageCount}</span>
        <Button variant="outline" disabled={page + 1 >= pageCount || list.isFetching} onClick={() => setPage(page + 1)}>Sonraki</Button>
      </div>}

      <Sheet open={Boolean(selectedId)} onOpenChange={(open) => !open && closePanel()}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{selected?.subject ?? 'Promats Desk notu'}</SheetTitle>
            <SheetDescription>{selected ? `${selected.id.slice(0, 8).toUpperCase()} · ${moduleName(selected)}` : 'Yazılım görevi ve konuşma'}</SheetDescription>
          </SheetHeader>
          <SheetBody>{selected
            ? <DeskPanel key={selected.id} thread={selected} onStatus={(status) => void move(selected.id, status)} />
            : <p role={selectedQuery.isError ? 'alert' : 'status'} className="text-sm text-muted-foreground">{selectedQuery.isError ? 'Not açılamadı.' : 'Not yükleniyor…'}</p>}</SheetBody>
        </SheetContent>
      </Sheet>

      <Sheet open={createOpen} onOpenChange={(open) => {
        setCreateOpen(open);
        if (!open && !saving) resetCreateForm();
      }}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Yeni yazılım görevi</SheetTitle>
            <SheetDescription>İlgili sayfayı, yapılacak işi ve destekleyici dosyaları tek görevde kaydedin.</SheetDescription>
          </SheetHeader>
          <SheetBody className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="task-subject">Görev başlığı *</Label>
              <Input id="task-subject" value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="Örn. Ürün detay mobil görünümü düzeltilecek" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="task-description">Açıklama *</Label>
              <Textarea
                id="task-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                onPaste={(event) => attachClipboardImages(event, (images) => setFiles((current) => [...current, ...images]))}
                className="min-h-36"
                placeholder="Sorunu açıklayın. Ekran görüntüsünü buraya yapıştırabilirsiniz."
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="task-url">İlgili sayfa linki *</Label>
              <Input id="task-url" value={pagePath} onChange={(event) => setPagePath(event.target.value)} placeholder="https://... veya /admin/..." />
              {pagePath.trim() ? <a href={pagePath} target="_blank" rel="noreferrer" className="inline-flex items-center text-xs text-primary underline"><ExternalLink className="mr-1 size-3" /> Linki kontrol et</a> : null}
            </div>
            <div className="space-y-2">
              <Label htmlFor="task-module">Sayfa / modül adı</Label>
              <Input id="task-module" value={pageTitle} onChange={(event) => setPageTitle(event.target.value)} placeholder="Örn. Promats Ürünler" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Proje</Label>
                <Select value={sourceApp} onValueChange={(value) => setSourceApp(value as 'paspas' | 'promats-web')}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="promats-web">Promats Web</SelectItem>
                    <SelectItem value="paspas">Paspas ERP</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Öncelik</Label>
                <Select value={priority} onValueChange={(value) => setPriority(value as PageFeedbackPriority)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Düşük</SelectItem>
                    <SelectItem value="normal">Normal</SelectItem>
                    <SelectItem value="high">Yüksek</SelectItem>
                    <SelectItem value="critical">Kritik</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-3 rounded-xl border p-4">
              <div>
                <div className="font-medium">Görsel, ses ve dosyalar</div>
                <p className="text-xs text-muted-foreground">Bilgisayardan birden fazla dosya seçebilir veya doğrudan ses kaydedebilirsiniz.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Label className="inline-flex h-9 cursor-pointer items-center rounded-md border px-3 text-sm hover:bg-muted">
                  <Paperclip className="mr-2 size-4" /> Dosya / görsel ekle
                  <input type="file" multiple className="hidden" onChange={(event) => {
                    setFiles((current) => [...current, ...Array.from(event.target.files ?? [])]);
                    event.target.value = '';
                  }} />
                </Label>
                <Button type="button" variant={recording ? 'destructive' : 'outline'} size="sm" onClick={() => void toggleRecording()}>
                  {recording ? <Square className="mr-2 size-4" /> : <Mic className="mr-2 size-4" />}
                  {recording ? 'Kaydı durdur' : 'Ses kaydet'}
                </Button>
              </div>
              <div className="space-y-2">
                {files.map((file, index) => (
                  <div key={`${file.name}-${file.lastModified}-${index}`} className="flex items-center gap-3 rounded-lg border p-2">
                    {file.type.startsWith('image/') ? <ImageIcon className="size-4 text-violet-600" /> : file.type.startsWith('audio/') ? <Mic className="size-4 text-red-600" /> : <Paperclip className="size-4" />}
                    <span className="min-w-0 flex-1 truncate text-sm">{file.name}</span>
                    <span className="text-xs text-muted-foreground">{Math.ceil(file.size / 1024)} KB</span>
                    <Button type="button" size="icon" variant="ghost" aria-label={`${file.name} dosyasını kaldır`} onClick={() => setFiles((current) => current.filter((_, itemIndex) => itemIndex !== index))}><X className="size-4" /></Button>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t pt-4">
              <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={saving}>Vazgeç</Button>
              <Button onClick={() => void submitTask()} disabled={saving}>{saving ? 'Kaydediliyor…' : 'Görevi oluştur'}</Button>
            </div>
          </SheetBody>
        </SheetContent>
      </Sheet>
    </div>
  );
}
