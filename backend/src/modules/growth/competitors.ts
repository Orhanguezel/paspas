import type { FastifyInstance } from 'fastify';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { z } from 'zod';
import { pool } from '@/db/client';

const input = z.object({
  name: z.string().trim().min(2).max(200),
  url: z.string().url().max(512).refine((value) => /^https?:\/\//i.test(value)),
  observation: z.string().trim().min(2).max(5000),
});
const params = z.object({ id: z.coerce.number().int().positive() });

export function registerGrowthCompetitors(app: FastifyInstance) {
  app.get('/growth/competitors', async () => {
    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT id, name, url, observation, updated_at AS updatedAt FROM promats_growth_competitors ORDER BY updated_at DESC, id DESC',
    );
    return rows;
  });
  app.post('/growth/competitors', async (req, reply) => {
    const parsed = input.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Rakip adı, web adresi ve gözlem girin.' });
    const { name, url, observation } = parsed.data;
    const href = new URL(url);
    if (href.username || href.password) return reply.code(400).send({ error: 'Web adresi kullanıcı bilgisi içeremez.' });
    href.hash = '';
    if (href.href.length > 512) return reply.code(400).send({ error: 'Web adresi çok uzun.' });
    try {
      await pool.execute('INSERT INTO promats_growth_competitors (name, url, observation) VALUES (?, ?, ?)', [name, href.href, observation]);
    } catch (error) {
      if ((error as { code?: string }).code === 'ER_DUP_ENTRY') return reply.code(409).send({ error: 'Bu web adresi zaten kayıtlı.' });
      throw error;
    }
    return reply.code(201).send({ ok: true });
  });
  app.delete('/growth/competitors/:id', async (req, reply) => {
    const parsed = params.safeParse(req.params);
    if (!parsed.success) return reply.code(400).send({ error: 'Geçersiz rakip kaydı.' });
    const [result] = await pool.execute<ResultSetHeader>('DELETE FROM promats_growth_competitors WHERE id = ?', [parsed.data.id]);
    return result.affectedRows ? { ok: true } : reply.code(404).send({ error: 'Rakip kaydı bulunamadı.' });
  });
}
