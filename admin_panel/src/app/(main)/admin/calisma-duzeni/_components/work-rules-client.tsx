"use client";
import {useState,useTransition} from 'react';
import Link from 'next/link';
import {useRouter,useSearchParams} from 'next/navigation';
import {Field,FieldGroup,FieldSet,FieldLegend} from '@/components/ui/field';
import {Button} from '@/components/ui/button';
import {useWorkRulesQuery,currentCalendar,factoryNow,type WorkspaceData} from '@/integrations/endpoints/admin/erp/work-rules.endpoints';
import {useMachineCalendarWindowsQuery} from '@/integrations/endpoints/admin/erp/machine_calendar.endpoints';
import {ModelsPanel} from './models-panel';
import {WeeklyPanel} from './weekly-panel';
import {RulesPanel} from './rules-panel';
import '@/components/erp/workspace.css';
const tabs=[['modeller','Modeller ve vardiyalar'],['normal','Normal haftalık düzen'],['degisiklikler','Belirli günleri değiştir'],['takvim','Uygulanacak takvim']] as const;
export default function WorkRulesClient(){
 const [navigating,startTransition]=useTransition();
 const params=useSearchParams(),router=useRouter();const query=useWorkRulesQuery(undefined,{refetchOnFocus:true});const [generation,setGeneration]=useState(0);
 const data=query.data;const selected=params.get('makine')??data?.machines.find(m=>m.is_active)?.id??'';const tab=params.get('bolum')??(params.get('makine')?'normal':'modeller');
 const refresh=async()=>{await query.refetch();setGeneration(v=>v+1);};
 const navigate=(machine:string,section=tab)=>startTransition(()=>router.push(`/admin/calisma-duzeni?makine=${encodeURIComponent(machine)}&bolum=${section}`));
 if(!data)return <div className="erp-workspace"><h1>Çalışma düzeni</h1>{query.isError?<p role="alert">Çalışma düzeni yüklenemedi. <Button variant="outline" onClick={()=>query.refetch()}>Yeniden dene</Button></p>:<p>Yükleniyor…</p>}</div>;
 return <div className="erp-workspace erp-stack"><header className="erp-row erp-between"><div><h1>Çalışma düzeni</h1><p className="erp-muted">Modeller, makine haftası ve tarihli değişiklikler. Saatler Türkiye saatidir.</p></div><Button variant="outline" onClick={refresh} disabled={query.isFetching}>Güncel düzeni yükle</Button></header>
  <nav className="erp-tabs" aria-label="Çalışma düzeni bölümleri">{tabs.map(([key,label])=><Link className="erp-tab" key={key} aria-current={tab===key?'page':undefined} href={`/admin/calisma-duzeni?makine=${encodeURIComponent(selected)}&bolum=${key}`}>{label}</Link>)}</nav>
  {tab!=='modeller'&&<Field className="erp-panel erp-field"><label htmlFor="workspace-machine">Makine</label><select id="workspace-machine" disabled={navigating} value={selected} onChange={e=>navigate(e.target.value)}>{data.machines.map(m=><option key={m.id} value={m.id}>{m.kod} · {m.ad}{!m.is_active?' · pasif':''}</option>)}</select></Field>}
  <fieldset disabled={navigating} aria-busy={navigating} style={{minWidth:0}}>{tab==='modeller'?<ModelsPanel key={generation} data={data} onSaved={refresh}/>:tab==='normal'?<WeeklyPanel key={`${selected}-${generation}`} data={data} machineId={selected} onSaved={refresh}/>:tab==='degisiklikler'?<RulesPanel key={`${selected}-${generation}`} data={data} machineId={selected} onSaved={refresh}/>:<AppliedCalendar key={`${selected}-${generation}`} data={data} machineId={selected}/>}</fieldset>
 </div>;
}
function AppliedCalendar({data,machineId}:{data:WorkspaceData;machineId:string}){
 const [from,setFrom]=useState(factoryNow().slice(0,10));const query=useMachineCalendarWindowsQuery({id:machineId,from},{skip:!machineId,refetchOnMountOrArgChange:true});
 const ruleNames=(day:string)=>data.rules.filter(r=>r.machines.includes(machineId)&&(r.scope==='kapama'&&r.startAt&&r.endAt?r.startAt.replace('T',' ')<day+' 23:59:59'&&r.endAt.replace('T',' ')>day+' 00:00:00':r.start<=day&&r.end>=day)).map(r=>r.description);
 return <div className="erp-stack"><div><h2>Uygulanacak takvim</h2><p className="erp-muted">Normal düzen, gün değişiklikleri ve kapamaların birleşmiş gerçek açık saatleri.</p></div><div className="erp-panel erp-stack"><Field className="erp-field"><label htmlFor="calendar-from">Başlangıç günü</label><input id="calendar-from" type="date" value={from} onChange={e=>{if(e.target.value)setFrom(e.target.value);}}/></Field>
  {query.isError?<p role="alert">Takvim yüklenemedi.</p>:!query.currentData?<p>Hesaplanıyor…</p>:<div className="erp-list">{query.currentData.days.map(d=>{const full=d.intervals.length===1&&d.intervals[0].start===d.date+' 00:00'&&d.intervals[0].end>d.date+' 23:59';const version=currentCalendar(data,machineId,d.date+' 12:00:00');const reasons=ruleNames(d.date);return <article className="erp-item" key={d.date} data-calendar-date={d.date}><div className="erp-row erp-between"><h3>{new Date(d.date+'T12:00:00+03:00').toLocaleDateString('tr-TR',{timeZone:'Europe/Istanbul',day:'numeric',month:'long',weekday:'long'})}</h3><span className={d.intervals.length?'erp-open':''}>{full?'24 saat açık':d.intervals.length?d.intervals.map(w=>w.start.slice(11)+'–'+(w.end.slice(0,10)>d.date?'ertesi gün ':'')+w.end.slice(11)).join(' · '):'Kapalı'}</span></div><p className="erp-muted">{reasons.length?reasons.join(' · '):`Normal haftalık düzen · ${version?.haftalik.modelName??'Aktarılan mevcut düzen'}`}</p></article>;})}</div>}
  <p className="erp-muted">Kapamalar her zaman önceliklidir. Günler takvim günü olarak gösterilir; gece vardiyaları iş günü başlangıcına göre bağlı oldukları günden taşabilir. Gantt, İş Yükleri, Üretim Emirleri ve Operatör aynı takvim hesabını kullanır.</p>
 </div></div>;
}
