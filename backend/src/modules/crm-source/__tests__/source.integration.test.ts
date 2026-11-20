import {beforeAll,afterAll,describe,it,expect} from 'bun:test';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {pool} from '@/db/client';
import {readArchive} from '../archive';
import {previewPackage,applyPackage,companySource,planCompanies,sourceCompanies} from '../service';
import {repoList} from '@/modules/musteriler/repository';
import {listQuerySchema} from '@/modules/musteriler/validation';
import Fastify from 'fastify';import jwt from '@fastify/jwt';import {registerCrmSource} from '../routes';
const enabled=process.env.RUN_SOURCE_INTEGRATION==='1';
const suite=enabled?describe:describe.skip;
const actor=randomUUID(),asset=randomUUID(),one=randomUUID(),two=randomUUID(),active=randomUUID();
const source=process.env.SOURCE_PACKAGE_TEST_FILE;
const pkg=source?readArchive(readFileSync(source)):null;
suite('6366 source package isolated import',()=>{
 beforeAll(async()=>{
  if(process.env.DB_NAME!=='paspas_crm_source_test'||process.env.DB_PORT!=='33079')throw Error('Refusing non-isolated database');
  const c=await pool.getConnection();try{await c.query('SET FOREIGN_KEY_CHECKS=0');for(const t of ['crm_source_items','crm_source_links','crm_source_batches','crm_company_research','crm_company_contacts','crm_company_profiles','crm_company_identity','crm_activities','musteriler','storage_assets','users'])await c.query('TRUNCATE TABLE '+t);await c.query('SET FOREIGN_KEY_CHECKS=1');}finally{c.release();}
  await pool.execute('INSERT INTO users(id,email,password_hash,full_name) VALUES(?,?,?,?)',[actor,'desk@isolated.test','unused-test-hash','Promats Desk']);
  await pool.execute('INSERT IGNORE INTO crm_import_lock(id) VALUES(1)');
  await pool.execute("INSERT INTO storage_assets(id,name,bucket,path,mime,size,provider,provider_public_id) VALUES(?,'source.zip','page-feedback','source.zip','application/zip',?,'local','source.zip')",[asset,readFileSync(source!).length]);
  for(const [id,code,name,state]of [[one,'PRM-C00001','Current 3Lines','aday'],[two,'PRM-C00024','IMPEX S.A.S.','aday'],[active,'400 11017','3LINES','aktif']])await pool.execute('INSERT INTO musteriler(id,kod,ad,musteri_durumu,kredi_limit,mevcut_bakiye,iskonto,email) VALUES(?,?,?,?,10000,1234,36,?)',[id,code,name,state,'preserve@existing.test']);
  await pool.execute('INSERT INTO crm_company_profiles(customer_id,source_ref,company_note) VALUES(?,?,?),(?,?,?)',[one,'promats-lead-desk:PRM-C00001','Preserve my note',two,'promats-lead-desk:PRM-C00024','Existing note']);
 });
 afterAll(async()=>{await pool.end();});
 it('validates actual archive, workbook and manifest',()=>{expect(pkg!.crm.records.length).toBe(102);expect(pkg!.tables['Firmalar'].records.length).toBe(7);expect(()=>readArchive(Buffer.from('not a zip'))).toThrow();});
 it('does not merge name-only matches, and preserves explicit source links despite name differences',()=>{
  const s=sourceCompanies(pkg!)[0];const p=planCompanies([s],{rows:[{id:one,tur:'musteri',ad:s.name}],links:[]});expect(p[0].action).toBe('review');
  const linked=planCompanies([s],{rows:[{id:one,tur:'musteri',ad:'Different current name',source_ref:'promats-lead-desk:'+s.ref}],links:[]});expect(linked[0].action).toBe('link');expect(linked[0].nameDifference?.current).toBe('Different current name');
 });
 it('rejects unauthenticated and operator HTTP writes',async()=>{
  const app=Fastify();await app.register(jwt,{secret:'source-isolated-http'});await registerCrmSource(app);
  const origin=await app.listen({host:'127.0.0.1',port:0});
  try{
   const request=(token?:string)=>fetch(origin+'/crm/kaynak-paketi/onizle',{method:'POST',headers:{'Content-Type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify({assetId:asset})});
   expect((await request()).status).toBe(401);expect((await request(app.jwt.sign({sub:actor,role:'operator',roles:['operator']}))).status).toBe(403);
  }finally{await app.close();}
 });
 it('rejects stale previews, imports once and preserves all existing commercial/customer fields',async()=>{
  let preview=await previewPackage(asset,actor);expect(preview.summary.companies).toBe(109);expect(preview.summary.existing).toBe(2);expect(preview.summary.needsReview).toBe(0);expect(preview.summary.unidentified).toBe(1);
  await pool.execute('UPDATE musteriler SET ad=? WHERE id=?',['An intervening user change',active]);
  await expect(applyPackage(preview.id,preview.revision,actor)).rejects.toThrow('değişti');
  preview=await previewPackage(asset,actor);const [before]=await pool.query<any[]>('SELECT * FROM musteriler ORDER BY id');
  const result=await applyPackage(preview.id,preview.revision,actor);expect(result.status).toBe('applied');expect(result.result.createdCompanies).toBe(106);
  const [after]=await pool.query<any[]>('SELECT * FROM musteriler WHERE id IN (?,?,?) ORDER BY id',[one,two,active]);expect(after).toEqual(before);
  const [rows]=await pool.query<any[]>('SELECT COUNT(*) n FROM musteriler');expect(rows[0].n).toBe(109);
  const second=await applyPackage(preview.id,preview.revision,actor);expect(second.result).toEqual(result.result);
  const [again]=await pool.query<any[]>('SELECT COUNT(*) n FROM musteriler');expect(again[0].n).toBe(109);
  const first=await companySource(one);expect(first.links[0].sourceRef).toBe('PRM-C00001');expect(first.items.some(x=>x.kind==='product_opportunity')).toBe(true);
  const [ro]=await pool.query<any[]>("SELECT customer_id FROM crm_source_links WHERE source_system='romania' AND source_ref='RO01'");const rg=await companySource(ro[0].customer_id);
  expect(rg.items.filter(i=>i.kind==='research_product').length).toBe(4);expect(rg.items.filter(i=>i.kind==='supplier_relation').length).toBe(15);expect(rg.items.some(i=>i.kind==='supplier')).toBe(true);
  const a=await repoList(listQuerySchema.parse({gorunum:'adaylar',tur:'musteri',limit:500}));const b=await repoList(listQuerySchema.parse({gorunum:'arastirmalar',tur:'musteri',limit:500}));expect(a.items.map(x=>x.id)).toEqual(b.items.map(x=>x.id));expect(new Set(a.items.map(x=>x.id)).size).toBe(a.items.length);
  const [catalog]=await pool.query<any[]>('SELECT COUNT(*) n FROM urunler');expect(catalog[0].n).toBe(0);
 });
});
