import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { GoogleAuth } from 'google-auth-library';

const origin = 'https://promats.com.tr';
const settingPrefix = 'web.promats.gsc.article.';
const property = () => process.env.PROMATS_GSC_PROPERTY?.trim();
const credentialsPath = () => process.env.PROMATS_GSC_CREDENTIALS_FILE?.trim();

type IndexStatus = {
  verdict?: string;
  coverageState?: string;
  indexingState?: string;
  lastCrawlTime?: string;
  googleCanonical?: string;
  userCanonical?: string;
};
type ArticleRow = { id: number; slug: string; language_id: number; status: number };

function articleUrl(article: ArticleRow) {
  return origin + '/' + (article.language_id === 2 ? 'en' : 'tr') + '/blog/' + encodeURIComponent(article.slug);
}

export function registerArticleSearchConsole(app: FastifyInstance) {
  app.get('/web/promats/articles/search-console', async () => {
    const [checks] = await app.mysql.query<any[]>('SELECT `key`, value FROM site_settings WHERE `key` LIKE ?', [settingPrefix + '%']);
    return {
      configured: Boolean(property() && credentialsPath()),
      inspections: Object.fromEntries(checks.flatMap(row => {
        try { return [[row.key.slice(settingPrefix.length), JSON.parse(row.value)]]; }
        catch { return []; }
      })),
    };
  });

  app.post<{Params: {id: string}}>('/web/promats/articles/:id/search-console', async (req, reply) => {
    if (!/^[1-9]\d{0,9}$/.test(req.params.id)) return reply.code(400).send({ error: { message: 'Geçersiz blog kaydı.' } });
    const [articles] = await app.mysql.query<any[]>('SELECT id, slug, language_id, status FROM web_promats_articles WHERE id=? LIMIT 1', [req.params.id]);
    const article = articles[0] as ArticleRow | undefined;
    if (!article || !article.slug) return reply.code(404).send({ error: { message: 'Blog adresi bulunamadı.' } });
    if (Number(article.status) !== 0) return reply.code(409).send({ error: { message: 'Search Console kontrolü yayımlanmış yazılar içindir.' } });
    const siteUrl = property();
    const keyFilename = credentialsPath();
    if (!siteUrl || !keyFilename) return reply.code(503).send({ error: { message: 'Promats Search Console bağlantısı kurulmamış.' } });
    const inspectionUrl = articleUrl(article);
    try {
      const auth = new GoogleAuth({ keyFilename, scopes: ['https://www.googleapis.com/auth/webmasters.readonly'] });
      const client = await auth.getClient();
      const provider = await client.request<{ inspectionResult?: { indexStatusResult?: IndexStatus } }>({
        url: 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',
        method: 'POST', timeout: 12000, data: { inspectionUrl, siteUrl, languageCode: 'tr-TR' },
      });
      const status = provider.data.inspectionResult?.indexStatusResult;
      if (!status?.verdict) return reply.code(502).send({ error: { message: 'Google indeks durumu döndürmedi.' } });
      const result = { ...status, checkedAt: new Date().toISOString(), inspectionUrl, slug: article.slug, languageId: article.language_id };
      await app.mysql.execute(
        'INSERT INTO site_settings (id, `key`, value) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE value=VALUES(value), updated_at=NOW(3)',
        [randomUUID(), settingPrefix + article.id, JSON.stringify(result)],
      );
      return result;
    } catch (error) {
      const upstreamCode = (error as { response?: {status: number} }).response?.status;
      req.log.warn({ upstreamCode }, 'promats_article_inspection_failed');
      return reply.code(502).send({ error: { message: upstreamCode === 403
        ? 'Search Console hesabının bu mülkte URL inceleme yetkisi yok.'
        : 'Google Search Console kontrolü tamamlanamadı.' } });
    }
  });
}
