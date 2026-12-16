'use client';

import React from 'react';
import Link from 'next/link';
import { useLocaleShort } from '@/i18n';
import { localizePath } from '@/integrations/shared';
import homeCtaBanner from '@/config/pages/home-cta-banner.json';

type CtaBannerCopy = {
  title: string;
  desc: string;
  cta: string;
  secondary: string;
};

export default function HomeCTABanner({ locale: explicitLocale }: { locale?: string }) {
  const locale = useLocaleShort(explicitLocale) || 'tr';
  const raw = homeCtaBanner as Record<string, CtaBannerCopy>;
  const copy = raw[locale] || raw[locale.split('-')[0]] || raw.tr;

  return (
    <section
      className="py-28 relative overflow-hidden"
      style={{ padding: '7rem 4%' }}
    >
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: 'radial-gradient(ellipse 80% 60% at 50% 50%, var(--color-brand-primary) 0%, transparent 70%)',
          opacity: "var(--web-appearance-opacity-91539d744)",
        }}
      />
      <div className="max-w-[var(--web-appearance-max-w-38402fb8b)] mx-auto text-center relative reveal">
        <h2 className="font-serif text-[length:var(--web-appearance-text-fb6151162)] font-light leading-[var(--web-appearance-leading-9f0e787f9)] mb-5">
          {copy.title}
        </h2>
        <p className="text-text-secondary font-light leading-[var(--web-appearance-leading-a97b042d7)] text-base mb-10 max-w-[var(--web-appearance-max-w-d9ac1ac76)] mx-auto">
          {copy.desc}
        </p>
        <div className="flex gap-4 justify-center flex-wrap">
          <Link href={localizePath(locale, '/contact')} className="btn-premium">
            <span>{copy.cta}</span>
          </Link>
          <Link href={localizePath(locale, '/faqs')} className="btn-outline-premium">
            {copy.secondary}
          </Link>
        </div>
      </div>
    </section>
  );
}
