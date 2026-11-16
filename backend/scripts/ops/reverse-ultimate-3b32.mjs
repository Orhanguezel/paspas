// Default rollback preview. Run from backend; PASPAS_REPAIR_AUDIT=<id> is required.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
const mod=p=>import(pathToFileURL(resolve('dist',p)).href);
const {db,pool}=await mod('db/client.js');
const {urunler}=await mod('modules/urunler/schema.js');
const {hareketler}=await mod('modules/hareketler/schema.js');
const {adminAuditLogs}=await mod('modules/admin_audit/schema.js');
const id=process.env.PASPAS_REPAIR_AUDIT;const apply=process.env.PASPAS_REVERSE_3B32==='1';
try{
 if(!id)throw Error('PASPAS_REPAIR_AUDIT is required');
 const result=await db.transaction(async tx=>{
  const [audit]=await tx.select().from(adminAuditLogs).where(eq(adminAuditLogs.id,id)).for('update');
  if(!audit||audit.action!=='reconcile_assembly_3B32F1F8')throw Error('Unexpected audit');
  const [already]=await tx.select().from(adminAuditLogs).where(eq(adminAuditLogs.request_id,'3B32REV:'+id));if(already)return {alreadyReversed:true};
  const payload=typeof audit.payload==='string'?JSON.parse(audit.payload):audit.payload;
  const moves=payload.newMoves;
  const products=await tx.select().from(urunler).where(inArray(urunler.id,[...new Set(moves.map(m=>m.urun_id))])).orderBy(urunler.id).for('update');
  const inventoryBefore=products;const changes=new Map();const reversals=[];
  for(const m of moves){const [original]=await tx.select().from(hareketler).where(eq(hareketler.id,m.id));if(!original||original.urun_id!==m.urun_id||original.miktar!==m.miktar||original.hareket_tipi!==m.hareket_tipi)throw Error('Original movement changed');
   const delta=(m.hareket_tipi==='giris'?-1:1)*Number(m.miktar);changes.set(m.urun_id,(changes.get(m.urun_id)??0)+delta);
   reversals.push({id:randomUUID(),urun_id:m.urun_id,referans_tipi:'montaj',referans_id:m.referans_id,hareket_tipi:delta>0?'giris':'cikis',miktar:Math.abs(delta).toFixed(4),aciklama:'3B32F1F8 onarım geri dönüşü; orijinal '+m.id});
  }
  const targets=new Set(payload.reconciliation.map(r=>r.urunId));
  for(const p of products){const change=changes.get(p.id)||0;if(p.stok_takip_aktif===1){if(targets.has(p.id)&&Number(p.stok)+change<-.0001)throw Error('Finished goods shipped; reversal would overdraw');await tx.update(urunler).set({stok:sql`${urunler.stok}+${change.toFixed(4)}`}).where(eq(urunler.id,p.id));}}
  await tx.insert(hareketler).values(reversals);
  const report={task:'3B32F1F8',originalAuditId:id,applied:apply,inventoryBefore,reversals};
  if(!apply)throw {preview:report};
  await tx.insert(adminAuditLogs).values({id:randomUUID(),action:'reverse_assembly_repair_3B32F1F8',request_id:'3B32REV:'+id,method:'POST',path:'/ops/3B32F1F8/reverse',status_code:200,payload:report});return report;
 });console.log(JSON.stringify(result));
}catch(e){if(e?.preview)console.log(JSON.stringify(e.preview));else{console.error(e);process.exitCode=1;}}
finally{await pool.end();}
