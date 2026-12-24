import {randomUUID,createHash} from 'node:crypto';
import {sql,eq} from 'drizzle-orm';
import {z} from 'zod';
import type {FastifyInstance} from 'fastify';
import {db} from '@/db/client';
import type {TxOrDb} from '@/modules/_shared/planlama';
import {recalcMakineKuyrukTarihleri} from '@/modules/_shared/planlama';
import {makeAdminPermissionGuard} from '@/common/middleware/permissions';
import {makineler} from './schema';
export type ModelShift={id:string;key:string;ad:string;start:string;end:string;active:boolean};
export type ModelVersion={id:string;model_id:string;ad:string;is_active:number;is_gunu_baslangici:string;gecerli_baslangic:string;vardiyalar:ModelShift[]};
const clock=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const shift=z.object({key:z.string().min(1).max(36).optional(),ad:z.string().trim().min(1).max(100),start:clock,end:clock,active:z.boolean()});
export const modelBody=z.object({id:z.string().guid().optional(),revision:z.string().optional(),ad:z.string().trim().min(1).max(120),active:z.boolean(),workdayStart:clock,effective:z.string().datetime({offset:true}),shifts:z.array(shift).min(1).max(12),confirmImpact:z.boolean().optional()});
const minutes=(s:string)=>Number(s.slice(0,2))*60+Number(s.slice(3));
export function modelIntervals(shifts:Pick<ModelShift,'start'|'end'|'active'>[],workdayStart:string){
 const start=minutes(workdayStart),windows:{start:number;end:number}[]=[];
 for(const s of shifts.filter(s=>s.active)){const offset=(minutes(s.start)-start+1440)%1440;const duration=(minutes(s.end)-minutes(s.start)+1440)%1440||1440;
  if(offset+duration<=1440)windows.push({start:offset,end:offset+duration});else windows.push({start:offset,end:1440},{start:0,end:offset+duration-1440});
 }
 windows.sort((a,b)=>a.start-b.start);for(let i=1;i<windows.length;i++)if(windows[i].start<windows[i-1].end)throw Error('Vardiya saatleri çakışıyor.');
 return {windows,gapMinutes:1440-windows.reduce((sum,w)=>sum+w.end-w.start,0)};
}
export const factoryWall=(s:string)=>new Date(new Date(s).getTime()+180*60000).toISOString().slice(0,23).replace('T',' ');
export async function loadWorkModels(conn:TxOrDb=db):Promise<ModelVersion[]>{
 const [r]=await conn.execute(sql`SELECT * FROM calisma_model_surumleri ORDER BY gecerli_baslangic,sira`);
 return (r as unknown as any[]).map(r=>({...r,vardiyalar:(typeof r.vardiyalar==='string'?JSON.parse(r.vardiyalar):r.vardiyalar).map((s:ModelShift)=>({...s,active:!!s.active}))}));
}
export const modelRevision=(v:ModelVersion[])=>createHash('sha256').update(v.map(x=>x.id).join(',')).digest('hex');
export const lockWorkConfig=async(conn:TxOrDb)=>{await conn.execute(sql`SELECT id FROM calisma_duzeni_kilidi WHERE id=1 FOR UPDATE`);};
export async function saveWorkModel(body:z.infer<typeof modelBody>){
 modelIntervals(body.shifts,body.workdayStart);
 if(!body.shifts.some(s=>s.active))throw Error('En az bir aktif vardiya gerekli.');
 if(new Date(body.effective).getTime()<Date.now()-60000)throw Error('Geçmiş model sürümleri değiştirilemez.');
 if(new Set(body.shifts.map(s=>s.key).filter(Boolean)).size!==body.shifts.filter(s=>s.key).length)throw Error('Vardiya kimliği tekrar ediyor.');
 return db.transaction(async tx=>{
  await lockWorkConfig(tx);
  const all=await loadWorkModels(tx);
  if(body.revision!==modelRevision(all))throw Error('Model listesi değişti. Yenileyin.');
  const modelId=body.id??randomUUID();
  if(body.id){const [root]=await tx.execute(sql`SELECT id FROM calisma_modelleri WHERE id=${modelId} FOR UPDATE`);if(!(root as unknown as any[]).length)throw Error('Model bulunamadı.');}
  else await tx.execute(sql`INSERT INTO calisma_modelleri(id) VALUES (${modelId})`);
  // Check again after the per-model lock for simultaneous edits.
  if(body.revision!==modelRevision(await loadWorkModels(tx)))throw Error('Model listesi değişti. Yenileyin.');
  const [raw]=await tx.execute(sql`SELECT * FROM makine_takvimleri ORDER BY gecerli_baslangic,sira`);
  const effective=factoryWall(body.effective);
  const bound=(raw as unknown as any[]).map(v=>({...v,haftalik:typeof v.haftalik==='string'?JSON.parse(v.haftalik):v.haftalik})).filter(v=>v.haftalik.modelId===modelId&&(!v.gecerli_bitis||v.gecerli_bitis>effective));
  const machines=[...new Set<string>(bound.map(v=>v.makine_id))].sort();
  if(machines.length&&!body.confirmImpact)throw Error('Bu model makinelere bağlı. Etkilenen makineleri onaylayın.');
  for(const id of machines)await tx.select({id:makineler.id}).from(makineler).where(eq(makineler.id,id)).for('update');
  const newVersionId=randomUUID();const definitions=body.shifts.map(s=>({...s,key:s.key??randomUUID(),id:randomUUID()}));
  if(body.active)for(const v of bound){const old=all.find(m=>m.id===v.haftalik.modelVersionId);if(!old)throw Error('Bağlı model sürümü bulunamadı.');
   for(const id of (v.haftalik.days??[]).flat()){const key=old.vardiyalar.find(s=>s.id===id)?.key;if(!definitions.some(s=>s.key===key&&s.active))throw Error('Makinelerde seçili vardiya kaldırılıyor. Önce makine düzenini değiştirin.');}}
  await tx.execute(sql`INSERT INTO calisma_model_surumleri(id,model_id,ad,is_active,is_gunu_baslangici,gecerli_baslangic,vardiyalar) VALUES (${newVersionId},${modelId},${body.ad},${body.active?1:0},${body.workdayStart},${effective},${JSON.stringify(definitions)})`);
  // An inactive model is unavailable for new assignments; existing schedules remain intact.
  if(body.active)for(const v of bound){const old=all.find(m=>m.id===v.haftalik.modelVersionId)!;const days=v.haftalik.days.map((day:string[])=>day.map(id=>definitions.find(s=>s.key===old.vardiyalar.find(o=>o.id===id)!.key)!.id));
   const week={days,modelId,modelVersionId:newVersionId,modelName:body.ad,workdayStart:body.workdayStart};
   await tx.execute(sql`INSERT INTO makine_takvimleri(id,makine_id,gecerli_baslangic,gecerli_bitis,haftalik,kaynak) VALUES (${randomUUID()},${v.makine_id},${v.gecerli_baslangic>effective?v.gecerli_baslangic:effective},${v.gecerli_bitis},${JSON.stringify(week)},'model_surumu')`);}
  for(const id of machines)await recalcMakineKuyrukTarihleri(id,tx);
  return {id:modelId,versionId:newVersionId,affectedMachines:machines};
 });
}
export async function registerWorkModels(app:FastifyInstance){
 const guard=makeAdminPermissionGuard('admin.makine_havuzu');
 app.get('/makine-havuzu/calisma-modelleri',{preHandler:guard},async()=>{const versions=await loadWorkModels();return {versions,revision:modelRevision(versions)};});
 app.post('/makine-havuzu/calisma-modelleri',{preHandler:guard},async(req,reply)=>{const parsed=modelBody.safeParse(req.body);if(!parsed.success)return reply.code(400).send({error:{message:'Model alanlarını kontrol edin.'}});try{return await saveWorkModel(parsed.data);}catch(e){return reply.code(409).send({error:{message:(e as Error).message}});}});
}
