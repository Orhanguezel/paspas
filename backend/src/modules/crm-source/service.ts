import {randomUUID} from 'node:crypto';
import {readFile,realpath,stat} from 'node:fs/promises';
import path from 'node:path';
import type {PoolConnection,RowDataPacket} from 'mysql2/promise';
import {pool} from '@/db/client';
import {env} from '@/core/env';
import {getCloudinaryConfig} from '@/modules/storage/cloudinary';
import {domainOf,emailValue,normalizeName,websiteUrl} from '@/modules/crm-enrichment/identity';
import {readArchive,sha,type SourcePackage} from './archive';
type Row=RowDataPacket&Record<string,any>;
type Conn=Pick<PoolConnection,'execute'|'query'>;
const json=(v:any)=>typeof v==='string'?JSON.parse(v):v;
const text=(v:any,max=5000)=>typeof v==='string'?v.trim().slice(0,max):null;
export type SourceCompany={system:'crm'|'romania';ref:string;name:string;country:string|null;website:string|null;email:string|null;phone:string|null;contact:string|null;address:string|null;raw:any};
export function sourceCompanies(pkg:SourcePackage):SourceCompany[]{
 const crm=pkg.crm.records.map((r:any)=>{const c=r.data.company;return{system:'crm' as const,ref:r.recordRef,name:text(r.index?.name,255)||text(c['Yasal unvan'],255)||'',country:text(r.index?.country,120),website:websiteUrl(c['Web sitesi']),email:emailValue(c.companyEmail||c['E-posta']),phone:text(c.companyPhone||c['Telefon'],32),contact:text(c['Yetkili adı'],255),address:text(c['Adres'],500),raw:r};});
 const romania=pkg.tables['Firmalar'].records.map((r:any)=>{const c=r.values;return{system:'romania' as const,ref:String(c['Firma ID']),name:text(c['Ticari unvan'],255)||text(c['Mağaza adı'],255)||'',country:text(c['Ülke'],120),website:websiteUrl(c['Web sitesi']),email:emailValue(c['E-posta']),phone:text(c['Telefon'],32),contact:text(c['İlgili kişi / görev'],255),address:text(c['Açık adres'],500),raw:r};});
 if([...crm,...romania].some(c=>!c.ref||c.ref.length>100))throw Error('Firma adı veya kaynak referansı eksik.');
 return[...crm,...romania];
}
async function loadPackage(assetId:string){
 const [assets]=await pool.execute<Row[]>('SELECT * FROM storage_assets WHERE id=?',[assetId]);const a=assets[0];
 if(!a||a.provider!=='local'||a.mime!=='application/zip'||Number(a.size)>5*1024*1024)throw Error('Yerel ZIP medya kaydı bulunamadı.');
 const cfg=await getCloudinaryConfig();const root=await realpath(cfg?.localRoot||env.LOCAL_STORAGE_ROOT||path.join(process.cwd(),'uploads'));
 const target=await realpath(path.resolve(root,String(a.provider_public_id||a.path).replace(/^\/+/,'')));
 if(!target.startsWith(root+path.sep)||(await stat(target)).size>5*1024*1024)throw Error('Medya yolu geçersiz.');
 const buffer=await readFile(target);if(buffer.length!==Number(a.size))throw Error('Medya boyutu değişti.');return readArchive(buffer);
}
async function currentCompanies(conn:Conn){
 const [rows]=await conn.query<Row[]>(`SELECT m.*,p.source_ref,i.legal_name,i.domain FROM musteriler m LEFT JOIN crm_company_profiles p ON p.customer_id=m.id LEFT JOIN crm_company_identity i ON i.customer_id=m.id ORDER BY m.id`);
 const [links]=await conn.query<Row[]>('SELECT * FROM crm_source_links ORDER BY source_system,source_ref');return{rows,links};
}
export function planCompanies(sources:SourceCompany[],state:{rows:any[];links:any[]}){
 return sources.map(s=>{
  const linked=state.links.find(l=>l.source_system===s.system&&l.source_ref===s.ref);
  const proven=linked?state.rows.filter(r=>r.id===linked.customer_id):s.system==='crm'?state.rows.filter(r=>r.source_ref===`promats-lead-desk:${s.ref}`):[];
  const domain=domainOf(s.website);
  const strong=state.rows.filter(r=>r.tur==='musteri'&&domain&&domain===(r.domain||domainOf(r.website_url))&&normalizeName(s.name)===normalizeName(r.legal_name||r.ad));
  const matches=proven.length?proven:strong;
  const possible=state.rows.filter(r=>r.tur==='musteri'&&normalizeName(s.name)===normalizeName(r.ad));
  const match=matches.length===1&&matches[0].tur==='musteri'?matches[0]:null;
  const review=matches.length>1||(!match&&possible.length>0);
  return{key:s.system+':'+s.ref,system:s.system,sourceRef:s.ref,name:s.name,action:!s.name?'hold':review?'review':match?'link':'create',customerId:match?.id??null,existingName:match?.ad??null,reason:!s.name?'Firma adı eksik; kaynak kaydı araştırma kitaplığında korunacak':linked?'Önceki kaynak bağı':proven.length?'Özgün Lead Desk kaynak referansı':match?'Yasal ad + kendi sitesi alan adı':review?'Olası eşleşme; otomatik birleştirilmedi':'Yeni aday firma',candidates:review?possible.map(r=>({id:r.id,name:r.ad,code:r.kod})):[],nameDifference:match&&normalizeName(s.name)!==normalizeName(match.ad)?{current:match.ad,source:s.name}:null};
 });
}
function fingerprint(state:Awaited<ReturnType<typeof currentCompanies>>,pkg:SourcePackage){return sha(JSON.stringify({archive:pkg.archiveSha,rows:state.rows,links:state.links}));}
function summary(plan:ReturnType<typeof planCompanies>,pkg:SourcePackage){return{companies:plan.length,existing:plan.filter(p=>p.action==='link').length,newCompanies:plan.filter(p=>p.action==='create').length,needsReview:plan.filter(p=>p.action==='review').length,unidentified:plan.filter(p=>p.action==='hold').length,crmRecords:pkg.crm.records.length,excel:pkg.manifest.romania.counts,completeExport:pkg.manifest.crm_complete_export_verified===true};}
export async function previewPackage(assetId:string,actorId:string){
 const pkg=await loadPackage(assetId),conn=await pool.getConnection();
 try{await conn.beginTransaction();await conn.query('SELECT id FROM crm_import_lock WHERE id=1 FOR UPDATE');
  const [existing]=await conn.execute<Row[]>('SELECT * FROM crm_source_batches WHERE archive_sha=? FOR UPDATE',[pkg.archiveSha]);
  if(existing[0]?.status==='applied'){await conn.commit();return batchDto(existing[0]);}
  const state=await currentCompanies(conn),plan=planCompanies(sourceCompanies(pkg),state),revision=fingerprint(state,pkg),preview={summary:summary(plan,pkg),companies:plan};
  const id=existing[0]?.id||randomUUID();
  if(existing[0])await conn.execute('UPDATE crm_source_batches SET actor_id=?,revision=?,preview_json=? WHERE id=?',[actorId,revision,JSON.stringify(preview),id]);
  else await conn.execute('INSERT INTO crm_source_batches(id,asset_id,archive_sha,actor_id,revision,manifest_json,preview_json) VALUES(?,?,?,?,?,?,?)',[id,assetId,pkg.archiveSha,actorId,revision,JSON.stringify(pkg.manifest),JSON.stringify(preview)]);
  await conn.commit();return{id,status:'preview',revision,archiveSha:pkg.archiveSha,...preview};
 }catch(e){await conn.rollback();throw e;}finally{conn.release();}
}
function batchDto(r:Row){return{id:r.id,status:r.status,revision:r.revision,archiveSha:r.archive_sha,...json(r.preview_json),result:r.result_json?json(r.result_json):null,appliedAt:r.applied_at};}
export async function getBatch(id:string){const [rows]=await pool.execute<Row[]>('SELECT * FROM crm_source_batches WHERE id=?',[id]);if(!rows[0])throw Error('Aktarım bulunamadı.');return batchDto(rows[0]);}
export async function listBatches(){const [r]=await pool.query<Row[]>('SELECT * FROM crm_source_batches ORDER BY created_at DESC LIMIT 20');return r.map(batchDto);}
const nonempty=(v:any)=>v!==null&&v!==undefined&&String(v).trim()!=='';
function safeDate(v:any){return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v:null;}
export async function applyPackage(id:string,revision:string,actorId:string){
 const [pre]=await pool.execute<Row[]>('SELECT * FROM crm_source_batches WHERE id=?',[id]);if(!pre[0])throw Error('Aktarım bulunamadı.');
 if(pre[0].actor_id!==actorId)throw Error('Önizleme farklı kullanıcıya ait.');
 const pkg=await loadPackage(pre[0].asset_id);const conn=await pool.getConnection();
 try{await conn.beginTransaction();await conn.query('SELECT id FROM crm_import_lock WHERE id=1 FOR UPDATE');
  const [batches]=await conn.execute<Row[]>('SELECT * FROM crm_source_batches WHERE id=? FOR UPDATE',[id]);const batch=batches[0];
  if(batch.actor_id!==actorId)throw Error('Önizleme farklı kullanıcıya ait.');
  if(batch.status==='applied'){await conn.commit();return batchDto(batch);}
  if(batch.revision!==revision||batch.archive_sha!==pkg.archiveSha)throw Error('Paket/önizleme değişti; yeniden önizleyin.');
  const state=await currentCompanies(conn);if(fingerprint(state,pkg)!==revision)throw Error('Firma kayıtları değişti; yeniden önizleyin.');
  const sources=sourceCompanies(pkg),plan=planCompanies(sources,state);if(plan.some(p=>p.action==='review'))throw Error('Belirsiz firma eşleşmeleri çözülmeli.');
  const counts={unidentifiedCompanies:0,createdCompanies:0,linkedCompanies:0,contacts:0,research:0,items:0,activities:0};const target=new Map<string,string>();
  const item=async(system:string,ref:string,kind:string,label:string,payload:any,customerId:string|null)=>{await conn.execute('INSERT INTO crm_source_items(id,batch_id,customer_id,source_system,source_ref,kind,label,payload_json) VALUES(?,?,?,?,?,?,?,?)',[randomUUID(),id,customerId,system,ref.slice(0,160),kind,label.slice(0,255),JSON.stringify(payload)]);counts.items++;};
  for(let index=0;index<sources.length;index++){
   const source=sources[index],p=plan[index];let customerId=p.customerId;
   if(p.action==='hold'){await item(source.system,source.ref,'unresolved_company','Kimliği eksik kayıt · '+source.ref,source.raw,null);counts.unidentifiedCompanies++;continue;}
   if(!customerId){customerId=randomUUID();const code='ADY-'+source.ref;const [duplicate]=await conn.execute<Row[]>('SELECT id FROM musteriler WHERE kod=?',[code]);if(duplicate.length)throw Error('Firma kodu çakışması; yeniden önizleyin.');
    await conn.execute("INSERT INTO musteriler(id,tur,musteri_durumu,kod,ad,email,telefon,adres,website_url,ilgili_kisi,is_active) VALUES(?,'musteri','aday',?,?,?,?,?,?,?,1)",[customerId,code,source.name,source.email,source.phone,source.address,source.website,source.contact]);counts.createdCompanies++;
    await conn.execute('INSERT INTO crm_company_identity(customer_id,legal_name,country_label,domain) VALUES(?,?,?,?)',[customerId,source.name,source.country,domainOf(source.website)]);
   }else counts.linkedCompanies++;
   target.set(p.key,customerId);
   // Existing customer/profile/identity values, UUID and commercial fields are immutable in this import.
   await conn.execute('INSERT IGNORE INTO crm_source_links(source_system,source_ref,customer_id,batch_id) VALUES(?,?,?,?)',[source.system,source.ref,customerId,id]);
   await item(source.system,source.ref,'company',source.name,source.raw,customerId);
   const evidenceRef='source-package:'+pkg.archiveSha.slice(0,16)+':'+p.key;
   const [prior]=await conn.execute<Row[]>('SELECT id FROM crm_company_research WHERE customer_id=? AND source_ref=?',[customerId,evidenceRef]);
   if(!prior.length){await conn.execute("INSERT INTO crm_company_research(id,customer_id,source_ref,finding,information_type,source_label,verification_status) VALUES(?,?,?,?, 'research',?,'unverified')",[randomUUID(),customerId,evidenceRef,`${source.name} · ${source.ref}. Kaynak CRM/Excel anlık görüntüsü aktarıldı; ayrıntılar firma kartındaki Kaynak araştırması bölümünde. Bu kayıt müşteri ilgisi veya ticari doğrulama değildir.`,source.system==='crm'?'CRM kaynak paketi · revision '+pkg.crm.indexRevision:'Romanya araştırma Excel’i · sürüm '+pkg.manifest.romania.version]);counts.research++;}
   if(source.system==='crm'){
    const data=source.raw.data,c=data.company;
    const people=Array.isArray(data.people)?data.people:[];
    for(let n=0;n<people.length;n++){
     const person=people[n],name=text(person.ad||person.name,255);if(!name)continue;
     const email=emailValue(person.eposta||person.email),phone=text(person.telefon||person.phone,64);
     const [known]=await conn.execute<Row[]>("SELECT id FROM crm_company_contacts WHERE customer_id=? AND LOWER(TRIM(name))=LOWER(TRIM(?)) AND COALESCE(LOWER(email),'')=? AND COALESCE(phone,'')=?",[customerId,name,email||'',phone||'']);
     let contactId=known[0]?.id;
     if(!contactId){contactId=randomUUID();await conn.execute('INSERT INTO crm_company_contacts(id,customer_id,source_ref,name,title,email,phone,linkedin_url,note) VALUES(?,?,?,?,?,?,?,?,?)',[contactId,customerId,`package:${source.ref}:${n}`,name,text(person['görev']||person.title,160),email,phone,websiteUrl(person.linkedin),text(person.notlar||person.note)||'Kaynak CRM’den; doğrulanmış kişi olarak varsayılmadı.']);counts.contacts++;}
     await item('crm',source.ref+':person:'+n,'contact',name,{...person,contactId},customerId);
    }
    for(let n=0;n<(c.events||[]).length;n++)await item('crm',source.ref+':event:'+n,'event',text(c.events[n].operation||c.events[n].note,255)||'Geçmiş kayıt',c.events[n],customerId);
    if(c.plan&&Object.values(c.plan).some(nonempty)){
     const planRef=source.ref+':plan';const planData=c.plan;const due=safeDate(planData.date);
     // Imported plans remain plans. No messages, reminders, deal transitions or production actions run.
     const activityId=randomUUID();const done=/^(tamamlandı|completed)$/i.test(String(planData.status||''));
     await conn.execute('INSERT INTO crm_activities(id,ref_type,ref_id,type,subject,body,result,due_at,owner_user_id,created_by,done) VALUES(?,\'musteri\',?,\'task\',?,?,?,?,?,?,?)',[activityId,customerId,text(planData.note,255)||'Kaynak CRM takip planı',text(planData.note)||null,'Kaynak durumu: '+String(planData.status||'Belirtilmemiş')+' · İşlem sırası: '+String(planData.owner||'Belirtilmemiş'),due?due+' 00:00:00':null,null,actorId,done?1:0]);counts.activities++;
     await item('crm',planRef,'plan','Takip planı',{...planData,activityId,dateMeaning:'Kaynak tarih; sorumlu kullanıcı atanmadı.'},customerId);
    }
    if(c.productOpportunities)for(const [group,value]of Object.entries(c.productOpportunities))await item('crm',source.ref+':'+group,'product_opportunity',group,value,customerId);
    for(let n=0;n<(c.salesChannels||[]).length;n++)await item('crm',source.ref+':channel:'+n,'sales_channel','Satış kanalı',c.salesChannels[n],customerId);
   }
  }
  const kinds:Record<string,string>={'Ürünler ve Fiyatlar':'research_product','Kaynaklar':'source','Tedarikçiler':'supplier','Tedarikçi İlişkileri':'supplier_relation','Satış Kanalları':'sales_channel'};
  for(const [sheet,kind]of Object.entries(kinds))for(const record of pkg.tables[sheet].records){const v=record.values,ref=String(Object.values(v)[0]),firm=v['Firma ID']||v['Alıcı Firma ID'],customerId=target.get('romania:'+firm)||null;
   await item('romania',ref,kind,text(v['Marka / model']||v['Standart ad']||v['Konu']||v['Platform']||v['Tedarikçi'],255)||ref,{...record,sheet,formulaPolicy:'Formüller korunur; hesaplanmış veya güncel fiyat olarak sunulmaz.'},customerId);
  }
  await item('crm','research-snapshot','research_report','CRM araştırma listesi ve ayrıntıları',pkg.research,null);
  const result={...counts,companies:plan.map(p=>({...p,customerId:target.get(p.key)})),preservedExistingCustomers:state.rows.length};
  await conn.execute("UPDATE crm_source_batches SET status='applied',result_json=?,applied_at=CURRENT_TIMESTAMP(3) WHERE id=?",[JSON.stringify(result),id]);
  await conn.commit();return await getBatch(id);
 }catch(e){await conn.rollback();throw e;}finally{conn.release();}
}
export async function companySource(customerId:string){
 const [links]=await pool.execute<Row[]>('SELECT source_system sourceSystem,source_ref sourceRef,batch_id batchId FROM crm_source_links WHERE customer_id=? ORDER BY source_system,source_ref',[customerId]);
 const [rows]=await pool.execute<Row[]>('SELECT id,batch_id batchId,source_system sourceSystem,source_ref sourceRef,kind,label,CAST(payload_json AS CHAR) payload FROM crm_source_items WHERE customer_id=? ORDER BY source_system,kind,source_ref',[customerId]);
 const items:any[]=rows.map(r=>({...r,payload:json(r.payload)}));
 const supplierIds=new Map<string,[string,string]>();for(const r of items.filter(r=>r.kind==='supplier_relation')){const supplier=r.payload.values?.['Tedarikçi ID'];if(supplier)supplierIds.set(r.batchId+':'+supplier,[r.batchId,supplier]);}
 if(supplierIds.size){const [suppliers]=await pool.query<Row[]>(`SELECT id,batch_id batchId,source_system sourceSystem,source_ref sourceRef,kind,label,CAST(payload_json AS CHAR) payload FROM crm_source_items WHERE kind='supplier' AND (batch_id,source_ref) IN (${[...supplierIds].map(()=>'(?,?)').join(',')})`,[...supplierIds.values()].flat());items.push(...suppliers.map(r=>({...r,payload:json(r.payload)})));}
 return{links,items};
}
export async function sourceLibrary(kind?:string){
 const [r]=await pool.execute<Row[]>(`SELECT kind,COUNT(*) count FROM crm_source_items GROUP BY kind ORDER BY kind`);
 const [items]=await pool.execute<Row[]>('SELECT id,customer_id customerId,source_ref sourceRef,kind,label,CAST(payload_json AS CHAR) payload FROM crm_source_items WHERE customer_id IS NULL AND (? IS NULL OR kind=?) ORDER BY kind,source_ref LIMIT 200',[kind??null,kind??null]);return{counts:r,items:items.map(r=>({...r,payload:json(r.payload)}))};
}
