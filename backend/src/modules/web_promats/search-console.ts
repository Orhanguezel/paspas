import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { inspectPromatsUrl, promatsGscConfigured } from '@/modules/promats-gsc/client';

const origin = 'https://promats.com.tr';
const settingPrefix = 'web.promats.gsc.article.';
type ArticleRow = { id: number; slug: string; language_id: number; status: number };

function articleUrl(article: Pick<ArticleRow, 'slug' | 'language_id'>) {
  return origin + (article.language_id === 2 ? '/en/resources/' : '/tr/kaynaklar/') + encodeURIComponent(article.slug);
}

export function registerArticleSearchConsole(app: FastifyInstance) {
  app.get('/web/promats/articles/search-console', async () => {
    const [checks] = await app.mysql.query<any[]>('SELECT `key`, value FROM site_settings WHERE `key` LIKE ?', [settingPrefix + '%']);
    return {
      configured: promatsGscConfigured(),
      inspections: Object.fromEntries(checks.flatMap(row => {
        try {
          const result = JSON.parse(row.value);
          if (typeof result?.slug !== 'string' || result.inspectionUrl !== articleUrl({ slug: result.slug, language_id: result.languageId })) return [];
          return [[row.key.slice(settingPrefix.length), result]];
        } catch { return []; }
      })),
    };
  });

  app.post<{Params: {id: string}}>('/web/promats/articles/:id/search-console', async (req, reply) => {
    if (!/^[1-9]\d{0,9}$/.test(req.params.id)) return reply.code(400).send({ error: { message: 'Geçersiz blog kaydı.' } });
    const [articles] = await app.mysql.query<any[]>('SELECT id, slug, language_id, status FROM web_promats_articles WHERE id=? LIMIT 1', [req.params.id]);
    const article = articles[0] as ArticleRow | undefined;
    if (!article || !article.slug) return reply.code(404).send({ error: { message: 'Blog adresi bulunamadı.' } });
    if (Number(article.status) !== 0) return reply.code(409).send({ error: { message: 'Search Console kontrolü yayımlanmış yazılar içindir.' } });
    if (!promatsGscConfigured()) return reply.code(503).send({ error: { message: 'Promats Search Console bağlantısı kurulmamış.' } });
    const inspectionUrl = articleUrl(article);
    try {
      const status = await inspectPromatsUrl(inspectionUrl);
      if (!status?.verdict) return reply.code(502).send({ error: { message: 'Google indeks durumu döndürmedi.' } });
      const result = { ...status, checkedAt: new Date().toISOString(), inspectionUrl, slug: article.slug, languageId: article.language_id };
      await app.mysql.query(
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
