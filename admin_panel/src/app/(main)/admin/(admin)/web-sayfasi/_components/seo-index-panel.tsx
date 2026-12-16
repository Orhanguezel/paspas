'use client';

import { useEffect, useState } from 'react';
import { ExternalLink, RefreshCcw, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

type Permission = 'allowed' | 'blocked' | 'redirect' | 'unknown';
export type Page = {
  url: string;
  permission: Permission;
  detail?: string;
  google?: { verdict?: string; coverageState?: string; inspectionResultLink?: string; checkedAt: string; googleCanonical?: string };
  googleError?: string;
};
type Snapshot = { configured: boolean; running: boolean; checkedAt: string | null; pages: Page[]; refreshError?: string; discoveryWarning?: string };
type Props = { request: (path: string, init?: RequestInit) => Promise<Response> };
type IndexFilter = 'all' | 'indexed' | 'excluded' | 'unknown';

const endpoint = '/admin/web/promats/seo-index';
const filters = [
  { key: 'all', label: 'Tüm URL’ler' },
  { key: 'indexed', label: 'İndeksli' },
  { key: 'excluded', label: 'İndekslenmemiş' },
  { key: 'unknown', label: 'Google sonucu belirsiz' },
] as const;

export const permissions: Record<Permission, string> = {
  allowed: 'İzinli',
  blocked: 'Engelli',
  redirect: 'Yönlendirme',
  unknown: 'Belirsiz',
};

const dateFormat = new Intl.DateTimeFormat('tr-TR', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Istanbul',
});

export function indexStatus(page: Page): Exclude<IndexFilter, 'all'> {
  const verdict = page.google?.verdict;
  if (verdict === 'PASS') return 'indexed';
  if (verdict === 'NEUTRAL' || verdict === 'FAIL') return 'excluded';
  return 'unknown';
}

export function SeoIndexPanel({ request }: Props) {
  const [data, setData] = useState<Snapshot>();
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [reload, setReload] = useState(0);
  const [index, setIndex] = useState<IndexFilter>('all');
  const [permission, setPermission] = useState('all');
  const [language, setLanguage] = useState('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const result = await request(endpoint, { signal: controller.signal, cache: 'no-store' });
        if (!result.ok) throw new Error();
        const snapshot = await result.json() as Snapshot;
        if (controller.signal.aborted) return;
        setData(snapshot);
        setError('');
        if (snapshot.running) timer = setTimeout(() => void load(), 3000);
      } catch {
        if (!controller.signal.aborted) setError('SEO sonuçları alınamadı. Tekrar deneyin.');
      }
    }
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [request, reload]);

  async function refresh() {
    setRefreshing(true);
    setError('');
    try {
      const result = await request(`${endpoint}/refresh`, { method: 'POST', body: '{}' });
      if (!result.ok) throw new Error();
      setData(previous => previous && { ...previous, running: true, refreshError: undefined });
      setReload(value => value + 1);
    } catch {
      setError('Sayfa denetimi başlatılamadı. Tekrar deneyin.');
    } finally {
      setRefreshing(false);
    }
  }

  const busy = refreshing || data?.running;
  const counts = { all: 0, indexed: 0, excluded: 0, unknown: 0 };
  const query = search.trim().toLocaleLowerCase('tr');
  const rows = (data?.pages ?? []).filter(page => {
    const url = new URL(page.url);
    const matches = (permission === 'all' || page.permission === permission)
      && (language === 'all' || url.pathname.split('/')[1] === language)
      && (!query || page.url.toLocaleLowerCase('tr').includes(query));
    if (matches) {
      counts.all++;
      counts[indexStatus(page)]++;
    }
    return matches && (index === 'all' || indexStatus(page) === index);
  });

  return (
    <Card className="min-w-0 gap-0 overflow-hidden">
      <CardHeader className="flex flex-wrap items-start justify-between gap-3 border-b py-4">
        <div className="min-w-0 space-y-1">
          <CardTitle className="text-base">SEO ve Google dizini</CardTitle>
          <p className="text-sm text-muted-foreground">Site haritası, yayımdaki içerikler ve Google’da görünen adresler</p>
          {data?.checkedAt && <p className="text-xs text-muted-foreground">Son denetim {dateFormat.format(new Date(data.checkedAt))}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {error && <Button variant="outline" size="sm" onClick={() => setReload(value => value + 1)}>Sonuçları yeniden yükle</Button>}
          <Button variant="outline" size="sm" disabled={!data?.configured || busy} onClick={() => void refresh()}>
            <RefreshCcw aria-hidden="true" className={busy ? 'animate-spin' : undefined} />
            {busy ? 'Denetleniyor…' : 'Tüm URL’leri yenile'}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="min-w-0 pt-4">
        {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
        {data?.discoveryWarning && <p className="mb-3 text-sm text-muted-foreground">{data.discoveryWarning}</p>}
        {data?.refreshError && <p role="alert" className="mb-3 text-sm text-destructive">{data.refreshError}</p>}
        {busy && <p role="status" className="mb-3 text-sm text-muted-foreground">Canlı sayfalar ve Google dizini denetleniyor. İşlem birkaç dakika sürebilir.</p>}
        {data?.configured === false && <p className="mb-3 text-sm text-muted-foreground">Yeni denetimler için Google Search Console bağlantısı gerekiyor.</p>}
        {!data && !error && <p role="status" className="pb-4 text-sm text-muted-foreground">SEO sonuçları yükleniyor…</p>}
        {data && !data.checkedAt && !busy && <p className="pb-4 text-sm text-muted-foreground">İlk sonuçları almak için tüm URL’leri yenileyin.</p>}

        {data?.checkedAt && <>
          <div className="flex flex-wrap gap-2" aria-label="Google dizin durumu">
            {filters.map(filter => (
              <Button key={filter.key} size="sm" variant={index === filter.key ? 'default' : 'outline'} aria-pressed={index === filter.key} onClick={() => setIndex(filter.key)}>
                {filter.label}
                <span className="rounded-md bg-background/20 px-1.5 text-xs tabular-nums">{counts[filter.key]}</span>
              </Button>
            ))}
          </div>
          <div className="my-3 flex flex-wrap gap-2">
            <div className="relative min-w-0 flex-[1_1_14rem]">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
              <Input aria-label="URL ara" placeholder="URL ara" value={search} onChange={event => setSearch(event.target.value)} className="pl-9" />
            </div>
            <Select value={permission} onValueChange={setPermission}>
              <SelectTrigger aria-label="İndeksleme izni filtresi" className="w-full sm:w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm izin durumları</SelectItem>
                {Object.entries(permissions).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={language} onValueChange={setLanguage}>
              <SelectTrigger aria-label="Dil filtresi" className="w-full sm:w-36"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm diller</SelectItem>
                <SelectItem value="tr">Türkçe</SelectItem>
                <SelectItem value="en">English</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="overflow-hidden rounded-lg border">
            {rows.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Bu filtrelere uyan URL bulunamadı.</p> : (
              <table aria-label="Sayfaların Google dizin durumu" className="block w-full text-left text-sm md:table md:table-fixed">
                <thead className="sr-only bg-muted text-xs text-muted-foreground md:not-sr-only">
                  <tr>
                    <th scope="col" className="w-[42%] px-3 py-2 font-medium">Sayfa</th>
                    <th scope="col" className="w-[23%] px-3 py-2 font-medium">Canlı indeksleme izni</th>
                    <th scope="col" className="px-3 py-2 font-medium">Google dizini</th>
                  </tr>
                </thead>
                <tbody className="block divide-y md:table-row-group">
                  {rows.map(page => {
                    const status = indexStatus(page);
                    const url = new URL(page.url);
                    return (
                      <tr key={page.url} className="grid grid-cols-2 gap-y-2 border-border p-3 hover:bg-muted/30 md:table-row md:p-0">
                        <td className="col-span-2 min-w-0 align-top md:px-3 md:py-2.5">
                          <a href={page.url} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-baseline gap-1.5 font-medium text-primary hover:underline">
                            <span className="min-w-0 [overflow-wrap:anywhere]">{url.pathname}{url.search}</span><ExternalLink aria-hidden="true" className="size-3 shrink-0 self-center" />
                          </a>
                          {page.google?.googleCanonical && page.google.googleCanonical !== page.url && (
                            <p className="mt-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">Google’ın seçtiği adres {page.google.googleCanonical}</p>
                          )}
                        </td>
                        <td className="min-w-0 pr-1 align-top md:px-3 md:py-2.5">
                          <span className="mb-1 block text-xs text-muted-foreground md:hidden">Canlı izin</span>
                          <Badge variant={page.permission === 'blocked' ? 'destructive' : 'outline'}>{permissions[page.permission]}</Badge>
                          {page.detail && <p className="mt-1 break-words text-xs text-muted-foreground">{page.detail}</p>}
                        </td>
                        <td className="min-w-0 align-top md:px-3 md:py-2.5">
                          <span className="mb-1 block text-xs text-muted-foreground md:hidden">Google dizini</span>
                          <Badge className="h-auto whitespace-normal" variant={status === 'indexed' ? 'default' : status === 'excluded' ? 'secondary' : 'outline'}>
                            {status === 'indexed' ? 'İndeksli' : status === 'excluded' ? 'İndekslenmemiş' : 'Belirsiz'}
                          </Badge>
                          {page.google?.coverageState && <p className="mt-1 break-words text-xs text-muted-foreground">{page.google.coverageState}</p>}
                          {page.googleError && <p className="mt-1 break-words text-xs text-destructive">{page.googleError}{page.google ? ` Önceki sonuç ${dateFormat.format(new Date(page.google.checkedAt))}` : ''}</p>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </>}
      </CardContent>
    </Card>
  );
}
