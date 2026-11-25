'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';

import { panelPagesApi } from '../api';
import { PanelPageContent } from '../page-content';

export default function PublishedPanelPage() {
  const { slug } = useParams<{ slug: string }>();
  const { data, isFetching, isError } = panelPagesApi.usePanelPageQuery(slug, { refetchOnMountOrArgChange: true });

  return (
    <div className="space-y-5">
      <Link href="/admin/ozel-sayfalar" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
        Özel ERP sayfalarına dön
      </Link>
      {isFetching ? <p role="status">Sayfa yükleniyor…</p> : isError || !data?.published
        ? <p role="status">Yayında olan sayfa bulunamadı.</p>
        : <PanelPageContent content={data.published} />}
    </div>
  );
}
