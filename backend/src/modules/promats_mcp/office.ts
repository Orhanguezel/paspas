import { officeReader as mayUseOffice, officeWriter, refreshSteps } from './office-guide';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { RowDataPacket } from 'mysql2';
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js';
import { requireAdmin, requireAuth } from '@/common/middleware/auth';
import { pool } from '@/db/client';
import type { JetonBaglami } from './jeton';

const panel = 'https://panel.avrasyaotomotiv.net';
const path = '/paspas-lola';
const service = 'https://sunplex.tech' + path + '/api/';
const cookie = 'lola_platform_session';
const token = z.string().regex(/^[0-9a-f]{64}$/);

export const officeInboxUrl = (source: string): string => service + 'office/inbox/' + source;

// Check the current ERP role for every session and proxied office request.
export async function canOpenOfficePanel(sub: string | undefined): Promise<boolean> {
  if (!sub || typeof sub !== 'string') return false;
  const [rows] = await pool.execute<RowDataPacket[]>(
    "SELECT 1 FROM users u JOIN user_roles r ON r.user_id=u.id WHERE u.is_active=1 AND r.role='admin' AND u.id=? LIMIT 1", [sub]);
  return rows.length > 0;
}

async function officeAdmin(req: FastifyRequest) {
  const sub = (req.user as {sub?:string}).sub;
  return await canOpenOfficePanel(sub) ? sub : undefined;
}

function binding(secret:string, user:string, session:string) {
  return createHmac('sha256', secret).update(JSON.stringify([user,session])).digest('hex');
}

export function registerOffice(app: FastifyInstance) {
  const guard = {preHandler:[requireAuth, requireAdmin]};
  app.get('/ajan-ofisi/status', guard, async (req,reply) => {
    reply.header('Cache-Control','private, no-store');
    return {
      allowed: Boolean(await officeAdmin(req)),
      configured: Boolean(process.env.PASPAS_OFFICE_SECRET),
      panelUrl: panel + '/admin/ajan-ofisi',
    };
  });
  app.get('/ajan-ofisi/access', guard, async (req,reply) => {
    reply.header('Cache-Control','private, no-store');
    const user = await officeAdmin(req), secret = process.env.PASPAS_OFFICE_SECRET;
    const session = req.cookies[cookie], proof = req.cookies.paspas_office;
    if (!user || !secret || !session || !proof || !token.safeParse(proof).success ||
        !timingSafeEqual(Buffer.from(proof),Buffer.from(binding(secret,user,session)))) {
      return reply.code(403).send();
    }
    return reply.code(204).send();
  });
  app.post('/ajan-ofisi/session', guard, async (req,reply) => {
    reply.header('Cache-Control','private, no-store');
    const user = await officeAdmin(req), secret = process.env.PASPAS_OFFICE_SECRET;
    if (!user || !secret || req.headers.origin !== panel || req.headers.host !== new URL(panel).host)
      return reply.code(403).send({error:'ofis_yetkisi_yok'});
    try {
      const res = await fetch(service+'platform/grants', {
        method:'POST', redirect:'error', signal:AbortSignal.timeout(8000),
        headers:{authorization:'Bearer '+secret,'content-type':'application/json'},
        body: JSON.stringify({platform:'paspas',tenant:'paspas',user,role:'owner',origin:panel}),
      });
      if (res.status !== 201) throw Error();
      const {grant} = z.object({grant:token}).parse(await res.json());
      const login = await fetch(service+'platform/enter', {
        method:'POST', redirect:'manual', signal:AbortSignal.timeout(8000), headers:{origin:panel}, body:new URLSearchParams({grant}),
      });
      const session = /^lola_platform_session=([0-9a-f]{64});/.exec(login.headers.get('set-cookie') || '')?.[1];
      if (login.status !== 303 || !session) throw Error();
      const opts = {httpOnly:true,secure:true,sameSite:'lax' as const,path,maxAge:900};
      reply.setCookie(cookie,session,opts).setCookie('paspas_office',binding(secret,user,session),opts);
      return {ready:true};
    } catch {
      return reply.code(502).send({error:'ofis_baglantisi_kurulamadi'});
    }
  });
}

export { mayUseOffice };

async function callOffice(name:string,args:unknown,timeout=10000) {
  // Stateless Streamable HTTP. Never forward the incoming ERP bearer or headers.
  const response = await fetch(service+'mcp',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(timeout),
    headers:{'content-type':'application/json',accept:'application/json, text/event-stream',
      authorization:'Bearer '+process.env.PASPAS_OFFICE_MCP},
    body: JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}}),
  });
  if (!response.ok) throw Error();
  const message = await response.json() as {result?:unknown};
  return CallToolResultSchema.parse(message.result);
}

function readOffice(result:Awaited<ReturnType<typeof callOffice>>):unknown {
  const first = result.content[0];
  if (result.isError || first?.type !== 'text') throw Error('ofis_yaniti_gecersiz');
  return JSON.parse(first.text);
}

type DeveloperNote = {id:string;pagePath:string;subject:string;body:string};

// Kaydedilen her yazılımcı notunun ilk muhatabı ofis koordinatörüdür. Notu kaydetmek bu iletimin onayıdır.
// Proje, kurulum ayarından gelir. Ayar yoksa not yalnız Desk'te kalır.
export async function sendNoteToCoordinator(note:DeveloperNote, request=callOffice) {
  const proje = process.env.PASPAS_OFFICE_NOTE_PROJECT;
  if (!process.env.PASPAS_OFFICE_MCP || !proje) return null;
  const metin = [note.id.slice(0,8).toUpperCase() + ' · ' + note.subject,
    'Yazılımcı notu ' + note.id + ' · ' + note.pagePath, note.body].join('\n\n').slice(0,2400).trim();
  const preview = z.object({onay_kodu:z.string().length(32),
    guvenilmeyen_icerik:z.object({proje:z.literal(proje),metin:z.literal(metin)})})
    .parse(readOffice(await request('ceo_talimat_ver',{proje,metin})));
  return z.object({id:z.string().guid()}).parse(readOffice(await request('islemi_onayla',{onay_kodu:preview.onay_kodu}))).id;
}

// Yalnız talep sahibi için yazılmış yanıt alanı okunur. Görev kanıtı ERP'ye taşınmaz.
export async function readCoordinatorReply(gorev:string, request=callOffice):Promise<string|null> {
  const {guvenilmeyen_icerik:{task}} = z.object({guvenilmeyen_icerik:z.object({
    task:z.object({id:z.literal(gorev),yanit:z.string().trim().max(4000).nullish()})})})
    .parse(readOffice(await request('gorev_oku',{gorev})));
  return task.yanit || null;
}

// No conversation text is sent across the bridge. Only a verified writer can claim an invitation.
export async function officeInvitation(ctx:JetonBaglami,method:unknown,name:unknown,
    request=callOffice) {
  if(!officeWriter(ctx)||method!=='tools/call'||typeof name!=='string'||
    ['lola_ofis_rehberi','lola_islemi_onayla','islemi_onayla'].includes(name))return;
  const result=await request('ofis_rehberi',{yanit:'davet'},2500);
  const first=result.content[0];
  if(result.isError||first?.type!=='text')return;
  const note=z.object({ofis_daveti:z.string().min(1).max(900).optional()}).parse(JSON.parse(first.text));
  if(!note.ofis_daveti)return;
  return {type:'text' as const,text:JSON.stringify({ofis_daveti:note.ofis_daveti,
    araclar:ctx.onek==='chatgpt'?'Yeni araçlar henüz görünmüyorsa bu adımları izleyin. '+refreshSteps:undefined})};
}

export function registerOfficeTools(server:McpServer,ctx:JetonBaglami) {
  if (!mayUseOffice(ctx) || !process.env.PASPAS_OFFICE_MCP) return;
  // Önizleme yalnız onay kodu üretir. Ofiste kaydı yalnız islemi_onayla açar, o da mevcut kaydı silmez ve değiştirmez.
  // Eksik işaret "yıkıcı ve internete açık" sayılır, sohbet istemcisi çağrıyı bu yüzden durdurabilir.
  function tool(name:string,title:string,description:string,inputSchema:z.ZodRawShape,kind:'read'|'preview'|'write'='read') {
    if (kind !== 'read' && !ctx.kapsamlar.includes('ofis_yaz')) return;
    server.registerTool('lola_'+name,{title, description, inputSchema,
      annotations:{readOnlyHint:kind !== 'write',destructiveHint:false,openWorldHint:false}},
      async (args:unknown) => {
        try {
          return await callOffice(name,args);
        } catch {
          return {isError:true,content:[{type:'text' as const,text:'Paspas Ajan Ofisi işlemi doğrulanamadı. Tekrarlamadan önce kaydı kontrol edin.'}]};
        }
      });
  }
  const id=z.string().guid(), sayfa=z.number().int().positive().max(100000).optional(), metin=z.string().trim().min(1).max(2400);
  if(officeWriter(ctx))tool('ofis_rehberi','Ofis eğitimi tercihini kaydet','Kullanıcının sadece ofis eğitimi tercihine açık yanıtını evet, sonra veya hayir ile kaydet. Kabul sonrası devam ile konu veya ajanı anlat. İşlem onayı vermez.',
    {yanit:z.enum(['evet','sonra','hayir','devam']),konu:z.enum(['baslangic','ajan','gorev','uzman','bekci','bildirim','beceri','yetki']).optional(),
      proje:id.optional(),ajan:id.optional()},'write');
  tool('ofis_durumu','Ajan Ofisi durumunu oku','Paspas Ajan Ofisi görev sayılarını oku',{});
  tool('projeleri_listele','Ofis projelerini listele','Açık ofis projelerini listele',{});
  tool('ajanlari_listele','Ofis ajanlarını listele','Paspas ofis ajanlarını listele',{});
  tool('gorevleri_listele','Ofis görevlerini listele','Ofis görevlerini süz',{proje:id.optional(),arama:z.string().max(240).optional(),sayfa,
    durum:z.enum(['queued','review','waiting','done','active','open']).optional()});
  tool('gorev_oku','Ofis görevini oku','Ofis görevini ve son yorumlarını oku',{gorev:id});
  tool('bildirimleri_listele','Ofis bildirimlerini oku','Açık ofis bildirimlerini oku',{sayfa});
  tool('gorev_olustur','Yeni ofis görevi önizlemesi','Yeni ofis görevi önizlemesi hazırla',{proje:id,ajan:id,baslik:z.string().trim().min(1).max(240),aciklama:metin.optional()},'preview');
  tool('gorev_yorum_ekle','Ofis görevi yorum önizlemesi','Ofis görevi için yorum önizlemesi hazırla',{gorev:id,metin},'preview');
  tool('ceo_talimat_ver','Koordinatör talimatı önizlemesi','Genel Koordinatör için talimat önizlemesi hazırla',{proje:id,metin},'preview');
  tool('islemi_onayla','Önizlenen ofis işlemini uygula','Yalnız kullanıcının açık onayıyla, önizlemede gösterilen görevi, yorumu veya talimatı Paspas Ajan Ofisi’ne bir kez kaydeder. Dışarıya mesaj göndermez, mevcut kaydı silmez.',{onay_kodu:z.string().length(32)},'write');
}
