import {baseApi} from '@/integrations/baseApi';
import type {CalendarData,CalendarVersion} from './machine_calendar.endpoints';
export type ModelShift={id:string;key:string;ad:string;start:string;end:string;active:boolean};
export type ModelVersion={id:string;model_id:string;ad:string;is_active:number;is_gunu_baslangici:string;gecerli_baslangic:string;vardiyalar:ModelShift[]};
export type WorkRule={id:string;source:'istisna'|'tatil'|'bakim';machines:string[];start:string;end:string;scope:'is_gunu'|'kapama';startAt?:string|null;endAt?:string|null;shifts:string[];hours:{start:string;end:string}[];description:string};
export type WorkspaceData={calendar:CalendarData;models:ModelVersion[];modelRevision:string;revision:string;machines:{id:string;kod:string;ad:string;is_active:number}[];rules:WorkRule[]};
export type ModelInput={id?:string;ad:string;active:boolean;workdayStart:string;effective:string;shifts:{key?:string;ad:string;start:string;end:string;active:boolean}[];revision:string;confirmImpact?:boolean};
export type RuleInput=Omit<WorkRule,'id'|'source'> & {id?:string;source?:WorkRule['source'];revision:string};
const BASE='/admin/makine-havuzu';
const api=baseApi.injectEndpoints({endpoints:b=>({
 workRules:b.query<WorkspaceData,void>({query:()=>BASE+'/calisma-duzeni',providesTags:[{type:'Makineler',id:'CALENDAR'}]}),
 saveWorkModel:b.mutation<{id:string;versionId:string;affectedMachines:string[]},ModelInput>({query:body=>({url:BASE+'/calisma-modelleri',method:'POST',body}),invalidatesTags:['Makineler','MakineCapacity','Gantt','MakineKuyrugu']}),
 saveWorkRule:b.mutation<{ok:boolean},RuleInput>({query:body=>({url:BASE+'/calisma-duzeni/degisiklikler',method:'POST',body}),invalidatesTags:['Makineler','MakineCapacity','Gantt','MakineKuyrugu']}),
 cancelWorkRule:b.mutation<{ok:boolean},{source:WorkRule['source'];id:string;revision:string}>({query:body=>({url:BASE+'/calisma-duzeni/kaldir',method:'POST',body}),invalidatesTags:['Makineler','MakineCapacity','Gantt','MakineKuyrugu']}),
})});
export const {useWorkRulesQuery,useSaveWorkModelMutation,useSaveWorkRuleMutation,useCancelWorkRuleMutation}=api;
export const factoryNow=()=>new Date(Date.now()+180*60000).toISOString().slice(0,16);
export const factoryInstant=(s:string)=>new Date(s+'+03:00').toISOString();
export const currentCalendar=(data:WorkspaceData,id:string,at=new Date(Date.now()+180*60000).toISOString().slice(0,23).replace('T',' ')):CalendarVersion|undefined=>data.calendar.versions.filter(v=>v.makine_id===id&&v.gecerli_baslangic<=at&&(!v.gecerli_bitis||v.gecerli_bitis>at)).at(-1);
export const errorMessage=(e:unknown)=>((e as {data?:{error?:{message?:string}}})?.data?.error?.message)||'Kaydedilemedi. Alanları kontrol edip yeniden deneyin.';
