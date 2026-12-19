"use client";

import {useEffect, useMemo, useState} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle} from "@/components/ui/dialog";
import {enrichmentError, useCrmEnrichmentJobQuery, useResearchListQuery, useResearchPlanMutation}
  from "@/integrations/endpoints/admin/erp/crm_enrichment.endpoints";
import type { ScopeBody, ResearchPlan } from "@/integrations/endpoints/admin/erp/crm_enrichment.endpoints";
import { emptyResearchFilters, researchScope, toggleVisibleCompanies } from "@/lib/research-filters";
import type { ResearchFilters } from "@/lib/research-filters";

const statusNames: Record<string, string> = {
  all: "Tüm firmalar", known: "Bulgusu olanlar", new: "Bulgusu olmayanlar", selected: "Yalnız seçilenler",
};
const filterLabels = {
  include: "+ Dahil", exclude: "− Hariç", country: "Ülke", domain: "Alan adı", status: "Durum",
} satisfies Record<keyof ResearchFilters, string>;
const filterKeys = Object.keys(filterLabels) as (keyof ResearchFilters)[];

const labels:Record<string,string> = {
  legal_name:"Firma adı", country_label:"Ülke", website_url:"Web sitesi", adres:"Adres",
  email:"E-posta", telefon:"Telefon", ilgili_kisi:"Yetkili ve görev"
};
const company = ["legal_name","country_label","website_url","adres","email","telefon"];
const people = ["ilgili_kisi","email","telefon"];
const toggle=(values:string[],v:string)=>values.includes(v)?values.filter(x=>x!==v):[...values,v];

export function ResearchSelection({initial,onOpen}:{initial:string[];onOpen:(id:string)=>void}) {
  const list=useResearchListQuery();
  const [send,request]=useResearchPlanMutation();
  const [ids,setIds]=useState(initial);
  const [filters, setFilters] = useState(emptyResearchFilters);
  const setFilter = (key: keyof ResearchFilters, value: string) =>
    setFilters(current => ({ ...current, [key]: value }));
  const activeFilters = filterKeys.filter(key => filters[key].trim() !== emptyResearchFilters[key]);
  const [mode,setMode]=useState<ScopeBody["mode"]>("company");
  const [strategy,setStrategy]=useState<ScopeBody["strategy"]>("reuse");
  const [fields,setFields]=useState(company);
  const [web,setWeb]=useState(true);
  const [preview,setReview]=useState<{key:string;body:ScopeBody;plan:ResearchPlan}|null>(null);
  const [jobId,setJobId]=useState("");
  const job=useCrmEnrichmentJobQuery(jobId,{skip:!jobId,pollingInterval:jobId?6000:0,skipPollingIfUnfocused:true});
  const [issue,setIssue]=useState("");
  const rows = list.currentData?.items;
  const countries = useMemo(() => Array.from(new Set((rows ?? []).map(row => row.country_label?.trim())
    .filter((country): country is string => !!country))).sort((a, b) => a.localeCompare(b, "tr")), [rows]);
  const { visible, selected, all, selectedIds } = useMemo(
    () => researchScope(rows ?? [], ids, filters), [rows, ids, filters],
  );
  const form:ScopeBody={mode,strategy,fields,web,selected:selected.map(({id,kod})=>({id,code:kod}))};
  const scopeKey = JSON.stringify(form);
  const review = preview?.key === scopeKey ? preview : null;
  useEffect(() => {
    if (preview && !review) {
      setReview(null);
      setIssue("Seçim veya kapsam değişti. Güncel kapsamı yeniden inceleyin.");
    }
  }, [preview, review]);
  const getName=(id:string)=>rows?.find(row=>row.id===id)?.ad||id;
  async function submit(confirm=false) {
    if (confirm && !review) return;
    setIssue("");
    try {
      const body=confirm&&review?{...review.body,revision:review.plan.revision}:form;
      const plan=await send(body).unwrap();
      if (plan.jobId) { setJobId(plan.jobId);setReview(null); }
      else setReview({key:scopeKey,body,plan});
    } catch(e) {setReview(null);setIssue(enrichmentError(e));}
  }
  const results=job.currentData?.result?.items??[];
  const running=job.currentData?.status==="running"||job.currentData?.status==="queued";
  return <section aria-label="Seçili firma araştırması" className="grid gap-4 border-y py-4 lg:grid-cols-[14rem_minmax(0,1fr)]">
    <aside className="space-y-3">
      <details open><summary className="cursor-pointer text-sm font-semibold">Araştırma filtreleri</summary>
        <div className="mt-3 space-y-2">
          <Input aria-label="Firma veya ülke dahil" placeholder="Firma, kod, ülke veya alan adı" value={filters.include} onChange={e=>setFilter("include",e.target.value)}/>
          <Input aria-label="Hariç tut" placeholder="Hariç tut" value={filters.exclude} onChange={e=>setFilter("exclude",e.target.value)}/>
          <select aria-label="Ülke" className="h-9 w-full rounded-md border px-2 text-sm" value={filters.country} onChange={e=>setFilter("country",e.target.value)}>
            <option value="">Tüm ülkeler</option>
            {countries.map(country => <option key={country} value={country}>{country}</option>)}
          </select>
          <Input aria-label="Firma alan adı" placeholder="Alan adı" value={filters.domain} onChange={e=>setFilter("domain",e.target.value)}/>
          <select aria-label="Araştırma durumu" className="h-9 w-full rounded-md border px-2 text-sm" value={filters.status} onChange={e=>setFilter("status",e.target.value)}>
            {Object.entries(statusNames).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          <Button size="sm" variant="ghost" onClick={()=>setFilters(emptyResearchFilters)}>Filtreleri temizle</Button>
        </div>
      </details>
      <details open><summary className="cursor-pointer text-sm font-semibold">Araştırılacak alanlar</summary>
        <div className="mt-2 grid gap-2 text-sm">{(mode==="people"?people:company).map(f=><label key={f} className="flex items-center gap-2">
          <input type="checkbox" checked={fields.includes(f)} onChange={()=>setFields(toggle(fields,f))}/>{labels[f]}</label>)}
          <label className="flex items-center gap-2"><input type="checkbox" checked={web} onChange={e=>setWeb(e.target.checked)}/> Web kaynaklarını kullan</label>
        </div>
      </details>
    </aside>
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap gap-2">{(["company","people"] as const).map(m=>
        <Button key={m} size="sm" variant={mode===m?"default":"outline"} aria-pressed={mode===m}
          onClick={()=>{setMode(m);setFields(m==="people"?people:company);}}>{m==="company"?"Firma araştırma":"Yetkili araştırma"}</Button>)}
        <select aria-label="Araştırma kapsamı" className="rounded-md border px-2 py-1 text-sm" value={strategy} onChange={e=>setStrategy(e.target.value as ScopeBody["strategy"])}>
          <option value="reuse">Önceki sonuçları kullan</option><option value="missing">Yalnız eksikleri araştır</option><option value="refresh">Seçilen alanları yeniden araştır</option>
        </select>
      </div>
      {!!activeFilters.length && <div role="group" aria-label="Etkin filtreler" className="flex flex-wrap gap-1">
        {activeFilters.map(key => {
          const label = filterLabels[key] + " · " + (key === "status" ? statusNames[filters.status] : filters[key]);
          return <Button key={key} type="button" size="sm" variant="outline" aria-label={label + " filtresini kaldır"}
            className="max-w-full rounded-full text-xs" onClick={()=>setFilter(key,emptyResearchFilters[key])}>
            <span className="truncate">{label}</span><span aria-hidden="true">×</span>
          </Button>;
        })}
      </div>}
      {list.isError?<p role="alert">Firma listesi alınamadı.</p>:list.isFetching?<p>Firmalar yükleniyor…</p>:
      <div className="max-h-80 overflow-auto"><table className="w-full text-left text-sm">
        <thead className="sticky top-0 bg-muted"><tr><th className="p-2"><input type="checkbox" aria-label="Görünen firmaları seç" checked={all}
          onChange={()=>setIds(toggleVisibleCompanies(ids,visible,all))}/></th>
          <th>Firma</th><th>Ülke</th><th>Araştırma durumu</th></tr></thead>
        <tbody className="divide-y">{visible.map(row=><tr key={row.id}><td className="p-2">
          <input type="checkbox" aria-label={row.ad+" firmasını araştır"} checked={selectedIds.has(row.id)} onChange={()=>setIds(toggle(ids,row.id))}/></td>
          <td><button className="text-left hover:underline" onClick={()=>onOpen(row.id)}>{row.ad}</button><span className="ml-2 text-xs text-muted-foreground">{row.kod}</span></td>
          <td>{row.country_label||"—"}</td><td>{row.research_count?row.research_count+" bulgu":"Bulgu yok"}</td></tr>)}</tbody>
      </table>{!visible.length&&<p className="py-4 text-sm">Bu filtrelere uyan firma bulunamadı.</p>}</div>}
      <div className="sticky bottom-2 z-10 mx-auto flex w-fit max-w-full flex-wrap items-center justify-center gap-2 rounded-lg border bg-background px-3 py-2 text-sm shadow-sm">
        <span>{selected.length} firma seçildi{ids.length>selected.length?" · Filtre dışında kalanlar araştırılmaz":""}</span>
        <Button size="sm" disabled={list.isFetching||list.isError||!selected.length||selected.length>200||!fields.length||request.isLoading||running} onClick={()=>submit()}>Kapsamı incele</Button>
        {selected.length>200&&<span>Tek seferde en fazla 200 firma seçin.</span>}
        {!!ids.length&&<Button size="sm" variant="ghost" onClick={()=>setIds([])}>Seçimi kaldır</Button>}
      </div>
      {issue&&<p role="alert" className="text-sm text-destructive">{issue}</p>}
      {jobId&&<div aria-live="polite" className="space-y-1 text-sm">
        {job.isError?"Araştırma durumu alınamadı.":job.currentData?.status==="error"?"Araştırma durdu. Liste geçmişini kontrol edin.":running||!job.currentData?
          "İşleniyor · "+results.length+" / "+(job.currentData?.input.ids?.length??"…")+" firma":"Araştırma sonuçları · "+results.length+" firma"}
        {results.map(item=><details key={item.customerId}><summary className="cursor-pointer">{getName(item.customerId)} · {item.proposals.length} öneri · {item.contacts?.length??0} yetkili</summary>
          {item.steps.map((s,i)=><p key={i}>{s.detail}</p>)}
          {item.proposals.map(p=><p key={p.id}>{labels[p.field]||p.field} · {p.value} · {p.source.label}</p>)}
          {item.contacts?.map((p,i)=><p key={i}>{p.name} · {p.title} · {p.email} {p.phone}</p>)}
        </details>)}
      </div>}
    </div>
    <Dialog open={!!review} onOpenChange={v=>{if(!v)setReview(null);}}>
      <DialogContent><DialogHeader><DialogTitle>Araştırma kapsamı</DialogTitle>
        <DialogDescription>Seçtiğiniz CRM firmalarını ve alanları kontrol edin. Sonuçlar araştırma geçmişine kaydedilir. Firma kayıtları değişmez.</DialogDescription>
      </DialogHeader>
      {review&&<><p className="text-sm">{review.body.selected.length} seçili · {review.plan.preview.length} araştırılacak · {review.plan.busy.length} işlemde · {review.plan.reused.length} önceki sonuç</p>
        <div className="max-h-60 space-y-2 overflow-auto text-sm">{review.plan.preview.map(row=><div key={row.customerId}><strong>{getName(row.customerId)}</strong><p>{row.fields.map(f=>labels[f]).join(", ")}</p></div>)}</div>
        {!!review.plan.reused.length&&<details><summary>Önceki kayıtlar</summary>{review.plan.reused.map(id=><p key={id}>{getName(id)}</p>)}</details>}
        {review.body.web&&<p className="text-xs">Web kaynakları kullanılacak. Maliyet önceden hesaplanamıyor.</p>}
        <Button disabled={list.isFetching||list.isError||!review.plan.preview.length||request.isLoading} onClick={()=>submit(true)}>{request.isLoading?"Başlatılıyor…":"Araştırmayı başlat"}</Button></>}
      </DialogContent>
    </Dialog>
  </section>;
}
