import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requireAuth, requireAdmin } from '@/common/middleware/auth';
import { getDefaultPermissionKeysForRole } from '@/common/middleware/permissions';
import { mcpIslemGecmisi } from './gecmis';
import { KAPSAMLAR, AKTIF_KAPSAMLAR, SURELER, baglantiTestVerisi, jetonIptal, jetonListele, jetonOlustur } from './jeton';
import { promatsMcpKatalog } from './mcp';
import { oauthAyar, registerPromatsOAuthOnay } from './oauth';

function userId(req: FastifyRequest): string {
  const user = req.user as { sub?: string } | undefined;
  if (!user?.sub) throw Object.assign(new Error('unauthorized'), { statusCode: 401 });
  return user.sub;
}
const bodySchema = z.object({
  ad: z.string().trim().min(3).max(80),
  kapsamlar: z.array(z.enum(AKTIF_KAPSAMLAR as [string,...string[]])).min(1).max(AKTIF_KAPSAMLAR.length).refine((v) => new Set(v).size === v.length),
  gun: z.number().int().refine((v) => (SURELER as readonly number[]).includes(v)),
}).strict();
const protectedRoute = { preHandler: [requireAuth, requireAdmin] };
const adminPermissions = getDefaultPermissionKeysForRole('admin');
function samePanelOrigin(req: FastifyRequest) {
  const origin = req.headers.origin;
  if (origin && !['https://panel.avrasyaotomotiv.net', 'https://panel.promats.com.tr'].includes(origin))
    throw Object.assign(new Error('origin_reddedildi'), { statusCode: 403 });
}

export async function registerPromatsMcpAdmin(app: FastifyInstance) {
  app.get('/promats-mcp/jetonlar', protectedRoute, async (req) => {
    const query = z.object({ hepsi: z.enum(['0', '1']).optional(), iptalDahil: z.enum(['0', '1']).optional() }).parse(req.query);
    return { items: await jetonListele(userId(req), query.hepsi === '1', query.iptalDahil === '1'),
      kapsamSecenekleri: KAPSAMLAR, mcpUrl: process.env.PROMATS_MCP_URL || 'https://panel.avrasyaotomotiv.net/api/mcp',
      oauth: oauthAyar() ? { url: oauthAyar()!.resource, clientId: oauthAyar()!.clientId } : null, yonetici: true };
  });
  app.get<{ Params: { id: string } }>('/promats-mcp/jetonlar/:id/test', protectedRoute, async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    if (!z.string().uuid().safeParse(req.params.id).success) return reply.code(400).send({ error: 'gecersiz_id' });
    const data = await baglantiTestVerisi(req.params.id);
    if (!data) return reply.code(404).send({ error: 'jeton_bulunamadi' });

    const durum = data.iptal ? 'iptal'
      : !data.gecerli ? 'suresi_doldu'
      : !data.hesapAktif || !data.yonetici ? 'erp_erisimi_kapali'
      : data.oauth && !oauthAyar() ? 'oauth_kapali'
      : data.oauth && !data.oauth.erisimGecerli && !data.oauth.yenilenebilir ? 'oauth_yeniden_baglan'
      : 'etkin';
    const [katalog, tumAraclar] = await Promise.all([
      durum === 'etkin' ? promatsMcpKatalog(app, data.baglam) : null,
      promatsMcpKatalog(app, { ...data.baglam, kapsamlar: AKTIF_KAPSAMLAR }).then((all) => all.araclar),
    ]);
    return {
      durum, zaman: data.zaman, hesapAktif: data.hesapAktif, yonetici: data.yonetici,
      kapsamlar: data.baglam.kapsamlar, oauth: data.oauth,
      katalog, tumAraclar, erpIzinleri: durum === 'etkin' ? adminPermissions : [],
      sonKatalog: data.sonKatalog, sonSohbetTesti: data.sonSohbetTesti,
    };
  });
  app.post('/promats-mcp/jetonlar', protectedRoute, async (req, reply) => {
    samePanelOrigin(req);
    const body = bodySchema.parse(req.body);
    if (body.kapsamlar.includes('teklif_kurali_yaz') && !body.kapsamlar.includes('teklif_kurali_oku')) return reply.code(400).send({error:'teklif_kurali_oku_gerekli'});
    if (body.kapsamlar.includes('tema_yaz') && !body.kapsamlar.includes('tema_oku')) return reply.code(400).send({error:'tema_oku_gerekli'});
    if(body.kapsamlar.some(s=>s==='crm_arastirma'||s==='crm_aktarim')&&!body.kapsamlar.includes('crm_okuma'))return reply.code(400).send({error:'crm_okuma_gerekli'});
    const result = await jetonOlustur(userId(req), body.ad, body.kapsamlar as import('./jeton').Kapsam[], body.gun);
    return reply.code(201).header('Cache-Control', 'no-store').send({ ...result,
      komut: `claude mcp add --transport http --scope user promats ${process.env.PROMATS_MCP_URL || 'https://panel.avrasyaotomotiv.net/api/mcp'} --header "Authorization: Bearer ${result.jeton}"` });
  });
  app.delete<{ Params: { id: string } }>('/promats-mcp/jetonlar/:id', protectedRoute, async (req, reply) => {
    samePanelOrigin(req);
    if (!z.string().uuid().safeParse(req.params.id).success) return reply.code(400).send({ error: 'gecersiz_id' });
    if (!(await jetonIptal(req.params.id, userId(req), true))) return reply.code(404).send({ error: 'jeton_bulunamadi' });
    return { ok: true };
  });
  app.get('/promats-mcp/gecmis', protectedRoute, async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const query = z.object({ hepsi: z.enum(['0', '1']).optional(), kullaniciId: z.string().uuid().optional() }).parse(req.query);
    const all = query.hepsi === '1';
    return { items: await mcpIslemGecmisi(all && query.kullaniciId ? query.kullaniciId : userId(req), all && !query.kullaniciId) };
  });
  await app.register(async (secured) => {
    secured.addHook('preHandler', requireAuth);
    secured.addHook('preHandler', requireAdmin);
    await registerPromatsOAuthOnay(secured, { userId });
  });
}
