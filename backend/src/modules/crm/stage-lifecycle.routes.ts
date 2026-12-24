import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { makeAdminPermissionGuard } from '@/common/middleware/permissions';
import { applyStageLifecycle, previewStageLifecycle } from './stage-lifecycle';

const paramsSchema = z.object({ id: z.string().guid() });
const choiceSchema = z.object({ targetId: z.string().guid().optional() });
const applySchema = choiceSchema.extend({ token: z.string().regex(/^[a-f0-9]{64}$/) });

function failure(reply: FastifyReply, error: unknown) {
  if (!(error instanceof Error)) throw error;
  if ('code' in error && (error.code === 'ER_LOCK_DEADLOCK' || error.code === 'ER_LOCK_WAIT_TIMEOUT')) {
    return reply.code(409).send({ error: { message: 'asama_onizleme_degisti' } });
  }
  if (error.message === 'asama_bulunamadi') return reply.code(404).send({ error: { message: error.message } });
  if (['asama_onizleme_degisti','sistem_asamasi','son_aktif_asama','hedef_asama_gerekli','gecersiz_hedef_asama'].includes(error.message)) {
    return reply.code(409).send({ error: { message: error.message } });
  }
  throw error;
}

export function registerStageLifecycle(app: FastifyInstance) {
  const guard = makeAdminPermissionGuard('admin.crm_pipeline');
  const url = '/crm/asamalar/:id/durum-islemi';
  app.get(url, { preHandler: guard }, async (req, reply) => {
    const params = paramsSchema.safeParse(req.params);
    const query = choiceSchema.safeParse(req.query);
    if (!params.success || !query.success) return reply.code(400).send({ error: { message: 'gecersiz_asama' } });
    try { return await previewStageLifecycle(params.data.id, query.data.targetId ?? null); }
    catch (error) { return failure(reply, error); }
  });
  app.post(url, { preHandler: guard }, async (req, reply) => {
    const params = paramsSchema.safeParse(req.params);
    const body = applySchema.safeParse(req.body);
    if (!params.success || !body.success) return reply.code(400).send({ error: { message: 'gecersiz_asama' } });
    const actor = (req as FastifyRequest & { user?: { sub?: string } }).user?.sub ?? null;
    try { return await applyStageLifecycle(params.data.id, body.data.targetId ?? null, body.data.token, actor); }
    catch (error) { return failure(reply, error); }
  });
}
