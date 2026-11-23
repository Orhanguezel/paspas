import { randomUUID } from 'node:crypto';
import type { RowDataPacket } from 'mysql2';
import { pool } from '@/db/client';

export async function crmStage(id: string) {
  const [rows] = await pool.execute<RowDataPacket[]>('SELECT * FROM crm_stages WHERE id = ?', [id]);
  return rows[0] ?? null;
}

export async function addCrmStage(pipelineId: string, name: string) {
  const conn = await pool.getConnection();
  const id = randomUUID();
  try {
    await conn.beginTransaction();
    const [pipelines] = await conn.execute<RowDataPacket[]>('SELECT id FROM crm_pipelines WHERE id = ? FOR UPDATE', [pipelineId]);
    if (!pipelines.length) throw new Error('pipeline_bulunamadi');
    const [rows] = await conn.execute<RowDataPacket[]>('SELECT COALESCE(MAX(sort), 0) AS last_sort FROM crm_stages WHERE pipeline_id = ?', [pipelineId]);
    await conn.execute('INSERT INTO crm_stages (id, pipeline_id, name, sort) VALUES (?, ?, ?, ?)', [id, pipelineId, name, Number(rows[0].last_sort) + 10]);
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
  return crmStage(id);
}

export async function renameCrmStage(id: string, name: string) {
  await pool.execute('UPDATE crm_stages SET name = ? WHERE id = ?', [name, id]);
  return crmStage(id);
}
