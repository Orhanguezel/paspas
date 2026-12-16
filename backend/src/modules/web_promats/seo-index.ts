import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { RowDataPacket } from 'mysql2';
import { publicOrigin, sitemapPaths } from '@/modules/growth/sitemap';
import { inspectPromatsUrl, promatsGscConfigured, queryPromatsSearchAnalytics, type IndexStatus } from '@/modules/promats-gsc/client';
import { checkIndexPermission, readPromatsRobots, type IndexPermission } from './seo-live';

const snapshotKey = 'web.promats.gsc.seo-index';
const basePath = '/web/promats/seo-index';
type GoogleResult = IndexStatus & { checkedAt: string };
type SeoPage = {
  url: string;
  permission: IndexPermission;
  detail?: string;
  google?: GoogleResult;
  googleError?: string;
};
type Snapshot = { checkedAt: string | null; pages: SeoPage[]; discoveryWarning?: string };
type PublishedPage = RowDataPacket & { slug: string; language_id: number; section: string };

async function readSnapshot(app: FastifyInstance): Promise<Snapshot> {
  const [rows] = await app.mysql.query<(RowDataPacket & { value: string })[]>(
    'SELECT value FROM site_settings WHERE `key` = ? LIMIT 1', [snapshotKey],
  );
  return rows[0] ? JSON.parse(rows[0].value) as Snapshot : { checkedAt: null, pages: [] };
}

async function searchConsolePaths(origin: string) {
  const day = 86_400_000;
  const end = Date.now() - 3 * day;
  const date = (timestamp: number) => new Date(timestamp).toISOString().slice(0, 10);
  const [rows] = await queryPromatsSearchAnalytics([{
    startDate: date(end - 27 * day), endDate: date(end), dimension: 'page', rowLimit: 500,
  }]);
  return rows.flatMap(row => {
    const url = URL.parse(row.keys?.[0] ?? '');
    return url?.origin === origin && !url.search && !url.hash && !url.username && !url.password ? [url.pathname] : [];
  });
}

async function inventory(app: FastifyInstance) {
  const origin = publicOrigin();
  const [sitemap, [published], googlePaths] = await Promise.all([
    sitemapPaths(origin),
    app.mysql.query<PublishedPage[]>(`
      SELECT slug, language_id, IF(language_id=2, 'resources/', 'kaynaklar/') AS section FROM web_promats_articles
      WHERE status=0 AND language_id IN (1,2) AND slug IS NOT NULL AND slug<>''
      UNION ALL
      SELECT slug, language_id, '' AS section FROM web_promats_special_pages
      WHERE status=0 AND language_id IN (1,2) AND slug IS NOT NULL AND slug<>''
    `),
    searchConsolePaths(origin).catch(() => null),
  ]);
  const paths = new Set([...sitemap, ...googlePaths ?? []]);
  for (const locale of ['tr', 'en']) {
    paths.add(`/${locale}`);
    paths.add(`/${locale}/editorial-policy`);
  }
  for (const page of published) {
    paths.add(`/${page.language_id === 2 ? 'en' : 'tr'}/${page.section}${encodeURIComponent(page.slug)}`);
  }
  return {
    urls: [...paths].map(path => new URL(origin + path)).sort((a, b) => a.pathname.localeCompare(b.pathname)),
    discoveryWarning: googlePaths === null ? 'Google arama verisindeki ek adresler yüklenemedi.' : undefined,
  };
}

async function inspect(url: URL, prior: SeoPage | undefined) {
  try {
    const result = await inspectPromatsUrl(url.href);
    if (!result?.verdict) return { google: prior?.google, googleError: 'Google indeks sonucu döndürmedi.' };
    return { google: { ...result, checkedAt: new Date().toISOString() } };
  } catch (error) {
    const status = (error as { response?: { status?: number } }).response?.status;
    return {
      google: prior?.google,
      googleError: status === 429 ? 'Google denetim kotası doldu.' : 'Google denetimi tamamlanamadı.',
    };
  }
}

async function refreshSnapshot(app: FastifyInstance) {
  const [{ urls, discoveryWarning }, robots, previous] = await Promise.all([
    inventory(app), readPromatsRobots().catch(() => null), readSnapshot(app),
  ]);
  const previousByUrl = new Map(previous.pages.map(page => [page.url, page]));
  const pages: SeoPage[] = new Array(urls.length);
  let next = 0;
  async function worker() {
    while (next < urls.length) {
      const index = next++;
      const url = urls[index];
      const [permission, google] = await Promise.all([
        checkIndexPermission(url, robots), inspect(url, previousByUrl.get(url.href)),
      ]);
      pages[index] = { url: url.href, ...permission, ...google };
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, urls.length) }, worker));
  const snapshot: Snapshot = { checkedAt: new Date().toISOString(), pages, discoveryWarning };
  await app.mysql.query(
    'INSERT INTO site_settings (id, `key`, value) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE value=VALUES(value), updated_at=NOW(3)',
    [randomUUID(), snapshotKey, JSON.stringify(snapshot)],
  );
}

const editorSources = {
  products: { table: 'web_promats_products', tr: '/urunler', en: '/products' },
  pages: { table: 'web_promats_special_pages', tr: '', en: '' },
  articles: { table: 'web_promats_articles', tr: '/kaynaklar', en: '/resources' },
};

export function registerSeoIndex(app: FastifyInstance) {
  let job: Promise<void> | undefined;
  let refreshError: string | undefined;

  app.get(basePath, async () => ({
    ...await readSnapshot(app),
    configured: promatsGscConfigured(),
    running: Boolean(job),
    refreshError,
  }));

  app.get<{ Params: { section: string; id: string } }>(`${basePath}/editor/:section/:id`, async (req, reply) => {
    const { section, id } = req.params;
    if (!Object.hasOwn(editorSources, section) || !/^[1-9]\d{0,9}$/.test(id)) {
      return reply.code(400).send({ error: 'Geçersiz web kaydı.' });
    }
    const source = editorSources[section as keyof typeof editorSources];
    const [[record]] = await app.mysql.query<(PublishedPage & { status: number })[]>(
      `SELECT slug,language_id,status FROM ${source.table} WHERE id=? LIMIT 1`, [id],
    );
    if (!record) return reply.code(404).send({ error: 'Web kaydı bulunamadı.' });
    if (Number(record.status) !== 0 || !record.slug) return { published: false };
    const locale = record.language_id === 2 ? 'en' : 'tr';
    const url = new URL(`/${locale}${source[locale]}/${encodeURIComponent(record.slug)}`, publicOrigin());
    const configured = promatsGscConfigured();
    const snapshot = await readSnapshot(app);
    const prior = snapshot.pages.find(page => page.url === url.href);
    const [permission, google] = await Promise.all([
      readPromatsRobots().catch(() => null).then(robots => checkIndexPermission(url, robots)),
      configured ? inspect(url, prior) : { google: prior?.google },
    ]);
    return { published: true, configured, url: url.href, ...permission, ...google };
  });

  app.post(`${basePath}/refresh`, async (_req, reply) => {
    if (!promatsGscConfigured()) {
      return reply.code(503).send({ error: { message: 'Promats Search Console bağlantısı kurulmamış.' } });
    }
    if (!job) {
      refreshError = undefined;
      job = refreshSnapshot(app).catch(error => {
        app.log.warn({ err: error }, 'promats_seo_refresh_failed');
        refreshError = 'SEO denetimi tamamlanamadı. Son kayıtlı sonuçlar gösteriliyor.';
      }).finally(() => { job = undefined; });
    }
    return reply.code(202).send({ running: true });
  });
}
