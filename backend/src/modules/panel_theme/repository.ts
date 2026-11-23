import { createHash, randomUUID } from 'node:crypto';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import { pool } from '@/db/client';
import { createPanelCatalog, INITIAL_PANEL_REVISION, parsePanelCatalog, stablePanelJson, type PanelCatalog } from '@/common/panel-theme/admin-theme';

const fail = (message: string, statusCode: number): never => { throw Object.assign(new Error(message), { statusCode }); };
const parse = (raw: unknown): PanelCatalog => {
  const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
  return parsePanelCatalog(data) ?? fail('panel_theme_stored_invalid', 503);
};
/** One server-owned installation scope. No client supplied tenant/installation selector. */
export function panelThemeRepository(database: Pool = pool, scope = 'panel') {
  return {
    async get(): Promise<PanelCatalog> {
      const [rows] = await database.query<RowDataPacket[]>('SELECT catalog_json FROM admin_theme_state WHERE scope_key=?', [scope]);
      return rows[0] ? parse(rows[0].catalog_json) : createPanelCatalog();
    },
    async history() {
      const [rows] = await database.query<RowDataPacket[]>('SELECT revision,parent_revision,actor_id,operation,created_at FROM admin_theme_revision WHERE scope_key=? ORDER BY created_at DESC,revision DESC LIMIT 50', [scope]);
      if (!rows.some((row) => row.revision === INITIAL_PANEL_REVISION) && rows.length < 50) {
        rows.push({ revision: INITIAL_PANEL_REVISION, parent_revision: '', actor_id: null, operation: 'initial', created_at: null });
      }
      return rows;
    },
    async version(revision: string): Promise<PanelCatalog> {
      if (revision === INITIAL_PANEL_REVISION) return createPanelCatalog();
      const [rows] = await database.query<RowDataPacket[]>('SELECT catalog_json FROM admin_theme_revision WHERE scope_key=? AND revision=?', [scope, revision]);
      return rows[0] ? parse(rows[0].catalog_json) : fail('panel_theme_revision_missing', 404);
    },
    async save(catalog: PanelCatalog, actor: string, operationId: string, operation = 'save', validateCurrent?: (before: PanelCatalog) => void): Promise<PanelCatalog> {
      const connection = await database.getConnection();
      const hash = createHash('sha256').update(stablePanelJson(catalog)).digest('hex');
      try {
        await connection.beginTransaction();
        await connection.query('INSERT IGNORE INTO admin_theme_state (scope_key,revision,catalog_json,updated_by) VALUES (?,?,?,?)', [scope, INITIAL_PANEL_REVISION, JSON.stringify(createPanelCatalog()), actor]);
        const [states] = await connection.query<RowDataPacket[]>('SELECT revision,catalog_json FROM admin_theme_state WHERE scope_key=? FOR UPDATE', [scope]);
        const [previous] = await connection.query<RowDataPacket[]>('SELECT catalog_json,payload_hash,actor_id,operation FROM admin_theme_revision WHERE scope_key=? AND operation_id=?', [scope, operationId]);
        if (previous[0]) {
          if (previous[0].payload_hash !== hash || previous[0].actor_id !== actor || previous[0].operation !== operation) fail('panel_theme_operation_conflict', 409);
          await connection.commit(); return parse(previous[0].catalog_json);
        }
        if (states[0]?.revision !== catalog.revision) fail('panel_theme_revision_conflict', 409);
        validateCurrent?.(parse(states[0].catalog_json));
        const saved: PanelCatalog = { ...catalog, revision: randomUUID() };
        const json = JSON.stringify(saved);
        await connection.query('INSERT INTO admin_theme_revision (scope_key,revision,parent_revision,operation_id,payload_hash,catalog_json,actor_id,operation) VALUES (?,?,?,?,?,?,?,?)', [scope, saved.revision, catalog.revision, operationId, hash, json, actor, operation]);
        await connection.query('UPDATE admin_theme_state SET revision=?,catalog_json=?,updated_by=?,updated_at=CURRENT_TIMESTAMP(3) WHERE scope_key=?', [saved.revision, json, actor, scope]);
        await connection.commit(); return saved;
      } catch (err) { await connection.rollback(); throw err; }
      finally { connection.release(); }
    },
  };
}
export type PanelThemeRepository = ReturnType<typeof panelThemeRepository>;
