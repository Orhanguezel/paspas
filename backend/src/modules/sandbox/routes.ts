import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requireAdmin, requireAuth } from '@/common/middleware/auth';
import * as depo from './depo';
import { sandboxDuzenle, sandboxOlustur, sandboxSonuc, sandboxSorgu } from './sozlesme';

const kimlik = z.object({ id: z.string().guid() });

function dogrula<T extends z.ZodTypeAny>(sema: T, deger: unknown): z.output<T> {
  const parsed = sema.safeParse(deger);
  if (!parsed.success) {
    throw new depo.SandboxHatasi(parsed.error.issues[0]?.message ?? 'Geçersiz test senaryosu.', 400);
  }
  return parsed.data;
}

function actorId(req: FastifyRequest): string {
  const sub = String((req as FastifyRequest & { user?: { sub?: string } }).user?.sub ?? '').trim();
  if (!sub) throw new depo.SandboxHatasi('Oturum doğrulanamadı.', 401);
  return sub;
}

export async function registerSandboxAdmin(app: FastifyInstance) {
  await app.register(async (sandbox) => {
    sandbox.addHook('preHandler', requireAuth);
    sandbox.addHook('preHandler', requireAdmin);
    sandbox.addHook('onSend', async (_req, reply) => {
      reply.header('Cache-Control', 'private, no-store');
    });
    sandbox.setErrorHandler((error, _req, reply) => {
      if (error instanceof depo.SandboxHatasi) {
        return reply.code(error.durum).send({ error: error.message });
      }
      throw error;
    });

    sandbox.get('/', async (req) => depo.listele(dogrula(sandboxSorgu, req.query)));

    sandbox.get('/:id', async (req) => {
      const { id } = dogrula(kimlik, req.params);
      const detay = await depo.oku(id);
      if (!detay) throw new depo.SandboxHatasi('Test senaryosu bulunamadı.', 404);
      return detay;
    });

    sandbox.post('/', async (req, reply) => {
      const { istekId, ...plan } = dogrula(sandboxOlustur, req.body);
      const kayit = await depo.olustur(actorId(req), istekId, plan);
      if (!kayit.tekrar) {
        req.log.info({ event: 'sandbox_senaryo_olusturuldu', senaryoId: kayit.id }, 'sandbox_senaryo_olusturuldu');
      }
      return reply.code(kayit.tekrar ? 200 : 201).send(kayit);
    });

    sandbox.patch('/:id', async (req, reply) => {
      const { id } = dogrula(kimlik, req.params);
      const { surum, ...plan } = dogrula(sandboxDuzenle, req.body);
      await depo.duzenle(id, surum, plan);
      req.log.info({ event: 'sandbox_senaryo_duzenlendi', senaryoId: id }, 'sandbox_senaryo_duzenlendi');
      return reply.code(204).send();
    });

    sandbox.post('/:id/sonuclar', async (req, reply) => {
      const { id } = dogrula(kimlik, req.params);
      const kayit = await depo.sonucKaydet(id, actorId(req), dogrula(sandboxSonuc, req.body));
      req.log.info({ event: 'sandbox_sonuc_kaydedildi', senaryoId: id, sonuc: kayit.durum }, 'sandbox_sonuc_kaydedildi');
      return reply.code(201).send(kayit);
    });
  }, { prefix: '/sandbox' });
}
