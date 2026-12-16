import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createJob, snapshot, type Conn, type Row } from "./repository";
import { planContactsPreview, type ContactSnapshot, type ContactProposal, contactColumns } from "./contacts-preview";
import type { JobResult } from "./types";

export const contactMode = "company_contacts_v1";
const id = z.string().regex(/^[\w-]{1,36}$/);
const field = z.enum(["name","title","email","phone","whatsapp","linkedin","source","note"]);
const contact = z.object({
  customerId:id, contactId:id.optional(), name:z.string().max(255).optional(),
  title:z.string().max(160).optional(), email:z.string().max(255).optional(),
  phone:z.string().max(64).optional(), whatsapp:z.string().max(42).optional(),
  linkedin:z.string().max(500).optional(), source:z.string().max(190).optional(),
  note:z.string().max(2000).optional()
}).strict();
export const contactPreview = z.object({
  contacts:z.array(contact).min(1).max(200),
  approvals:z.array(z.object({ customerId:id, contactId:id, field, revision:z.string().length(64),
    before:z.string().max(65535), value:z.string().max(2000) }).strict()).max(1600).optional()
}).strict();

async function load(id: string, c?: Conn): Promise<ContactSnapshot> {
  const s = await snapshot(id,c,!!c);
  if (s.company.id !== id) throw Error("Firma kimliği eşleşmedi.");
  return {company:{id,kod:s.company.kod,ad:s.company.ad,email:s.company.email},
    revision:s.revision, contacts:s.contacts.map(p => ({...p,id:p.id,customer_id:p.customer_id}))};
}

export async function previewContacts(actor: string, body: z.infer<typeof contactPreview>) {
  const states: ContactSnapshot[] = [];
  for (const id of new Set(body.contacts.map(row=>row.customerId))) states.push(await load(id));
  const plan = planContactsPreview(states,body.contacts,body.approvals);
  const items = plan.items.map(item => ({...item, country:null,code:item.code ?? "",name:item.name ?? ""}));
  return createJob(actor,"finding","Yetkili ekleme ve güncelleme",
    {mode:contactMode,origin:"assistant"}, {...plan,items});
}

export async function applyContacts(conn: Conn, result: JobResult, ids: string[], overwrite: boolean) {
  const chosen = new Set(ids);
  const jobs = (result.items ?? []).flatMap(item=>(item.contactProposals ?? [])
    .filter(p=>chosen.has(p.id)).map(proposal=>({item,proposal})));
  if (!chosen.size || chosen.size !== jobs.length || chosen.size !== ids.length)
    throw Error("Yalnız bu önizlemede onaylanan yetkili önerilerini seçin.");
  const companies = [...new Set(jobs.map(j=>j.item.customerId))].sort();
  for (const cid of companies) {
    await conn.execute("SELECT id FROM musteriler WHERE id=? FOR UPDATE",[cid]);
    await conn.execute<Row[]>("SELECT id FROM crm_company_contacts WHERE customer_id=? ORDER BY id FOR UPDATE",[cid]);
  }
  for (const cid of companies) {
    const current=await load(cid,conn);
    if (jobs.some(({item})=>item.customerId===cid && current.revision!==item.revision))
      throw Error("Firma veya yetkililer değişti. Önizlemeyi yenileyin.");
  }
  let created=0, fields=0;
  for (const {item,proposal} of jobs) {
    if (!overwrite && proposal.changes.some(c=>c.before?.trim())) throw Error("Dolu alanlar için ayrıca değişiklik onayı gerekiyor.");
    await writeContact(conn,item.customerId,proposal);
    fields+=proposal.changes.length;
    if (!proposal.contactId) created++;
  }
  return {customerIds:companies,created,existing:jobs.length-created,fields,changed:true};
}

async function writeContact(conn: Conn,cid:string, proposal:ContactProposal) {
  const values:Record<string,string|number>={};
  for (const change of proposal.changes) {
    if (!Object.hasOwn(contactColumns,change.field)) throw Error("Yetkili alanı geçersiz.");
    values[contactColumns[change.field]]=change.value;
    if (change.field==="whatsapp") values.whatsapp_enabled=1;
  }
  if (values.source_ref) {
    const [existing]=await conn.execute<Row[]>(
      "SELECT id FROM crm_company_contacts WHERE customer_id=? AND source_ref=? FOR UPDATE",[cid,values.source_ref]);
    if (existing.some(row=>row.id!==proposal.contactId)) throw Error("Kaynak referansı başka bir yetkilide kullanılıyor.");
  }
  if (proposal.contactId) {
    const [res]=await conn.query<import("mysql2/promise").ResultSetHeader>(
      "UPDATE crm_company_contacts SET ? WHERE customer_id=? AND id=?",[values,cid,proposal.contactId]);
    if (res.affectedRows!==1) throw Error("Yetkili artık bu firmada bulunamadı.");
  } else {
    if (!values.name) throw Error("Yetkili adı boş olamaz.");
    await conn.query("INSERT INTO crm_company_contacts SET ?",[{...values,id:randomUUID(),customer_id:cid}]);
  }
}
