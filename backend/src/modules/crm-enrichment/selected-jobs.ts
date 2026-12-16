import { z } from "zod";
import {pool} from "@/db/client";
import {hash,parseJson} from "./identity";
import {createJob, snapshot, type Row} from "./repository";
import {planSelectedResearch, type SelectedResearchScope} from "./selected-research-scope";
import type {CompanyItem, JobResult, ResearchGroup} from "./types";

export const scopeInput = z.object({
  selected:z.array(z.object({id:z.string().min(1).max(36),code:z.string().min(1).max(120)}).strict()).min(1).max(200),
  mode:z.enum(["company","people"]),
  fields:z.array(z.enum(["email","telefon","website_url","adres","ilgili_kisi","legal_name","country_label"])).min(1).max(7),
  strategy:z.enum(["reuse","missing","refresh"]),
  web:z.boolean(), revision:z.string().length(64).optional()
}).strict();

export async function selectedJob(actor:string, body:z.infer<typeof scopeInput>) {
  if (body.mode==="people" ? body.fields.some(f=>!["email","telefon","ilgili_kisi"].includes(f)) : body.fields.includes("ilgili_kisi"))
    throw Error("Araştırma kipine uygun alanlar seçin.");
  const c=await pool.getConnection();
  try {
    await c.beginTransaction();
    if (body.revision) await c.execute("SELECT id FROM crm_import_lock WHERE id=1 FOR UPDATE");
    const items:CompanyItem[]=[];
    const current:Array<NonNullable<SelectedResearchScope["current"]>[number]>=[];
    const selectedIds=[...new Set(body.selected.map(s=>s.id))].sort();
    for (const id of selectedIds) {
      const s=await snapshot(id,c,!!body.revision);
      // The CRM id and code identify the selected internal row. External identity
      // still has to be established independently by the source inspector.
      if (s.company.id!==id || !s.company.ad?.trim() || body.selected.some(row=>row.id===id && row.code!==s.company.kod))
        throw Error("Firma kodu veya kimliği değişti. Listeyi yenileyin.");
      items.push({customerId:id, revision:s.revision, code:s.company.kod, name:s.company.ad,
        country:s.identity.country_code,identityStatus:"matched",proposals:[],steps:[],candidates:[]});
      const people=s.contacts.filter(p=>p.name?.trim());
      const hasEmail=people.length && people.every(p=>p.email?.trim());
      const hasPhone=people.length && people.every(p=>p.phone?.trim()||p.whatsapp_phone?.trim());
      current.push({customerId:id,revision:s.revision,mode:body.mode,values:body.mode==="company" ?
        {email:s.company.email,telefon:s.company.telefon,website_url:s.company.website_url,adres:s.company.adres,
          country_label:s.identity.country_label,legal_name:s.identity.legal_name} :
        {ilgili_kisi:people[0]?.name??null,email:hasEmail?"known":null,telefon:hasPhone?"known":null}});
    }
    const [past]=await c.execute<Row[]>(
      "SELECT id,input_json,result_json,status FROM crm_research_jobs WHERE actor_id=? AND kind='research' AND status IN ('queued','running','review','applied','paused') AND JSON_OVERLAPS(JSON_EXTRACT(input_json,'$.ids'),CAST(? AS JSON)) ORDER BY created_at DESC LIMIT 100",
      [actor,JSON.stringify(selectedIds)]);
    const running=new Set(past.filter(r=>["queued","running","paused"].includes(r.status))
      .flatMap(r=>parseJson<{ids:string[]}>(r.input_json,{ids:[]}).ids));
    const history=past.filter(r=>r.status==="review"||r.status==="applied")
      .map(row=>parseJson<JobResult>(row.result_json,{summary:{}}));
    const plan=planSelectedResearch({lists:[{id:"crm",items}],selectedIds,mode:body.mode,
      fields:body.fields,strategy:body.strategy,current,history});
    const preview=plan.preview.filter(r=>!running.has(r.customerId));
    const reused=plan.reused.map(r=>r.customerId);
    const busy=selectedIds.filter(id=>running.has(id));
    const revision=hash([actor,items.map(s=>[s.customerId,s.revision]),body.mode,body.fields,body.strategy,body.web,preview,reused,busy]);
    if (!body.revision) {
      await c.rollback();
      return {revision,preview,reused,busy};
    }
    if (body.revision!==revision || !preview.length) throw Error("Kapsam değişti veya yeni araştırma gerekmiyor. Önizlemeyi yenileyin.");
    const groups:ResearchGroup[]=body.mode==="people"?["people"]:["contact","profile","product"];
    const job=await createJob(actor,"research",preview.length+" firma · Seçili araştırma",
      {origin:"panel",mode:body.mode,strategy:body.strategy,ids:preview.map(r=>r.customerId),groups,web:body.web,
       selection:preview.map(({customerId,fields})=>({customerId,fields}))},null,c);
    await c.commit();
    return {revision,preview,reused,busy,jobId:job.id};
  } catch(e) { await c.rollback();throw e; } finally { c.release(); }
}
