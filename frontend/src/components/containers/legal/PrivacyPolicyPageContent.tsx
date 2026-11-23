'use client';

import React, { useMemo } from 'react';
import { useListCustomPagesPublicQuery } from '@/integrations/rtk/hooks';
import {
  pickFirstPublished,
  CMS_FALLBACK_CSS,
  downgradeH1ToH2,
  extractHtmlFromAny,
} from '@/integrations/shared';
import { useLocaleShort, useUiSection } from '@/i18n';

const PrivacyPolicyPageContent: React.FC = () => {
  const locale = useLocaleShort();
  const isTr = locale === 'tr';
  const { ui } = useUiSection('ui_privacy_policy', locale as any);

  const { data, isLoading, isError } = useListCustomPagesPublicQuery({
    module_key: 'privacy',
    locale,
    limit: 10,
    sort: 'created_at',
    orderDir: 'asc',
  });

  const page = useMemo(() => pickFirstPublished((data as any)?.items), [data]);

  const title = useMemo(() => {
    const t = String((page as any)?.title ?? '').trim();
    return (
      t ||
      String(ui('ui_privacy_policy_fallback_title', 'Gizlilik Politikası') || '').trim() ||
      'Gizlilik Politikası'
    );
  }, [page, ui]);

  const html = useMemo(() => {
    const raw = extractHtmlFromAny(page);
    const safe = raw ? downgradeH1ToH2(raw) : '';
    return safe;
  }, [page]);

  return (
    <section className="relative min-h-[var(--web-appearance-min-h-e3566e611)] py-16 lg:py-24 overflow-hidden">
      {/* Background Decor - Spiritual/Celestial Theme */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute -top-24 -right-24 w-[var(--web-appearance-w-39b1d7f5c)] h-[var(--web-appearance-h-39b1d7f5c)] bg-(--gm-gold)/5 rounded-full blur-[var(--web-appearance-blur-9a631b0ae)]" />
        <div className="absolute top-1/2 -left-32 w-[var(--web-appearance-w-b113daae2)] h-[var(--web-appearance-h-b113daae2)] bg-(--gm-primary)/5 rounded-full blur-[var(--web-appearance-blur-cf197d3f2)]" />
      </div>

      <div className="container mx-auto px-6 relative z-10">
        {isLoading && (
          <div className="max-w-4xl mx-auto space-y-6">
            <div className="h-12 bg-(--gm-surface) rounded-2xl w-1/3 animate-pulse" />
            <div className="space-y-3">
              <div className="h-4 bg-(--gm-surface) rounded w-full animate-pulse" />
              <div className="h-4 bg-(--gm-surface) rounded w-5/6 animate-pulse" />
              <div className="h-4 bg-(--gm-surface) rounded w-4/6 animate-pulse" />
            </div>
          </div>
        )}

        {!isLoading && (isError || !page) && (
          <div className="max-w-4xl mx-auto text-center py-20">
            <div
              className="inline-block bg-(--gm-surface) border border-(--gm-border-soft) text-(--gm-text-dim) px-8 py-4 rounded-2xl font-serif italic"
              role="alert"
            >
              {ui('ui_privacy_policy_empty', 'İçerik henüz hazırlanmadı.')}
            </div>
          </div>
        )}

        {!!page && !isLoading && (
          <div className="max-w-4xl mx-auto">
            <style>{CMS_FALLBACK_CSS}</style>

            <header className="mb-16 text-center">
              <span className="font-display text-[length:var(--web-appearance-text-38cb6b4a2)] tracking-[var(--web-appearance-tracking-747c58571)] text-(--gm-gold-deep) uppercase mb-4 block">
                {isTr ? 'YASAL BİLGİLENDİRME' : 'LEGAL INFORMATION'}
              </span>
              <h1 className="text-4xl md:text-6xl font-serif font-light text-(--gm-text) mb-8 leading-tight">
                {title}
              </h1>
              <div className="h-px w-24 bg-gradient-to-r from-transparent via-(--gm-gold) to-transparent mx-auto" />
            </header>

            {html ? (
              <article
                className="prose prose-stone prose-lg max-w-none bg-(--gm-surface) p-8 md:p-16 rounded-[var(--web-appearance-rounded-bca5ebd78)] shadow-card border border-(--gm-border-soft) cms-html text-(--gm-text-dim) leading-relaxed"
                dangerouslySetInnerHTML={{ __html: html }}
              />
            ) : (
              <div
                className="bg-(--gm-surface) border border-(--gm-border-soft) text-(--gm-text-dim) px-8 py-6 rounded-2xl text-center italic font-serif"
                role="alert"
              >
                {ui('ui_privacy_policy_empty_text', 'Bu bölümün içeriği yakında eklenecektir.')}
              </div>
            )}

            <footer className="mt-16 text-center">
              <p className="text-(--gm-muted) text-sm font-light">
                {isTr ? 'Son güncelleme:' : 'Last updated:'} {new Date().toLocaleDateString(locale === 'tr' ? 'tr-TR' : 'en-US')}
              </p>
            </footer>
          </div>
        )}
      </div>
    </section>
  );
};

export default PrivacyPolicyPageContent;
