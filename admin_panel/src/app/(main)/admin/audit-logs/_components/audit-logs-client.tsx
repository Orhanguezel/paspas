'use client';

import { useRef, useState } from 'react';
import { ChevronRight, RefreshCcw, Search } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { useListAdminAuditLogsQuery } from '@/integrations/endpoints/admin/erp/audit_logs_admin.endpoints';
import type { AdminAuditLogDto } from '@/integrations/shared/erp/audit_logs.types';

const LIMIT = 25;
const MODULES = {
  all: 'Tüm bölümler',
  oturum: 'Oturum',
  tema: 'Panel Teması',
  crm: 'Firma ve Satış Takibi',
  yazilim_gorevleri: 'Yazılım Görevleri',
  musteriler: 'Müşteriler',
  urunler: 'Ürünler',
  satis_siparisleri: 'Satış Siparişleri',
  uretim_emirleri: 'Üretim Emirleri',
  makine_havuzu: 'Makineler',
  is_yukler: 'Makine İş Yükleri',
  gantt: 'Gantt Planı',
  stoklar: 'Stoklar',
  satin_alma: 'Satın Alma',
  hareketler: 'Stok Hareketleri',
  operator: 'Operatör',
  tanimlar: 'Tanımlar',
  tedarikci: 'Tedarikçiler',
  sevkiyat: 'Sevkiyat',
  mal_kabul: 'Mal Kabul',
  kullanicilar: 'Kullanıcılar',
  site_ayarlari: 'Site Ayarları',
  medyalar: 'Medya',
  web_sayfasi: 'Promats İçerik Yönetimi',
  baglantilar: 'Bağlantılar',
  veritabani: 'Veritabanı',
  dashboard: 'Genel Bakış',
  audit: 'İşlem Geçmişi',
  diger: 'Diğer İşlemler',
};

const ROLE_NAMES: Record<string, string> = {
  admin: 'Yönetici',
  operator: 'Operatör',
  sevkiyatci: 'Sevkiyat görevlisi',
  satin_almaci: 'Satın alma görevlisi',
};

const DATE_FORMATTER = new Intl.DateTimeFormat('tr-TR', {
  timeZone: 'Europe/Istanbul',
  dateStyle: 'medium',
  timeStyle: 'short',
});

const INITIAL_FILTERS = {
  q: '',
  moduleKey: 'all',
  outcome: 'all' as 'all' | 'success' | 'failed',
  dateFrom: '',
  dateTo: '',
};

function actorName(item: AdminAuditLogDto) {
  return item.actor_name || item.actor_email || (item.actor_user_id ? 'Adı kayıtlı olmayan kullanıcı' : 'Kullanıcı bilgisi yok');
}

function activityText(item: AdminAuditLogDto) {
  return item.activity_text || (item.success ? 'Panelde bir işlem yaptı.' : 'İşlem tamamlanamadı.');
}

function formatTime(value: string) {
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? 'Tarih bilgisi yok' : DATE_FORMATTER.format(time);
}

function outcomeText(item: AdminAuditLogDto) {
  if (item.status_code === 401) return 'Oturum gerekli';
  if (item.status_code === 403) return 'Yetki yetersiz';
  if (item.status_code >= 500) return 'Sunucu hatası';
  return item.success ? 'Tamamlandı' : 'Tamamlanamadı';
}

export default function AuditLogsClient() {
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AdminAuditLogDto | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const { currentData, isFetching, isError, refetch } = useListAdminAuditLogsQuery({
    q: filters.q.trim() || undefined,
    moduleKey: filters.moduleKey === 'all' ? undefined : filters.moduleKey,
    result: filters.outcome === 'all' ? undefined : filters.outcome,
    dateFrom: filters.dateFrom || undefined,
    dateTo: filters.dateTo || undefined,
    limit: LIMIT,
    offset: (page - 1) * LIMIT,
    order: 'desc',
  });
  const total = currentData?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / LIMIT));

  function updateFilters(patch: Partial<typeof INITIAL_FILTERS>) {
    setFilters((current) => ({ ...current, ...patch }));
    setPage(1);
  }

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">İşlem Geçmişi</h1>
          <p className="text-sm text-muted-foreground">Panele kim giriş yaptı, hangi işlemi ne zaman yaptı?</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void refetch()} disabled={isFetching}>
          <RefreshCcw className="size-4" /> Yenile
        </Button>
      </div>

      <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.3fr)_repeat(4,minmax(0,1fr))]">
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="audit-search">Kullanıcı ara</Label>
          <div className="relative">
            <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input id="audit-search" type="search" className="pl-9" placeholder="Ad, e-posta veya istek no" value={filters.q} onChange={(event) => updateFilters({ q: event.target.value })} />
          </div>
        </div>
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="audit-module">Bölüm</Label>
          <Select value={filters.moduleKey} onValueChange={(moduleKey) => updateFilters({ moduleKey })}>
            <SelectTrigger id="audit-module" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(MODULES).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="audit-outcome">Sonuç</Label>
          <Select value={filters.outcome} onValueChange={(outcome: typeof INITIAL_FILTERS.outcome) => updateFilters({ outcome })}>
            <SelectTrigger id="audit-outcome" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tüm sonuçlar</SelectItem>
              <SelectItem value="success">Tamamlandı</SelectItem>
              <SelectItem value="failed">Tamamlanamadı</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="audit-from">Başlangıç tarihi</Label>
          <Input id="audit-from" type="date" value={filters.dateFrom} max={filters.dateTo || undefined} onChange={(event) => updateFilters({ dateFrom: event.target.value })} />
        </div>
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="audit-to">Bitiş tarihi</Label>
          <Input id="audit-to" type="date" value={filters.dateTo} min={filters.dateFrom || undefined} onChange={(event) => updateFilters({ dateTo: event.target.value })} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {currentData ? `${total.toLocaleString('tr-TR')} kayıt · Türkiye saati` : ''}
        </p>
        <Button variant="ghost" size="sm" onClick={() => updateFilters(INITIAL_FILTERS)}>Filtreleri temizle</Button>
      </div>

      <div className="min-w-0 overflow-hidden rounded-xl border bg-card" aria-busy={isFetching}>
        <div className="hidden grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,2.5fr)_minmax(0,1fr)_1rem] gap-3 border-b bg-muted/30 px-4 py-2.5 text-sm text-muted-foreground lg:grid">
          <span>Zaman</span><span>Kullanıcı</span><span>İşlem</span><span>Sonuç</span>
        </div>
        {isError ? (
          <p role="alert" className="p-8 text-center text-sm text-destructive">İşlem geçmişi yüklenemedi. Yenileyip tekrar deneyin.</p>
        ) : !currentData ? (
          <div className="space-y-3 p-4">
            {[1, 2, 3, 4].map((key) => <Skeleton key={key} className="h-12 w-full" />)}
          </div>
        ) : currentData.items.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">Bu filtrelere uyan kayıt bulunamadı.</p>
        ) : (
          <ul className="divide-y">
            {currentData.items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 text-left hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,2.5fr)_minmax(0,1fr)_1rem]"
                  onClick={(event) => {
                    trigger.current = event.currentTarget;
                    setSelected(item);
                  }}
                >
                  <span className="order-3 text-sm text-muted-foreground lg:order-none">{formatTime(item.created_at)}</span>
                  <span className="order-1 break-words text-sm font-semibold lg:order-none">{actorName(item)}</span>
                  <span className="order-2 col-span-2 min-w-0 lg:order-none lg:col-span-1">
                    <span className="block break-words text-sm">{activityText(item)}</span>
                    <span className="block text-xs text-muted-foreground">{item.module_label}</span>
                  </span>
                  <span className="order-4 lg:order-none"><Badge variant={item.success ? 'outline' : 'secondary'}>{outcomeText(item)}</Badge></span>
                  <ChevronRight aria-hidden="true" className="order-1 size-4 justify-self-end text-muted-foreground lg:order-none" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {currentData && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">Sayfa {page} / {pageCount}</p>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1 || isFetching} onClick={() => setPage((p) => p - 1)}>Önceki</Button>
            <Button variant="outline" size="sm" disabled={page >= pageCount || isFetching} onClick={() => setPage((p) => p + 1)}>Sonraki</Button>
          </div>
        </div>
      )}

      <Sheet open={!!selected} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        <SheetContent returnFocus={() => trigger.current}>
          <SheetHeader>
            <SheetTitle>İşlem ayrıntısı</SheetTitle>
            <SheetDescription>{selected?.module_label}</SheetDescription>
          </SheetHeader>
          {selected && (
            <SheetBody className="space-y-5 text-sm">
              <p className="text-base font-semibold">{activityText(selected)}</p>
              <dl className="grid grid-cols-1 gap-4 rounded-xl border p-4 sm:grid-cols-2">
                <div><dt className="text-muted-foreground">Kullanıcı</dt><dd className="break-words font-medium">{actorName(selected)}</dd></div>
                {selected.actor_name && selected.actor_email && (
                  <div><dt className="text-muted-foreground">E-posta</dt><dd className="break-all">{selected.actor_email}</dd></div>
                )}
                <div><dt className="text-muted-foreground">Zaman</dt><dd>{formatTime(selected.created_at)}</dd></div>
                <div><dt className="text-muted-foreground">Sonuç</dt><dd>{outcomeText(selected)}</dd></div>
                {selected.actor_role && <div><dt className="text-muted-foreground">Rol</dt><dd>{selected.actor_role.split(',').map((role) => ROLE_NAMES[role.trim()] ?? role.trim()).join(', ')}</dd></div>}
              </dl>
              <details className="rounded-xl border p-4">
                <summary className="cursor-pointer font-medium">Teknik bilgiler</summary>
                <dl className="mt-3 space-y-3 text-xs">
                  <div><dt className="text-muted-foreground">İstek ve yanıt</dt><dd className="break-all font-mono">{selected.method} {selected.path} · {selected.status_code}</dd></div>
                  {selected.request_id && <div><dt className="text-muted-foreground">İstek numarası</dt><dd className="break-all font-mono">{selected.request_id}</dd></div>}
                  {selected.resource_id && <div><dt className="text-muted-foreground">Kayıt numarası</dt><dd className="break-all font-mono">{selected.resource_id}</dd></div>}
                  {selected.ip && <div><dt className="text-muted-foreground">IP adresi</dt><dd>{selected.ip}</dd></div>}
                </dl>
              </details>
            </SheetBody>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
