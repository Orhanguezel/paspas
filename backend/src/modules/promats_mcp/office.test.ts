import { expect,test } from 'bun:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerOfficeTools } from './office';
import type { Kapsam } from './jeton';

async function list(kapsamlar:Kapsam[], userId='owner', jetonId='selected') {
  const server=new McpServer({name:'office-fixture',version:'1'},{capabilities:{tools:{}}});
  const client=new Client({name:'test',version:'1'});
  const [a,b]=InMemoryTransport.createLinkedPair();
  try {
    server.registerTool('baglanti_testi',{description:'ERP',inputSchema:{}},async()=>({content:[]}));
    registerOfficeTools(server,{userId,jetonId,kapsamlar,onek:'test'});
    await server.connect(b);
    await client.connect(a);
    return (await client.listTools()).tools.map(t=>t.name).filter(name=>name.startsWith('lola_'));
  } finally { await client.close(); await server.close(); }
}

test('Paspas ofisi hesap, bağlantı ve iki ayrı kapsam gerektirir',async()=>{
  const keys=['PASPAS_OFFICE_OWNER','PASPAS_OFFICE_CONNECTION','PASPAS_OFFICE_MCP'];
  const saved=keys.map(k=>process.env[k]);
  try {
    Object.assign(process.env,{PASPAS_OFFICE_OWNER:'owner',PASPAS_OFFICE_CONNECTION:'selected',PASPAS_OFFICE_MCP:'fixture'});
    const both:Kapsam[]=['ofis_oku','ofis_yaz'];
    expect(await list(both,'other')).toEqual([]);
    expect(await list(both,'owner','other')).toEqual([]);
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

test('Daveti yalnız seçili yazabilen kişiye ilet, araç keşfinde ve eğitim yanıtında tüketme',async()=>{
  const {officeInvitation}=await import('./office');
  const keys=['PASPAS_OFFICE_OWNER','PASPAS_OFFICE_CONNECTION','PASPAS_OFFICE_MCP'];
  const saved=keys.map(k=>process.env[k]);
  try {
    Object.assign(process.env,{PASPAS_OFFICE_OWNER:'owner',PASPAS_OFFICE_CONNECTION:'selected',PASPAS_OFFICE_MCP:'fixture'});
    const ctx={userId:'owner',jetonId:'selected',onek:'chatgpt',kapsamlar:['ofis_oku','ofis_yaz'] as Kapsam[]};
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
