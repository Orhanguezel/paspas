import {describe,expect,it} from 'bun:test';
import {normalizeProductionQuantity,type QuantityInput} from '../uretim-miktar-hesabi';
import {addWorkingMinutes} from '../planlama';
import {projectQueue,type TahminInput} from '../kuyruk-tahmin';
const base:QuantityInput={plan:36000,produced:11945,operationUnit:'adet',targetUnit:'takim',linkedTarget:18000,cycleSeconds:32,entries:[{unit:'takim',net:11945}]};
describe('press/set production quantities',()=>{
 it('converts the confirmed historical 10545 sets once and gets 132h32m',()=>{const r=normalizeProductionQuantity({...base,produced:10545,entries:[{unit:'takim',net:10545}]});expect(r.produced).toBe(21090);expect(r.basis?.kalanTakim).toBe(7455);expect(r.basis?.kalanBaski).toBe(14910);expect(r.basis?.kalanSureSaniye).toBe(132*3600+32*60);});
 it('uses the current 11945 net sets, not the gross 11995 nor the print target as a set target',()=>{const r=normalizeProductionQuantity(base);expect(r.basis?.hedefTakim).toBe(18000);expect(r.basis?.kalanTakim).toBe(6055);expect(r.basis?.uretilenBaski).toBe(23890);expect(r.basis?.kalanBaski).toBe(12110);expect(r.basis?.kalanSureSaniye).toBe(387520);});
 it('does not multiply a canonical print total a second time',()=>{const a=normalizeProductionQuantity(base);const b=normalizeProductionQuantity({...base,produced:23890});expect(b).toEqual(a);});
 it('converts mixed entry units separately and accepts an already normalized operation total',()=>{for(const produced of [6000,11000]){const r=normalizeProductionQuantity({...base,produced,entries:[{unit:'takim',net:5000},{unit:'adet',net:1000}]});expect(r.produced).toBe(11000);expect(r.basis?.uretilenTakim).toBe(5500);expect(r.unknown).toBeUndefined();}});
 it('keeps ordinary same-unit production unchanged',()=>{expect(normalizeProductionQuantity({...base,targetUnit:'adet',produced:650})).toEqual({produced:650});expect(normalizeProductionQuantity({...base,linkedTarget:0})).toEqual({produced:11945});});
 it('marks a mismatched journal as unknown rather than rewriting historical production',()=>{const r=normalizeProductionQuantity({...base,produced:12000});expect(r.unknown).toBeDefined();expect(r.basis?.hesaplanabilir).toBe(false);});
});
const custom={makineId:'enj2',calisir24Saat:false,workStartHour:7,workEndHour:19,workStartMinute:450,workEndMinute:1170,dailyWorkMinutes:720};
const job: TahminInput={id:'active',sira:1,durum:'calisiyor',gercekBaslangic:new Date(2026,9,26,10),planlananBaslangic:null,planlananBitis:null,isLocked:0,miktar:180,uretilen:0,sure:180,hazirlik:0,cevrim:60};
describe('fixed remaining-work calendar reference',()=>{
 const friday=new Date(2026,10,13,18,30);const monday=new Date(2026,10,16,9,30);
 it('places Friday 18:30 remaining three hours into Monday 09:30; next job starts there',()=>{const result=projectQueue([job,{...job,id:'next',sira:2,durum:'bekliyor',gercekBaslangic:null}],custom,new Map(),[],friday);expect(result.get('active')?.tahminiBitis).toBe(monday.toISOString());expect(result.get('active')?.tahminiKalanBaslangic).toBe(friday.toISOString());expect(result.get('next')?.tahminiBaslangic).toBe(monday.toISOString());});
 it('retains the original 24-hour result with the same quantities and reference',()=>{const r=projectQueue([job],{...custom,calisir24Saat:true},new Map(),[],friday);expect(r.get('active')?.tahminiBitis).toBe(new Date(2026,10,13,21,30).toISOString());});
 it('honors a partial Monday closure',()=>{const r=projectQueue([job],custom,new Map(),[{start:new Date(2026,10,16,8),end:new Date(2026,10,16,9)}],friday);expect(r.get('active')?.tahminiBitis).toBe(new Date(2026,10,16,10,30).toISOString());});
 it('honors an inclusive whole-day machine closure',()=>{const r=projectQueue([job],custom,new Map(),[{start:new Date(2026,10,16),end:new Date(2026,10,17)}],friday);expect(r.get('active')?.tahminiBitis).toBe(new Date(2026,10,17,9,30).toISOString());});
 it('does not invent a resume time for a paused job',()=>{const r=projectQueue([{...job,durum:'duraklatildi'}],custom,new Map(),[],friday);expect(r.get('active')?.tahminiBitis).toBeNull();expect(r.get('active')?.tahminiKalanBaslangic).toBeNull();});
});

describe('unit-aware second precision',()=>{
 it('keeps the 40-second remainder for the current set/press quantity',()=>{const q=normalizeProductionQuantity(base);const r=projectQueue([{...job,miktar:36000,uretilen:q.produced,cevrim:32,miktarHesabi:q.basis}],custom,new Map(),[],new Date(2026,10,13,7,30));expect(r.get('active')?.tahminiBitis).toBe(new Date(2026,10,25,19,8,40).toISOString());});
 it('does not lose fractional availability when crossing midnight',()=>{expect(addWorkingMinutes(new Date(2026,10,13,23,59,30),1,{...custom,calisir24Saat:true},new Set(),new Map(),true)).toEqual(new Date(2026,10,16,0,0,30));});
});
