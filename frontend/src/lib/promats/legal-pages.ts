import { cache } from 'react';
import { getSpecialPages, sanitizeHtml, stripHtml } from './api';

const LEGAL_PAGE_TITLES = {
  tr: {
    kvkk: 'KVKK Aydınlatma Metni',
    gizlilik: 'Gizlilik Politikası',
    'kullanim-sartlari': 'Kullanım Şartları',
    'cerez-politikasi': 'Çerez Politikası',
  },
  en: {
    'privacy-notice': 'Privacy Notice',
    'privacy-policy': 'Privacy Policy',
    terms: 'Terms of Use',
    'cookie-policy': 'Cookie Policy',
    'legal-notice': 'Legal Notice',
  },
} as const;

export type LegalPageSlug =
  | keyof typeof LEGAL_PAGE_TITLES.tr
  | keyof typeof LEGAL_PAGE_TITLES.en;

type LegalPage = { title: string; html: string };

export function isPromatsLegalPageSlug(slug: string): boolean {
  return Object.hasOwn(LEGAL_PAGE_TITLES.tr, slug) || Object.hasOwn(LEGAL_PAGE_TITLES.en, slug);
}

export function legalPageTitle(locale: string, slug: LegalPageSlug): string | undefined {
  if (locale !== 'tr' && locale !== 'en') return undefined;
  const titles: Partial<Record<LegalPageSlug, string>> = LEGAL_PAGE_TITLES[locale];
  return titles[slug];
}

export const getPromatsLegalPages = cache(async (locale: string) => {
  const documents = new Map<LegalPageSlug, LegalPage>();
  if (locale !== 'tr' && locale !== 'en') return documents;

  const titles = LEGAL_PAGE_TITLES[locale];
  const pages = await getSpecialPages(locale);
  for (const page of pages) {
    const slug = page.slug as LegalPageSlug;
    if (!page.slug || !Object.hasOwn(titles, slug)) continue;
    const fallbackTitle = legalPageTitle(locale, slug);
    const html = sanitizeHtml(page.detail);
    if (!fallbackTitle || !stripHtml(html).replace(/&nbsp;/gi, '').trim()) continue;
    documents.set(slug, { title: page.title?.trim() || fallbackTitle, html });
  }

  return documents;
});
