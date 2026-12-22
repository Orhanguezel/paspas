import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';

import { pool } from '@/db/client';
import { collectDrafts, decideDraft, draftDecisionSchema, listDrafts, mayApprove, trackCoordinatorReply } from '../drafts';
import { repoCreatePageFeedback, repoGetPageFeedback } from '../repository';

describe('taslak yetkisi', () => {
  it('yalnız ayarlı kişi onaylar, ayar yoksa kimse onaylamaz', () => {
    expect(mayApprove('a', 'a')).toBe(true);
    expect(mayApprove('b', 'a')).toBe(false);
    expect(mayApprove(null, 'a')).toBe(false);
    expect(mayApprove('a', null)).toBe(false);
  });
  it('boş yanıt onaylanamaz', () => {
    expect(draftDecisionSchema.safeParse({ decision: 'approve', body: ' ' }).success).toBe(false);
    expect(draftDecisionSchema.safeParse({ decision: 'reject' }).success).toBe(true);
  });
});

describe.if(process.env.RUN_DB_INTEGRATION === '1')('taslak akışı', () => {
  const approver = randomUUID(), other = randomUUID(), previous = process.env.PASPAS_OFFICE_NOTE_APPROVER;
  const threads: string[] = [];
  const log = { error: () => undefined };
  function reply() {
    const state = { status: 200, header: () => state, code: (value: number) => { state.status = value; return state; }, send: (body: unknown) => body };
    return state;
  }
  async function decide(user: string, id: string, body: unknown) {
    const response = reply();
    await decideDraft({ user: { sub: user }, params: { id }, body, log } as unknown as FastifyRequest, response as unknown as FastifyReply);
    return response.status;
  }
  const list = async (user: string) => await listDrafts({ user: { sub: user }, log } as unknown as FastifyRequest,
    reply() as unknown as FastifyReply) as { allowed: boolean; items: { threadId: string; state: string; body: string | null }[] };
  async function note() {
    const { thread } = await repoCreatePageFeedback({ pagePath: '/test', sourceApp: 'paspas', subject: 'Taslak denemesi', body: 'Soru', priority: 'normal', messageType: 'report', attachments: [] }, null);
    threads.push(thread.id);
    const task = randomUUID();
    await trackCoordinatorReply(thread.id, task);
    return { id: thread.id, task };
  }

  beforeAll(async () => {
    process.env.PASPAS_OFFICE_NOTE_APPROVER = approver;
    await pool.query<ResultSetHeader>("INSERT INTO users (id,email,password_hash,full_name) VALUES (?,?,'!disabled','Taslak Deneme')", [approver, `${approver}@test.invalid`]);
  });
  afterAll(async () => {
    if (previous === undefined) delete process.env.PASPAS_OFFICE_NOTE_APPROVER; else process.env.PASPAS_OFFICE_NOTE_APPROVER = previous;
    if (threads.length) await pool.query('DELETE FROM page_feedback_threads WHERE id IN (?)', [threads]);
    await pool.query("DELETE FROM notifications WHERE type='page_feedback' AND message='Taslak denemesi'");
    await pool.query('DELETE FROM users WHERE id=?', [approver]);
  });

  it('taslak yalnız onaylayana görünür, onaylanınca bir kez yorum olur', async () => {
    const first = await note(), broken = await note();
    const errors: string[] = [];
    const read = async (task: string) => {
      if (task === broken.task) throw new Error('erişilemedi');
      return task === first.task ? 'Sorunuzun yanıtı.' : null;
    };
    expect(await collectDrafts((_error, id) => errors.push(id), read)).toBe(1);
    expect(errors).toEqual([broken.id]);
    expect((await repoGetPageFeedback(first.id)).comments).toHaveLength(1);
    expect(await list(other)).toEqual({ allowed: false, items: [] });
    const items = (await list(approver)).items;
    expect(items.find((item) => item.threadId === first.id)).toMatchObject({ state: 'draft', body: 'Sorunuzun yanıtı.' });
    expect(items.find((item) => item.threadId === broken.id)).toMatchObject({ state: 'waiting' });
    const [notices] = await pool.query<RowDataPacket[]>("SELECT user_id FROM notifications WHERE type='page_feedback' AND message='Taslak denemesi'");
    expect(notices.map((row) => row.user_id)).toEqual([approver]);

    expect(await decide(other, first.id, { decision: 'approve', body: 'x' })).toBe(403);
    expect(await decide(approver, broken.id, { decision: 'approve', body: 'x' })).toBe(409);
    const both = await Promise.all([1, 2].map(() => decide(approver, first.id, { decision: 'approve', body: 'Düzeltilmiş yanıt.' })));
    expect(both.sort()).toEqual([200, 409]);
    const comments = (await repoGetPageFeedback(first.id)).comments;
    expect(comments.map((item) => item.body).sort()).toEqual(['Düzeltilmiş yanıt.', 'Soru']);
    expect((await list(approver)).items.some((item) => item.threadId === first.id)).toBe(false);
  });

  it('reddedilen taslak konuşmaya girmez ve yeniden alınmaz', async () => {
    const item = await note();
    const read = async (task: string) => task === item.task ? 'Metin' : null;
    expect(await collectDrafts(() => undefined, read)).toBe(1);
    expect(await decide(approver, item.id, { decision: 'reject' })).toBe(200);
    expect(await collectDrafts(() => undefined, read)).toBe(0);
    expect((await repoGetPageFeedback(item.id)).comments).toHaveLength(1);
  });
});
