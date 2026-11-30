'use client';

import { useEffect, useState } from 'react';
import { ExternalLink, RefreshCcw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { indexStatus, permissions, type Page } from './seo-index-panel';

type Result = (Page & { published: true; configured: boolean }) | { published: false };
type Props = {
  section: string;
  id: string | number;
  request: (path: string, init?: RequestInit) => Promise<Response>;
};

function inspectionLink(value?: string) {
  try {
    const url = new URL(value ?? '');
    if (url.origin === 'https://search.google.com' && url.pathname.startsWith('/search-console/')) return url.href;
  } catch {
    return undefined;
  }
}

export function EditorIndexStatus({ section, id, request }: Props) {
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await request(`/admin/web/promats/seo-index/editor/${section}/${id}`, {
          cache: 'no-store', signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const data = await response.json() as Result;
        if (!controller.signal.aborted) setResult(data);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [id, request, revision, section]);

  const status = result?.published ? indexStatus(result) : undefined;
  const link = result?.published ? inspectionLink(result.google?.inspectionResultLink) : undefined;
  const retry = () => {
    setError(false);
    setResult(undefined);
    setRevision(value => value + 1);
  };

  return (
    <section aria-label="Google indeks durumu" className="mb-4 min-w-0 space-y-2 rounded-xl border bg-card p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Google indeks durumu</h3>
        {link && <Button asChild variant="outline" size="sm">
          <a href={link} target="_blank" rel="noreferrer"><ExternalLink aria-hidden="true" /> Search Console’da aç</a>
        </Button>}
      </div>
      {error ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-xs text-destructive">Google indeks durumu yüklenemedi.</p>
          <Button variant="outline" size="sm" onClick={retry}><RefreshCcw aria-hidden="true" /> Tekrar dene</Button>
        </div>
      ) : !result ? (
        <p role="status" className="text-xs text-muted-foreground">Google sorgulanıyor…</p>
      ) : !result.published ? (
        <p className="text-xs text-muted-foreground">Denetim için önce kaydı yayımlayın.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <Badge variant={status === 'indexed' ? 'default' : 'secondary'}>
              {status === 'indexed' ? 'İndeksli' : status === 'excluded' ? 'İndekslenmemiş' : 'Belirsiz'}
            </Badge>
            <Badge variant="outline">Canlı izin · {permissions[result.permission]}</Badge>
          </div>
          <a href={result.url} target="_blank" rel="noreferrer" className="block text-xs text-primary [overflow-wrap:anywhere] hover:underline">{result.url}</a>
          {result.google?.coverageState && <p className="text-xs text-muted-foreground">{result.google.coverageState}</p>}
          {result.detail && <p className="text-xs text-muted-foreground">{result.detail}</p>}
          {result.google?.checkedAt && <p className="text-xs text-muted-foreground">
            Son Google denetimi {new Date(result.google.checkedAt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })}
          </p>}
          {link && <p className="text-xs text-muted-foreground">Yeniden tarama için Google’da “Dizine eklenmesini iste”yi seçin.</p>}
          {result.googleError && <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="text-xs text-destructive">{result.googleError}</p>
            <Button variant="outline" size="sm" onClick={retry}><RefreshCcw aria-hidden="true" /> Tekrar dene</Button>
          </div>}
          {!result.configured && <p className="text-xs text-muted-foreground">Google Search Console bağlantısı gerekiyor.</p>}
        </>
      )}
    </section>
  );
}
