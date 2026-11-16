import {randomUUID,createHash} from 'node:crypto';
import {sql,eq,inArray} from 'drizzle-orm';
import {z} from 'zod';
import type {FastifyInstance} from 'fastify';
import {db} from '@/db/client';
import {makineler} from './schema';
import {makeAdminPermissionGuard} from '@/common/middleware/permissions';
import {loadCalendars,dayKey,localDate} from '@/modules/_shared/makine-takvim';
import {recalcMakineKuyrukTarihleri,type TxOrDb} from '@/modules/_shared/planlama';
import {lockWorkConfig,loadWorkModels,modelRevision,modelIntervals,factoryWall} from './work-models';
import {adminAuditLogs} from '@/modules/admin_audit/schema';
const clock=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const date=z.string().date();
export const ruleBody=z.object({source:z.enum(['istisna','tatil','bakim']).optional(),id:z.string().min(1).max(36).optional(),machines:z.array(z.string().min(1).max(36)).min(1).max(100),start:date,end:date,scope:z.enum(['is_gunu','kapama']),startAt:z.string().datetime({offset:true}).optional(),endAt:z.string().datetime({offset:true}).optional(),shifts:z.array(z.string().min(1).max(36)).max(12),hours:z.array(z.object({start:clock,end:clock})).max(12),description:z.string().trim().min(3).max(500),revision:z.string()});
export async function workRulesData(conn:TxOrDb=db){
 const [calendar,models,machines,tatils,links,maintenance]=await Promise.all([loadCalendars(conn),loadWorkModels(conn),conn.select().from(makineler),conn.execute(sql`SELECT * FROM tatiller WHERE iptal_at IS NULL`),conn.execute(sql`SELECT * FROM tatil_makineler`),conn.execute(sql`SELECT * FROM makine_kapali_araliklar WHERE iptal_at IS NULL`)]);
 const allMachines=machines.map(m=>m.id);const holidays=(tatils[0] as unknown as any[]).map(h=>{const ids=(links[0] as unknown as any[]).filter(l=>l.tatil_id===h.id).map(l=>l.makine_id);const end=localDate(h.tarih+'T'+h.bitis_saati+':00');if(h.bitis_saati<=h.baslangic_saati)end.setDate(end.getDate()+1);return {id:h.id,source:'tatil',machines:ids.length?ids:allMachines,start:h.tarih,end:h.tarih,scope:'kapama',startAt:h.tarih+'T'+h.baslangic_saati+':00',endAt:dayKey(end)+'T'+end.toTimeString().slice(0,8),shifts:[],hours:[],description:h.aciklama||'Tesis tatili'};});
 const closures=(maintenance[0] as unknown as any[]).map(h=>({id:h.id,source:'bakim',machines:[h.makine_id],start:h.baslangic_tarih,end:h.bitis_tarih,scope:'kapama',startAt:h.baslangic_tarih+'T00:00:00',endAt:dayKey(new Date(+localDate(h.bitis_tarih+'T00:00:00')+86400000))+'T00:00:00',shifts:[],hours:[],description:h.aciklama||'Makine kapama'}));
 const exceptions=calendar.exceptions.map(e=>({id:e.id,source:'istisna',machines:[e.makine_id],start:e.baslangic,end:e.bitis,scope:e.kapsam||'is_gunu',startAt:e.kesin_baslangic?.replace(' ','T'),endAt:e.kesin_bitis?.replace(' ','T'),shifts:e.vardiyalar,hours:e.saatler,description:e.aciklama}));
 const rules=[...holidays,...closures,...exceptions].sort((a,b)=>b.start.localeCompare(a.start)||(a.source+':'+a.id).localeCompare(b.source+':'+b.id));
 const revision=createHash('sha256').update(JSON.stringify({versions:calendar.versions.map(v=>v.id),rules,models:modelRevision(models)})).digest('hex');
 return {calendar:{...calendar,revision:[...calendar.versions.map(v=>v.id),...calendar.exceptions.map(e=>e.id)].join(','),precedence:'Kapamalar > gün değişiklikleri > normal haftalık düzen'},models,modelRevision:modelRevision(models),machines,rules,revision};
}
export async function saveWorkRule(body:z.infer<typeof ruleBody>,actor:string|null=null){
 const today=new Date(Date.now()+180*60000).toISOString().slice(0,10);
 if(body.start<today||body.end<body.start)throw Error('Geçmiş gün değiştirilemez; tarih aralığını kontrol edin.');
 if(body.scope==='kapama'&&(!body.startAt||!body.endAt||new Date(body.endAt)<=new Date(body.startAt)))throw Error('Kapama için geçerli başlangıç ve bitiş saati gerekli.');
 if(body.scope==='kapama'&&body.startAt&&factoryWall(body.startAt).slice(0,10)!==body.start)throw Error('Kapama günü ile başlangıç saati eşleşmiyor.');
 if(body.scope==='kapama'&&(body.shifts.length||body.hours.length))throw Error('Tam kapama ile ek çalışma birlikte seçilemez.');
 return db.transaction(async tx=>{
  await lockWorkConfig(tx);
  const machines=[...new Set(body.machines)].sort();
  for(const id of machines){const [m]=await tx.select({id:makineler.id}).from(makineler).where(eq(makineler.id,id)).for('update');if(!m)throw Error('Makine bulunamadı.');}
  const data=await workRulesData(tx);if(data.revision!==body.revision)throw Error('Çalışma düzeni değişti. Yenileyin.');
  const original=body.id?data.rules.find(r=>r.id===body.id&&r.source===body.source):undefined;
  if(body.id&&!original)throw Error('Değiştirilecek kayıt bulunamadı.');
  if(body.scope==='is_gunu'){
   const defs=body.shifts.map(id=>data.calendar.shifts.find(s=>s.id===id&&s.is_active===1));if(defs.some(s=>!s))throw Error('Vardiya aktif değil.');
   modelIntervals([...defs.map(s=>({start:s!.baslangic_saati,end:s!.bitis_saati,active:true})),...body.hours.map(h=>({...h,active:true}))],'00:00');
   for(const id of machines){const version=data.calendar.versions.filter(v=>v.makine_id===id&&v.gecerli_baslangic<=body.start+' 23:59:59'&&(!v.gecerli_bitis||v.gecerli_bitis>body.start+' 00:00:00')).at(-1);
    const model=version?.haftalik.modelVersionId?data.models.find(m=>m.id===version.haftalik.modelVersionId):null;
    if(model&&body.shifts.some(s=>!model.vardiyalar.some(v=>v.id===s)))throw Error('Seçilen makinelerin modelleri farklı. Özel saat kullanın.');
    if(data.rules.some(r=>r.source==='istisna'&&r.scope==='is_gunu'&&r.id!==body.id&&r.machines.includes(id)&&r.start<=body.end&&r.end>=body.start))throw Error('Bu günlerde değişiklik var. Mevcut kaydı düzenleyin.');
   }
  }
  if(original){for(const id of [...original.machines].sort())if(!machines.includes(id))await tx.select({id:makineler.id}).from(makineler).where(eq(makineler.id,id)).for('update');await retire(tx,original.source,original.id);}
  const created=[];
  for(const id of machines){const newId=randomUUID();created.push(newId);await tx.execute(sql`INSERT INTO makine_takvim_istisnalari(id,makine_id,baslangic,bitis,vardiyalar,saatler,aciklama,kapsam,kesin_baslangic,kesin_bitis) VALUES (${newId},${id},${body.start},${body.end},${JSON.stringify(body.shifts)},${JSON.stringify(body.hours)},${body.description},${body.scope},${body.startAt?factoryWall(body.startAt):null},${body.endAt?factoryWall(body.endAt):null})`);}
  for(const id of [...new Set([...machines,...(original?.machines??[])])].sort())await recalcMakineKuyrukTarihleri(id,tx);
  await tx.insert(adminAuditLogs).values({id:randomUUID(),actor_user_id:actor,action:original?'calendar_rule_replace':'calendar_rule_create',resource:'makine_takvimleri',method:'POST',path:'/admin/makine-havuzu/calisma-duzeni/degisiklikler',status_code:200,payload:{before:original??null,after:body,created}});
  return {ok:true,ids:created};
 });
}
async function retire(conn:TxOrDb,source:string,id:string){
 if(source==='tatil')await conn.execute(sql`UPDATE tatiller SET iptal_at=CURRENT_TIMESTAMP(3) WHERE id=${id}`);
 else if(source==='bakim')await conn.execute(sql`UPDATE makine_kapali_araliklar SET iptal_at=CURRENT_TIMESTAMP(3) WHERE id=${id}`);
 else await conn.execute(sql`UPDATE makine_takvim_istisnalari SET iptal_at=CURRENT_TIMESTAMP(3) WHERE id=${id}`);
}
export async function cancelWorkRule(source:string,id:string,revision:string,actor:string|null){
 return db.transaction(async tx=>{
  await lockWorkConfig(tx);
  const data=await workRulesData(tx);const row=data.rules.find(r=>r.source===source&&r.id===id);if(!row)throw Error('Kayıt bulunamadı.');
  for(const id of [...row.machines].sort())await tx.select({id:makineler.id}).from(makineler).where(eq(makineler.id,id)).for('update');
  if((await workRulesData(tx)).revision!==revision)throw Error('Çalışma düzeni değişti. Yenileyin.');
  await retire(tx,source,id);for(const id of row.machines)await recalcMakineKuyrukTarihleri(id,tx);
  await tx.insert(adminAuditLogs).values({id:randomUUID(),actor_user_id:actor,action:'calendar_rule_retire',method:'POST',path:'/admin/makine-havuzu/calisma-duzeni/kaldir',status_code:200,payload:{before:row}});return {ok:true};
 });
}
export async function registerWorkRules(app:FastifyInstance){
 const guard=makeAdminPermissionGuard('admin.makine_havuzu');const base='/makine-havuzu/calisma-duzeni';
 app.get(base,{preHandler:guard},async()=>db.transaction(tx=>workRulesData(tx)));
 app.post(base+'/degisiklikler',{preHandler:guard},async(req,reply)=>{const p=ruleBody.safeParse(req.body);if(!p.success)return reply.code(400).send({error:{message:'Tarih, makine ve saat alanlarını kontrol edin.'}});try{return await saveWorkRule(p.data,(req.user as {sub?:string})?.sub??null);}catch(e){return reply.code(409).send({error:{message:(e as Error).message}});}});
 app.post(base+'/kaldir',{preHandler:guard},async(req,reply)=>{const p=z.object({source:z.enum(['tatil','bakim','istisna']),id:z.string().min(1).max(36),revision:z.string()}).safeParse(req.body);if(!p.success)return reply.code(400).send({error:{message:'Geçersiz kayıt.'}});try{return await cancelWorkRule(p.data.source,p.data.id,p.data.revision,(req.user as {sub?:string})?.sub??null);}catch(e){return reply.code(409).send({error:{message:(e as Error).message}});}});
}
