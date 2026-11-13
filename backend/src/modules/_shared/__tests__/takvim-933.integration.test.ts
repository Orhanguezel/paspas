import {beforeEach,afterAll,describe,expect,it,setSystemTime} from 'bun:test';
import {eq,sql} from 'drizzle-orm';
import {db,pool} from '@/db/client';
import {makineler,makineKuyrugu} from '@/modules/makine_havuzu/schema';
import {repoUpdate as updateMachine} from '@/modules/makine_havuzu/repository';
import {uretimEmirleri,uretimEmriOperasyonlari,uretimEmriSiparisKalemleri} from '@/modules/uretim_emirleri/schema';
import {urunler} from '@/modules/urunler/schema';
import {siparisKalemleri} from '@/modules/satis_siparisleri/schema';
import {operatorGunlukKayitlari,durusKayitlari,vardiyaKayitlari} from '@/modules/operator/schema';
import {repoDuraklat,repoDevamEt,repoGunlukUretimGir,repoUretimBaslat,repoListMakineKuyrugu} from '@/modules/operator/repository';
import {repoList as gantt} from '@/modules/gantt/repository';
import {repoList as workload} from '@/modules/is_yukler/repository';
import {vardiyalar,durusNedenleri,tatiller,tatilMakineler} from '@/modules/tanimlar/schema';
import {makineKapaliAraliklar} from '@/modules/makine_kapali_araliklar/schema';
import {loadQueueEstimates} from '../kuyruk-tahmin';
import {recalcMakineKuyrukTarihleri} from '../planlama';
const suite=process.env.RUN_DB_INTEGRATION==='1'?describe:describe.skip;
const ref=new Date('2026-11-13T15:30:00Z'); // Friday 18:30 Turkey time.
const ids={m1:'test-933-machine-1',m2:'test-933-machine-2',ym:'test-933-ym',mamul:'test-933-mamul',single:'test-933-single',e1:'test-933-emir-1',e2:'test-933-emir-2',o1:'test-933-op-1',o2:'test-933-op-2',q1:'test-933-queue-1',q2:'test-933-queue-2',next:'test-933-next-queue'};
suite('933C13CA real DB custom calendar and unit conversion',()=>{
 beforeEach(async()=>{
  if(process.env.DB_NAME!=='paspas_933_test'||process.env.DB_PORT!=='33079')throw Error('Refusing non-isolated DB');
  setSystemTime(ref);
  const c=await pool.getConnection();try{await c.query('SET FOREIGN_KEY_CHECKS=0');for(const t of ['notifications','gorevler','hareketler','operator_gunluk_kayitlari','durus_kayitlari','vardiya_kayitlari','uretim_emri_siparis_kalemleri','makine_kuyrugu','uretim_emri_operasyonlari','uretim_emirleri','siparis_kalemleri','urun_birim_donusumleri','urun_operasyonlari','urunler','kalip_uyumlu_makineler','makineler','vardiyalar','durus_nedenleri','tatil_makineler','tatiller','hafta_sonu_planlari','makine_kapali_araliklar'])await c.query(`TRUNCATE TABLE ${t}`);}finally{await c.query('SET FOREIGN_KEY_CHECKS=1');c.release();}
  await db.insert(makineler).values([{id:ids.m1,kod:'TEST_ENJ_1',ad:'Two-shift control',calisir_24_saat:1,is_active:1,operator_de_goster:1,is_yuklerinde_goster:1},{id:ids.m2,kod:'TEST_ENJ_2',ad:'Custom-window target',calisir_24_saat:1,ozel_takvim_aktif:0,is_active:1,operator_de_goster:1,is_yuklerinde_goster:1}]);
  await db.insert(urunler).values([{id:ids.ym,kod:'TEST-933-YM',ad:'Print',kategori:'operasyonel_ym',tedarik_tipi:'uretim',birim:'adet',stok:'280.0000'},{id:ids.mamul,kod:'TEST-933-FIN',ad:'Set',kategori:'urun',tedarik_tipi:'uretim',birim:'takim',stok:'6005.0000'},{id:ids.single,kod:'TEST-933-SINGLE',ad:'Control product',kategori:'urun',tedarik_tipi:'uretim',birim:'adet',stok:'100.0000'}]);
  await db.insert(uretimEmirleri).values([{id:ids.e2,emir_no:'UE-TEST-933-0190',urun_id:ids.ym,mamul_urun_id:ids.mamul,stok_hedef_urun_id:ids.mamul,planlanan_miktar:'36000.0000',uretilen_miktar:'11945.0000',durum:'uretimde'},{id:ids.e1,emir_no:'UE-TEST-933-OTHER',urun_id:ids.single,mamul_urun_id:ids.single,planlanan_miktar:'780.0000',uretilen_miktar:'650.0000',durum:'uretimde'}]);
  await db.insert(uretimEmriOperasyonlari).values([{id:ids.o2,uretim_emri_id:ids.e2,sira:1,operasyon_adi:'Rear prints with concurrent assembly',planlanan_miktar:'36000.0000',uretilen_miktar:'11945.0000',cevrim_suresi_sn:'32.00',montaj:1,durum:'calisiyor'},{id:ids.o1,uretim_emri_id:ids.e1,sira:1,operasyon_adi:'Other machine print',planlanan_miktar:'780.0000',uretilen_miktar:'650.0000',cevrim_suresi_sn:'43.00',montaj:0,durum:'calisiyor'}]);
  await db.insert(makineKuyrugu).values([{id:ids.q2,makine_id:ids.m2,uretim_emri_id:ids.e2,emir_operasyon_id:ids.o2,sira:1,planlanan_sure_dk:19200,hazirlik_suresi_dk:0,durum:'calisiyor',gercek_baslangic:new Date('2026-10-26T13:30:39Z')},{id:ids.q1,makine_id:ids.m1,uretim_emri_id:ids.e1,emir_operasyon_id:ids.o1,sira:1,planlanan_sure_dk:559,hazirlik_suresi_dk:0,durum:'calisiyor',gercek_baslangic:new Date('2026-11-12T07:23:28Z')}]);
  const c2=await pool.getConnection();try{await c2.query('SET FOREIGN_KEY_CHECKS=0');await c2.query("INSERT INTO siparis_kalemleri (id,siparis_id,urun_id,miktar,birim_fiyat,sira,uretim_durumu) VALUES ('test-933-line','test-933-order',?,18000,1,1,'uretiliyor')",[ids.mamul]);await c2.query("INSERT INTO uretim_emri_siparis_kalemleri (id,uretim_emri_id,siparis_kalem_id,miktar) VALUES ('test-933-link',?,'test-933-line',18000)",[ids.e2]);}finally{await c2.query('SET FOREIGN_KEY_CHECKS=1');c2.release();}
  await db.insert(operatorGunlukKayitlari).values({id:'test-933-history-entry',uretim_emri_id:ids.e2,emir_operasyon_id:ids.o2,makine_id:ids.m2,gunluk_durum:'devam_ediyor',ek_uretim_miktari:'11995.0000',fire_miktari:'50.0000',net_miktar:'11945.0000',birim_tipi:'takim',kayit_tarihi:new Date('2026-11-12T16:14:14Z')});
  await db.insert(durusNedenleri).values({id:'test-933-reason',kod:'TEST_933',ad:'Test pause',is_active:1});
  await db.insert(vardiyalar).values({id:'test-933-day-shift',kod:'GUNDUZ',ad:'Gündüz',baslangic_saati:'07:30',bitis_saati:'19:30',is_active:1});
 });
 afterAll(()=>setSystemTime());
 const special=()=>updateMachine(ids.m2,{ozelTakvimAktif:true,ozelTakvimBaslangic:'07:30',ozelTakvimBitis:'19:30'});
 it('loads journal units and converts sets to prints exactly once',async()=>{const r=(await loadQueueEstimates(ref)).get(ids.q2)!;expect(r.miktarHesabi?.kalanTakim).toBe(6055);expect(r.miktarHesabi?.kalanBaski).toBe(12110);expect(r.miktarHesabi?.kalanSureSaniye).toBe(387520);expect(r.tahminiKalanBaslangic).toBe(ref.toISOString());});
 it('toggles only the target, returns to the same fixed-input result and preserves other-machine rows',async()=>{
  const before=(await loadQueueEstimates(ref));const other=await db.select().from(makineKuyrugu).where(eq(makineKuyrugu.id,ids.q1));const history=await db.select().from(operatorGunlukKayitlari);const stocks=await db.select({id:urunler.id,stok:urunler.stok}).from(urunler);
  await recalcMakineKuyrukTarihleri(ids.m2,db,ref);const original=(await db.select().from(makineKuyrugu).where(eq(makineKuyrugu.id,ids.q2)))[0];
  await special();const on=await loadQueueEstimates(ref);expect(on.get(ids.q2)?.tahminiBitis).not.toBe(before.get(ids.q2)?.tahminiBitis);expect(on.get(ids.q1)).toEqual(before.get(ids.q1));expect(await db.select().from(makineKuyrugu).where(eq(makineKuyrugu.id,ids.q1))).toEqual(other);
  await updateMachine(ids.m2,{ozelTakvimAktif:false});const off=await loadQueueEstimates(ref);expect(off.get(ids.q2)?.tahminiBitis).toBe(before.get(ids.q2)?.tahminiBitis);const restored=(await db.select().from(makineKuyrugu).where(eq(makineKuyrugu.id,ids.q2)))[0];expect(restored.planlanan_baslangic).toEqual(original.planlanan_baslangic);expect(restored.planlanan_bitis).toEqual(original.planlanan_bitis);
  expect(await db.select().from(operatorGunlukKayitlari)).toEqual(history);expect(await db.select({id:urunler.id,stok:urunler.stok}).from(urunler)).toEqual(stocks);
 });
 it('keeps Gantt, workload and operator estimate dates identical in the custom window',async()=>{
  await special();const g=await gantt({makineId:ids.m2,dateFrom:'2026-11-13',dateTo:'2026-12-30',limit:500,offset:0});const w=await workload({makineId:ids.m2,limit:500,offset:0,tamamlananlariGoster:false});const o=await repoListMakineKuyrugu({makineId:ids.m2,limit:500,offset:0});
  const bar=g.items.flatMap(x=>x.items).find(x=>x.kuyrukId===ids.q2)!;expect(bar.bitisTarihi).toBe(w[0].tahminiBitis);expect(bar.bitisTarihi).toBe(o.items[0].tahminiBitis);expect(bar.miktarHesabi?.kalanBaski).toBe(12110);
 });
 it('honors only the assigned machine holiday and inclusive closure dates',async()=>{
  await special();await db.insert(tatiller).values({id:'test-933-holiday',ad:'Partial closure',tarih:new Date('2026-11-16'),baslangic_saati:'08:00',bitis_saati:'09:00'});await db.insert(tatilMakineler).values({id:'test-933-holiday-link',tatil_id:'test-933-holiday',makine_id:ids.m2});
  const noClosure=(await loadQueueEstimates(ref)).get(ids.q1);await db.insert(makineKapaliAraliklar).values({id:'test-933-closure',makine_id:ids.m2,baslangic_tarih:new Date('2026-11-17'),bitis_tarih:new Date('2026-11-17'),aciklama:'Test closure'});const r=await loadQueueEstimates(ref);expect(r.get(ids.q1)).toEqual(noClosure);expect(r.get(ids.q2)?.tahminiBitis).not.toBeNull();
 });
 it('preserves raw production and stock units through pause/resume and new production before rollback',async()=>{
  await special();await repoDuraklat({makineKuyrukId:ids.q2,durusNedeniId:'test-933-reason',neden:'Test manual pause'},null);expect((await loadQueueEstimates(ref)).get(ids.q2)?.tahminiBitis).toBeNull();
  await repoDevamEt({makineKuyrukId:ids.q2,fireMiktar:0,birimTipi:'takim'},null);const entry=await repoGunlukUretimGir({makineId:ids.m2,uretilenMiktar:5,fireMiktar:0,birimTipi:'takim'},null);expect(entry.netMiktar).toBe(5);
  expect(Number((await db.select().from(uretimEmriOperasyonlari).where(eq(uretimEmriOperasyonlari.id,ids.o2)))[0].uretilen_miktar)).toBe(11950);expect(Number((await db.select().from(urunler).where(eq(urunler.id,ids.mamul)))[0].stok)).toBe(6010);
  const on=(await loadQueueEstimates(ref)).get(ids.q2)!;expect(on.miktarHesabi?.uretilenBaski).toBe(23900);expect(on.miktarHesabi?.kalanTakim).toBe(6050);
  await updateMachine(ids.m2,{ozelTakvimAktif:false});const off=(await loadQueueEstimates(ref)).get(ids.q2)!;expect(off.miktarHesabi).toEqual(on.miktarHesabi);expect((await db.select().from(operatorGunlukKayitlari)).some(x=>x.id===entry.id)).toBe(true);
 });
 it('starts a waiting job without rewriting original production totals',async()=>{
  await db.update(siparisKalemleri).set({uretim_durumu:'makineye_atandi'}).where(eq(siparisKalemleri.id,'test-933-line'));
  await db.update(makineKuyrugu).set({durum:'bekliyor',gercek_baslangic:null}).where(eq(makineKuyrugu.id,ids.q2));await repoUretimBaslat({makineKuyrukId:ids.q2},null);expect((await db.select().from(makineKuyrugu).where(eq(makineKuyrugu.id,ids.q2)))[0].durum).toBe('calisiyor');expect(Number((await db.select().from(uretimEmriOperasyonlari).where(eq(uretimEmriOperasyonlari.id,ids.o2)))[0].uretilen_miktar)).toBe(11945);
 });
});
