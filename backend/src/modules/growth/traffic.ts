import { GoogleAuth } from 'google-auth-library';
import { publicOrigin } from './sitemap';

type GaRow = { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] };
const asDay = (value: string) => value.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');

export async function readTrafficStats(days: number) {
  const property = process.env.PROMATS_GA4_PROPERTY_ID?.trim();
  const keyFilename = process.env.PROMATS_GA4_CREDENTIALS_FILE?.trim();
  if (!property || !/^\d+$/.test(property) || !keyFilename) return { available: false, configured: false };

  const to = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const from = new Date(Date.parse(to) - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  const client = await new GoogleAuth({ keyFilename, scopes: ['https://www.googleapis.com/auth/analytics.readonly'] }).getClient();
  const report = async (dimensions: string[]) => {
    const response = await client.request<{ rows?: GaRow[] }>({
      url: 'https://analyticsdata.googleapis.com/v1beta/properties/' + property + ':runReport',
      method: 'POST', timeout: 15000, data: {
        dateRanges: [{ startDate: from, endDate: to }],
        dimensions: dimensions.map(name => ({ name })),
        metrics: [{ name: 'totalUsers' }, { name: 'screenPageViews' }],
        dimensionFilter: { filter: { fieldName: 'hostName', stringFilter: { matchType: 'EXACT', value: new URL(publicOrigin()).hostname } } },
        limit: 1000,
      },
    });
    return response.data.rows ?? [];
  };
  const [totals, sources, daily, campaigns] = await Promise.all([
    report([]), report(['sessionSource']), report(['date', 'sessionSource']), report(['date','sessionSource','sessionCampaignName']),
  ]);
  const stats = (row: GaRow | undefined) => ({
    visitors: Number(row?.metricValues?.[0]?.value ?? 0), pageviews: Number(row?.metricValues?.[1]?.value ?? 0),
  });
  const dimension = (row: GaRow, index: number) => row.dimensionValues?.[index]?.value ?? '';
  return {
    days, from, to, configured: true, available: sources.length > 0, totalVisitors: stats(totals[0]).visitors,
    sources: sources.map(row => ({ source: dimension(row, 0), ...stats(row) })),
    daily: daily.map(row => ({ day: asDay(dimension(row, 0)), source: dimension(row, 1), ...stats(row) })).sort((a, b) => b.day.localeCompare(a.day)),
    campaigns: campaigns.filter(row => !['','(not set)','(direct)','(organic)','(referral)'].includes(dimension(row, 2))).map(row => ({
      day: asDay(dimension(row, 0)), source: dimension(row, 1), utmSource: dimension(row, 1), utmCampaign: dimension(row, 2), ...stats(row),
    })).sort((a, b) => b.day.localeCompare(a.day)),
  };
}
