import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { makeAdminPermissionGuard } from '@/common/middleware/permissions';
import * as affinity from './yakinlik-bankasi';

const ROOT = '/firma-bulma/yakinlik-bankasi';
const actor = (req: FastifyRequest): string | null => (req as FastifyRequest & { user?: { sub?: string } }).user?.sub || null;

async function respond(req: FastifyRequest, reply: FastifyReply, work: () => Promise<unknown>, status = 200) {
  try {
    return reply.code(status).send(await work());
  } catch (err) {
    if (err instanceof affinity.YakinlikHatasi) return reply.code(err.statusCode).send({ error: { message: err.message } });
    req.log.error({ event: 'affinity_bank_failed', err }, 'affinity_bank_failed');
    return reply.code(500).send({ error: { message: 'İşlem tamamlanamadı. Tekrar deneyin.' } });
  }
}

function parse<T extends z.ZodTypeAny>(schema: T, value: unknown): z.output<T> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new affinity.YakinlikHatasi(parsed.error.issues[0]?.message ?? 'Alanları kontrol edin.', 400);
  return parsed.data;
}

/** Decisions are recorded with the person who made them. */
function requireActor(req: FastifyRequest): string {
  const id = actor(req);
  if (!id) throw new affinity.YakinlikHatasi('Karar için kullanıcı bilgisi gerekli.', 400);
  return id;
}

export async function registerYakinlikBankasi(app: FastifyInstance) {
  const guard = { preHandler: makeAdminPermissionGuard('admin.firma_bulma') };
  const idOf = (req: FastifyRequest) => (req.params as { id: string }).id;

  app.get(ROOT, guard, (req, reply) => respond(req, reply, async () => {
    const data = await affinity.loadAffinityData();
    return { gruplar: data.gruplar, iliskiler: affinity.relationsWithCoverage(data) };
  }));
  app.post(`${ROOT}/iliskiler`, guard, (req, reply) => respond(req, reply,
    async () => affinity.proposeRelation(parse(affinity.iliskiOnerSchema, req.body), actor(req)), 201));
  app.patch(`${ROOT}/iliskiler/:id`, guard, (req, reply) => respond(req, reply,
    async () => affinity.updateRelation(idOf(req), parse(affinity.iliskiGuncelleSchema, req.body), actor(req))));
  app.patch(`${ROOT}/iliskiler/:id/karar`, guard, (req, reply) => respond(req, reply,
    async () => affinity.decideRelation(idOf(req), parse(affinity.kararSchema, req.body).durum, requireActor(req))));

  app.get(`${ROOT}/firmalar`, guard, (req, reply) => respond(req, reply,
    async () => ({ items: await affinity.companyFitReport(parse(affinity.firmaUygunlukSorguSchema, req.query)) })));
  // A person entering evidence in the panel is the human check; agents can only propose through MCP.
  app.post(`${ROOT}/kanitlar`, guard, (req, reply) => respond(req, reply,
    async () => affinity.addEvidence(parse(affinity.kanitEkleSchema, req.body), 'onayli', requireActor(req)), 201));
  app.patch(`${ROOT}/kanitlar/:id/karar`, guard, (req, reply) => respond(req, reply,
    async () => affinity.decideEvidence(idOf(req), parse(affinity.kararSchema, req.body).durum, requireActor(req))));
}
