import { createHash, randomUUID } from 'node:crypto';
import type { RowDataPacket } from 'mysql2';
import { pool } from '@/db/client';
import type { z } from 'zod';
import { activityDate, assertCompanyContact } from './contact-plans';
import type { taskOutcomeSchema } from './validation';

export type TaskOutcome = z.infer<typeof taskOutcomeSchema>;

export const taskDateValue = (value: string) =>
  value.length === 10 ? value + ' 00:00:00' : activityDate(value);

export async function taskOutcomes(activityId: string) {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT id, outcome, kept_open, result, previous_result, previous_due_at, next_due_at, previous_due_date_only, next_due_date_only, occurred_at, created_at
     FROM crm_task_outcomes WHERE activity_id = ? ORDER BY created_at DESC, id DESC`, [activityId],
  );
  return rows;
}

export async function recordTaskOutcome(activityId: string, actor: string | null, body: TaskOutcome, ownOnly = false) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[task]] = await conn.execute<RowDataPacket[]>('SELECT * FROM crm_activities WHERE id = ? AND type = ? FOR UPDATE', [activityId, 'task']);
    if (!task) throw new Error('aktivite_bulunamadi');
    if (ownOnly && (!actor || task.owner_user_id !== actor)) throw new Error('forbidden');

    const outcomeId = body.requestId ?? randomUUID();
    const hash = createHash('sha256').update(JSON.stringify(body)).digest('hex');
    if (body.requestId) {
      const [[existing]] = await conn.execute<RowDataPacket[]>(
        'SELECT activity_id, actor_user_id, request_hash FROM crm_task_outcomes WHERE id=?', [outcomeId],
      );
      if (existing) {
        if (existing.activity_id !== activityId || existing.actor_user_id !== actor || existing.request_hash !== hash) {
          throw new Error('gorev_istegi_cakismasi');
        }
        await conn.commit();
        return;
      }
    }
    if (task.done || task.task_resolution === 'cancelled') throw new Error('gorev_zaten_tamamlandi');

    const rescheduled = body.outcome === 'rescheduled';
    const previousDateOnly = task.due_date_only ?? Number(!task.planned_start_at && String(task.due_at).endsWith('00:00:00'));
    const keptOpen = 'keepOpen' in body && body.keepOpen === true;
    const completed = !keptOpen && (body.outcome === 'completed' || body.outcome === 'no_response');
    const actual = 'actualContact' in body ? body.actualContact : undefined;
    const following = 'nextTask' in body ? body.nextTask : undefined;
    const occurredAt = actual?.occurredAt ?? ('occurredAt' in body ? body.occurredAt : undefined);
    if (body.outcome === 'completed' && body.requestId && !occurredAt) throw new Error('gerceklesme_tarihi_gerekli');
    const occurred = occurredAt ? taskDateValue(occurredAt) : null;
    if (occurredAt && Date.parse(occurredAt) > Date.now()) throw new Error('temas_tarihi_gelecekte');
    const nextDate = rescheduled ? body.nextDueAt : following?.dueAt;
    const next = nextDate ? taskDateValue(nextDate) : null;
    const [[deal]] = task.ref_type === 'firsat'
      ? await conn.execute<RowDataPacket[]>('SELECT musteri_id FROM crm_deals WHERE id=?', [task.ref_id])
      : [[]];
    const companyId = task.ref_type === 'musteri' ? task.ref_id : deal?.musteri_id;
    const [[plan]] = await conn.execute<RowDataPacket[]>(
      'SELECT activity_id FROM crm_activity_contacts WHERE activity_id=?', [activityId],
    );
    // Older callers relied on a known contact plan requiring a contact on completion.
    if (body.outcome === 'completed' && plan && !actual && !body.requestId) throw new Error('gercek_temas_gerekli');

    if (actual) {
      if (!companyId) throw new Error('gecersiz_temas_plani');
      await assertCompanyContact(conn, companyId, actual.contactId);
      const actualId = randomUUID();
      await conn.execute(`
        INSERT INTO crm_activities (id,ref_type,ref_id,type,subject,body,result,done,done_at,owner_user_id,created_by)
        VALUES (?,?,?,?,?,?,?,1,?,?,?)
      `, [actualId, task.ref_type, task.ref_id, actual.channel, actual.subject, actual.details || null, body.result, occurred, task.owner_user_id, actor]);
      await conn.execute(`
        INSERT INTO crm_activity_contacts(activity_id,contact_id,channel,topic,occurred_at,source_task_id,interaction_kind)
        VALUES(?,?,?,?,?,?,?)
      `, [actualId, actual.contactId, actual.channel, actual.topic, occurred, activityId, body.outcome === 'no_response' ? 'attempt' : 'contact']);
    }

    if (following) {
      if ((following.channel || following.contactId) && !companyId) throw new Error('gecersiz_temas_plani');
      if (companyId) await assertCompanyContact(conn, companyId, following.contactId ?? null);
      const newId = randomUUID();
      await conn.execute(`
        INSERT INTO crm_activities (id,ref_type,ref_id,type,subject,due_at,due_date_only,owner_user_id,created_by,waiting_on_customer)
        VALUES (?,?,?,'task',?,?,?,?,?,?)
      `, [newId, task.ref_type, task.ref_id, following.subject, next, nextDate?.length === 10 ? 1 : 0,
        task.owner_user_id, actor, following.waitingOnCustomer ? 1 : 0]);
      if (following.channel || following.contactId) {
        await conn.execute('INSERT INTO crm_activity_contacts(activity_id,contact_id,channel) VALUES (?,?,?)',
          [newId, following.contactId ?? null, following.channel ?? null]);
      }
    }

    await conn.execute(`
      INSERT INTO crm_task_outcomes (id, activity_id, actor_user_id, outcome, result, previous_result, previous_due_at, next_due_at, previous_due_date_only, next_due_date_only, occurred_at, request_hash, kept_open)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [outcomeId, activityId, actor, body.outcome, body.result, task.result, task.due_at, next, previousDateOnly, Number(nextDate?.length === 10), occurred, hash, Number(keptOpen)]);

    if (rescheduled) {
      await conn.execute(`
        UPDATE crm_activities SET result=COALESCE(NULLIF(?,''),result), due_at=?, due_date_only=?, waiting_on_customer=? WHERE id=?
      `, [body.result, next, body.nextDueAt.length === 10 ? 1 : 0, body.waitingOnCustomer === undefined ? task.waiting_on_customer : Number(body.waitingOnCustomer), activityId]);
    } else if (keptOpen) {
      await conn.execute('UPDATE crm_activities SET result=? WHERE id=?', [body.result, activityId]);
    } else {
      await conn.execute(`
        UPDATE crm_activities SET result=COALESCE(NULLIF(?,''),result), done=?, done_at=IF(?, UTC_TIMESTAMP(), NULL),
          task_resolution=?, waiting_on_customer=0 WHERE id=?
      `, [body.result, Number(completed), Number(completed), body.outcome, activityId]);
    }
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}
