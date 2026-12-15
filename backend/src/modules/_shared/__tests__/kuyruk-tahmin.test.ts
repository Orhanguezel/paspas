import { describe, expect, it } from 'bun:test';
import { projectQueue, type TahminInput } from '../kuyruk-tahmin';
const now = new Date(2026,10,13,10,0,0);
const config = { makineId:'m', calisir24Saat:true, workStartHour:8, workEndHour:17, dailyWorkMinutes:1440 };
const job = (overrides: Partial<TahminInput> = {}): TahminInput => ({id:'active',sira:1,durum:'calisiyor',gercekBaslangic:new Date(2026,10,11,8),planlananBaslangic:new Date(2026,10,11,8),planlananBitis:new Date(2026,10,11,10),isLocked:0,miktar:100,uretilen:40,sure:100,hazirlik:0,cevrim:60,...overrides});
const wait = (o:Partial<TahminInput>={}) => job({id:'wait',sira:2,durum:'bekliyor',gercekBaslangic:null,uretilen:0,...o});
const compute=(items:TahminInput[], cfg=config, closures:any[]=[])=>projectQueue(items,cfg,new Map(),closures,now);
describe('live quantity-based queue estimates',()=>{
 it('keeps overdue active job and starts waiting job after its remaining quantity',()=>{
  const r=compute([wait(),job()]);
  expect(r.get('active')?.sureAsildi).toBe(true);
  expect(r.get('active')?.tahminiBitis).toBe(new Date(2026,10,13,11).toISOString());
  expect(r.get('wait')?.tahminiBaslangic).toBe(r.get('active')?.tahminiBitis);
 });
 it('updates after production entry without consuming wall time or mutating original plans',()=>{
  const a=job();const original=a.planlananBitis?.getTime();
  expect(compute([a]).get('active')?.tahminiBitis).not.toBe(compute([job({uretilen:80})]).get('active')?.tahminiBitis);
  expect(a.planlananBitis?.getTime()).toBe(original);
 });
 it('propagates pause/unknown duration and never presents completion at now',()=>{
  for(const active of [job({durum:'duraklatildi'}),job({cevrim:0,sure:0}),job({uretilen:100})]){
   const r=compute([active,wait()]);
   expect(r.get('active')?.tahminiBitis).toBeNull();
   expect(r.get('wait')?.tahminiBitis).toBeNull();
   expect(r.get('wait')?.tahminiBaslangic).toBeNull();
  }
 });
 it('resumes and removes completed predecessor from the projection',()=>{
  const resumed=compute([job(),wait()]);expect(resumed.get('wait')?.tahminiBitis).not.toBeNull();
  expect(compute([wait()]).get('wait')?.tahminiBaslangic).toBe(now.toISOString());
 });
 it('respects work hours and weekends, plus explicit weekend opening',()=>{
  const cfg={...config,calisir24Saat:false};
  const items=[job({miktar:600,uretilen:0}),wait()];
  const r=compute(items,cfg);
  expect(r.get('active')?.tahminiBitis).toBe(new Date(2026,10,16,11).toISOString());
  const weekend=new Map([['2026-11-14',new Set(['*'])]]);
  expect(projectQueue(items,cfg,weekend,[],now).get('active')?.tahminiBitis).toBe(new Date(2026,10,14,11).toISOString());
 });
 it('honors partial closures and custom working hours',()=>{
  const closure={start:new Date(2026,10,13,10,30),end:new Date(2026,10,13,12)};
  expect(compute([job()],config,[closure]).get('active')?.tahminiBitis).toBe(new Date(2026,10,13,12,30).toISOString());
  const cfg={...config,calisir24Saat:false,workStartMinute:450,workEndMinute:720};
  expect(compute([job({miktar:180,uretilen:0})],cfg).get('active')?.tahminiBitis).toBe(new Date(2026,10,16,8,30).toISOString());
 });
 it('does not let an old manual start overlap the active predecessor',()=>{
  const r=compute([job(),wait({isLocked:1})]);
  expect(r.get('wait')?.tahminiBaslangic).toBe(r.get('active')?.tahminiBitis);
 });
});
