'use client';

import { useEffect, useState } from 'react';
import { AudioLines, Download, ExternalLink, File, FileText, ImageIcon, Loader2, Video } from 'lucide-react';

import { Button } from '@/components/ui/button';
import type { StorageAsset } from '@/integrations/shared';
import { resolveMediaUrl } from '@/lib/media-url';

const MAX_TEXT_PREVIEW_BYTES = 512 * 1024;

function inlineUrl(item: StorageAsset) {
  return `/api/admin/storage/assets/${encodeURIComponent(item.id)}/inline`;
}

export function storageFileUrl(item: StorageAsset) {
  const url = resolveMediaUrl(item.url);
  return /^(https?:\/\/|\/(?!\/))/i.test(url) ? url : inlineUrl(item);
}

function fileType(mime: string) {
  const type = mime.split(';', 1)[0].trim().toLowerCase();
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('video/')) return 'video';
  if (type.startsWith('audio/')) return 'audio';
  if (type === 'application/pdf') return 'pdf';
  if (['text/plain', 'text/csv', 'text/markdown', 'text/tab-separated-values', 'application/json'].includes(type)) return 'text';
  return 'other';
}

export function StorageThumbnail({ item }: { item: StorageAsset }) {
  const type = fileType(item.mime);
  const [failed, setFailed] = useState(false);
  if (type === 'image' && !failed) {
    return <img src={storageFileUrl(item)} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} className="size-full object-contain" />;
  }
  const Icon = type === 'image' ? ImageIcon : type === 'video' ? Video : type === 'audio' ? AudioLines : type === 'pdf' || type === 'text' ? FileText : File;
  return <Icon aria-hidden="true" className="size-[36%] max-h-12 max-w-12 text-muted-foreground" />;
}

type DocumentPreview = { type: 'pdf'; url: string } | { type: 'text'; value: string } | { type: 'error' };

export function StorageFilePreview({ item }: { item: StorageAsset }) {
  const type = fileType(item.mime);
  const url = storageFileUrl(item);
  const authenticatedUrl = inlineUrl(item);
  const textTooLarge = type === 'text' && item.size > MAX_TEXT_PREVIEW_BYTES;
  const [mediaSrc, setMediaSrc] = useState(url);
  const [mediaFailed, setMediaFailed] = useState(false);
  const [documentPreview, setDocumentPreview] = useState<DocumentPreview | null>(null);

  useEffect(() => {
    if ((type !== 'pdf' && type !== 'text') || textTooLarge) return;

    const controller = new AbortController();
    let objectUrl: string | undefined;
    (async () => {
      try {
        const response = await fetch(authenticatedUrl, { credentials: 'same-origin', signal: controller.signal });
        if (!response.ok) throw new Error('preview_failed');
        const file = await response.blob();
        if (controller.signal.aborted) return;
        if (type === 'pdf') {
          if (await file.slice(0, 5).text() !== '%PDF-') throw new Error('invalid_pdf');
          if (controller.signal.aborted) return;
          objectUrl = URL.createObjectURL(file.slice(0, file.size, 'application/pdf'));
          setDocumentPreview({ type: 'pdf', url: objectUrl });
        } else {
          if (file.size > MAX_TEXT_PREVIEW_BYTES) throw new Error('preview_too_large');
          const value = await file.text();
          if (!controller.signal.aborted) setDocumentPreview({ type: 'text', value });
        }
      } catch {
        if (!controller.signal.aborted) setDocumentPreview({ type: 'error' });
      }
    })();

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [authenticatedUrl, textTooLarge, type]);

  function retryMedia() {
    if (mediaSrc !== authenticatedUrl) setMediaSrc(authenticatedUrl);
    else setMediaFailed(true);
  }

  const isMedia = type === 'image' || type === 'video' || type === 'audio';
  const isDocument = type === 'pdf' || type === 'text';
  const isLoading = isDocument && !textTooLarge && !documentPreview;
  const pdfUrl = documentPreview?.type === 'pdf' ? documentPreview.url : null;
  const pdfViewerAvailable = typeof navigator === 'undefined' || navigator.pdfViewerEnabled !== false;
  const message = mediaFailed || documentPreview?.type === 'error'
    ? 'Dosya önizlemesi yüklenemedi.'
    : type === 'other' || textTooLarge
      ? 'Bu dosya için önizleme gösterilemiyor.'
      : pdfUrl && !pdfViewerAvailable
        ? 'PDF’yi görüntülemek için yeni sekmede açın.'
        : null;

  return (
    <div className="space-y-3">
      <div className="flex min-h-40 min-w-0 items-center justify-center overflow-hidden rounded-xl border bg-muted/40">
        {isLoading && (
          <p role="status" className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Önizleme yükleniyor…
          </p>
        )}
        {message && <p className="p-6 text-center text-sm text-muted-foreground">{message}</p>}
        {isMedia && !mediaFailed && (
          type === 'image' ? <img src={mediaSrc} alt={item.name} onError={retryMedia} className="max-h-[65dvh] w-full object-contain" />
          : type === 'video' ? <video src={mediaSrc} controls preload="metadata" onError={retryMedia} className="max-h-[65dvh] w-full" />
          : <audio src={mediaSrc} controls preload="metadata" onError={retryMedia} className="m-4 w-full min-w-0" />
        )}
        {pdfUrl && pdfViewerAvailable && <iframe src={pdfUrl} title="PDF önizlemesi" className="h-[65dvh] min-h-80 w-full border-0" />}
        {documentPreview?.type === 'text' && (
          <pre className="max-h-[65dvh] w-full overflow-auto whitespace-pre-wrap break-words p-4 text-xs">{documentPreview.value}</pre>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" asChild>
          <a href={pdfUrl ?? url} download={item.name} target="_blank" rel="noopener noreferrer">
            <Download className="size-4" /> İndir
          </a>
        </Button>
        {pdfUrl && (
          <Button variant="outline" size="sm" asChild>
            <a href={pdfUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="size-4" /> Yeni sekmede aç
            </a>
          </Button>
        )}
      </div>
    </div>
  );
}
