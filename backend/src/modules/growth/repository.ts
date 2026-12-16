import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { pool } from "@/db/client";
import { growthProviders, type GrowthMeasurement } from "./measure";

/** Büyüme günlüğü tabloları (migration 286). Görev kapanış notu günlüğe `task_id` ile düşer; yeniden açılınca silinir. */
async function withTransaction<T>(work: (connection: PoolConnection) => Promise<T>): Promise<T> {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

const day = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v ?? "")).slice(0, 10);
const stamp = (v: unknown) => (v == null ? null : v instanceof Date ? v.toISOString() : String(v));
const parseJson = (v: unknown) => { if (v == null || typeof v === "object") return v ?? null; try { return JSON.parse(String(v)); } catch { return null; } };
export const istanbulToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());

const measurementRow = (r: any, withData: boolean) => ({
  id: r.id, measuredOn: day(r.measured_on), periodStart: day(r.period_start), periodEnd: day(r.period_end),
  clicks: r.clicks, impressions: r.impressions, avgPosition: r.avg_position == null ? null : Number(r.avg_position),
  prevClicks: r.prev_clicks, prevImpressions: r.prev_impressions, pagesWithImpressions: r.pages_with_impressions,
  indexedUrls: r.indexed_urls, priorityIndexed: r.priority_indexed, priorityTotal: r.priority_total,
  googleVisitors: r.google_visitors, summary: r.summary ?? "", source: r.source, updatedAt: stamp(r.updated_at),
  data: withData ? parseJson(r.data) : undefined,
});

export async function loadGrowth() {
  const [[targets], [measurements], [journal], [tasks]] = await Promise.all([
    pool.query<RowDataPacket[]>("SELECT * FROM promats_growth_targets ORDER BY target_date"),
    pool.query<RowDataPacket[]>("SELECT id,measured_on,period_start,period_end,clicks,impressions,avg_position,prev_clicks,prev_impressions,pages_with_impressions,indexed_urls,priority_indexed,priority_total,google_visitors,summary,source,updated_at,IF(measured_on=(SELECT MAX(measured_on) FROM promats_growth_measurements),data,NULL) AS data FROM promats_growth_measurements ORDER BY measured_on DESC"),
    pool.query<RowDataPacket[]>("SELECT * FROM promats_growth_journal ORDER BY entry_date DESC, id DESC"),
    pool.query<RowDataPacket[]>("SELECT * FROM promats_growth_tasks ORDER BY due_date, id"),
  ]);
  return {
    today: istanbulToday(),
    providers: growthProviders(),
    targets: (targets as any[]).map((t) => ({ id: t.id, targetDate: day(t.target_date), indexedUrls: t.indexed_urls, impressionsPerDay: t.impressions_per_day, clicksPerDay: t.clicks_per_day, label: t.label ?? "" })),
    // Grafik ve öncelikli sayfa tablosu yalnız son ölçümün verisinden; eskiler özet satırı.
    measurements: (measurements as any[]).map((m, i) => measurementRow(m, i === 0)),
    journal: (journal as any[]).map((j) => ({ id: j.id, entryDate: day(j.entry_date), kind: j.kind, title: j.title, body: j.body ?? "", taskId: j.task_id, author: j.author ?? "" })),
    tasks: (tasks as any[]).map((t) => ({ id: t.id, dueDate: day(t.due_date), title: t.title, detail: t.detail ?? "", owner: t.owner, status: t.status, doneAt: stamp(t.done_at), doneNote: t.done_note ?? "" })),
  };
}

export async function getMeasurement(id: number) {
  const [rows] = await pool.query<any[]>("SELECT * FROM promats_growth_measurements WHERE id = ?", [id]);
  return (rows as any[])[0] ? measurementRow((rows as any[])[0], true) : null;
}

/** Aynı gün yeniden ölçüm sayıları ve veriyi tazeler; elle yazılmış yorum korunur. */
export async function saveMeasurement(m: GrowthMeasurement, source: "panel" | "betik") {
  await pool.query(
    `INSERT INTO promats_growth_measurements
       (measured_on, period_start, period_end, clicks, impressions, avg_position, prev_clicks, prev_impressions,
        pages_with_impressions, indexed_urls, priority_indexed, priority_total, google_visitors, data, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE period_start = VALUES(period_start), period_end = VALUES(period_end), clicks = VALUES(clicks),
       impressions = VALUES(impressions), avg_position = VALUES(avg_position), prev_clicks = VALUES(prev_clicks),
       prev_impressions = VALUES(prev_impressions), pages_with_impressions = VALUES(pages_with_impressions),
       indexed_urls = VALUES(indexed_urls), priority_indexed = VALUES(priority_indexed), priority_total = VALUES(priority_total),
       google_visitors = VALUES(google_visitors), data = VALUES(data), source = VALUES(source)`,
    [m.measuredOn, m.periodStart, m.periodEnd, m.clicks, m.impressions, m.avgPosition == null ? null : m.avgPosition.toFixed(2),
      m.prevClicks, m.prevImpressions, m.pagesWithImpressions, m.indexedUrls, m.priorityIndexed, m.priorityTotal,
      m.googleVisitors, JSON.stringify(m.data), source]);
}

export async function updateMeasurementSummary(id: number, summary: string) {
  await pool.query("UPDATE promats_growth_measurements SET summary = ? WHERE id = ?", [summary || null, id]);
}

export type JournalInput = { entryDate: string; kind: string; title: string; body?: string | null };
export async function insertJournal(j: JournalInput, author: string, taskId: number | null = null, conn: typeof pool | PoolConnection = pool) {
  await conn.query("INSERT INTO promats_growth_journal (entry_date, kind, title, body, task_id, author) VALUES (?, ?, ?, ?, ?, ?)",
    [j.entryDate, j.kind, j.title, j.body || null, taskId, author]);
}
export async function updateJournal(id: number, j: JournalInput) {
  await pool.query("UPDATE promats_growth_journal SET entry_date = ?, kind = ?, title = ?, body = ? WHERE id = ?", [j.entryDate, j.kind, j.title, j.body || null, id]);
}
export async function deleteJournal(id: number) {
  await pool.query("DELETE FROM promats_growth_journal WHERE id = ?", [id]);
}

export type TaskInput = { dueDate: string; title: string; detail?: string | null; owner: string };
export async function insertTask(t: TaskInput) {
  await pool.query("INSERT INTO promats_growth_tasks (due_date, title, detail, owner) VALUES (?, ?, ?, ?)", [t.dueDate, t.title, t.detail || null, t.owner]);
}
export async function updateTask(id: number, t: TaskInput) {
  await pool.query("UPDATE promats_growth_tasks SET due_date = ?, title = ?, detail = ?, owner = ? WHERE id = ?", [t.dueDate, t.title, t.detail || null, t.owner, id]);
}
export async function deleteTask(id: number) {
  return withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>("SELECT id FROM promats_growth_tasks WHERE id = ? FOR UPDATE", [id]);
    if (!rows.length) return false;
    await conn.query("DELETE FROM promats_growth_journal WHERE task_id = ?", [id]);
    await conn.query("DELETE FROM promats_growth_tasks WHERE id = ?", [id]);
    return true;
  });
}

export async function setTaskStatus(id: number, status: "acik" | "yapildi" | "iptal", note: string, author: string) {
  return withTransaction(async (conn) => {
    const [[task]] = await conn.query<RowDataPacket[]>(
      "SELECT title, status, done_note FROM promats_growth_tasks WHERE id = ? FOR UPDATE", [id],
    );
    if (!task) return false;
    if (task.status === status && String(task.done_note ?? "") === note) return true;
    await conn.query("DELETE FROM promats_growth_journal WHERE task_id = ?", [id]);
    if (status === "acik") {
      await conn.query("UPDATE promats_growth_tasks SET status = 'acik', done_at = NULL, done_note = NULL WHERE id = ?", [id]);
    } else {
      await conn.query("UPDATE promats_growth_tasks SET status = ?, done_at = CURRENT_TIMESTAMP(3), done_note = ? WHERE id = ?", [status, note || null, id]);
      if (status === "yapildi") {
        await insertJournal({ entryDate: istanbulToday(), kind: "yapildi", title: String(task.title).slice(0, 200), body: note }, author, id, conn);
      }
    }
    return true;
  });
}

export type TargetInput = { targetDate: string; indexedUrls: number; impressionsPerDay: number; clicksPerDay: number; label?: string };
export async function saveTarget(target: TargetInput) {
  await pool.query(
    `INSERT INTO promats_growth_targets (target_date, indexed_urls, impressions_per_day, clicks_per_day, label)
     VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE indexed_urls = VALUES(indexed_urls),
     impressions_per_day = VALUES(impressions_per_day), clicks_per_day = VALUES(clicks_per_day), label = VALUES(label)`,
    [target.targetDate, target.indexedUrls, target.impressionsPerDay, target.clicksPerDay, target.label || null],
  );
}
