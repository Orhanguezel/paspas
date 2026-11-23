import { randomUUID } from 'node:crypto';
import type { RowDataPacket } from 'mysql2';
import { pool } from '@/db/client';

export type TaskOutcome = {
  outcome: 'completed' | 'rescheduled';
  result: string;
  nextDueAt?: string;
  waitingOnCustomer?: boolean;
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
