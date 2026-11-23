import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';

import { requireAdmin, requireAuth } from '@/common/middleware/auth';
import { createPanelCatalog, legacyPanelCatalog, parsePanelCatalog, parsePanelPreference, PASPAS_CURRENT_THEME, stablePanelJson } from '@/common/panel-theme/admin-theme';
import { pool } from '@/db/client';
import { panelThemeRepository } from './repository';

const write = z.object({ operationId: z.string().uuid(), catalog: z.unknown() }).strict();
const restore = z.object({ operationId: z.string().uuid(), revision: z.string().uuid(), expectedRevision: z.string().max(64) }).strict();

function actor(req: FastifyRequest) {
  const user = req.user as { sub?: string; id?: string };
  return user.sub ?? user.id ?? '';
}

export async function registerPanelTheme(app: FastifyInstance) {
  const repository = panelThemeRepository();
  const privateRoute = { preHandler: [requireAuth] };
  const adminRoute = { preHandler: [requireAuth, requireAdmin] };

  app.get<{ Querystring: { schema?: string } }>('/panel-theme', privateRoute, async (req, reply) => {
    const catalog = await repository.get();
    reply.header('Cache-Control', 'private, no-store');
    return { catalog: req.query.schema === '3' ? catalog : legacyPanelCatalog(catalog) };
  });

  app.get('/panel-theme/history', adminRoute, async () => ({ revisions: await repository.history() }));

  app.put<{ Querystring: { schema?: string } }>('/panel-theme', adminRoute, async (req, reply) => {
    if (req.query.schema !== '3') return reply.code(409).send({ error: { message: 'panel_theme_v3_required' } });
    const body = write.safeParse(req.body);
    const catalog = body.success && (body.data.catalog as { version?: unknown } | null)?.version === 3 ? parsePanelCatalog(body.data.catalog) : null;
    if (!body.success || !catalog) return reply.code(400).send({ error: { message: 'panel_theme_invalid' } });
    const baseline = parsePanelCatalog(createPanelCatalog())!.themes[PASPAS_CURRENT_THEME];
    if (stablePanelJson(catalog.themes[PASPAS_CURRENT_THEME]) !== stablePanelJson(baseline)) {
      return reply.code(400).send({ error: { message: 'panel_theme_baseline_locked' } });
    }
    return { catalog: await repository.save(catalog, actor(req), body.data.operationId) };
  });

  app.post('/panel-theme/restore', adminRoute, async (req, reply) => {
    const body = restore.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: { message: 'panel_theme_restore_invalid' } });
    const { revision, expectedRevision, operationId } = body.data;
    const catalog = await repository.version(revision);
    return { catalog: await repository.save({ ...catalog, revision: expectedRevision }, actor(req), operationId, 'restore') };
  });

  app.get('/panel-theme/preference', privateRoute, async (req, reply) => {
    const [rows] = await pool.query<(RowDataPacket & { preference_json: string })[]>(
      'SELECT preference_json FROM admin_theme_preference WHERE user_id=?', [actor(req)],
    );
    reply.header('Cache-Control', 'private, no-store');
    return { preference: rows[0] ? parsePanelPreference(JSON.parse(rows[0].preference_json)) : null };
  });

  app.put('/panel-theme/preference', privateRoute, async (req, reply) => {
    const preference = parsePanelPreference(req.body);
    if (!preference) return reply.code(400).send({ error: { message: 'panel_theme_preference_invalid' } });
    const catalog = await repository.get();
    const theme = catalog.themes[preference.followDefault ? catalog.defaultThemeId : preference.themeId];
    if (!theme || theme.archived || (!preference.followDefault && preference.mode === 'dark' && !theme.modes.dark)) {
      return reply.code(409).send({ error: { message: 'panel_theme_preference_unavailable' } });
    }
    await pool.execute(
      'INSERT INTO admin_theme_preference (user_id, preference_json) VALUES (?, ?) ON DUPLICATE KEY UPDATE preference_json=VALUES(preference_json)',
      [actor(req), JSON.stringify(preference)],
    );
    return { preference };
  });
}
