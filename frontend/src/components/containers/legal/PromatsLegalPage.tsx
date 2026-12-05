import type { Metadata } from 'next';
import Banner from '@/layout/banner/Breadcrum';
import { downgradeH1ToH2 } from '@/integrations/shared/common';
import { CMS_FALLBACK_CSS } from '@/integrations/shared/legal';
import { getPromatsLegalPages, legalPageTitle, type LegalPageSlug } from '@/lib/promats/legal-pages';

type LegalPageProps = { params: Promise<{ locale: string }> };

export function createPromatsLegalPage(slug: LegalPageSlug) {
  async function generateMetadata({ params }: LegalPageProps): Promise<Metadata> {
    const { locale } = await params;
    const page = (await getPromatsLegalPages(locale)).get(slug);
    return page ? {} : { robots: { index: false, follow: true } };
  }

  async function Page({ params }: LegalPageProps) {
    const { locale } = await params;
    const page = (await getPromatsLegalPages(locale)).get(slug);
    const english = locale === 'en';
    const title = page?.title || legalPageTitle(locale, slug) ||
      (english ? 'Legal Information' : 'Yasal Bilgiler');

    return (
      <>
        <Banner title={title} />
        <section className="container mx-auto max-w-4xl bg-bg-primary px-4 py-16">
          {page ? (
            <>
              <style>{CMS_FALLBACK_CSS}</style>
              <article
                className="cms-html bg-bg-card p-8 md:p-12 shadow-sm border border-border-light"
                dangerouslySetInnerHTML={{ __html: downgradeH1ToH2(page.html) }}
              />
            </>
          ) : (
            <p>
              {english
                ? 'The text of this document has not been published yet.'
                : 'Bu belgenin metni henüz yayımlanmadı.'}
            </p>
          )}
        </section>
      </>
    );
  }

  return { Page, generateMetadata };
}
