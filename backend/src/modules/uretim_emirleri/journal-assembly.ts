import { hasExplicitAssemblyClosure } from './closure';
import { randomUUID } from 'node:crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@/db/client';
import { GRANUL_GRUBU, urunler } from '@/modules/urunler/schema';
import { receteler, receteKalemleri } from '@/modules/receteler/schema';
import { operatorGunlukKayitlari } from '@/modules/operator/schema';
import { hareketler } from '@/modules/hareketler/schema';
import { siparisKalemleri } from '@/modules/satis_siparisleri/schema';
import { uretimEmirleri, uretimEmriOperasyonlari, uretimEmriSiparisKalemleri } from './schema';
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const round=(v:number)=>Math.round(v*10000)/10000;

/** Reconcile only recorded legacy assembly production. Queue completion is never a quantity source.
 * The order lock makes retries and concurrent callers idempotent. Every component/finished move
 * commits with the journal transaction; reversals use historical consumption, not today's recipe.
 */
export async function syncRecordedAssembly(id:string,actor:string|null=null,transaction?:Tx):Promise<{basarili:boolean;urunId:string;uretilenMiktar:number;bekleyenMiktar:number;hareketIds:string[]}|null>{
 const work=async(tx:Tx)=>{
  const [order]=await tx.select().from(uretimEmirleri).where(eq(uretimEmirleri.id,id)).for('update');
  if(!order||order.stok_hedef_urun_id||order.durum==='iptal')return null;
  if(order.durum==='tamamlandi'&&await hasExplicitAssemblyClosure(id,tx))return null;
  const [source]=await tx.select().from(urunler).where(eq(urunler.id,order.urun_id));
  if(!source||!['operasyonel_ym','yarimamul'].includes(source.kategori))return null;
  const operations=await tx.select().from(uretimEmriOperasyonlari).where(eq(uretimEmriOperasyonlari.uretim_emri_id,id));
  if(operations.some(o=>o.uretilen_urun_id))return null; // Inline production has its own material path.
  const montage=operations.filter(o=>o.montaj===1);if(montage.length!==1)return null;
  const journal=await tx.select().from(operatorGunlukKayitlari).where(and(eq(operatorGunlukKayitlari.uretim_emri_id,id),eq(operatorGunlukKayitlari.emir_operasyon_id,montage[0].id)));
  const valid=journal.filter(j=>j.gunluk_durum!=='iptal_edildi');
  if(!valid.some(j=>j.gunluk_durum==='yarim_kaldi'||j.gunluk_durum==='tamamlandi'||Number(j.net_miktar)>0))return null;
  const links=await tx.select({product:siparisKalemleri.urun_id}).from(uretimEmriSiparisKalemleri).innerJoin(siparisKalemleri,eq(siparisKalemleri.id,uretimEmriSiparisKalemleri.siparis_kalem_id)).where(eq(uretimEmriSiparisKalemleri.uretim_emri_id,id));
  const targets=[...new Set(links.map(l=>l.product))];
  if(!targets.length&&order.stok_devam_miktari!==null)targets.push(order.mamul_urun_id);
  if(!targets.length)return null;
  if(targets.length!==1)throw Error('montaj_mamul_baglantisi_belirsiz');
  const target=targets[0];
  const recipes=await tx.select().from(receteler).where(and(eq(receteler.urun_id,target),eq(receteler.is_active,1)));
  if(recipes.length!==1||Number(recipes[0].hedef_miktar)<=0)throw Error('montaj_recetesi_belirsiz');
  const parts=await tx.select().from(receteKalemleri).where(eq(receteKalemleri.recete_id,recipes[0].id));
  const own=parts.find(p=>p.urun_id===source.id);if(!own||Number(own.miktar)<=0)throw Error('montaj_kaynak_recetede_yok');
  const quantities=new Map<string,number>();
  for(const p of parts){const n=Number(p.miktar)/Number(recipes[0].hedef_miktar);if(!Number.isFinite(n)||n<=0)throw Error('montaj_recete_orani_gecersiz');quantities.set(p.urun_id,(quantities.get(p.urun_id)??0)+n);}
  const ownFactor=quantities.get(source.id)!;
  const expected=round(valid.reduce((sum,j)=>sum+Number(j.net_miktar)/(j.birim_tipi==='takim'?1:ownFactor),0));
  if(expected<0)throw Error('montaj_net_uretim_gecersiz');
  const moves=await tx.select().from(hareketler).where(and(eq(hareketler.referans_id,id),inArray(hareketler.referans_tipi,['montaj','operator_geri_al'])));
  const net=new Map<string,number>();for(const m of moves)net.set(m.urun_id,round((net.get(m.urun_id)??0)+(m.hareket_tipi==='giris'?1:-1)*Number(m.miktar)));
  const assembled=net.get(target)??0;if(assembled<0)throw Error('montaj_gecmisi_tutarsiz');
  let delta=round(expected-assembled);const movementIds:string[]=[];
  // Include every historically consumed product so a correction can undo an old recipe precisely.
  const productIds=[...new Set([target,...quantities.keys(),...net.keys()])].sort();
  const products=await tx.select().from(urunler).where(inArray(urunler.id,productIds)).orderBy(urunler.id).for('update');
  const productMap=new Map(products.map(p=>[p.id,p]));if(products.length!==productIds.length)throw Error('montaj_urun_kaydi_eksik');
  if(delta>0){
   for(const [pid,ratio] of quantities){const p=productMap.get(pid)!;if(p.stok_takip_aktif===1&&(p.kategori==='operasyonel_ym'||p.kategori==='hammadde'))delta=Math.min(delta,Math.max(0,Math.floor((Number(p.stok)+1e-9)/ratio)));}
  }else if(delta<0&&productMap.get(target)!.stok_takip_aktif===1&&Number(productMap.get(target)!.stok)+delta<-.00001)throw Error('montaj_geri_alma_mamul_stogu_yetersiz');
  delta=round(delta);
  const batch=randomUUID();
  const write=async(pid:string,change:number)=>{
   change=round(change);if(Math.abs(change)<.0001)return;
   const p=productMap.get(pid)!;
   // Granül parça basılırken düşer; montaj da geri alma da ona dokunmaz.
   if(p.urun_grubu===GRANUL_GRUBU)return;
   if(p.stok_takip_aktif===1)await tx.update(urunler).set({stok:sql`${urunler.stok}+${change.toFixed(4)}`}).where(eq(urunler.id,pid));
   const mid=randomUUID();movementIds.push(mid);
   await tx.insert(hareketler).values({id:mid,urun_id:pid,referans_tipi:'montaj',referans_id:id,hareket_tipi:change>0?'giris':'cikis',miktar:Math.abs(change).toFixed(4),created_by_user_id:actor,aciklama:`Günlük montaj ${delta>0?'uzlaştırma':'ters kayıt'} · ${batch} · op ${montage[0].id}`});
  };
  if(delta>0){for(const [pid,ratio] of quantities)await write(pid,-ratio*delta);await write(target,delta);}
  else if(delta<0){for(const [pid,balance] of net)if(pid!==target){if(balance>0.0001)throw Error('montaj_tuketim_gecmisi_belirsiz');await write(pid,balance/assembled*delta);}await write(target,delta);}
  const pending=round(expected-assembled-delta);
  // Waiting for material must not be presented as a finished assembly order.
  if(operations.every(o=>['tamamlandi','iptal'].includes(o.durum))&&['tamamlandi','montaj_bekliyor'].includes(order.durum))await tx.update(uretimEmirleri).set({durum:pending>.0001?'montaj_bekliyor':'tamamlandi'}).where(eq(uretimEmirleri.id,id));
  return {basarili:pending<.0001,urunId:target,uretilenMiktar:round(assembled+delta),bekleyenMiktar:pending,hareketIds:movementIds};
 };
 return transaction?work(transaction):db.transaction(work);
}
