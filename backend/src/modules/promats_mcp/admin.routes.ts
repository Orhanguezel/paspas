import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requireAuth, requireAdmin } from '@/common/middleware/auth';
import { pool } from '@/db/client';
import type { RowDataPacket } from 'mysql2';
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
    return {
      durum, zaman: data.zaman, hesapAktif: data.hesapAktif, yonetici: data.yonetici,
      kapsamlar: data.baglam.kapsamlar, oauth: data.oauth,
      katalog: durum === 'etkin' ? await promatsMcpKatalog(app, data.baglam) : null,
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
  app.get('/promats-mcp/gecmis', protectedRoute, async (req) => {
    const query = z.object({ hepsi: z.enum(['0', '1']).optional() }).parse(req.query);
    const [rows] = await pool.query<(RowDataPacket & { id: string; islem: string; created_at: Date; kullanildi_at: Date | null; son_kullanma: Date; user_id: string })[]>(
      `SELECT id,islem,created_at,kullanildi_at,son_kullanma,user_id FROM promats_mcp_onay
       ${query.hepsi === '1' ? '' : 'WHERE user_id=?'} ORDER BY created_at DESC LIMIT 100`, query.hepsi === '1' ? [] : [userId(req)]);
    return { items: rows.map((row) => ({ id: row.id, islem: row.islem, createdAt: row.created_at,
      kullanildiAt: row.kullanildi_at, sonKullanma: row.son_kullanma, userId: row.user_id })) };
  });
  await app.register(async (secured) => {
    secured.addHook('preHandler', requireAuth);
    secured.addHook('preHandler', requireAdmin);
    await registerPromatsOAuthOnay(secured, { userId });
  });
}
