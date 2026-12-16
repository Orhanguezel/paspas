'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import homeHero from '@/config/pages/home-hero.json';
import { injectAppName } from '@/lib/page-copy';
import {
  getPublicAppName,
  getWordMarkLine1,
  getWordMarkLine2,
} from '@/lib/site-config';
import { localizePath } from '@/integrations/shared';

type LocaleKey = 'tr' | 'en' | 'de';

type HeroMetric = { value: string; label: string };

type HeroJson = {
  eyebrow: string;
  title: string;
  subtitle: string;
  headline: string;
  tagline: string;
  primaryCTA: string;
  secondaryCTA: string;
  scrollHint: string;
  heroTitleLine1?: string;
  heroTitleGradient?: string;
  lead?: string;
  socialProof?: string;
  metrics?: HeroMetric[];
  showcaseTopic?: string;
  showcaseProgress?: string;
  showcaseQuestion?: string;
  showcaseOptionA?: string;
  showcaseOptionB?: string;
  showcaseOptionC?: string;
  showcaseOptionD?: string;
  showcaseXpLabel?: string;
  showcaseXpValue?: string;
  showcaseStreak?: string;
  showcaseStreakSuffix?: string;
  showcaseStreakSub?: string;
  showcaseBadgeTitle?: string;
  showcaseBadgeSub?: string;
  showcaseXpGain?: string;
};

function pickLocaleKey(locale: string): LocaleKey {
  const k = locale.split('-')[0]?.toLowerCase();
  if (k === 'de') return 'de';
  if (k === 'en') return 'en';
  return 'tr';
}

export default function HeroNew({ locale = 'tr' }: { locale?: string }) {
  const app = getPublicAppName();
  const word1 = getWordMarkLine1();
  const word2 = getWordMarkLine2();
  const localeKey = pickLocaleKey(locale);

  const copy = useMemo(() => {
    const raw = homeHero as Record<LocaleKey, HeroJson>;
    const base = raw[localeKey] || raw.en;
    const inj = (s: string) => injectAppName(s, app);
    const metrics = (base.metrics ?? []).map((m) => ({
      value: inj(m.value),
      label: inj(m.label),
    }));
    return {
      eyebrow: inj(base.eyebrow),
      headline: inj(base.headline),
      tagline: inj(base.tagline),
      lead: inj(base.lead ?? base.tagline),
      primaryCTA: inj(base.primaryCTA),
      secondaryCTA: inj(base.secondaryCTA),
      scrollHint: inj(base.scrollHint),
      socialProof: base.socialProof ? inj(base.socialProof) : '',
      metrics,
      titleLine1: base.heroTitleLine1
        ? inj(base.heroTitleLine1)
        : word1 || inj(base.title),
      titleGradient: base.heroTitleGradient
        ? inj(base.heroTitleGradient)
        : word2 || inj(base.subtitle),
      showcaseTopic: inj(base.showcaseTopic ?? ''),
      showcaseProgress: inj(base.showcaseProgress ?? ''),
      showcaseQuestion: inj(base.showcaseQuestion ?? ''),
      showcaseOptionA: inj(base.showcaseOptionA ?? ''),
      showcaseOptionB: inj(base.showcaseOptionB ?? ''),
      showcaseOptionC: inj(base.showcaseOptionC ?? ''),
      showcaseOptionD: inj(base.showcaseOptionD ?? ''),
      showcaseXpLabel: inj(base.showcaseXpLabel ?? 'XP'),
      showcaseXpValue: inj(base.showcaseXpValue ?? '320'),
      showcaseStreak: inj(base.showcaseStreak ?? '12'),
      showcaseStreakSuffix: inj(base.showcaseStreakSuffix ?? ''),
      showcaseStreakSub: inj(base.showcaseStreakSub ?? ''),
      showcaseBadgeTitle: inj(base.showcaseBadgeTitle ?? ''),
      showcaseBadgeSub: inj(base.showcaseBadgeSub ?? ''),
      showcaseXpGain: inj(base.showcaseXpGain ?? '+20 XP'),
    };
  }, [localeKey, app, word1, word2]);

  const primaryHref = localizePath(locale, '/contact');
  const secondaryHref = localizePath(locale, '/blog');

  const avatarMid = copy.metrics[1]?.value ?? '14';

  return (
    <section
      className="relative flex min-h-[var(--web-appearance-min-h-b37fab355)] flex-col overflow-hidden border-b border-slate-200/[var(--web-appearance-color-opacity-f39dda099)]"
      aria-labelledby="hero-title"
    >
      <div
        className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(180deg,var(--gm-bg)_0%,var(--gm-surface)_42%,var(--gm-bg-deep)_100%)]"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(circle_at_18%_12%,color-mix(in_srgb,var(--gm-primary)_20%,transparent),transparent_28%),radial-gradient(circle_at_86%_10%,color-mix(in_srgb,var(--gm-gold)_16%,transparent),transparent_25%)]"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute inset-0 -z-10 opacity-[var(--web-appearance-opacity-bffb16d6f)] [mask-image:linear-gradient(to_bottom,color-mix(in_srgb,var(--gm-sand-900)_85%,transparent),transparent_72%)] [background-image:linear-gradient(color-mix(in_srgb,var(--gm-sand-900)_3.5%,transparent)_1px,transparent_1px),linear-gradient(90deg,color-mix(in_srgb,var(--gm-sand-900)_3.5%,transparent)_1px,transparent_1px)] [background-size:42px_42px]"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -right-[140px] bottom-5 -z-10 h-[min(520px,90vw)] w-[min(520px,90vw)] max-w-[var(--web-appearance-max-w-9a2336c42)] rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--gm-primary)_18%,transparent),transparent_66%)]"
        aria-hidden
      />

      <div className="container relative z-10 flex flex-1 flex-col justify-center py-16 md:py-20 lg:py-24">
        <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1.04fr)_minmax(280px,0.96fr)] lg:gap-14">
          <div className="mx-auto max-w-xl text-center lg:mx-0 lg:max-w-none lg:text-left">
            <div className="hero-eyebrow-pill mx-auto lg:mx-0">
              <span className="hero-eyebrow-dot" aria-hidden />
              <span>{copy.eyebrow}</span>
            </div>

            <h1
              id="hero-title"
              className="font-display mt-6 text-[length:var(--web-appearance-text-12fbc3d0c)] font-extrabold leading-[var(--web-appearance-leading-119e73cae)] tracking-[var(--web-appearance-tracking-3fa51e874)] text-(--gm-text)"
            >
              <span className="block">{copy.titleLine1}</span>
              <span className="text-gradient-brand">{copy.titleGradient}</span>
            </h1>

            <p className="mx-auto mt-6 max-w-[var(--web-appearance-max-w-c50cab4c7)] text-pretty text-[length:var(--web-appearance-text-b39008b01)] leading-[var(--web-appearance-leading-f4881c772)] text-(--gm-text-dim) lg:mx-0">
              {copy.lead}
            </p>

            <h2
              className="font-sans mx-auto mt-6 max-w-3xl text-[length:var(--web-appearance-text-14eaf754d)] font-semibold leading-snug text-(--gm-text-dim) lg:mx-0 [&>em]:text-(--gm-primary) [&>em]:not-italic [&>strong]:font-semibold [&>strong]:text-(--gm-text)"
              dangerouslySetInnerHTML={{ __html: copy.headline }}
            />

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5 lg:justify-start">
              <Link href={primaryHref} className="btn-hero-primary min-w-[var(--web-appearance-min-w-96f55d5e4)]">
                {copy.primaryCTA}
                <ArrowRight size={18} className="shrink-0" aria-hidden />
              </Link>
              <Link href={secondaryHref} className="btn-hero-secondary min-w-[var(--web-appearance-min-w-96f55d5e4)]">
                {copy.secondaryCTA}
              </Link>
            </div>

            {copy.socialProof ? (
              <div
                className="mt-7 flex flex-wrap items-center justify-center gap-3 text-sm font-extrabold text-(--gm-text-dim) lg:justify-start"
                aria-label={copy.socialProof}
              >
                <div className="flex items-center -space-x-2.5" aria-hidden>
                  <div className="grid size-[var(--web-appearance-size-929994f59)] place-items-center rounded-full border-[length:var(--web-appearance-border-ac33ff910)] border-(--gm-surface) bg-gradient-to-br from-(--gm-gold-100) to-(--gm-primary) text-[length:var(--web-appearance-text-145f2f534)] font-black text-(--gm-sand-900) shadow-md first:ml-0">
                    {copy.showcaseXpLabel}
                  </div>
                  <div className="grid size-[var(--web-appearance-size-929994f59)] place-items-center rounded-full border-[length:var(--web-appearance-border-ac33ff910)] border-(--gm-surface) bg-gradient-to-br from-(--gm-gold-100) to-(--gm-primary) text-[length:var(--web-appearance-text-145f2f534)] font-black text-(--gm-sand-900) shadow-md">
                    {avatarMid}
                  </div>
                  <div className="grid size-[var(--web-appearance-size-929994f59)] place-items-center rounded-full border-[length:var(--web-appearance-border-ac33ff910)] border-(--gm-surface) bg-gradient-to-br from-(--gm-gold-100) to-(--gm-primary) text-[length:var(--web-appearance-text-145f2f534)] font-black text-(--gm-sand-900) shadow-md">
                    ✓
                  </div>
                </div>
                <span className="max-w-xs text-left lg:max-w-none">{copy.socialProof}</span>
              </div>
            ) : null}

            {copy.metrics.length > 0 ? (
              <div
                className="mt-9 grid max-w-[var(--web-appearance-max-w-250a23eed)] grid-cols-1 gap-3.5 sm:grid-cols-3 lg:mx-0"
                aria-label={copy.scrollHint}
              >
                {copy.metrics.map((m) => (
                  <div key={`${m.value}-${m.label}`} className="hero-metric-card text-left">
                    <strong className="block text-3xl tracking-[var(--web-appearance-tracking-a75bb05fe)] text-(--gm-text)">{m.value}</strong>
                    <span className="mt-2 block text-[length:var(--web-appearance-text-145f2f534)] font-extrabold text-(--gm-muted)">{m.label}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div
            className="relative mx-auto hidden min-h-[var(--web-appearance-min-h-c09f5af38)] w-full max-w-[var(--web-appearance-max-w-c09f5af38)] place-items-center lg:grid"
            aria-hidden
          >
            <div className="absolute inset-x-0 bottom-8 mx-auto h-[min(520px,70vw)] w-[min(520px,95%)] animate-tg-hero-float rounded-[var(--web-appearance-rounded-9e03a1d11)] bg-[radial-gradient(circle_at_34%_22%,color-mix(in_srgb,var(--gm-surface)_90%,transparent),transparent_22%),linear-gradient(135deg,var(--gm-gold-100),var(--gm-primary-light)_48%,var(--gm-primary))] opacity-[var(--web-appearance-opacity-5bcccbeaf)] shadow-[0_24px_70px_var(--gm-shadow-glow)]" />

            <div className="absolute right-0 top-[8%] z-[3] max-w-[var(--web-appearance-max-w-46bd065c3)] rotate-[-8deg] rounded-2xl border border-white/[var(--web-appearance-color-opacity-af0a16397)] bg-white/[var(--web-appearance-color-opacity-883caeb7c)] px-3 py-2 shadow-lg backdrop-blur-sm">
              <div className="text-lg leading-none" aria-hidden>
                🔥
              </div>
              <div className="mt-1 text-xs font-extrabold leading-tight text-slate-800">
                {copy.showcaseStreak} {copy.showcaseStreakSuffix}
                <span className="mt-0.5 block text-[length:var(--web-appearance-text-38cb6b4a2)] font-bold text-slate-500">{copy.showcaseStreakSub}</span>
              </div>
            </div>

            <div className="relative z-[2] w-[min(380px,86vw)] rotate-[3deg] rounded-[var(--web-appearance-rounded-c98b24d7c)] bg-gradient-to-br from-(--gm-sand-900) to-(--gm-sand-800) p-3.5 shadow-[0_32px_90px_var(--gm-shadow-card)]">
              <div className="relative overflow-hidden rounded-[var(--web-appearance-rounded-9d9bfb352)] bg-gradient-to-b from-(--gm-gold-50) to-(--gm-surface) px-4 pb-5 pt-12">
                <div className="absolute left-1/2 top-5 h-7 w-[var(--web-appearance-w-aba54c321)] -translate-x-1/2 rounded-full bg-(--gm-sand-900)/90" />
                <div className="mb-3 flex items-center justify-between text-[length:var(--web-appearance-text-6d3b65a0d)] font-extrabold text-(--gm-text-dim)">
                  <span className="rounded-full bg-(--gm-gold-100) px-2.5 py-1 text-(--gm-sand-900)">
                    {copy.showcaseXpLabel} <strong className="tabular-nums">{copy.showcaseXpValue}</strong>
                  </span>
                  <span className="rounded-full bg-(--gm-gold-200) px-2 py-0.5 text-(--gm-sand-900)">🔥 {copy.showcaseStreak}</span>
                </div>
                <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-(--gm-gold-100)">
                  <div className="h-full w-[var(--web-appearance-w-af0a16397)] rounded-full bg-(--gm-primary)" />
                </div>
                <p className="text-[length:var(--web-appearance-text-6d3b65a0d)] font-bold text-(--gm-muted)">
                  {copy.showcaseTopic} · {copy.showcaseProgress}
                </p>
                <p className="mt-2 text-sm font-extrabold leading-snug text-(--gm-text)">{copy.showcaseQuestion}</p>
                <ul className="mt-3 space-y-1.5 text-[length:var(--web-appearance-text-6d3b65a0d)] font-bold text-(--gm-text-dim)">
                  <li className="rounded-xl border border-(--gm-border-soft) bg-(--gm-surface)/80 px-2.5 py-2">{copy.showcaseOptionA}</li>
                  <li className="rounded-xl border border-(--gm-primary-light) bg-(--gm-gold-50) px-2.5 py-2 text-(--gm-sand-900)">
                    {copy.showcaseOptionB}{' '}
                    <span className="float-right text-(--gm-primary)" aria-hidden>
                      ✓
                    </span>
                  </li>
                  <li className="rounded-xl border border-(--gm-border-soft) bg-(--gm-surface)/80 px-2.5 py-2">{copy.showcaseOptionC}</li>
                  <li className="rounded-xl border border-(--gm-border-soft) bg-(--gm-surface)/80 px-2.5 py-2">{copy.showcaseOptionD}</li>
                </ul>
                <div className="mt-3 flex items-center justify-between rounded-xl bg-(--gm-primary) px-3 py-2 text-xs font-extrabold text-(--gm-surface)">
                  <span>{copy.showcaseXpGain}</span>
                </div>
              </div>
            </div>

            <div className="absolute bottom-[var(--web-appearance-bottom-d9d689c78)] left-0 z-[3] max-w-[var(--web-appearance-max-w-461c79188)] rotate-[6deg] rounded-2xl border border-white/[var(--web-appearance-color-opacity-af0a16397)] bg-white/[var(--web-appearance-color-opacity-883caeb7c)] px-3 py-2 shadow-lg backdrop-blur-sm">
              <div className="text-lg leading-none" aria-hidden>
                🏆
              </div>
              <div className="mt-1 text-xs font-extrabold leading-tight text-(--gm-text)">
                {copy.showcaseBadgeTitle}
                <span className="mt-0.5 block text-[length:var(--web-appearance-text-38cb6b4a2)] font-bold text-(--gm-muted)">{copy.showcaseBadgeSub}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="pointer-events-none absolute bottom-8 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-3 font-display text-[length:var(--web-appearance-text-38cb6b4a2)] uppercase tracking-[var(--web-appearance-tracking-a66993ac7)] text-(--gm-muted) opacity-[var(--web-appearance-opacity-973b372a5)]">
        <span>{copy.scrollHint}</span>
        <div className="relative h-12 w-px bg-gradient-to-b from-(--gm-border) to-transparent">
          <div className="absolute left-0 top-0 h-1/2 w-full origin-top animate-[var(--web-appearance-animate-d03498d7c)] bg-(--gm-primary)" />
        </div>
      </div>
    </section>
  );
}
