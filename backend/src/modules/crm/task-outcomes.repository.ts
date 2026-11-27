import { randomUUID } from 'node:crypto';
import type { RowDataPacket } from 'mysql2';
import { pool } from '@/db/client';
import type { z } from 'zod';
import { activityDate, assertCompanyContact } from './contact-plans';
import type { actualContactSchema } from './contact-plan.validation';

export type TaskOutcome = {
  outcome: 'completed' | 'rescheduled';
  result: string;
  nextDueAt?: string;
  waitingOnCustomer?: boolean;
  actualContact?: z.infer<typeof actualContactSchema>;
};

export async function taskOutcomes(activityId: string) {
  const [rows] = await pool.execute<RowDataPacket[]>(
    'SELECT * FROM crm_task_outcomes WHERE activity_id = ? ORDER BY created_at DESC, id DESC', [activityId],
  );
  return rows;
}

export async function recordTaskOutcome(activityId: string, actor: string | null, body: TaskOutcome) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.execute<RowDataPacket[]>('SELECT * FROM crm_activities WHERE id = ? AND type = ? FOR UPDATE', [activityId, 'task']);
    const task = rows[0];
    if (!task) throw new Error('aktivite_bulunamadi');
    if (task.done) throw new Error('gorev_zaten_tamamlandi');
    const next = body.nextDueAt ? new Date(body.nextDueAt).toISOString().slice(0, 19).replace('T', ' ') : null;
    const completed = body.outcome === 'completed';
    const [[plan]] = await conn.execute<RowDataPacket[]>(
      'SELECT activity_id FROM crm_activity_contacts WHERE activity_id=?', [activityId],
    );
    if (completed && plan && !body.actualContact) throw new Error('gercek_temas_gerekli');
    if (body.actualContact) {
      if (!completed || !plan || task.ref_type !== 'musteri' || !task.ref_id) throw new Error('gecersiz_temas_plani');
      if (Date.parse(body.actualContact.occurredAt) > Date.now()) throw new Error('temas_tarihi_gelecekte');
      await assertCompanyContact(conn, task.ref_id, body.actualContact.contactId);
      const actualId = randomUUID();
      const actual = body.actualContact;
      const date = activityDate(actual.occurredAt);
      await conn.execute(`
        INSERT INTO crm_activities (id,ref_type,ref_id,type,subject,result,done,done_at,owner_user_id,created_by)
        VALUES (?,'musteri',?,?,?,?,1,?,?,?)
      `, [actualId, task.ref_id, actual.channel, actual.subject, body.result, date, task.owner_user_id, actor]);
      await conn.execute(`
        INSERT INTO crm_activity_contacts(activity_id,contact_id,channel,topic,occurred_at,source_task_id)
        VALUES(?,?,?,?,?,?)
      `, [actualId, actual.contactId, actual.channel, actual.topic, date, activityId]);
    }

    await conn.execute(
      'INSERT INTO crm_task_outcomes (id, activity_id, actor_user_id, outcome, result, previous_result, previous_due_at, next_due_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [randomUUID(), activityId, actor, body.outcome, body.result, task.result, task.due_at, next],
    );
    await conn.execute(
      'UPDATE crm_activities SET result = ?, done = ?, done_at = IF(?, UTC_TIMESTAMP(), NULL), due_at = COALESCE(?, due_at), waiting_on_customer = ? WHERE id = ?',
      [body.result, completed ? 1 : 0, completed ? 1 : 0, next, !completed && body.waitingOnCustomer ? 1 : 0, activityId],
    );
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}
