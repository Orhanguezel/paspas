import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getSerperApiKey } from "@/modules/crm-enrichment/serper";
import { publicOrigin } from './sitemap';

const queryBody = z.object({ query: z.string().trim().min(2).max(200) });
const canonicalHost = (host: string) => host.toLowerCase().replace(/^www\./, '');

type OrganicResult = { link?: unknown; title?: unknown; position?: unknown };

export function parseGrowthSerp(payload: unknown, ownHost: string) {
  const organic = (payload as { organic?: unknown } | null)?.organic;
  if (!Array.isArray(organic)) return [];
  return organic.slice(0, 10).flatMap((entry: OrganicResult | null, index) => {
    const url = typeof entry?.link === 'string' ? URL.parse(entry.link) : null;
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) return [];
    const domain = canonicalHost(url.hostname);
    const rank = Number(entry?.position);
    return [{
      position: Number.isSafeInteger(rank) && rank > 0 ? rank : index + 1,
      url: url.href, domain,
      title: typeof entry?.title === 'string' ? entry.title.slice(0, 500) : domain,
      own: domain === canonicalHost(ownHost),
    }];
  });
}

let scanning = false;
export function registerGrowthSerp(app: FastifyInstance) {
  app.post('/growth/competitors/scan', async (req, reply) => {
    const parsed = queryBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Arama sorgusu 2–200 karakter olmalı.' });
    const key = await getSerperApiKey();
    if (!key) return reply.code(503).send({ error: 'Promats için Google rakip taraması bağlantısı yapılandırılmamış.' });
    if (scanning) return reply.code(409).send({ error: 'Bir rakip taraması sürüyor.' });
    scanning = true;
    try {
      const response = await fetch('https://google.serper.dev/search', {
        method: 'POST',
        headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: parsed.data.query, gl: 'tr', hl: 'tr', num: 10, page: 1 }),
        redirect: 'error', signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) return reply.code(502).send({ error: 'Google arama sonuçları alınamadı.' });
      return { query: parsed.data.query, measuredAt: new Date().toISOString(), rows: parseGrowthSerp(await response.json(), new URL(publicOrigin()).hostname) };
    } catch {
      return reply.code(502).send({ error: 'Google arama sonuçları alınamadı.' });
    } finally {
      scanning = false;
    }
  });
}
