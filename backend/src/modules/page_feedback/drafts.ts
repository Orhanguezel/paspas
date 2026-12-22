import type { FastifyReply, FastifyRequest } from 'fastify';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { z } from 'zod';

import { pool } from '@/db/client';
import { createAdminNotification, createUserNotification } from '@/modules/notifications/controller';
import { readCoordinatorReply } from '@/modules/promats_mcp/office';

import { promatsDeskUserId, repoCreatePageFeedbackComment } from './repository';

const idSchema = z.object({ id: z.string().uuid() });
export const draftDecisionSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('approve'), body: z.string().trim().min(1).max(4000) }),
  z.object({ decision: z.literal('reject') }),
]);

type WaitingRow = RowDataPacket & { thread_id: string; office_task_id: string; subject: string };
type DraftRow = RowDataPacket & { threadId: string; subject: string; state: string; body: string | null; createdAt: string };

// Taslağı yalnız kurulumda seçilen kişi görür ve onaylar. Ayar yoksa taslak alınmaz.
export function draftApprover(): string | null {
  return process.env.PASPAS_OFFICE_NOTE_APPROVER?.trim() || null;
}

export function mayApprove(userId: string | null | undefined, approver = draftApprover()): boolean {
  return !!approver && userId === approver;
}

function currentUser(req: FastifyRequest): string | null {
  const user = (req as { user?: { sub?: string; id?: string } }).user;
  return user?.sub ?? user?.id ?? null;
}

export async function trackCoordinatorReply(threadId: string, officeTaskId: string): Promise<void> {
  await pool.query('INSERT IGNORE INTO page_feedback_drafts (thread_id,office_task_id) VALUES (?,?)', [threadId, officeTaskId]);
}

// Bir notun okunamaması diğerlerini durdurmaz. Kapanan veya otuz gündür yanıtsız not sorulmaz.
export async function collectDrafts(onError: (error: unknown, noteId: string) => void, read = readCoordinatorReply): Promise<number> {
  const approver = draftApprover();
  if (!approver) return 0;
  const [rows] = await pool.query<WaitingRow[]>(`SELECT d.thread_id,d.office_task_id,t.subject
    FROM page_feedback_drafts d JOIN page_feedback_threads t ON t.id=d.thread_id
    WHERE d.state='waiting' AND t.status NOT IN ('resolved','closed') AND d.created_at > CURRENT_TIMESTAMP - INTERVAL 30 DAY
    ORDER BY d.checked_at IS NOT NULL, d.checked_at LIMIT 10`);
  let collected = 0;
  for (const row of rows) {
    try {
      await pool.query('UPDATE page_feedback_drafts SET checked_at=CURRENT_TIMESTAMP WHERE thread_id=?', [row.thread_id]);
      const body = await read(row.office_task_id);
      if (!body) continue;
      const [saved] = await pool.query<ResultSetHeader>(
        "UPDATE page_feedback_drafts SET state='draft',body=? WHERE thread_id=? AND state='waiting'", [body, row.thread_id]);
      if (!saved.affectedRows) continue;
      collected += 1;
      await createUserNotification({ userId: approver, type: 'page_feedback', title: 'Yanıt taslağı onayınızı bekliyor', message: row.subject });
    } catch (error) {
      onError(error, row.thread_id);
    }
  }
  return collected;
}

export async function listDrafts(req: FastifyRequest, reply: FastifyReply) {
  reply.header('Cache-Control', 'private, no-store');
  if (!mayApprove(currentUser(req))) return { allowed: false, items: [] };
  try {
    const [items] = await pool.query<DraftRow[]>(`SELECT d.thread_id AS threadId,t.subject,d.state,d.body,d.created_at AS createdAt
      FROM page_feedback_drafts d JOIN page_feedback_threads t ON t.id=d.thread_id
      WHERE t.status NOT IN ('resolved','closed') AND (d.state='draft' OR d.state='waiting' AND d.created_at > CURRENT_TIMESTAMP - INTERVAL 30 DAY)
      ORDER BY d.created_at DESC LIMIT 200`);
    return { allowed: true, items };
  } catch (error) {
    req.log.error({ event: 'page_feedback_drafts_failed', err: error });
    return reply.code(500).send({ error: { message: 'sunucu_hatasi' } });
  }
}

export async function decideDraft(req: FastifyRequest, reply: FastifyReply) {
  const userId = currentUser(req);
  if (!mayApprove(userId)) return reply.code(403).send({ error: { message: 'forbidden' } });
  const params = idSchema.safeParse(req.params);
  const input = draftDecisionSchema.safeParse(req.body);
  if (!params.success || !input.success) return reply.code(400).send({ error: { message: 'gecersiz_istek' } });
  const threadId = params.data.id;
  try {
    // İki eşzamanlı onaydan yalnız biri yorum yazabilir.
    const [claimed] = await pool.query<ResultSetHeader>(
      "UPDATE page_feedback_drafts SET state=?,decided_by_user_id=?,decided_at=CURRENT_TIMESTAMP WHERE thread_id=? AND state='draft'",
      [input.data.decision === 'approve' ? 'approved' : 'rejected', userId, threadId]);
    if (!claimed.affectedRows) return reply.code(409).send({ error: { message: 'taslak_bulunamadi' } });
    if (input.data.decision === 'reject') return { ok: true };
    try {
      const { thread, createdCommentId } = await repoCreatePageFeedbackComment(threadId,
        { body: input.data.body, messageType: 'answer', attachments: [] }, promatsDeskUserId);
      if (!thread || !createdCommentId) throw new Error('comment_not_created');
      await pool.query('UPDATE page_feedback_drafts SET comment_id=? WHERE thread_id=?', [createdCommentId, threadId]);
      await createAdminNotification({ type: 'page_feedback', title: 'Yazılımcı notuna yanıt eklendi', message: thread.subject })
        .catch((error: unknown) => req.log.error({ event: 'page_feedback_draft_notice_failed', err: error, noteId: threadId }));
    } catch (error) {
      await pool.query("UPDATE page_feedback_drafts SET state='draft',decided_by_user_id=NULL,decided_at=NULL WHERE thread_id=? AND comment_id IS NULL", [threadId]);
      throw error;
    }
    return { ok: true };
  } catch (error) {
    req.log.error({ event: 'page_feedback_draft_decision_failed', err: error, noteId: threadId });
    return reply.code(500).send({ error: { message: 'sunucu_hatasi' } });
  }
}

let timer: ReturnType<typeof setInterval> | null = null;
let running = false;

export function startDraftCollector(onError: (error: unknown, noteId?: string) => void, intervalMs = 60_000): void {
  if (process.env.NODE_ENV === 'test' || timer || !draftApprover()) return;
  timer = setInterval(() => {
    if (running) return;
    running = true;
    void collectDrafts(onError).catch((error: unknown) => onError(error)).finally(() => { running = false; });
  }, intervalMs);
}

export function stopDraftCollector(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
