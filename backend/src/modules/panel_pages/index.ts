import { randomUUID } from 'node:crypto';

import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { z } from 'zod';

import { requireAdmin, requireAuth } from '@/common/middleware/auth';
import { pool } from '@/db/client';

export const pageSlug = z.string().min(2).max(64).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const plainText = z.string().trim().regex(/^[^\u0000-\u0008\u000B\u000C\u000E-\u001F]*$/);
const content = z.object({
  title: plainText.min(1).max(120),
  description: plainText.max(300),
  sections: z.array(z.object({
    title: plainText.min(1).max(100),
    text: plainText.min(1).max(1200),
  }).strict()).min(1).max(6),
}).strict();

export const pageDraft = z.object({
  slug: pageSlug,
  revision: z.string().guid().nullable(),
  content,
}).strict();

type Content = z.infer<typeof content>;
type Page = RowDataPacket & { slug: string; revision: string; draft: Content | string; published: Content | string | null; updated_at: Date };

const parseContent = (value: Content | string) => typeof value === 'string' ? content.parse(JSON.parse(value)) : value;

export async function getPanelPage(slug: string) {
  const [rows] = await pool.execute<Page[]>('SELECT slug, revision, draft, published, updated_at FROM admin_panel_pages WHERE slug=?', [slug]);
  const row = rows[0];
  return row ? {
    slug: row.slug,
    revision: row.revision,
    draft: parseContent(row.draft),
    published: row.published === null ? null : parseContent(row.published),
    updatedAt: row.updated_at,
  } : null;
}

export async function listPanelPages() {
  const [rows] = await pool.execute<(RowDataPacket & {
    slug: string; revision: string; title: string; publishedTitle: string | null;
  })[]>(`SELECT slug, revision, JSON_UNQUOTE(JSON_EXTRACT(draft, '$.title')) AS title,
    JSON_UNQUOTE(JSON_EXTRACT(published, '$.title')) AS publishedTitle
    FROM admin_panel_pages ORDER BY slug`);
  return rows.map(({ slug, revision, title, publishedTitle }) => ({ slug, revision, title, publishedTitle }));
}

export async function validatePageRevision(input: z.infer<typeof pageDraft>) {
  const page = await getPanelPage(input.slug);
  if ((page?.revision ?? null) !== input.revision) throw revisionConflict();
}

function revisionConflict() {
  return Object.assign(new Error('panel_sayfa_surumu_degisti'), { statusCode: 409 });
}

export async function savePanelDraft(input: z.infer<typeof pageDraft>, actor: string) {
  const revision = randomUUID();
  const draft = JSON.stringify(input.content);
  if (input.revision === null) {
    try {
      await pool.execute('INSERT INTO admin_panel_pages (slug, revision, draft, updated_by) VALUES (?, ?, ?, ?)',
        [input.slug, revision, draft, actor]);
    } catch (error) {
      if ((error as { code?: string }).code === 'ER_DUP_ENTRY') throw revisionConflict();
      throw error;
    }
  } else {
    const [result] = await pool.execute<ResultSetHeader>(
      'UPDATE admin_panel_pages SET revision=?, draft=?, updated_by=? WHERE slug=? AND revision=?',
      [revision, draft, actor, input.slug, input.revision],
    );
    if (result.affectedRows !== 1) throw revisionConflict();
  }
  return { slug: input.slug, revision };
}

const publication = z.object({ slug: pageSlug, revision: z.string().guid(), publish: z.boolean() }).strict();

function userId(req: FastifyRequest) {
  return (req.user as { sub: string }).sub;
}

export async function registerPanelPages(app: FastifyInstance) {
  const adminRoute = { preHandler: [requireAuth, requireAdmin] };
  app.addHook('onRequest', async (_req, reply) => { reply.header('Cache-Control', 'private, no-store'); });
  app.get('/panel-pages', adminRoute, async () => ({ items: await listPanelPages() }));
  app.get<{ Params: { slug: string } }>('/panel-pages/:slug', adminRoute, async (req, reply) => {
    const slug = pageSlug.safeParse(req.params.slug);
    if (!slug.success) return reply.code(400).send({ error: 'panel_sayfa_adresi_gecersiz' });
    const page = await getPanelPage(slug.data);
    return page ?? reply.code(404).send({ error: 'panel_sayfa_bulunamadi' });
  });
  app.put('/panel-pages', adminRoute, async (req, reply) => {
    const input = pageDraft.safeParse(req.body);
    if (!input.success) return reply.code(400).send({ error: 'panel_sayfa_taslagi_gecersiz' });
    return savePanelDraft(input.data, userId(req));
  });
  app.post('/panel-pages/publication', adminRoute, async (req, reply) => {
    const input = publication.safeParse(req.body);
    if (!input.success) return reply.code(400).send({ error: 'panel_sayfa_yayin_istegi_gecersiz' });
    const { slug, revision, publish } = input.data;
    const nextRevision = randomUUID();
    const [result] = await pool.execute<ResultSetHeader>(
      `UPDATE admin_panel_pages SET revision=?, updated_by=?, published=${publish ? 'draft' : 'NULL'} WHERE slug=? AND revision=?`,
      [nextRevision, userId(req), slug, revision],
    );
    if (result.affectedRows !== 1) throw revisionConflict();
    return { slug, revision: nextRevision };
  });
}
