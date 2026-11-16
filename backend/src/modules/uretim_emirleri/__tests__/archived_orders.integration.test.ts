import { describe, it, expect, afterAll } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { db } from '@/db/client';
import { eq, inArray } from 'drizzle-orm';
import { musteriler } from '@/modules/musteriler/schema';
import { urunler } from '@/modules/urunler/schema';
import { satisSiparisleri, siparisKalemleri } from '@/modules/satis_siparisleri/schema';
import { uretimEmirleri, uretimEmriSiparisKalemleri } from '../schema';
import { repoList } from '../repository';
import { listQuerySchema } from '../validation';
const suite=process.env.RUN_DB_INTEGRATION==='1'?describe:describe.skip;
suite('Administrative closure preserves history and shared production',()=>{
 const customer=randomUUID(), product=randomUUID(), closed=randomUUID(), open=randomUUID();
 const lines=[randomUUID(),randomUUID()], orders=[randomUUID(),randomUUID(),randomUUID()];
 afterAll(async()=>{
  if(process.env.DB_PORT!=='33079'||!process.env.DB_NAME?.endsWith('_test'))return;
  await db.delete(uretimEmriSiparisKalemleri).where(inArray(uretimEmriSiparisKalemleri.uretim_emri_id,orders));
  await db.delete(uretimEmirleri).where(inArray(uretimEmirleri.id,orders));
  await db.delete(siparisKalemleri).where(inArray(siparisKalemleri.id,lines));
  await db.delete(satisSiparisleri).where(inArray(satisSiparisleri.id,[closed,open]));
  await db.delete(urunler).where(eq(urunler.id,product));await db.delete(musteriler).where(eq(musteriler.id,customer));
 });
 it('hides only exclusively closed-order production in open tracking; archive/detail and shared orders remain',async()=>{
  if(process.env.DB_PORT!=='33079'||!process.env.DB_NAME?.endsWith('_test'))throw Error('Requires isolated DB');
  await db.insert(musteriler).values({id:customer,kod:customer.slice(0,16),ad:'Archive test'});
  await db.insert(urunler).values({id:product,kod:product.slice(0,16),ad:'Archive test',kategori:'urun',birim:'takim'});
  await db.insert(satisSiparisleri).values([{id:closed,siparis_no:closed,musteri_id:customer,siparis_tarihi:new Date(),durum:'kapali'}, {id:open,siparis_no:open,musteri_id:customer,siparis_tarihi:new Date(),durum:'onaylandi'}]);
  await db.insert(siparisKalemleri).values(lines.map((id,i)=>({id,siparis_id:i?open:closed,urun_id:product,miktar:'10'})));
  await db.insert(uretimEmirleri).values(orders.map(id=>({id,emir_no:id,urun_id:product,mamul_urun_id:product,planlanan_miktar:'10',durum:'montaj_bekliyor'})));
  await db.insert(uretimEmriSiparisKalemleri).values([{id:randomUUID(),uretim_emri_id:orders[0],siparis_kalem_id:lines[0],miktar:'10'},...lines.map(siparis_kalem_id=>({id:randomUUID(),uretim_emri_id:orders[1],siparis_kalem_id,miktar:'5'}))]);
  const visible=(await repoList(listQuerySchema.parse({limit:500}))).items.map(x=>x.id);
  expect(visible).not.toContain(orders[0]);expect(visible).toContain(orders[1]);expect(visible).toContain(orders[2]);
  expect((await repoList(listQuerySchema.parse({tamamlananlariGoster:true,limit:500}))).items.map(x=>x.id)).toContain(orders[0]);
  expect((await repoList(listQuerySchema.parse({siparisId:closed,limit:500}))).items.map(x=>x.id)).toContain(orders[0]);
 });
});
