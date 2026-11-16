import {beforeAll,beforeEach,afterAll,describe,it,expect,setSystemTime} from 'bun:test';
import Fastify from 'fastify';import jwt from '@fastify/jwt';
import {eq,sql} from 'drizzle-orm';
import {db,pool} from '@/db/client';
import {registerMakineHavuzu} from '@/modules/makine_havuzu/router';
import {saveWorkModel,loadWorkModels,modelRevision,modelIntervals} from '@/modules/makine_havuzu/work-models';
import {workRulesData,saveWorkRule,cancelWorkRule} from '@/modules/makine_havuzu/work-rules';
import {calendarEngine,loadCalendars,loadCalendarClosures,localDate} from '../makine-takvim';
import {loadWeekendPlans} from '../planlama';
import {machineModelShifts} from '../model-shifts';
import {makineler,makineKuyrugu} from '@/modules/makine_havuzu/schema';
import {urunler} from '@/modules/urunler/schema';
import {uretimEmirleri,uretimEmriOperasyonlari} from '@/modules/uretim_emirleri/schema';
import {vardiyaKayitlari} from '@/modules/operator/schema';
import {repoUretimBaslat,repoGunlukUretimGir,repoGetAcikVardiyalar,closeAllExpiredOpenShifts} from '@/modules/operator/repository';
import {getVardiyaAnalizi} from '@/modules/vardiya_analizi/service';
const suite=process.env.RUN_DB_INTEGRATION==='1'?describe:describe.skip;
const ref=new Date('2026-11-16T05:00:00Z');
const machine='test-work-machine-1',other='test-work-machine-2';
const shifts12=[{ad:'Gündüz',start:'07:30',end:'19:30',active:true},{ad:'Gece',start:'19:30',end:'07:30',active:true}];
const shifts8=[{ad:'Sabah',start:'08:00',end:'16:00',active:true},{ad:'Akşam',start:'16:00',end:'00:00',active:true},{ad:'Gece 3',start:'00:00',end:'08:00',active:true}];
suite('597D98E5 work models and unified calendar',()=>{
 let app:ReturnType<typeof Fastify>,origin:string,authorization:string;
 beforeAll(async()=>{app=Fastify();await app.register(jwt,{secret:'work-rules-isolated'});await app.register(registerMakineHavuzu,{prefix:'/admin'});origin=await app.listen({host:'127.0.0.1',port:0});authorization='Bearer '+app.jwt.sign({sub:'work-test',role:'admin',roles:['admin']});});
 afterAll(async()=>{setSystemTime();await app.close();});
 beforeEach(async()=>{
  if(process.env.DB_NAME!=='paspas_work_rules_test'||process.env.DB_PORT!=='33079')throw Error('Requires isolated work rules DB');
  setSystemTime(ref);
  const c=await pool.getConnection();try{await c.query('SET FOREIGN_KEY_CHECKS=0');for(const t of ['calisma_model_surumleri','calisma_modelleri','makine_takvimleri','makine_takvim_istisnalari','makine_kapali_araliklar','tatiller','tatil_makineler','vardiya_kayitlari','operator_gunluk_kayitlari','makine_kuyrugu','uretim_emri_operasyonlari','uretim_emirleri','uretim_emri_siparis_kalemleri','urun_operasyonlari','urunler','makineler','vardiyalar','vardiya_tarihceleri','hafta_sonu_planlari','notifications','hareketler','admin_audit_logs'])await c.query('TRUNCATE TABLE '+t);}finally{await c.query('SET FOREIGN_KEY_CHECKS=1');c.release();}
  await db.insert(makineler).values([{id:machine,kod:'WORK-1',ad:'Machine 1',operator_de_goster:1,is_yuklerinde_goster:1},{id:other,kod:'WORK-2',ad:'Machine 2',operator_de_goster:1,is_yuklerinde_goster:1}]);
  for(const id of [machine,other])await db.execute(sql`INSERT INTO makine_takvimleri(id,makine_id,gecerli_baslangic,haftalik,kaynak) VALUES (${crypto.randomUUID()},${id},'2000-01-01',JSON_OBJECT('legacy24',true),'aktarim')`);
 });
 const request=async(path:string,body?:unknown,token=authorization)=>{const r=await fetch(origin+'/admin/makine-havuzu'+path,{method:body?'POST':'GET',headers:{authorization:token,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,body:await r.json()};};
 const create=async(shifts=shifts12,workdayStart='07:30')=>{const result=await saveWorkModel({ad:'Test model',active:true,workdayStart,effective:ref.toISOString(),shifts,revision:modelRevision(await loadWorkModels())});return (await loadWorkModels()).find(m=>m.id===result.versionId)!;};
 const assign=async(model:Awaited<ReturnType<typeof create>>,id=machine,days=Array.from({length:7},()=>model.vardiyalar.map(s=>s.id)),extra:Record<string,unknown>={})=>{
  const d=await workRulesData();const r=await request('/takvim/'+id,{effective:ref.toISOString(),days,modelVersionId:model.id,revision:d.calendar.revision,...extra});expect(r.status).toBe(200);return r;
 };
 const engine=async(id=machine)=>calendarEngine(id,await loadCalendars(),await loadWeekendPlans(),await loadCalendarClosures(id));
 const rule=async(body:Record<string,unknown>)=>saveWorkRule({machines:[machine],start:'2026-11-22',end:'2026-11-22',scope:'is_gunu',shifts:[],hours:[],description:'Test change',revision:(await workRulesData()).revision,...body} as any);
 it('validates 2×12, 3×8, true 24 hours, gaps and overlap',async()=>{
  expect(modelIntervals(shifts12,'07:30').gapMinutes).toBe(0);expect(modelIntervals(shifts8,'08:00').gapMinutes).toBe(0);
  expect(modelIntervals([{start:'07:30',end:'07:30',active:true}],'07:30').windows).toEqual([{start:0,end:1440}]);
  expect(modelIntervals([{start:'08:00',end:'16:00',active:true}],'08:00').gapMinutes).toBe(960);
  expect(()=>modelIntervals([{start:'08:00',end:'17:00',active:true},{start:'16:00',end:'00:00',active:true}],'08:00')).toThrow('çakışıyor');
  expect((await request('/calisma-modelleri',{},'')).status).toBe(401);
 });
 it('machines share a model but keep independent day/shift choices, including regular weekends',async()=>{
  const m=await create();await assign(m,machine,Array.from({length:7},(_,d)=>d%6?[m.vardiyalar[0].id]:[]));await assign(m,other);
  const a=await engine(),b=await engine(other);expect(a.intervals(localDate('2026-11-17T00:00:00')).map(w=>[w.start.getHours(),w.end.getHours()])).toEqual([[7,19]]);
  expect(a.intervals(localDate('2026-11-22T00:00:00'))).toHaveLength(0);expect(b.intervals(localDate('2026-11-22T00:00:00')).reduce((s,w)=>s+(+w.end-+w.start)/60000,0)).toBe(1440);
 });
 it('business-day 00:00 shift belongs to the next calendar day; true full-day closure cuts every tail',async()=>{
  const m=await create(shifts8,'08:00');await assign(m);
  expect((await engine()).intervals(localDate('2026-11-17T00:00:00')).reduce((s,w)=>s+(+w.end-+w.start)/60000,0)).toBe(1440);
  await rule({scope:'kapama',startAt:'2026-11-22T00:00:00+03:00',endAt:'2026-11-23T00:00:00+03:00'});
  expect((await engine()).intervals(localDate('2026-11-22T00:00:00'))).toHaveLength(0);
  expect((await engine()).intervals(localDate('2026-11-23T00:00:00')).length).toBeGreaterThan(0);
 });
 it('business-day closure preserves previous-night tail; calendar-day closure removes it',async()=>{
  const m=await create();await assign(m);await rule({});
  expect((await engine()).intervals(localDate('2026-11-22T00:00:00')).reduce((s,w)=>s+(+w.end-+w.start)/60000,0)).toBe(450);
  await rule({scope:'kapama',startAt:'2026-11-22T00:00:00+03:00',endAt:'2026-11-23T00:00:00+03:00'});
  expect((await engine()).intervals(localDate('2026-11-22T00:00:00'))).toHaveLength(0);
 });
 it('removing an overlapping closure recomputes the remaining rules and never assumes the machine is open',async()=>{
  const m=await create();await assign(m);await rule({scope:'kapama',startAt:'2026-11-22T00:00:00+03:00',endAt:'2026-11-23T00:00:00+03:00'});
  await rule({scope:'kapama',startAt:'2026-11-22T00:00:00+03:00',endAt:'2026-11-23T00:00:00+03:00',description:'Second closure'});
  let d=await workRulesData();await cancelWorkRule('istisna',d.rules.find(r=>r.description==='Second closure')!.id,d.revision,null);
  expect((await engine()).intervals(localDate('2026-11-22T00:00:00'))).toHaveLength(0);
  d=await workRulesData();expect(d.rules).toHaveLength(1);const raw=await db.execute(sql`SELECT COUNT(*) n FROM makine_takvim_istisnalari WHERE iptal_at IS NOT NULL`);expect(Number((raw[0] as any)[0].n)).toBe(1);
 });
 it('future and temporary weekly assignment returns to the previously valid pattern',async()=>{
  const m=await create();await assign(m,machine,Array.from({length:7},()=>[m.vardiyalar[0].id]),{effective:'2026-11-18T00:00:00+03:00',until:'2026-11-20T00:00:00+03:00'});
  const e=await engine();expect(e.intervals(localDate('2026-11-17T00:00:00')).reduce((s,w)=>s+(+w.end-+w.start)/60000,0)).toBe(1440);
  expect(e.intervals(localDate('2026-11-19T00:00:00')).reduce((s,w)=>s+(+w.end-+w.start)/60000,0)).toBe(720);
  expect(e.intervals(localDate('2026-11-20T00:00:00')).reduce((s,w)=>s+(+w.end-+w.start)/60000,0)).toBe(1440);
 });
 it('model changes require impact approval and preserve historical versions and per-machine selections',async()=>{
  const m=await create();await assign(m,machine,Array.from({length:7},()=>[m.vardiyalar[0].id]));await assign(m,other,Array.from({length:7},()=>[m.vardiyalar[1].id]));
  const original=JSON.stringify(m),revision=modelRevision(await loadWorkModels());const body={id:m.model_id,ad:'Changed model',active:true,workdayStart:'08:00',effective:'2026-11-18T00:00:00+03:00',shifts:m.vardiyalar.map((s,i)=>({...s,start:i?'20:00':'08:00',end:i?'08:00':'20:00'})),revision};
  await expect(saveWorkModel(body)).rejects.toThrow('onaylayın');await saveWorkModel({...body,confirmImpact:true});
  expect(JSON.stringify((await loadWorkModels()).find(x=>x.id===m.id))).toBe(original);
  const e=await engine();expect(e.intervals(localDate('2026-11-17T00:00:00'))[0].start.getHours()).toBe(7);expect(e.intervals(localDate('2026-11-19T00:00:00'))[0].start.getHours()).toBe(8);
  const otherHours=(await engine(other)).intervals(localDate('2026-11-19T00:00:00'));expect(otherHours.some(w=>w.start.getHours()===20)).toBe(true);
 });
 it('stale requests and mixed-model shift exceptions fail atomically; full-week closure needs explicit confirmation',async()=>{
  const a=await create(),b=await create(shifts8,'08:00');await assign(a);await assign(b,other);
  await expect(rule({machines:[machine,other],shifts:[a.vardiyalar[0].id]})).rejects.toThrow('modelleri farklı');
  const before=(await workRulesData()).calendar.versions.length;
  const r=await request('/takvim/'+machine,{effective:ref.toISOString(),days:Array.from({length:7},()=>[]),modelVersionId:a.id,revision:(await workRulesData()).calendar.revision});expect(r.status).toBe(400);expect((await workRulesData()).calendar.versions.length).toBe(before);
  const stale=(await workRulesData()).revision;await rule({hours:[{start:'08:00',end:'16:00'}]});await expect(rule({revision:stale,start:'2026-11-23',end:'2026-11-23'})).rejects.toThrow('değişti');
 });
 it('legacy holiday and maintenance are visible and retire without deleting history',async()=>{
  await db.execute(sql`INSERT INTO tatiller(id,ad,tarih,baslangic_saati,bitis_saati) VALUES ('legacy-holiday','Old holiday','2026-11-22','00:00','00:00')`);
  await db.execute(sql`INSERT INTO makine_kapali_araliklar(id,makine_id,baslangic_tarih,bitis_tarih,aciklama) VALUES ('legacy-maintenance',${machine},'2026-11-22','2026-11-22','Maintenance')`);
  let d=await workRulesData();expect(d.rules).toHaveLength(2);await cancelWorkRule('tatil','legacy-holiday',d.revision,null);
  expect((await engine()).intervals(localDate('2026-11-22T00:00:00'))).toHaveLength(0);d=await workRulesData();await cancelWorkRule('bakim','legacy-maintenance',d.revision,null);
  const raw=await db.execute(sql`SELECT iptal_at FROM tatiller WHERE id='legacy-holiday'`);expect((raw[0] as any)[0].iptal_at).not.toBeNull();
 });
 it('3×8 operator shifts keep immutable names/end times and reports preserve all three slots',async()=>{
  const m=await create(shifts8,'08:00');await assign(m);
  await db.insert(urunler).values({id:'work-product',kod:'WORK-P',ad:'Work product',kategori:'urun',birim:'adet'});
  await db.insert(uretimEmirleri).values({id:'work-order',emir_no:'WORK-ORDER',urun_id:'work-product',mamul_urun_id:'work-product',planlanan_miktar:'100',durum:'planlandi'});
  await db.insert(uretimEmriOperasyonlari).values({id:'work-operation',uretim_emri_id:'work-order',sira:1,operasyon_adi:'Work op',makine_id:machine,planlanan_miktar:'100',cevrim_suresi_sn:'10'});
  await db.insert(makineKuyrugu).values({id:'work-queue',makine_id:machine,uretim_emri_id:'work-order',emir_operasyon_id:'work-operation',sira:1});
  await repoUretimBaslat({makineKuyrukId:'work-queue'},null);
  for(const [hours,quantity] of [[0,5],[8,7],[16,9]]){
   setSystemTime(new Date(+ref+hours*3600000+60000));await closeAllExpiredOpenShifts();await repoGetAcikVardiyalar();await repoGunlukUretimGir({makineId:machine,uretilenMiktar:quantity,fireMiktar:0,birimTipi:'adet'},null);
  }
  const rows=await db.select().from(vardiyaKayitlari).where(eq(vardiyaKayitlari.makine_id,machine));expect(new Set(rows.map(r=>r.vardiya_tipi)).size).toBe(3);expect(rows.map(r=>r.vardiya_adi).sort()).toEqual(['Akşam','Gece 3','Sabah']);
  expect(rows.every(r=>+new Date(r.planlanan_bitis!)-+new Date(r.baslangic)===8*3600000)).toBe(true);
  const report=await getVardiyaAnalizi({baslangicTarih:'2026-11-16',bitisTarih:'2026-11-17'});expect(report.vardiyalar.filter(v=>v.makineId===machine)).toHaveLength(3);expect(report.vardiyalar.reduce((sum,v)=>sum+v.uretim.netToplam,0)).toBe(21);
 });
 it('a future model edit splits an already-open shift without rewriting its snapshot or merging report slots',async()=>{
  const m=await create(shifts8,'08:00');await assign(m);
  await db.insert(urunler).values({id:'work-product',kod:'WORK-P',ad:'Work product',kategori:'urun',birim:'adet'});
  await db.insert(uretimEmirleri).values({id:'work-order',emir_no:'WORK-ORDER',urun_id:'work-product',mamul_urun_id:'work-product',planlanan_miktar:'100',durum:'planlandi'});
  await db.insert(uretimEmriOperasyonlari).values({id:'work-operation',uretim_emri_id:'work-order',sira:1,operasyon_adi:'Work op',makine_id:machine,planlanan_miktar:'100',cevrim_suresi_sn:'10'});
  await db.insert(makineKuyrugu).values({id:'work-queue',makine_id:machine,uretim_emri_id:'work-order',emir_operasyon_id:'work-operation',sira:1});
  await repoUretimBaslat({makineKuyrukId:'work-queue'},null);await repoGunlukUretimGir({makineId:machine,uretilenMiktar:3,fireMiktar:0,birimTipi:'adet'},null);
  const old=(await db.select().from(vardiyaKayitlari).where(eq(vardiyaKayitlari.makine_id,machine)))[0];
  await saveWorkModel({id:m.model_id,ad:'Revised 3×8',active:true,workdayStart:'08:00',effective:'2026-11-16T12:00:00+03:00',shifts:m.vardiyalar.map(s=>({...s,ad:s.ad+' yeni'})),revision:modelRevision(await loadWorkModels()),confirmImpact:true});
  setSystemTime(new Date('2026-11-16T10:00:00Z'));await repoGetAcikVardiyalar();await repoGunlukUretimGir({makineId:machine,uretilenMiktar:4,fireMiktar:0,birimTipi:'adet'},null);
  const rows=await db.select().from(vardiyaKayitlari).where(eq(vardiyaKayitlari.makine_id,machine));expect(rows).toHaveLength(2);
  const first=rows.find(r=>r.id===old.id)!;expect(first.vardiya_adi).toBe('Sabah');expect(first.planlanan_bitis).toEqual(old.planlanan_bitis);expect(+new Date(first.bitis!)).toBe(+new Date('2026-11-16T09:00:00Z'));
  const report=await getVardiyaAnalizi({tarih:'2026-11-16'});expect(report.vardiyalar.filter(v=>v.makineId===machine)).toHaveLength(2);expect(report.vardiyalar.reduce((sum,v)=>sum+v.uretim.netToplam,0)).toBe(7);
 });

 it('full-day closure blocks operator start atomically without changing quantity or creating a shift',async()=>{
  const m=await create();await assign(m);
  await db.insert(urunler).values({id:'work-product',kod:'WORK-P',ad:'Work product',kategori:'urun',birim:'adet'});
  await db.insert(uretimEmirleri).values({id:'work-order',emir_no:'WORK-ORDER',urun_id:'work-product',mamul_urun_id:'work-product',planlanan_miktar:'100',durum:'planlandi'});
  await db.insert(uretimEmriOperasyonlari).values({id:'work-operation',uretim_emri_id:'work-order',sira:1,operasyon_adi:'Work op',makine_id:machine,planlanan_miktar:'100',cevrim_suresi_sn:'10'});
  await db.insert(makineKuyrugu).values({id:'work-queue',makine_id:machine,uretim_emri_id:'work-order',emir_operasyon_id:'work-operation',sira:1});
  await rule({start:'2026-11-16',end:'2026-11-16',scope:'kapama',startAt:'2026-11-16T00:00:00+03:00',endAt:'2026-11-17T00:00:00+03:00'});
  await expect(repoUretimBaslat({makineKuyrukId:'work-queue'},null)).rejects.toThrow('makine_bugun_calismiyor');
  expect((await db.select().from(makineKuyrugu).where(eq(makineKuyrugu.id,'work-queue')))[0].durum).toBe('bekliyor');expect(await db.select().from(vardiyaKayitlari)).toHaveLength(0);
 });

 it('passive models preserve assigned schedules but cannot be assigned to another machine using an older active version',async()=>{
  const m=await create();await assign(m);
  await saveWorkModel({id:m.model_id,ad:m.ad,active:false,workdayStart:m.is_gunu_baslangici,effective:ref.toISOString(),shifts:m.vardiyalar,revision:modelRevision(await loadWorkModels()),confirmImpact:true});
  const r=await request('/takvim/'+other,{effective:ref.toISOString(),days:Array.from({length:7},()=>m.vardiyalar.map(s=>s.id)),modelVersionId:m.id,revision:(await workRulesData()).calendar.revision});
  expect(r.status).toBe(400);expect((await engine()).intervals(localDate('2026-11-17T00:00:00')).reduce((s,w)=>s+(+w.end-+w.start)/60000,0)).toBe(1440);
 });

});
