"use client";
import {useState} from 'react';
import {toast} from 'sonner';
import {Field,FieldGroup,FieldSet,FieldLegend} from '@/components/ui/field';
import {Button} from '@/components/ui/button';
import {useSaveMachineCalendarMutation} from '@/integrations/endpoints/admin/erp/machine_calendar.endpoints';
import {type WorkspaceData,currentCalendar,factoryNow,factoryInstant,errorMessage} from '@/integrations/endpoints/admin/erp/work-rules.endpoints';
const names=['Pazar','Pazartesi','Salı','Çarşamba','Perşembe','Cuma','Cumartesi'];
const ordered=[1,2,3,4,5,6,0];
export function WeeklyPanel({data,machineId,onSaved}:{data:WorkspaceData;machineId:string;onSaved:()=>void}){
 const current=currentCalendar(data,machineId);const week=current?.haftalik;
 const imported=week?.days?.flat().length?data.models.find(m=>week.days!.flat().every(id=>m.vardiyalar.some(s=>s.id===id))):undefined;
 const [modelId,setModelId]=useState(week?.modelId??imported?.model_id??'');
 const [days,setDays]=useState<string[][]>(()=>Array.from({length:7},(_,d)=>(week?.days?.[d]??[]).map(id=>data.models.flatMap(m=>m.vardiyalar).find(s=>s.id===id)?.key??id)));
 const [immediate,setImmediate]=useState(true),[effective,setEffective]=useState(factoryNow()),[until,setUntil]=useState(''),[closed,setClosed]=useState(false),[restore,setRestore]=useState(''),[review,setReview]=useState(false);
 const [revision]=useState(data.calendar.revision);const [save,state]=useSaveMachineCalendarMutation();
 const at=immediate?new Date(Date.now()+180*60000).toISOString().slice(0,23).replace('T',' '):effective.replace('T',' ')+':00';
 const latest=data.models.filter(m=>m.model_id===modelId&&m.gecerli_baslangic<=at).at(-1);
 const assigned=data.models.find(m=>m.id===(currentCalendar(data,machineId,at)?.haftalik.modelVersionId??imported?.id));
 const model=latest?.is_active===0&&assigned?.model_id===modelId?assigned:latest;
 const selected=days.map(keys=>model?.vardiyalar.filter(s=>s.active&&keys.includes(s.key)).map(s=>s.id)??[]);
 const allClosed=!selected.flat().length;
 const machine=data.machines.find(m=>m.id===machineId);
 const summaries=ordered.map(d=>`${names[d]}: ${model?.vardiyalar.filter(s=>selected[d].includes(s.id)).map(s=>`${s.ad} ${s.start}–${s.end}${s.end<=s.start?' ertesi gün':''}`).join(', ')||'Kapalı'}`);
 const roots=[...new Map(data.models.map(m=>[m.model_id,m])).values()];
 const submit=async()=>{try{await save({id:machineId,body:{effective:immediate?new Date().toISOString():factoryInstant(effective),until:until?factoryInstant(until):null,...(restore?{restore}:{days:selected,modelVersionId:model?.id}),closedConfirmed:closed,revision}}).unwrap();toast.success('Normal haftalık düzen kaydedildi.');onSaved();}catch(e){toast.error(errorMessage(e));}};
 return <div className="erp-stack"><div><h2>Normal haftalık düzen</h2><p className="erp-muted">{machine?.kod} · {machine?.ad}. Her günün vardiyalarını ayrı seçebilirsiniz.</p></div>
  <form className="erp-panel erp-stack" onSubmit={e=>{e.preventDefault();setReview(true);}}>
<FieldGroup className="erp-stack">
   <Field className="erp-field"><label htmlFor="weekly-model">Çalışma modeli</label><select id="weekly-model" value={modelId} onChange={e=>{setModelId(e.target.value);setDays(Array.from({length:7},()=>[]));setRestore('');setClosed(false);setReview(false);}}><option value="">Aktarılmış mevcut düzeni koru</option>{roots.map(m=><option key={m.model_id} value={m.model_id}>{m.ad}{!m.is_active?' · pasif':''}</option>)}</select></Field>
   {!model?<div className="erp-review erp-stack"><p><strong>Mevcut düzen korunuyor.</strong> {week?.legacy24?'Hafta içi 24 saat çalışma.':week?.legacyStart?`${week.legacyStart}–${week.legacyEnd} saatleri.`:'Bir model seçip haftayı düzenleyebilirsiniz.'}</p><p className="erp-muted">Aktarılmış takvim, hafta sonu planları ve kapamalar sonuç takviminde birlikte görülür. Yeni model seçildiğinde günleri açıkça seçin; kaydetmeden düzen değişmez.</p></div>:<>
    <p className="erp-muted">İş günü {model.is_gunu_baslangici} başlar. Bu saatten önce başlayan vardiya, seçtiğiniz iş gününün ertesi takvim gününe aittir.</p>
    <div className="erp-row"><Button type="button" variant="outline" onClick={()=>{setDays(v=>v.map((x,i)=>i>=1&&i<=5?[...v[1]]:x));setReview(false);}}>Pazartesiyi hafta içine uygula</Button><Button type="button" variant="outline" onClick={()=>{setDays(v=>v.map(()=>[...v[1]]));setReview(false);}}>Pazartesiyi tüm günlere uygula</Button></div>
    <div className="erp-week">{ordered.map(d=><FieldSet key={d} className="erp-day"><FieldLegend>{names[d]}</FieldLegend>{model.vardiyalar.filter(s=>s.active).map(s=><label key={s.key} className="erp-check"><input type="checkbox" aria-label={`${names[d]} ${s.ad}`} checked={days[d].includes(s.key)} onChange={e=>{setDays(old=>old.map((v,i)=>i===d?(e.target.checked?[...v,s.key]:v.filter(k=>k!==s.key)):v));setReview(false);}}/><span>{s.ad}<br/><span className="erp-muted">{s.start}–{s.end}{s.end<=s.start?' ertesi gün':''}</span></span></label>)}{!selected[d].length&&<span className="erp-muted">Kapalı</span>}</FieldSet>)}</div>
    {allClosed&&<label className="erp-check"><input type="checkbox" checked={closed} onChange={e=>setClosed(e.target.checked)}/>Bu makinenin tüm haftasını kapatmayı onaylıyorum.</label>}
   </>}
   <label className="erp-check"><input type="checkbox" checked={immediate} onChange={e=>{setImmediate(e.target.checked);setReview(false);}}/>Onayladığım anda geçerli</label>{!immediate&&<Field className="erp-field"><label htmlFor="weekly-effective">Başlangıç tarih ve saati · Türkiye</label><input id="weekly-effective" type="datetime-local" required value={effective} onChange={e=>{setEffective(e.target.value);setReview(false);}}/></Field>}
   <Field className="erp-field"><label htmlFor="weekly-until">Geçici bitiş · isteğe bağlı</label><input id="weekly-until" type="datetime-local" value={until} onChange={e=>{setUntil(e.target.value);setReview(false);}}/><p className="erp-muted">Bitiş anında, o tarihte geçerli önceki düzen yeniden uygulanır.</p></Field>
   <details><summary>Önceki bir düzeni yeniden uygula</summary><Field className="erp-field"><label htmlFor="weekly-restore">Kayıtlı düzen</label><select id="weekly-restore" value={restore} onChange={e=>{setRestore(e.target.value);setReview(false);}}><option value="">Seçim yok</option>{data.calendar.versions.filter(v=>v.makine_id===machineId).map(v=><option key={v.id} value={v.id}>{v.gecerli_baslangic} · {v.haftalik.modelName??(v.haftalik.legacy24?'Aktarılan 24 saat':'Önceki düzen')}</option>)}</select></Field></details>
   {review&&<div className="erp-review erp-stack"><h3>Kaydetmeden önce</h3><p>{machine?.kod} · {restore?'Seçilen önceki düzen':model?.ad} · {immediate?'Onayladığınız anda':effective.replace('T',' ')}{until?` → ${until.replace('T',' ')}`:''}</p>{!restore&&<ul>{summaries.map(s=><li key={s}>{s}</li>)}</ul>}<p className="erp-muted">Kapama ve tarihli değişiklikler normal düzenin üzerinde uygulanır. Yeni modelin iş günü başlangıcı eski 00:00–24:00 düzeniyle aynı olmayabilir; gün sınırlarını sonuç takviminde kontrol edin.</p><Button type="button" disabled={state.isLoading||(!restore&&(!model||(allClosed&&!closed)))} onClick={submit}>Bu düzeni kaydet</Button></div>}
   <Button type="submit" variant="outline" disabled={state.isLoading||(!model&&!restore)}>Özeti göster</Button>
  </FieldGroup></form>
 </div>;
}
