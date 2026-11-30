import { GoogleAuth } from 'google-auth-library';
import type { RowDataPacket } from 'mysql2';
import { pool } from '@/db/client';
import { publicOrigin, sitemapPaths } from './sitemap';

const dayMs = 86_400_000;
const property = () => process.env.PROMATS_GSC_PROPERTY?.trim();
const keyFile = () => process.env.PROMATS_GSC_CREDENTIALS_FILE?.trim();
const siteDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());

export function growthProviders() {
  return {
    searchConsole: Boolean(property() && keyFile()),
    analytics: Boolean(/^\d+$/.test(process.env.PROMATS_GA4_PROPERTY_ID?.trim() ?? '') && process.env.PROMATS_GA4_CREDENTIALS_FILE?.trim()),
  };
}

type SearchRow = { keys?: string[]; clicks: number; impressions: number; position: number };

export async function measureGrowth() {
  const site = property();
  const keyFilename = keyFile();
  if (!site || !keyFilename) throw new Error('growth_gsc_not_configured');
  const origin = publicOrigin();
  if (site !== 'sc-domain:promats.com.tr' && site !== origin + '/') throw new Error('growth_gsc_wrong_property');

  const client = await new GoogleAuth({ keyFilename, scopes: ['https://www.googleapis.com/auth/webmasters.readonly'] }).getClient();
  const url = 'https://www.googleapis.com/webmasters/v3/sites/' + encodeURIComponent(site) + '/searchAnalytics/query';
  const today = siteDay();
  const from = (days: number) => new Date(Date.parse(today) - days * dayMs).toISOString().slice(0, 10);
  const periodStart = from(9), periodEnd = from(3);
  const query = async (startDate: string, endDate: string, dimension: string, rowLimit: number) => {
    const response = await client.request<{ rows?: SearchRow[] }>({
      url, method: 'POST', timeout: 15000, data: { startDate, endDate, dimensions: [dimension], dataState: 'final', rowLimit },
    });
    return response.data.rows ?? [];
  };
  const [days, pages, queries, paths, [inspections]] = await Promise.all([
    query(from(28), periodEnd, 'date', 100),
    query(periodStart, periodEnd, 'page', 5000),
    query(periodStart, periodEnd, 'query', 100),
    sitemapPaths(origin),
    pool.query<RowDataPacket[]>("SELECT value FROM site_settings WHERE \`key\` LIKE 'web.promats.gsc.article.%'"),
  ]);
  const aggregate = (start: string, end: string) => {
    const result = { clicks: 0, impressions: 0, weightedPosition: 0 };
    for (const row of days) {
      const date = row.keys?.[0] ?? '';
      if (date < start || date > end) continue;
      result.clicks += row.clicks; result.impressions += row.impressions;
      result.weightedPosition += row.impressions * row.position;
    }
    return result;
  };
  const latest = aggregate(periodStart, periodEnd);
  const prior = aggregate(from(16), from(10));
  const byDay = new Map(days.map(row => [row.keys?.[0], row]));
  const byPage = new Map(pages.map(row => [row.keys?.[0], row]));
  const known = new Map<string, { verdict?: string; coverageState?: string }>();
  for (const inspection of inspections) {
    try {
      const result = JSON.parse(inspection.value);
      const link = new URL(result.inspectionUrl);
      if (link.origin === origin) known.set(link.pathname + link.search, result);
    } catch { /* Skip an incomplete saved URL inspection. */ }
  }
  const coverage = new Map<string, number>();
  const priority = paths.map(path => {
    const row = byPage.get(origin + path);
    const inspection = known.get(path);
    const state = inspection?.coverageState ?? (inspection?.verdict === 'PASS' ? 'Indexed' : inspection?.verdict) ?? 'denetlenmedi';
    coverage.set(state, (coverage.get(state) ?? 0) + 1);
    return { path, state, clicks: row?.clicks ?? 0, impressions: row?.impressions ?? 0, position: row?.position ?? null };
  });
  const top = (rows: SearchRow[], count: number, prefix = '') => [...rows].sort((a, b) => b.impressions - a.impressions)
    .slice(0, count).map(row => ({
      key: prefix && row.keys?.[0]?.startsWith(prefix) ? row.keys[0].slice(prefix.length) || '/' : row.keys?.[0] ?? '',
      clicks: row.clicks, impressions: row.impressions, position: row.position,
    }));
  return {
    measuredOn: today, periodStart, periodEnd,
    clicks: latest.clicks, impressions: latest.impressions,
    avgPosition: latest.impressions ? latest.weightedPosition / latest.impressions : null,
    prevClicks: prior.clicks, prevImpressions: prior.impressions,
    pagesWithImpressions: pages.filter(row => row.impressions > 0).length,
    indexedUrls: null,
    priorityIndexed: paths.some(path => known.has(path)) ? paths.filter(path => known.get(path)?.verdict === 'PASS').length : null,
    priorityTotal: paths.length, googleVisitors: null,
    data: {
      daily: Array.from({ length: 29 }, (_, i) => {
        const date = from(28 - i), row = byDay.get(date);
        return { date, clicks: date <= periodEnd ? row?.clicks ?? 0 : null, impressions: date <= periodEnd ? row?.impressions ?? 0 : null, position: row?.position ?? null, google: null };
      }),
      topPages: top(pages, 20, origin), topQueries: top(queries, 100), priority,
      coverage: Array.from(coverage.entries(), ([state, n]) => ({ state, n })),
      alignedPeriods: true, gscFinalThrough: periodEnd,
    },
  };
}

export type GrowthMeasurement = Awaited<ReturnType<typeof measureGrowth>>;
