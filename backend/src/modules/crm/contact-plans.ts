import { randomUUID } from 'node:crypto';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import type { z } from 'zod';
import type { planContactSchema } from './contact-plan.validation';
import { pool } from '@/db/client';

export const activityDate = (value: string) => new Date(value).toISOString().slice(0, 19).replace('T', ' ');

export async function assertCompanyContact(connection: PoolConnection, companyId: string, contactId: string | null) {
  if (!contactId) return;
  const [[contact]] = await connection.execute<RowDataPacket[]>(
    'SELECT id FROM crm_company_contacts WHERE id=? AND customer_id=?', [contactId, companyId],
  );
  if (!contact) throw new Error('firma_yetkilisi_uyumsuz');
}

export async function planCompanyContact(companyId: string, actor: string | null, body: z.infer<typeof planContactSchema>) {
  const id = randomUUID();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[company]] = await connection.execute<RowDataPacket[]>(
      'SELECT id FROM musteriler WHERE id=? AND tur=?', [companyId, 'musteri'],
    );
    if (!company) throw new Error('firma_bulunamadi');
    await assertCompanyContact(connection, companyId, body.contactId);
    await connection.execute(`
      INSERT INTO crm_activities (id,ref_type,ref_id,type,subject,planned_start_at,due_at,owner_user_id,created_by)
      VALUES (?,'musteri',?,'task',?,?,?,?,?)
    `, [id, companyId, body.nextAction, activityDate(body.plannedAt), activityDate(body.plannedAt), actor, actor]);
    await connection.execute('INSERT INTO crm_activity_contacts(activity_id,contact_id,channel,topic) VALUES(?,?,?,?)',
      [id, body.contactId, body.channel, body.topic]);
    await connection.commit();
    return { id };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function taskContactPlan(id: string) {
  const [[plan]] = await pool.execute<RowDataPacket[]>(`
    SELECT a.subject,a.due_at,a.planned_start_at,c.contact_id,c.channel,c.topic,
      CASE WHEN a.ref_type='musteri' THEN a.ref_id ELSE d.musteri_id END company_id
    FROM crm_activities a LEFT JOIN crm_activity_contacts c ON c.activity_id=a.id
    LEFT JOIN crm_deals d ON a.ref_type='firsat' AND d.id=a.ref_id
    WHERE a.id=? AND a.type='task'
  `, [id]);
  if (!plan) return null;
  const [contacts] = plan.company_id ? await pool.execute<RowDataPacket[]>(
    'SELECT id,name FROM crm_company_contacts WHERE customer_id=? ORDER BY name,id', [plan.company_id],
  ) : [[]];
  return {
    subject: plan.subject, plannedAt: plan.due_at ?? plan.planned_start_at, contactId: plan.contact_id ?? null,
    channel: plan.channel ?? null, topic: plan.topic ?? null, hasCompany: Boolean(plan.company_id), contacts,
  };
}
