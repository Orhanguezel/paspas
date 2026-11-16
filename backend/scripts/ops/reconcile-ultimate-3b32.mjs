// Run from the backend directory. Dry-run unless PASPAS_REPAIR_3B32=1.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
const mod=p=>import(pathToFileURL(resolve('dist',p)).href);
const {db,pool}=await mod('db/client.js');
const {syncRecordedAssembly}=await mod('modules/uretim_emirleri/journal-assembly.js');
const {uretimEmirleri,uretimEmriOperasyonlari}=await mod('modules/uretim_emirleri/schema.js');
const {operatorGunlukKayitlari}=await mod('modules/operator/schema.js');
const {urunler}=await mod('modules/urunler/schema.js');
const {hareketler}=await mod('modules/hareketler/schema.js');
const {adminAuditLogs}=await mod('modules/admin_audit/schema.js');
const expected={'UE-2026-0200':240,'UE-2026-0202':792,'UE-2026-0204':240,'UE-2026-0206':485};
const apply=process.env.PASPAS_REPAIR_3B32==='1';
try{
 const report=await db.transaction(async tx=>{
  const orders=await tx.select().from(uretimEmirleri).where(inArray(uretimEmirleri.emir_no,Object.keys(expected))).orderBy(uretimEmirleri.id).for('update');
  if(orders.length!==4)throw Error('Expected four verified orders');
  const ids=orders.map(o=>o.id);
  const journal=await tx.select().from(operatorGunlukKayitlari).where(inArray(operatorGunlukKayitlari.uretim_emri_id,ids));
  const operations=await tx.select().from(uretimEmriOperasyonlari).where(inArray(uretimEmriOperasyonlari.uretim_emri_id,ids));
  for(const o of orders){const active=journal.filter(j=>j.uretim_emri_id===o.id&&j.gunluk_durum!=='iptal_edildi');
   if(active.some(j=>Number(j.net_miktar)>0&&j.birim_tipi!=='takim'))throw Error('Unexpected production unit');
   if(active.reduce((sum,j)=>sum+Number(j.net_miktar),0)!==expected[o.emir_no]||Number(o.uretilen_miktar)!==expected[o.emir_no])throw Error('Production changed since verified task snapshot');
   if(o.durum!=='tamamlandi'||operations.some(p=>p.uretim_emri_id===o.id&&p.durum!=='tamamlandi'))throw Error('Production still active');
  }
  const inventoryBefore=await tx.select().from(urunler).orderBy(urunler.id);
  const movesBefore=await tx.select().from(hareketler).where(inArray(hareketler.referans_id,ids));
  const reconciliation=[];
  for(const o of orders){const result=await syncRecordedAssembly(o.id,null,tx);if(!result||result.bekleyenMiktar||result.uretilenMiktar!==expected[o.emir_no])throw Error('Recipe/stock cannot fully reconcile '+o.emir_no);reconciliation.push({emirNo:o.emir_no,journalIds:journal.filter(j=>j.uretim_emri_id===o.id&&Number(j.net_miktar)>0).map(j=>j.id),...result});}
  const newIds=reconciliation.flatMap(r=>r.hareketIds);
  const newMoves=newIds.length?await tx.select().from(hareketler).where(inArray(hareketler.id,newIds)):[];
  const changedProducts=new Set(newMoves.map(m=>m.urun_id));
  const inventoryAfter=await tx.select().from(urunler).orderBy(urunler.id);
  for(let i=0;i<inventoryBefore.length;i++)if(!changedProducts.has(inventoryBefore[i].id)&&JSON.stringify(inventoryBefore[i])!==JSON.stringify(inventoryAfter[i]))throw Error('Unrelated product changed');
  const afterJournal=await tx.select().from(operatorGunlukKayitlari).where(inArray(operatorGunlukKayitlari.uretim_emri_id,ids));
  const afterOperations=await tx.select().from(uretimEmriOperasyonlari).where(inArray(uretimEmriOperasyonlari.uretim_emri_id,ids));
  if(JSON.stringify(journal)!==JSON.stringify(afterJournal)||JSON.stringify(operations)!==JSON.stringify(afterOperations))throw Error('Production history changed');
  const result={task:'3B32F1F8',applied:apply,alreadyReconciled:newIds.length===0,orders,journal,operations,reconciliation,newMoves,
   inventoryBefore:inventoryBefore.filter(p=>changedProducts.has(p.id)),inventoryAfter:inventoryAfter.filter(p=>changedProducts.has(p.id)),
   unaffectedProductsVerified:inventoryBefore.length-changedProducts.size,originalMovementIdsPreserved:movesBefore.map(m=>m.id)};
  if(!apply)throw {dryRun:result};
  if(newIds.length){const aid=randomUUID();await tx.insert(adminAuditLogs).values({id:aid,action:'reconcile_assembly_3B32F1F8',resource:'uretim_emirleri',method:'POST',path:'/ops/3B32F1F8',status_code:200,payload:result});result.auditId=aid;}
  return result;
 });
 console.log(JSON.stringify(report));
}catch(e){if(e?.dryRun)console.log(JSON.stringify(e.dryRun));else{console.error(e);process.exitCode=1;}}
finally{await pool.end();}
