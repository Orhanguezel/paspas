import { randomUUID } from 'node:crypto';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { pool } from '@/db/client';
import type { z } from 'zod';
import { activityDate, assertCompanyContact } from './contact-plans';
import type { activityCreateSchema, taskViews } from './validation';

type Row=RowDataPacket&Record<string,unknown>;
type ActivityBody={refType?:string|null;refId?:string|null;type?:string;subject?:string;body?:string|null;result?:string|null;nextActionAt?:string|null;durationMinutes?:number|null;plannedStartAt?:string|null;dueAt?:string|null;ownerUserId?:string|null;done?:boolean};
const refTables:Record<string,string>={musteri:'musteriler',talep:'teklif_talepleri',firsat:'crm_deals',teklif:'teklifler',siparis:'satis_siparisleri'};
const date=(value:string|null|undefined)=>value?new Date(value).toISOString().slice(0,19).replace('T',' '):value??null;

async function assertRef(type?:string|null,id?:string|null){if(!type&&!id)return;if(!type||!id||!refTables[type])throw new Error('gecersiz_aktivite_kaynagi');const [r]=await pool.execute<Row[]>(`SELECT id FROM ${refTables[type]} WHERE id=? LIMIT 1`,[id]);if(!r[0])throw new Error('aktivite_kaynagi_bulunamadi');}
export const taskDateOnly = "COALESCE(a.due_date_only, TIME(a.due_at)='00:00:00' AND a.planned_start_at IS NULL, 0)";
export const taskNeedsClarification = `a.due_date_only IS NULL AND (
  (COALESCE(a.original_subject,a.subject)='Yeni fırsatı değerlendir' AND EXISTS (
    SELECT 1 FROM crm_automation_executions e
    WHERE e.result_ref_id=a.id AND e.rule_id='13000000-0000-4000-8000-000000000001' AND e.status='completed'
  )) OR COALESCE(a.result,'') LIKE 'Kaynak durumu:%'
)`;
const activeTask = "a.done=0 AND COALESCE(a.task_resolution,'') <> 'cancelled'";
const dayStart = "DATE(UTC_TIMESTAMP() + INTERVAL 3 HOUR) - INTERVAL 3 HOUR";
const planned = `a.due_at IS NOT NULL AND NOT (${taskNeedsClarification})`;
const constraints = {
  today: `${activeTask} AND ${planned} AND a.due_at >= (${dayStart}) AND a.due_at < (${dayStart}) + INTERVAL 1 DAY`,
  overdue: `${activeTask} AND ${planned} AND a.due_at < IF(${taskDateOnly}, (${dayStart}), UTC_TIMESTAMP())`,
  upcoming: `${activeTask} AND ${planned} AND a.due_at >= (${dayStart}) + INTERVAL 1 DAY`,
  waiting: `${activeTask} AND a.waiting_on_customer=1`,
  unscheduled: `${activeTask} AND NOT (${planned})`,
  all: '1=1',
};

export async function listActivities(q: {
  refType?: string; refId?: string; type?: string; done?: boolean; ownerUserId?: string;
  limit: number; offset: number; companyId?: string; taskView?: typeof taskViews[number]; nonTaskOnly?: boolean;
}) {
  const where = ['1=1'];
  const params: unknown[] = [];
  for (const [column, value] of [['a.ref_type', q.refType], ['a.ref_id', q.refId], ['a.type', q.taskView ? 'task' : q.type], ['a.owner_user_id', q.ownerUserId]] as const) {
    if (value) { where.push(`${column}=?`); params.push(value); }
  }
  if (q.done !== undefined) { where.push('a.done=?'); params.push(q.done ? 1 : 0); }
  if (q.nonTaskOnly) where.push("a.type <> 'task'");
  if (q.companyId) { where.push('c.id=?'); params.push(q.companyId); }
  const conditions = where.join(' AND ');
  const companyJoins = `LEFT JOIN crm_deals d ON a.ref_type='firsat' AND d.id=a.ref_id
    LEFT JOIN musteriler c ON c.id=CASE WHEN a.ref_type='musteri' THEN a.ref_id ELSE d.musteri_id END`;
  const selected = q.taskView ? constraints[q.taskView] : '1=1';
  const sorting = q.taskView
    ? `CASE WHEN ${planned} THEN 0 ELSE 1 END, CASE WHEN ${planned} THEN a.due_at END, a.created_at DESC, a.id DESC`
    : 'a.created_at DESC, a.id DESC';
  const [items] = await pool.execute<Row[]>(
    `SELECT a.*, COALESCE(NULLIF(u.full_name,''),u.email) owner_name,
     d.title deal_title, c.id company_id, c.ad company_name, person.name contact_name, x.channel, x.topic, x.interaction_kind, x.occurred_at,
     ${taskDateOnly} date_only, ${taskNeedsClarification} needs_clarification
     FROM crm_activities a
     LEFT JOIN users u ON u.id=a.owner_user_id
     ${companyJoins}
     LEFT JOIN crm_activity_contacts x ON x.activity_id=a.id
     LEFT JOIN crm_company_contacts person ON person.id=x.contact_id AND person.customer_id=c.id
     WHERE ${conditions} AND (${selected}) ORDER BY ${sorting} LIMIT ${q.limit} OFFSET ${q.offset}`, params,
  );
  const aggregates = q.taskView ? Object.entries(constraints).map(([key, value]) => `SUM(${value}) AS \`${key}\``).join(', ') : 'COUNT(*) count';
  const [[counts]] = await pool.execute<Row[]>(
    `SELECT ${aggregates} FROM crm_activities a ${q.companyId ? companyJoins : ''} WHERE ${conditions}`, params,
  );
  const viewCounts = q.taskView ? Object.fromEntries(Object.keys(constraints).map(key => [key, Number(counts?.[key] ?? 0)])) : undefined;
  return { items, total: Number(q.taskView ? viewCounts?.[q.taskView] : counts?.count) || 0, viewCounts };
}
export async function getActivity(id:string){const[r]=await pool.execute<Row[]>('SELECT * FROM crm_activities WHERE id=?',[id]);return r[0]??null;}
export async function createActivity(body: z.infer<typeof activityCreateSchema>, userId: string | null) {
  await assertRef(body.refType, body.refId);
  const id = body.requestId ?? randomUUID();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const meta = body.contact ?? body.plan;
    if (meta) {
      const [[deal]] = body.refType === 'firsat' ? await connection.execute<Row[]>(
        'SELECT musteri_id FROM crm_deals WHERE id=? FOR SHARE', [body.refId]) : [[]];
      const companyId = body.refType === 'musteri' ? body.refId : deal?.musteri_id;
      if (meta.contactId && typeof companyId !== 'string') throw Error('firma_yetkilisi_uyumsuz');
      if (typeof companyId === 'string') await assertCompanyContact(connection, companyId, meta.contactId);
    }
    const dueAt = body.dueAt?.length === 10 ? body.dueAt : date(body.dueAt);
    await connection.execute(`INSERT INTO crm_activities
      (id,ref_type,ref_id,type,subject,body,result,next_action_at,duration_minutes,planned_start_at,due_at,due_date_only,owner_user_id,created_by)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [id,body.refType??null,body.refId??null,body.type,body.subject,body.body??null,body.result??null,
      date(body.nextActionAt),body.durationMinutes??null,date(body.plannedStartAt),dueAt,Number(body.dueAt?.length === 10),
      body.ownerUserId??userId,userId]);
    if (meta) await connection.execute(`INSERT INTO crm_activity_contacts
      (activity_id,contact_id,channel,topic,occurred_at,interaction_kind) VALUES (?,?,?,?,?,?)`, [id,meta.contactId,meta.channel,
      body.contact?.topic??null,body.contact ? activityDate(body.contact.occurredAt) : null,body.contact?.kind??'contact']);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    // A user retry can return the exact previously created activity.
    if (body.requestId && (error as { code?: string }).code === 'ER_DUP_ENTRY') {
      const [[row]] = await connection.execute<Row[]>('SELECT * FROM crm_activities WHERE id=?', [id]);
      if (row && row.created_by === userId && row.ref_type === body.refType && row.ref_id === body.refId &&
        row.subject === body.subject && row.type === body.type && row.body === (body.body ?? null)) return row;
    }
    throw error;
  } finally { connection.release(); }
  return getActivity(id);
}
export async function updateActivity(id:string,b:ActivityBody){const current=await getActivity(id);if(!current)return null;if(current.task_resolution==='cancelled')throw new Error('gorev_zaten_tamamlandi');if (b.refType !== undefined || b.refId !== undefined || b.type !== undefined || b.done !== undefined) {
  const [[contact]] = await pool.execute<Row[]>('SELECT activity_id FROM crm_activity_contacts WHERE activity_id=?', [id]);
  if (contact) throw new Error('bagli_temas_degistirilemez');
}const refType=b.refType===undefined?String(current.ref_type??'')||null:b.refType;const refId=b.refId===undefined?String(current.ref_id??'')||null:b.refId;await assertRef(refType,refId);const map:Record<string,unknown>={ref_type:b.refType,ref_id:b.refId,type:b.type,subject:b.subject,body:b.body,result:b.result,next_action_at:b.nextActionAt===undefined?undefined:date(b.nextActionAt),duration_minutes:b.durationMinutes,planned_start_at:b.plannedStartAt===undefined?undefined:date(b.plannedStartAt),due_at:b.dueAt===undefined?undefined:date(b.dueAt),owner_user_id:b.ownerUserId};if(b.done!==undefined){map.done=b.done?1:0;map.done_at=b.done?new Date():null;}const e=Object.entries(map).filter(([,x])=>x!==undefined);await pool.execute(`UPDATE crm_activities SET ${e.map(([k])=>`${k}=?`).join(',')} WHERE id=?`,[...e.map(([,x])=>x),id]);return getActivity(id);}
export async function deleteActivity(id:string) {
  const [[contact]] = await pool.execute<Row[]>('SELECT activity_id FROM crm_activity_contacts WHERE activity_id=?', [id]);
  if (contact) throw new Error('bagli_temas_degistirilemez');
  const [result] = await pool.execute<ResultSetHeader>('DELETE FROM crm_activities WHERE id=?', [id]);
  return result.affectedRows > 0;
}
export async function timeline(refType:string,refId:string){await assertRef(refType,refId);const[activities]=await pool.execute<Row[]>(`SELECT a.*,'activity' timeline_kind,COALESCE(a.done_at,a.planned_start_at,a.created_at) timeline_at,COALESCE(NULLIF(o.full_name,''),o.email) owner_name,COALESCE(NULLIF(c.full_name,''),c.email) created_by_name FROM crm_activities a LEFT JOIN users o ON o.id=a.owner_user_id LEFT JOIN users c ON c.id=a.created_by WHERE a.ref_type=? AND a.ref_id=?`,[refType,refId]);const column:{[key:string]:string|undefined}={musteri:'customer_id',firsat:'deal_id',teklif:'offer_id'};let communications:Row[]=[];if(column[refType]){const[rows]=await pool.execute<Row[]>(`SELECT c.*,'communication' timeline_kind,c.occurred_at timeline_at,COALESCE(NULLIF(u.full_name,''),u.email) created_by_name FROM crm_communications c LEFT JOIN users u ON u.id=c.created_by WHERE c.${column[refType]}=?`,[refId]);communications=rows;}return[...activities,...communications].sort((a,b)=>String(b.timeline_at).localeCompare(String(a.timeline_at))||String(b.id).localeCompare(String(a.id)));}
