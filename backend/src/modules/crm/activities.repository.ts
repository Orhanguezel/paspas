import { randomUUID } from 'node:crypto';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { pool } from '@/db/client';
import type { taskViews } from './validation';

type Row=RowDataPacket&Record<string,unknown>;
type ActivityBody={refType?:string|null;refId?:string|null;type?:string;subject?:string;body?:string|null;result?:string|null;nextActionAt?:string|null;durationMinutes?:number|null;plannedStartAt?:string|null;dueAt?:string|null;ownerUserId?:string|null;done?:boolean};
const refTables:Record<string,string>={musteri:'musteriler',talep:'teklif_talepleri',firsat:'crm_deals',teklif:'teklifler',siparis:'satis_siparisleri'};
const date=(value:string|null|undefined)=>value?new Date(value).toISOString().slice(0,19).replace('T',' '):value??null;

async function assertRef(type?:string|null,id?:string|null){if(!type&&!id)return;if(!type||!id||!refTables[type])throw new Error('gecersiz_aktivite_kaynagi');const [r]=await pool.execute<Row[]>(`SELECT id FROM ${refTables[type]} WHERE id=? LIMIT 1`,[id]);if(!r[0])throw new Error('aktivite_kaynagi_bulunamadi');}
export async function listActivities(q: {
  refType?: string; refId?: string; type?: string; done?: boolean; ownerUserId?: string;
  limit: number; offset: number; companyId?: string; taskView?: typeof taskViews[number];
}) {
  const where = ['1=1'];
  const params: unknown[] = [];
  for (const [column, value] of [['a.ref_type', q.refType], ['a.ref_id', q.refId], ['a.type', q.taskView ? 'task' : q.type], ['a.owner_user_id', q.ownerUserId]] as const) {
    if (value) { where.push(`${column}=?`); params.push(value); }
  }
  const done = q.taskView && q.taskView !== 'all' ? false : q.done;
  if (done !== undefined) { where.push('a.done=?'); params.push(done ? 1 : 0); }
  const dayStart = "DATE(UTC_TIMESTAMP() + INTERVAL 3 HOUR) - INTERVAL 3 HOUR";
  const constraints = {
    today: `a.due_at >= (${dayStart}) AND a.due_at < (${dayStart}) + INTERVAL 1 DAY`,
    overdue: 'a.due_at < UTC_TIMESTAMP()',
    waiting: 'a.waiting_on_customer = 1',
    unscheduled: 'a.due_at IS NULL AND a.next_action_at IS NULL',
  };
  if (q.taskView && q.taskView !== 'all') where.push(constraints[q.taskView]);
  if (q.companyId) { where.push('c.id=?'); params.push(q.companyId); }
  const conditions = where.join(' AND ');
  const companyJoins = `LEFT JOIN crm_deals d ON a.ref_type='firsat' AND d.id=a.ref_id
    LEFT JOIN musteriler c ON c.id=CASE WHEN a.ref_type='musteri' THEN a.ref_id ELSE d.musteri_id END`;
  const [items] = await pool.execute<Row[]>(
    `SELECT a.*, COALESCE(NULLIF(u.full_name,''),u.email) owner_name,
     d.title deal_title, c.id company_id, c.ad company_name
     FROM crm_activities a
     LEFT JOIN users u ON u.id=a.owner_user_id
     ${companyJoins}
     WHERE ${conditions} ORDER BY a.created_at DESC, a.id DESC LIMIT ${q.limit} OFFSET ${q.offset}`, params,
  );
  const [count] = await pool.execute<Row[]>(`SELECT COUNT(*) count FROM crm_activities a ${q.companyId ? companyJoins : ''} WHERE ${conditions}`, params);
  return { items, total: Number(count[0]?.count ?? 0) };
}
export async function getActivity(id:string){const[r]=await pool.execute<Row[]>('SELECT * FROM crm_activities WHERE id=?',[id]);return r[0]??null;}
export async function createActivity(b:ActivityBody,userId:string|null){await assertRef(b.refType,b.refId);const id=randomUUID();await pool.execute(`INSERT INTO crm_activities(id,ref_type,ref_id,type,subject,body,result,next_action_at,duration_minutes,planned_start_at,due_at,owner_user_id,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,[id,b.refType??null,b.refId??null,b.type,b.subject,b.body??null,b.result??null,date(b.nextActionAt),b.durationMinutes??null,date(b.plannedStartAt),date(b.dueAt),b.ownerUserId??userId,userId]);return getActivity(id);}
export async function updateActivity(id:string,b:ActivityBody){const current=await getActivity(id);if(!current)return null;if (b.refType !== undefined || b.refId !== undefined || b.type !== undefined || b.done !== undefined) {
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
