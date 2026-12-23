import { expect, spyOn, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import Fastify from 'fastify';
import jwt from '@fastify/jwt';
import cookie from '@fastify/cookie';
import { pool } from '@/db/client';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { readCoordinatorReply, registerOffice, registerOfficeTools, sendNoteToCoordinator } from './office';
import { jetonBaglamiById, jetonDogrula } from './jeton';
import type { Kapsam } from './jeton';

async function tools(kapsamlar:Kapsam[], userId='owner', jetonId='selected', adminId='owner') {
  const server=new McpServer({name:'office-fixture',version:'1'},{capabilities:{tools:{}}});
  const client=new Client({name:'test',version:'1'});
  const [a,b]=InMemoryTransport.createLinkedPair();
  try {
    server.registerTool('baglanti_testi',{description:'ERP',inputSchema:{}},async()=>({content:[]}));
    registerOfficeTools(server,{userId,jetonId,kapsamlar,onek:'test',adminBinding:{userId:adminId,jetonId:'selected'}});
    await server.connect(b);
    await client.connect(a);
    return (await client.listTools()).tools.filter(t=>t.name.startsWith('lola_'));
  } finally { await client.close(); await server.close(); }
}
const list=async(...args:Parameters<typeof tools>)=>(await tools(...args)).map(t=>t.name);

test('Güncel yönetici rolü ofisi ve Sandbox’ı açar, eski kişi ayarları erişimi belirlemez', async () => {
  const env = {
    PASPAS_OFFICE_OWNER: 'primary',
    PASPAS_OFFICE_PANEL_OWNERS: ' secondary, inactive ',
    PASPAS_OFFICE_SECRET: randomBytes(32).toString('hex'),
    PASPAS_OFFICE_CONNECTION: 'linked',
    PASPAS_OFFICE_MCP: 'fixture',
  };
  const saved = new Map(Object.keys(env).map(key => [key, process.env[key]]));
  const app = Fastify();
  const origin = 'https://panel.avrasyaotomotiv.net';
  const host = new URL(origin).host;
  const admins = new Set(['primary', 'secondary', 'new-admin']);
  admins.add('inactive');
  const execute = spyOn(pool, 'execute').mockImplementation(async (sql, params) => {
    expect(sql).toContain("u.is_active=1 AND r.role='admin'");
    return [Array.isArray(params) && params[0]!=='inactive' && admins.has(params[0]) ? [{ok:1}] : [], []];
  });
  const identities: string[] = [];
  const network = spyOn(globalThis, 'fetch').mockImplementation(async (url, opts) => {
    if (String(url).endsWith('/platform/grants')) {
      const body = JSON.parse(String(opts?.body));
      expect(body.role).toBe('owner');
      identities.push(body.user);
      return Response.json({grant: randomBytes(32).toString('hex')}, {status:201});
    }
    expect(String(url)).toEndWith('/platform/enter');
    return new Response(null, {status:303,headers:{'set-cookie':
      'lola_platform_session=' + randomBytes(32).toString('hex') + '; HttpOnly; Secure'}});
  });
  try {
    Object.assign(process.env, env);
    await app.register(cookie);
    await app.register(jwt, {secret:randomBytes(32).toString('hex')});
    registerOffice(app);
    const request = (sub:string, part:string, cookies:Record<string,string>={}, role='admin', source=origin) =>
      app.inject({method:part==='session'?'POST':'GET', url:'/ajan-ofisi/'+part, cookies,
        headers:{host,origin:source,authorization:'Bearer '+app.jwt.sign({sub,roles:[role]})}});
    expect((await app.inject('/ajan-ofisi/status')).statusCode).toBe(401);
    expect((await request('secondary','status',{},'operator')).statusCode).toBe(403);
    for (const id of ['operator','inactive','promoted']) {
      expect((await request(id,'status')).json().allowed).toBe(false);
      expect((await request(id,'session')).statusCode).toBe(403);
    }
    expect((await request('secondary','session',{},'admin','https://invalid.example')).statusCode).toBe(403);
    expect(identities).toEqual([]);
    admins.add('promoted');
    for (const id of ['primary','secondary','new-admin','promoted']) {
      const status = await request(id,'status');
      expect(status.json()).toEqual({allowed:true,configured:true,panelUrl:origin+'/admin/ajan-ofisi'});
      expect(status.headers['cache-control']).toContain('no-store');
      const login = await request(id,'session');
      expect(login.statusCode).toBe(200);
      expect(login.json().ready).toBe(true);
      const cookies = Object.fromEntries(login.cookies.map(c => [c.name,c.value]));
      expect((await request(id,'access',cookies)).statusCode).toBe(204);
      expect((await request(id==='primary'?'secondary':'primary','access',cookies)).statusCode).toBe(403);
      admins.delete(id);
      expect((await request(id,'status')).json().allowed).toBe(false);
      expect((await request(id,'session')).statusCode).toBe(403);
      expect((await request(id,'access',cookies)).statusCode).toBe(403);
      admins.add(id);
    }
    expect(identities).toEqual(['primary','secondary','new-admin','promoted']);
    expect(await list(['ofis_oku','ofis_yaz'],'secondary','linked')).toEqual([]);
    delete process.env.PASPAS_OFFICE_PANEL_OWNERS;
    delete process.env.PASPAS_OFFICE_OWNER;
    expect((await request('secondary','session')).statusCode).toBe(200);
    expect((await request('primary','status')).json().allowed).toBe(true);
  } finally {
    network.mockRestore();
    execute.mockRestore();
    for (const [k,v] of saved) { if(v===undefined)delete process.env[k]; else process.env[k]=v; }
    await app.close();
  }
});

test('MCP kullanıcı ve yönetici rolü doğrulamasını hem API anahtarında hem OAuth’ta uygular',async()=>{
  const userId = randomBytes(12).toString('hex');
  const roleRow = {user_id:userId,id:'selected',onek:'chatgpt',kapsamlar:['ofis_oku','ofis_yaz']};
  let enabled = true;
  const query = spyOn(pool,'query').mockImplementation(async (sql) => {
    if(String(sql).startsWith('UPDATE '))return [{affectedRows:1},[]];
    expect(sql).toContain("r.role='admin'");
    expect(sql).toContain('u.is_active=1');
    expect(sql).toContain('j.iptal_at IS NULL');
    expect(sql).toContain('j.son_kullanma>NOW(3)');
    return [enabled ? [roleRow] : [], []];
  });
  const apiKey = 'pmcp_'+randomBytes(32).toString('base64url');
  try {
    for(const resolve of [()=>jetonBaglamiById('selected',null),()=>jetonDogrula(apiKey,'127.0.0.1')]) {
      enabled=true;
      expect((await resolve())?.adminBinding).toEqual({userId,jetonId:'selected'});
      enabled=false;
      expect(await resolve()).toBeNull();
    }
  } finally {query.mockRestore();}
});

test('Ajan Ofisi MCP erişimi yöneticiye bağlı doğrulanmış bağlantıyı ve ayrı kapsamları gerektirir',async()=>{
  const keys=['PASPAS_OFFICE_OWNER','PASPAS_OFFICE_CONNECTION','PASPAS_OFFICE_MCP'];
  const saved=keys.map(k=>process.env[k]);
  try {
    Object.assign(process.env,{PASPAS_OFFICE_OWNER:'owner',PASPAS_OFFICE_CONNECTION:'selected',PASPAS_OFFICE_MCP:'fixture'});
    const both:Kapsam[]=['ofis_oku','ofis_yaz'];
    expect(await list(both,'other')).toEqual([]);
    expect(await list(both,'other','selected','other')).toHaveLength(11);
    expect(await list(both,'owner','other','owner')).toEqual([]);
    expect(await list([])).toEqual([]);
    expect(await list(['ofis_yaz'])).toEqual([]);
    const read=await list(['ofis_oku']);
    expect(read).toHaveLength(6);
    expect(read).not.toContain('lola_islemi_onayla');
    const all=await list(both);
    expect(all).toHaveLength(11);
    expect(all).toContain('lola_ofis_rehberi');
    expect(read).not.toContain('lola_ofis_rehberi');
    expect(all).toContain('lola_islemi_onayla');
  } finally {
    keys.forEach((key,i)=>{if(saved[i]===undefined)delete process.env[key];else process.env[key]=saved[i];});
  }
});

test('Ofis araçları üç işareti de açık yazar, yalnız kayıt açan araç yazma sayılır',async()=>{
  const keys=['PASPAS_OFFICE_CONNECTION','PASPAS_OFFICE_MCP'], saved=keys.map(k=>process.env[k]);
  try {
    Object.assign(process.env,{PASPAS_OFFICE_CONNECTION:'selected',PASPAS_OFFICE_MCP:'fixture'});
    const all=await tools(['ofis_oku','ofis_yaz']);
    expect(all).toHaveLength(11);
    for(const tool of all) {
      expect(tool.title).toBeTruthy();
      expect(tool.annotations).toEqual({readOnlyHint:!['lola_islemi_onayla','lola_ofis_rehberi'].includes(tool.name),
        destructiveHint:false,openWorldHint:false});
    }
  } finally {keys.forEach((k,i)=>{if(saved[i]===undefined)delete process.env[k];else process.env[k]=saved[i];});}
});

test('Daveti yalnız seçili yazabilen kişiye ilet, araç keşfinde ve eğitim yanıtında tüketme',async()=>{
  const {officeInvitation}=await import('./office');
  const keys=['PASPAS_OFFICE_OWNER','PASPAS_OFFICE_CONNECTION','PASPAS_OFFICE_MCP'];
  const saved=keys.map(k=>process.env[k]);
  try {
    Object.assign(process.env,{PASPAS_OFFICE_OWNER:'owner',PASPAS_OFFICE_CONNECTION:'selected',PASPAS_OFFICE_MCP:'fixture'});
    const ctx={adminBinding:{userId:'owner',jetonId:'selected'},userId:'owner',jetonId:'selected',onek:'chatgpt',kapsamlar:['ofis_oku','ofis_yaz'] as Kapsam[]};
    let sent=0;
    const ask=async(name:string,args:unknown)=>{
      expect(name).toBe('ofis_rehberi');
      expect(args).toEqual({yanit:'davet'});
      return {content:[{type:'text' as const,text:JSON.stringify(sent++?{}:{ofis_daveti:'Kısa tur ister misiniz?'})}]};
    };
    for(const other of [{...ctx,userId:'other'},{...ctx,jetonId:'other'},{...ctx,kapsamlar:['ofis_oku'] as Kapsam[]}]){
      expect(await officeInvitation(other,'tools/call','erp_listele',ask)).toBeUndefined();
    }
    expect(await officeInvitation(ctx,'tools/list',undefined,ask)).toBeUndefined();
    expect(await officeInvitation(ctx,'tools/call','lola_ofis_rehberi',ask)).toBeUndefined();
    expect(sent).toBe(0);
    const offer=await officeInvitation(ctx,'tools/call','baglanti_testi',ask);
    expect(offer?.text).toContain('Refresh');
    expect(offer?.text).toContain('Kısa tur');
    expect(await officeInvitation(ctx,'tools/call','erp_listele',ask)).toBeUndefined();
  } finally {keys.forEach((key,i)=>{if(saved[i]===undefined)delete process.env[key];else process.env[key]=saved[i];});}
});

test('Yazılımcı notu aynı metinle koordinatöre gider, ayar yoksa veya yanıt değişirse gönderilmez',async()=>{
  const keys=['PASPAS_OFFICE_MCP','PASPAS_OFFICE_NOTE_PROJECT'], saved=keys.map(k=>process.env[k]);
  const project='172dab0e-a8e6-4129-a8f3-6a3d028b7701';
  const note={id:'aaaaaaaa-0000-4000-8000-000000000001',pagePath:'/admin/stoklar',subject:'Stok filtresi',body:'x'.repeat(4000)};
  const calls:{name:string;args:Record<string,unknown>}[]=[];
  let changed=false;
  const ask=async(name:string,args:unknown)=>{
    const input=args as Record<string,unknown>;
    calls.push({name,args:input});
    const data=name==='ceo_talimat_ver'?{onay_kodu:'a'.repeat(32),guvenilmeyen_icerik:changed?{...input,metin:'başka'}:input}
      :{id:'bbbbbbbb-0000-4000-8000-000000000001'};
    return {content:[{type:'text' as const,text:JSON.stringify(data)}]};
  };
  try {
    process.env.PASPAS_OFFICE_MCP='fixture';
    delete process.env.PASPAS_OFFICE_NOTE_PROJECT;
    expect(await sendNoteToCoordinator(note,ask)).toBeNull();
    expect(calls).toEqual([]);
    process.env.PASPAS_OFFICE_NOTE_PROJECT=project;
    expect(await sendNoteToCoordinator(note,ask)).toBe('bbbbbbbb-0000-4000-8000-000000000001');
    expect(calls.map(c=>c.name)).toEqual(['ceo_talimat_ver','islemi_onayla']);
    expect(calls[0]!.args.proje).toBe(project);
    expect(String(calls[0]!.args.metin)).toStartWith('AAAAAAAA · Stok filtresi');
    expect(String(calls[0]!.args.metin).length).toBeLessThanOrEqual(2400);
    changed=true;
    await expect(sendNoteToCoordinator(note,ask)).rejects.toThrow();
    expect(calls).toHaveLength(3);
  } finally {keys.forEach((k,i)=>{if(saved[i]===undefined)delete process.env[k];else process.env[k]=saved[i];});}
});

test('Ofisten yalnız talep sahibi için yazılan yanıt alınır',async()=>{
  const id='bbbbbbbb-0000-4000-8000-000000000001';
  const reading=(task:object)=>readCoordinatorReply(id,async()=>({content:[{type:'text' as const,
    text:JSON.stringify({guvenilmeyen_icerik:{task,comments:[]}})}]}));
  expect(await reading({id,evidence:'KARAR: kendim',yanit:' Merhaba. '})).toBe('Merhaba.');
  expect(await reading({id,evidence:'KARAR: kendim',yanit:null})).toBeNull();
  expect(await reading({id,evidence:'eski ofis'})).toBeNull();
  await expect(reading({id:'bbbbbbbb-0000-4000-8000-000000000002',yanit:'x'})).rejects.toThrow();
});
