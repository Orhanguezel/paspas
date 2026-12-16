'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

import { pageHref, panelPagesApi, type PageContent } from './api';
import { PanelPageContent } from './page-content';

const emptyContent: PageContent = { title: '', description: '', sections: [{ title: '', text: '' }] };

function errorMessage(error: unknown) {
  if (typeof error === 'object' && error && 'status' in error && error.status === 409) {
    return 'Sayfa başka bir işlemde değişti. Devam etmek için listeden tekrar açın.';
  }
  return 'İşlem tamamlanamadı. Bilgileri kontrol edip tekrar deneyin.';
}

export function PanelPagesEditor() {
  const pages = panelPagesApi.usePanelPagesQuery(undefined, { refetchOnMountOrArgChange: true });
  const [load, loading] = panelPagesApi.useLazyPanelPageQuery();
  const [saveDraft, saving] = panelPagesApi.useSavePanelDraftMutation();
  const [publish, publishing] = panelPagesApi.usePublishPanelPageMutation();
  const [slug, setSlug] = useState('');
  const [revision, setRevision] = useState<string | null>(null);
  const [content, setContent] = useState(emptyContent);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const busy = loading.isFetching || saving.isLoading || publishing.isLoading;
  const selected = revision ? pages.data?.items.find((page) => page.slug === slug) : null;

  function edit(next: PageContent) {
    setContent(next);
    setDirty(true);
  }

  function reset() {
    if (dirty && !window.confirm('Kaydedilmemiş değişiklikleri bırakmak istiyor musunuz?')) return;
    setSlug('');
    setRevision(null);
    setContent(emptyContent);
    setDirty(false);
    setPreview(false);
    setNotice('');
    setError('');
  }

  async function openPage(nextSlug: string) {
    if (dirty && !window.confirm('Kaydedilmemiş değişiklikleri bırakmak istiyor musunuz?')) return;
    try {
      const page = await load(nextSlug).unwrap();
      setSlug(page.slug);
      setRevision(page.revision);
      setContent(page.draft);
      setDirty(false);
      setPreview(false);
      setNotice('');
      setError('');
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      const saved = await saveDraft({ slug, revision, content }).unwrap();
      setRevision(saved.revision);
      setDirty(false);
      setNotice('Taslak kaydedildi.');
      await pages.refetch();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  async function handlePublication(next: boolean) {
    if (!revision || dirty || !window.confirm(next ? 'Kaydedilmiş taslak ERP panelinde yayınlansın mı?' : 'Sayfa yayından kaldırılsın mı?')) return;
    setError('');
    setNotice('');
    try {
      const result = await publish({ slug, revision, publish: next }).unwrap();
      setRevision(result.revision);
      setNotice(next ? 'Sayfa yayınlandı.' : 'Sayfa yayından kaldırıldı.');
      await pages.refetch();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Özel ERP Sayfaları</h1>
        <Button variant="outline" onClick={reset} disabled={busy}>Yeni sayfa</Button>
      </header>
      <div className="grid items-start gap-5 xl:grid-cols-[280px_minmax(0,1fr)]">
        <Card className="min-w-0 gap-3 p-4">
          <h2 className="font-semibold">Sayfalar</h2>
          {pages.isLoading && <p role="status">Yükleniyor…</p>}
          {pages.isError && <p role="alert">Sayfalar alınamadı.</p>}
          {pages.data?.items.length === 0 && <p className="text-muted-foreground">Henüz sayfa oluşturulmadı.</p>}
          {pages.data?.items.map((page) => (
            <div key={page.slug} className="min-w-0 space-y-1 rounded-md border p-3">
              <button type="button" disabled={busy} onClick={() => void openPage(page.slug)}
                aria-current={selected?.slug === page.slug ? 'true' : undefined}
                className="block w-full break-words text-left font-medium hover:underline disabled:opacity-60">
                {page.title}
              </button>
              {page.publishedTitle
                ? <Link href={pageHref(page.slug)} className="text-sm text-primary underline">Yayındaki sayfayı aç</Link>
                : <span className="text-sm text-muted-foreground">Taslak</span>}
            </div>
          ))}
        </Card>
        <Card className="min-w-0 gap-4 p-4 sm:p-6">
          <h2 className="text-lg font-semibold">{revision ? 'Taslağı düzenle' : 'Yeni sayfa taslağı'}</h2>
          <form className="space-y-4" onSubmit={handleSave}>
            <fieldset className="space-y-4" disabled={busy}>
              <div className="space-y-2">
                <Label htmlFor="panel-page-slug">Sayfa adresi</Label>
                <Input id="panel-page-slug" placeholder="crm-calisma-rehberi" value={slug} readOnly={Boolean(revision)}
                  required minLength={2} maxLength={64} pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                  onChange={(event) => { setSlug(event.target.value); setDirty(true); }} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="panel-page-title">Başlık</Label>
                <Input id="panel-page-title" value={content.title} required maxLength={120}
                  onChange={(event) => edit({ ...content, title: event.target.value })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="panel-page-description">Kısa açıklama</Label>
                <Textarea id="panel-page-description" value={content.description} maxLength={300}
                  onChange={(event) => edit({ ...content, description: event.target.value })} />
              </div>
              {content.sections.map((section, index) => (
                <div key={index} className="space-y-3 rounded-lg border p-3 sm:p-4">
                  <div className="space-y-2">
                    <Label htmlFor={`section-title-${index}`}>Bölüm {index + 1} başlığı</Label>
                    <Input id={`section-title-${index}`} value={section.title} required maxLength={100}
                      onChange={(event) => edit({ ...content, sections: content.sections.map((item, at) => at === index ? { ...item, title: event.target.value } : item) })} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`section-text-${index}`}>Bölüm {index + 1} metni</Label>
                    <Textarea id={`section-text-${index}`} value={section.text} required maxLength={1200}
                      onChange={(event) => edit({ ...content, sections: content.sections.map((item, at) => at === index ? { ...item, text: event.target.value } : item) })} />
                  </div>
                  {content.sections.length > 1 && <Button type="button" variant="outline"
                    onClick={() => edit({ ...content, sections: content.sections.filter((_, at) => at !== index) })}>Bölümü çıkar</Button>}
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" disabled={content.sections.length >= 6}
                  onClick={() => edit({ ...content, sections: [...content.sections, { title: '', text: '' }] })}>Bölüm ekle</Button>
                <Button type="button" variant="outline" aria-expanded={preview} onClick={() => setPreview(!preview)}>
                  {preview ? 'Önizlemeyi kapat' : 'Önizle'}
                </Button>
                <Button type="submit">Taslağı kaydet</Button>
                <Button type="button" variant="secondary" disabled={!revision || dirty}
                  onClick={() => void handlePublication(true)}>Yayınla</Button>
                {selected?.publishedTitle && <Button type="button" variant="outline" disabled={dirty}
                  onClick={() => void handlePublication(false)}>Yayından kaldır</Button>}
              </div>
            </fieldset>
          </form>
          {notice && <p role="status">{notice}</p>}
          {error && <p role="alert" className="text-destructive">{error}</p>}
          {preview && <div className="border-t pt-5"><PanelPageContent content={content} /></div>}
        </Card>
      </div>
    </div>
  );
}
