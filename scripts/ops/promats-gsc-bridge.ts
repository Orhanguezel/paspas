// Installs on the Tanitio host. The host keeps its Google credential.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import type { z as Zod } from 'zod';

const backend = '/var/www/ekosistem-sosyal-medya/backend';
const requireBackend = createRequire(backend + '/package.json');
const { z } = requireBackend('zod') as { z: typeof Zod };
const property = 'sc-domain:promats.com.tr';
const scope = 'https://www.googleapis.com/auth/webmasters.readonly';
const day = 86_400_000;

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
});
const query = z.object({
  startDate: date,
  endDate: date,
  dimension: z.enum(['date','page','query']),
  rowLimit: z.number().int().min(1).max(5000),
}).strict().refine(({ startDate, endDate }) => {
  const from = Date.parse(startDate), to = Date.parse(endDate);
  return from <= to && to - from <= 31 * day && from >= Date.now() - 100 * day && to <= Date.now();
});
const inspectionUrl = z.string().max(1000).refine(value => {
  try {
    const url = new URL(value);
    if (url.origin !== 'https://promats.com.tr' || url.href !== value || url.username || url.password || url.search || url.hash) return false;
    if (/^\/(?:tr|en)?\/?$/.test(url.pathname)) return true;
    const match = url.pathname.match(/^\/(?:tr\/|en\/)?([^/]+)$|^\/(?:tr|en)\/(?:blog|kaynaklar|resources|urunler|products)\/([^/]+)$/);
    if (!match) return false;
    const slug = decodeURIComponent(match[1] ?? match[2]);
    return slug !== '.' && slug !== '..' && !/[\\/\u0000-\u001f\u007f]/.test(slug);
  } catch {
    return false;
  }
});
const request = z.discriminatedUnion('action', [
  z.object({ action: z.literal('inspect'), inspectionUrl }).strict(),
  z.object({ action: z.literal('analytics'), queries: z.array(query).min(1).max(3) }).strict(),
]);

function fail(status: number): never {
  process.stdout.write(JSON.stringify({ status }));
  process.exit(1);
}

async function readRequest() {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 4096) fail(400);
    chunks.push(chunk);
  }
  try {
    return request.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  } catch {
    return fail(400);
  }
}

const input = await readRequest();
const output = (value: unknown) => new Promise<void>((resolve, reject) => {
  process.stdout.write(JSON.stringify({ data: value }), error => error ? reject(error) : resolve());
});
try {
  const { google } = requireBackend('googleapis') as typeof import('googleapis');
  const { parseServiceAccountJson } = await import(pathToFileURL(backend + '/dist/modules/marketing/google-sa.js').href);
  const key = await parseServiceAccountJson('promats');
  if (!key?.client_email || !key.private_key) fail(503);
  const auth = new google.auth.JWT({ email: key.client_email, key: key.private_key, scopes: [scope] });

  if (input.action === 'inspect') {
    const api = google.searchconsole({ version: 'v1', auth });
    const { data } = await api.urlInspection.index.inspect({
      requestBody: { inspectionUrl: input.inspectionUrl, siteUrl: property, languageCode: 'tr-TR' },
    }, { timeout: 15000, retry: false });
    const result = data.inspectionResult?.indexStatusResult;
    if (!result?.verdict) fail(502);
    await output({ ...result, inspectionResultLink: data.inspectionResult?.inspectionResultLink });
  } else {
    const api = google.webmasters({ version: 'v3', auth });
    const rows = await Promise.all(input.queries.map(async ({ startDate, endDate, dimension, rowLimit }) => {
      const { data } = await api.searchanalytics.query({
        siteUrl: property,
        requestBody: { startDate, endDate, dimensions: [dimension], dataState: 'final', rowLimit },
      }, { timeout: 15000, retry: false });
      return data.rows ?? [];
    }));
    await output(rows);
  }
  process.exit(0);
} catch (err) {
  const status = (err as { response?: { status?: number } }).response?.status;
  fail(status === 403 || status === 429 ? status : 502);
}
