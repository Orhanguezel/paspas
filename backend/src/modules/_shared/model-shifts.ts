import {createHash} from 'node:crypto';
import {db} from '@/db/client';
import type {TxOrDb} from './planlama';
import {loadCalendars,localDate,dayKey} from './makine-takvim';
export const shiftToken=(key:string)=>'m'+createHash('sha1').update(key).digest('hex').slice(0,12);
const wall=(d:Date)=>new Date(+d+(180+d.getTimezoneOffset())*60000);
const instant=(d:Date)=>new Date(+d-(180+d.getTimezoneOffset())*60000);
export async function machineModelShifts(machine:string,now:Date,conn:TxOrDb=db,daysBack=2){
 const data=await loadCalendars(conn);const current=wall(now);
 const version=data.versions.filter(v=>v.makine_id===machine&&localDate(v.gecerli_baslangic)<=current&&(!v.gecerli_bitis||localDate(v.gecerli_bitis)>current)).at(-1);
 const model=data.models.find(m=>m.id===version?.haftalik.modelVersionId);
 if(!version||!model)return {modelled:false,windows:[]};
 const limits=data.versions.filter(v=>v.makine_id===machine).flatMap(v=>[localDate(v.gecerli_baslangic),...(v.gecerli_bitis?[localDate(v.gecerli_bitis)]:[])]).filter(d=>d>current).sort((a,b)=>+a-+b);
 const windows:{vardiyaTipi:`m${string}`;ad:string;tanimVardiyaId:string;baslangic:Date;bitis:Date}[]=[];
 for(let offset=-daysBack;offset<=0;offset++){
  const date=new Date(current);date.setHours(0,0,0,0);date.setDate(date.getDate()+offset);const key=dayKey(date);
  for(const s of model.vardiyalar.filter(s=>s.active)){
   let a=localDate(key+'T'+s.start+':00'),b=localDate(key+'T'+s.end+':00');
   if(s.start<model.is_gunu_baslangici){a.setDate(a.getDate()+1);b.setDate(b.getDate()+1);}if(b<=a)b.setDate(b.getDate()+1);
   a=new Date(Math.max(+a,+localDate(version.gecerli_baslangic)));if(version.gecerli_bitis)b=new Date(Math.min(+b,+localDate(version.gecerli_bitis)));if(limits[0])b=new Date(Math.min(+b,+limits[0]));
   if(b>a)windows.push({vardiyaTipi:shiftToken(s.id) as `m${string}`,ad:s.ad,tanimVardiyaId:s.id,baslangic:instant(a),bitis:instant(b)});
  }
  for(const e of data.exceptions.filter(e=>e.makine_id===machine&&e.kapsam!=='kapama'&&e.baslangic<=key&&e.bitis>=key))for(let i=0;i<e.saatler.length;i++){
   const h=e.saatler[i];const a=localDate(key+'T'+h.start+':00'),b=localDate(key+'T'+h.end+':00');if(b<=a)b.setDate(b.getDate()+1);
   if(!windows.some(w=>wall(w.baslangic)<=a&&wall(w.bitis)>=b))windows.push({vardiyaTipi:shiftToken(e.id+':'+i) as `m${string}`,ad:'Özel çalışma',tanimVardiyaId:e.id,baslangic:instant(a),bitis:instant(b)});
  }
 }
 return {modelled:true,windows:windows.sort((a,b)=>+b.baslangic-+a.baslangic)};
}
export async function nextModelTransition(machine:string,start:Date,now:Date,conn:TxOrDb=db){
 const data=await loadCalendars(conn),a=wall(start),b=wall(now);const versions=data.versions.filter(v=>v.makine_id===machine);
 const at=(t:Date)=>versions.filter(v=>localDate(v.gecerli_baslangic)<=t&&(!v.gecerli_bitis||localDate(v.gecerli_bitis)>t)).at(-1);
 const before=at(a);const points=versions.flatMap(v=>[localDate(v.gecerli_baslangic),...(v.gecerli_bitis?[localDate(v.gecerli_bitis)]:[])]).filter(t=>t>a&&t<=b).sort((a,b)=>+a-+b);
 const point=points.find(t=>{const next=at(t);return next?.id!==before?.id&&(next?.haftalik.modelId||before?.haftalik.modelId);});return point?instant(point):null;
}
