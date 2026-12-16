import { createHash, randomUUID } from 'node:crypto';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { pool } from '@/db/client';

type Stage = RowDataPacket & {
  id: string; pipeline_id: string; name: string; probability: number;
  is_won: number; is_lost: number; is_postponed: number; archived_at: string | null; used_at: string | null;
};
type Deal = RowDataPacket & { id: string; status: string };
const isStandard = (stage: Stage) => !stage.is_won && !stage.is_lost && !stage.is_postponed;

async function inspect(connection: PoolConnection, id: string, targetId: string | null, lock: boolean) {
  const [[source]] = await connection.execute<Stage[]>('SELECT * FROM crm_stages WHERE id=?', [id]);
  if (!source) throw new Error('asama_bulunamadi');
  if (lock) await connection.execute('SELECT id FROM crm_pipelines WHERE id=? FOR UPDATE', [source.pipeline_id]);
  const [stages] = await connection.execute<Stage[]>(
    'SELECT * FROM crm_stages WHERE pipeline_id=? ORDER BY id' + (lock ? ' FOR UPDATE' : ''), [source.pipeline_id],
  );
  const stage = stages.find(item => item.id === id);
  if (!stage) throw new Error('asama_bulunamadi');
  const targets = stages.filter(item => item.id !== id && !item.archived_at && isStandard(item));
  const target = targets.find(item => item.id === targetId);
  const [deals] = await connection.execute<Deal[]>(
    'SELECT id,status FROM crm_deals WHERE pipeline_id=? AND stage_id=? ORDER BY id' + (lock ? ' FOR UPDATE' : ''), [stage.pipeline_id, id],
  );
  const moves = deals.filter(item => item.status === 'open' || item.status === 'on_hold');
  const [[history]] = await connection.execute<RowDataPacket[]>(`
    SELECT EXISTS (SELECT 1 FROM crm_automation_events WHERE trigger_type='stage_changed'
      AND (payload->>'$.fromStageId'=? OR payload->>'$.toStageId'=?))
      OR EXISTS (SELECT 1 FROM admin_audit_logs WHERE resource='deals'
      AND (payload->>'$.before.stage_id'=? OR payload->>'$.after.stage_id'=?)) AS used,
      (SELECT l.id FROM crm_stage_lifecycle l WHERE l.stage_id=? ORDER BY l.created_at DESC,l.id DESC LIMIT 1) AS revision
  `, [id,id,id,id,id]);
  const used = Boolean(stage.used_at || deals.length || history.used);
  const action = stage.archived_at ? 'restore' : used ? 'archive' : 'delete';
  const blocked = !isStandard(stage) ? 'sistem_asamasi'
    : action !== 'restore' && !targets.length ? 'son_aktif_asama'
    : null;
  const token = createHash('sha256').update(JSON.stringify([
    stage.id, stage.name, stage.archived_at, stage.used_at, history.revision, action, blocked, deals.map(item => [item.id,item.status]),
    target && [target.id,target.name,target.probability],
  ])).digest('hex');
  return { stage, target, targets, moves, action, blocked, token, historicalCount: deals.length - moves.length };
}

export async function previewStageLifecycle(id: string, targetId: string | null) {
  const connection = await pool.getConnection();
  try {
    const result = await inspect(connection, id, targetId, false);
    return {
      action: result.action,
      blocked: result.blocked,
      token: result.token,
      affectedCount: result.moves.length,
      historicalCount: result.historicalCount,
      targets: result.targets.map(item => ({id:item.id,name:item.name})),
    };
  } finally { connection.release(); }
}

export async function applyStageLifecycle(id: string, targetId: string | null, token: string, actorId: string | null) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await inspect(connection, id, targetId, true);
    if (result.token !== token) throw new Error('asama_onizleme_degisti');
    if (result.blocked) throw new Error(result.blocked);
    if (result.action === 'archive' && result.moves.length && !result.target) throw new Error('hedef_asama_gerekli');
    if (targetId && (!result.target || result.action !== 'archive' || !result.moves.length)) throw new Error('gecersiz_hedef_asama');

    const movedIds = result.target ? result.moves.map(item => item.id) : [];
    if (result.target) {
      await connection.query(
        'UPDATE crm_deals SET stage_id=?, probability=? WHERE id IN (?)',
        [result.target.id, result.target.probability, movedIds],
      );
      await connection.execute('UPDATE crm_stages SET used_at=COALESCE(used_at, UTC_TIMESTAMP(6)) WHERE id=?', [result.target.id]);
    }

    if (result.action === 'delete') await connection.execute('DELETE FROM crm_stages WHERE id=?', [id]);
    else if (result.action === 'restore') await connection.execute('UPDATE crm_stages SET archived_at=NULL WHERE id=?', [id]);
    else await connection.execute('UPDATE crm_stages SET archived_at=UTC_TIMESTAMP(6), used_at=COALESCE(used_at,UTC_TIMESTAMP(6)) WHERE id=?', [id]);

    await connection.execute(`
      INSERT INTO crm_stage_lifecycle(id,stage_id,actor_user_id,action,source_snapshot,target_snapshot,moved_deal_ids)
      VALUES(?,?,?,?,?,?,?)
    `, [randomUUID(), id, actorId, result.action, JSON.stringify(result.stage), result.target ? JSON.stringify(result.target) : null, JSON.stringify(movedIds)]);
    await connection.commit();
    return { action: result.action, movedCount: movedIds.length };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }
}
