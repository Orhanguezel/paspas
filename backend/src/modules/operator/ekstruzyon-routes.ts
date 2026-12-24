import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';

import { makeAdminPermissionGuard } from '@/common/middleware/permissions';
import { EkstruzyonHatasi, repoEkstruzyonBaslat, repoEkstruzyonDurum, repoEkstruzyonDurdur } from './ekstruzyon-repository';

const baslat = z.object({ id: z.string().guid(), granulId: z.string().guid() });
const durdur = z.object({
  id: z.string().guid(),
  formulSayisi: z.number().int().positive().max(99_999_999),
  receteId: z.string().guid(),
  formulKg: z.number().positive().max(99_999_999.9999),
});

function hata(reply: FastifyReply, code: number, message: string) {
  return reply.code(code).send({ error: { message } });
}

function aktor(req: FastifyRequest) {
  const { user } = req as FastifyRequest & { user?: { sub?: string; id?: string } };
  return user?.sub ?? user?.id ?? null;
}

function islemHatasi(req: FastifyRequest, reply: FastifyReply, error: unknown) {
  if (error instanceof EkstruzyonHatasi) return hata(reply, 409, error.message);
  req.log.error({ err: error }, 'operator_ekstruzyon_failed');
  return hata(reply, 500, 'sunucu_hatasi');
}

export function registerEkstruzyonRoutes(app: FastifyInstance) {
  const preHandler = makeAdminPermissionGuard('admin.operator');
  app.get('/operator/ekstruzyon', { preHandler }, async (req, reply) => {
    try { return await repoEkstruzyonDurum(); }
    catch (error) { return islemHatasi(req, reply, error); }
  });

  app.post('/operator/ekstruzyon/baslat', { preHandler }, async (req, reply) => {
    const parsed = baslat.safeParse(req.body);
    if (!parsed.success) return hata(reply, 400, 'gecersiz_istek_govdesi');
    try { return await repoEkstruzyonBaslat(parsed.data, aktor(req)); }
    catch (error) { return islemHatasi(req, reply, error); }
  });

  app.post('/operator/ekstruzyon/durdur', { preHandler }, async (req, reply) => {
    const parsed = durdur.safeParse(req.body);
    if (!parsed.success) return hata(reply, 400, 'gecersiz_istek_govdesi');
    try { return await repoEkstruzyonDurdur(parsed.data, aktor(req)); }
    catch (error) { return islemHatasi(req, reply, error); }
  });
}
