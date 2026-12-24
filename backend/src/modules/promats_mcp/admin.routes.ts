import { notifyOfficeOwner } from './office-guide';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { registerOffice } from './office';
import { z } from 'zod';
import { requireAuth, requireAdmin } from '@/common/middleware/auth';
import { getDefaultPermissionKeysForRole } from '@/common/middleware/permissions';
import { mcpIslemGecmisi } from './gecmis';
import { KAPSAMLAR, AKTIF_KAPSAMLAR, SURELER, baglantiTestVerisi, jetonIptal, jetonKapsamlariniGuncelle, jetonListele, jetonOlustur, type Kapsam } from './jeton';
import { promatsMcpKatalog } from './mcp';
import { oauthAyar, registerPromatsOAuthOnay } from './oauth';

function userId(req: FastifyRequest): string {
  const user = req.user as { sub?: string } | undefined;
  if (!user?.sub) throw Object.assign(new Error('unauthorized'), { statusCode: 401 });
  return user.sub;
}
const scopeList = z.array(z.enum(AKTIF_KAPSAMLAR as [Kapsam, ...Kapsam[]]))
  .max(AKTIF_KAPSAMLAR.length).refine((value) => new Set(value).size === value.length);
const bodySchema = z.object({
  ad: z.string().trim().min(3).max(80),
  kapsamlar: scopeList.refine((value) => value.length > 0),
  gun: z.number().int().refine((v) => (SURELER as readonly number[]).includes(v)),
}).strict();
const scopeUpdate = z.object({
  kapsamlar: bodySchema.shape.kapsamlar,
  oncekiKapsamlar: scopeList,
}).strict();

function scopeError(scopes: Kapsam[], id?:string) {
  if (scopes.includes('ofis_yaz') && !scopes.includes('ofis_oku')) return 'ofis_oku_gerekli';
  if (scopes.includes('ofis_oku') && (!id || id !== process.env.PASPAS_OFFICE_CONNECTION)) return 'ofis_baglantisi_gecersiz';
  if (scopes.includes('teklif_kurali_yaz') && !scopes.includes('teklif_kurali_oku')) return 'teklif_kurali_oku_gerekli';
  if (scopes.includes('tema_yaz') && !scopes.includes('tema_oku')) return 'tema_oku_gerekli';
  if (scopes.some((scope) => scope === 'crm_arastirma' || scope === 'crm_aktarim' || scope === 'crm_gumruk_oku') && !scopes.includes('crm_okuma')) return 'crm_okuma_gerekli';
  return null;
}
const protectedRoute = { preHandler: [requireAuth, requireAdmin] };
const adminPermissions = getDefaultPermissionKeysForRole('admin');
function samePanelOrigin(req: FastifyRequest) {
  const origin = req.headers.origin;
  if (origin && !['https://panel.avrasyaotomotiv.net', 'https://panel.promats.com.tr'].includes(origin))
    throw Object.assign(new Error('origin_reddedildi'), { statusCode: 403 });
}

export async function registerPromatsMcpAdmin(app: FastifyInstance) {
  registerOffice(app);
  app.get('/promats-mcp/jetonlar', protectedRoute, async (req) => {
    const query = z.object({ hepsi: z.enum(['0', '1']).optional(), iptalDahil: z.enum(['0', '1']).optional() }).parse(req.query);
    return { items: await jetonListele(userId(req), query.hepsi === '1', query.iptalDahil === '1'),
      ofisBaglantisi: process.env.PASPAS_OFFICE_CONNECTION || null, kapsamSecenekleri: KAPSAMLAR, mcpUrl: process.env.PROMATS_MCP_URL || 'https://panel.avrasyaotomotiv.net/api/mcp',
      oauth: oauthAyar() ? { url: oauthAyar()!.resource, clientId: oauthAyar()!.clientId } : null, yonetici: true };
  });
  app.get<{ Params: { id: string } }>('/promats-mcp/jetonlar/:id/test', protectedRoute, async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    if (!z.string().guid().safeParse(req.params.id).success) return reply.code(400).send({ error: 'gecersiz_id' });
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
  app.post<{ Params:{ id:string } }>('/promats-mcp/jetonlar/:id/ofis-daveti',protectedRoute,async(req,reply)=>{
    samePanelOrigin(req);
    reply.header('Cache-Control','private, no-store');
    if(!z.string().guid().safeParse(req.params.id).success||req.params.id!==process.env.PASPAS_OFFICE_CONNECTION)
      return reply.code(404).send({error:'ofis_baglantisi_gecersiz'});
    const result=await notifyOfficeOwner(req.params.id);
    if(!result)return reply.code(403).send({error:'ofis_yazma_gerekli'});
    req.log.info({actor:userId(req),notice:result.id},'ofis_daveti');
    return result;
  });
  app.post('/promats-mcp/jetonlar', protectedRoute, async (req, reply) => {
    samePanelOrigin(req);
    const body = bodySchema.parse(req.body);
    const error = scopeError(body.kapsamlar);
    if (error) return reply.code(400).send({ error });
    const result = await jetonOlustur(userId(req), body.ad, body.kapsamlar, body.gun);
    return reply.code(201).header('Cache-Control', 'no-store').send({ ...result,
      komut: `claude mcp add --transport http --scope user promats ${process.env.PROMATS_MCP_URL || 'https://panel.avrasyaotomotiv.net/api/mcp'} --header "Authorization: Bearer ${result.jeton}"` });
  });
  app.patch<{ Params: { id: string } }>('/promats-mcp/jetonlar/:id/kapsamlar', protectedRoute, async (req, reply) => {
    samePanelOrigin(req);
    reply.header('Cache-Control', 'private, no-store');
    if (!z.string().guid().safeParse(req.params.id).success) return reply.code(400).send({ error: 'gecersiz_id' });
    const parsed = scopeUpdate.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'gecersiz_kapsamlar' });
    const { kapsamlar, oncekiKapsamlar } = parsed.data;
    const error = scopeError(kapsamlar, req.params.id);
    if (error) return reply.code(400).send({ error });
    const result = await jetonKapsamlariniGuncelle(req.params.id, userId(req), kapsamlar, oncekiKapsamlar);
    if ('error' in result && result.error) return reply.code(result.status).send({ error: result.error });
    return { item: result.item };
  });
  app.delete<{ Params: { id: string } }>('/promats-mcp/jetonlar/:id', protectedRoute, async (req, reply) => {
    samePanelOrigin(req);
    if (!z.string().guid().safeParse(req.params.id).success) return reply.code(400).send({ error: 'gecersiz_id' });
    if (!(await jetonIptal(req.params.id, userId(req), true))) return reply.code(404).send({ error: 'jeton_bulunamadi' });
    return { ok: true };
  });
  app.get('/promats-mcp/gecmis', protectedRoute, async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const query = z.object({ hepsi: z.enum(['0', '1']).optional(), kullaniciId: z.string().regex(/^[A-Za-z0-9_-]{1,36}$/).optional() }).parse(req.query);
    const all = query.hepsi === '1';
    return { items: await mcpIslemGecmisi(all && query.kullaniciId ? query.kullaniciId : userId(req), all && !query.kullaniciId) };
  });
  await app.register(async (secured) => {
    secured.addHook('preHandler', requireAuth);
    secured.addHook('preHandler', requireAdmin);
    await registerPromatsOAuthOnay(secured, { userId });
  });
}
