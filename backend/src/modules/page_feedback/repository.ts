import { randomUUID } from 'node:crypto';

import { and, desc, eq, inArray, notInArray, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';

import { db } from '@/db/client';
import { users } from '@/modules/auth/schema';

import { pageFeedbackComments, pageFeedbackThreads } from './schema';
import type { PageFeedbackCommentRow, PageFeedbackThreadRow } from './schema';
import type {
  CreatePageFeedbackBody,
  CreatePageFeedbackCommentBody,
  ListPageFeedbackQuery,
  UpdatePageFeedbackBody,
} from './validation';

async function resolveUserName(userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const rows = await db
    .select({ fullName: users.full_name, email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const user = rows[0];
  if (!user) return null;
  return user.fullName?.trim() || user.email?.trim() || null;
}

const t = pageFeedbackThreads;
const c = pageFeedbackComments;
const terminal = ['resolved', 'closed'];
export const promatsDeskUserId = 'cbb8454c-c1be-4f69-8b01-8ae638c09958';

const lastAuthor = sql<string>`(SELECT fc.created_by_user_id FROM page_feedback_comments fc
  WHERE fc.thread_id = ${t.id} AND fc.message_type <> 'system'
  ORDER BY fc.created_at DESC, fc.id DESC LIMIT 1)`;
const lastActivity = sql`GREATEST(${t.last_comment_at}, ${t.updated_at})`;
const lastSolution = sql`(SELECT MAX(fc.created_at) FROM page_feedback_comments fc
  WHERE fc.thread_id = ${t.id} AND fc.message_type = 'solution')`;
const contains = (column: SQL, search: string) => sql`INSTR(${column}, ${search}) > 0`;

export async function repoListLastAuthors() {
  return db.selectDistinct({
    userId: users.id,
    name: sql<string>`COALESCE(NULLIF(TRIM(${users.full_name}), ''), ${users.email})`,
  }).from(t).innerJoin(users, eq(users.id, lastAuthor))
    .orderBy(sql`COALESCE(NULLIF(TRIM(${users.full_name}), ''), ${users.email})`, users.id);
}

function buildWhere(query: ListPageFeedbackQuery, userId: string | null): SQL | undefined {
  const conditions: SQL[] = [];
  if (query.pagePath) conditions.push(eq(t.page_path, query.pagePath));
  if (query.status) conditions.push(eq(t.status, query.status));
  if (query.sourceApp) conditions.push(eq(t.source_app, query.sourceApp));
  if (query.activeOnly || query.needsDeveloper) conditions.push(notInArray(t.status, terminal));
  if (query.pagePathContains) conditions.push(contains(sql`${t.page_path}`, query.pagePathContains));
  if (query.assignedToUserId) conditions.push(eq(t.assigned_to_user_id, query.assignedToUserId));
  if (query.lastAuthorUserId) conditions.push(eq(lastAuthor, query.lastAuthorUserId));
  if (query.needsDeveloper) {
    conditions.push(sql`${lastAuthor} NOT IN (${userId ?? promatsDeskUserId}, ${promatsDeskUserId})`);
  }
  if (query.watching) conditions.push(sql`EXISTS (SELECT 1 FROM page_feedback_watchers w
    WHERE w.thread_id = ${t.id} AND w.user_id = ${userId})`);
  if (query.last24Hours) conditions.push(sql`${lastActivity} >= CURRENT_TIMESTAMP - INTERVAL 1 DAY`);
  if (query.phase === 'completed') conditions.push(inArray(t.status, terminal));
  if (query.actionParty || (query.phase && query.phase !== 'completed')) {
    const latest = (column: 'party' | 'work_phase') => sql`(SELECT ${sql.identifier(column)} FROM page_feedback_actions a
      WHERE a.thread_id = ${t.id} ORDER BY a.created_at DESC, a.id DESC LIMIT 1)`;
    if (query.actionParty) conditions.push(query.actionParty === 'unclassified'
      ? sql`${latest('party')} IS NULL` : eq(latest('party'), query.actionParty));
    if (query.phase && query.phase !== 'completed') {
      conditions.push(notInArray(t.status, terminal));
      conditions.push(query.phase === 'unclassified'
        ? sql`${latest('work_phase')} IS NULL` : eq(latest('work_phase'), query.phase));
    }
  }
  if (query.solutionsOnly) conditions.push(sql`${lastSolution} IS NOT NULL`);
  if (query.q) {
    const commentScope = query.solutionsOnly ? sql`AND fc.message_type = 'solution'` : sql``;
    conditions.push(sql`(${contains(sql`${t.subject}`, query.q)} OR ${contains(sql`${t.page_title}`, query.q)}
      OR ${contains(sql`${t.page_path}`, query.q)} OR ${contains(sql`${t.id}`, query.q)}
      OR EXISTS (SELECT 1 FROM page_feedback_comments fc WHERE fc.thread_id = ${t.id} ${commentScope}
        AND ${contains(sql`fc.body`, query.q)}))`);
  }
  return and(...conditions);
}

export async function repoListPageFeedback(query: ListPageFeedbackQuery, userId: string | null = null): Promise<{
  items: PageFeedbackThreadRow[];
  comments: PageFeedbackCommentRow[];
  total: number;
}> {
  const where = buildWhere(query, userId);
  const sort = query.sort === 'last_solution' ? lastSolution : query.sort === 'last_activity' ? lastActivity : t.last_comment_at;
  const [items, counts] = await Promise.all([
    db
      .select()
      .from(pageFeedbackThreads)
      .where(where)
      .orderBy(desc(sort), desc(t.created_at), desc(t.id))
      .limit(query.limit)
      .offset(query.offset),
    db.select({ count: sql<number>`count(*)` }).from(pageFeedbackThreads).where(where),
  ]);

  const ids = items.map((item) => item.id);
  const comments = ids.length
    ? await db
        .select()
        .from(pageFeedbackComments)
        .where(inArray(pageFeedbackComments.thread_id, ids))
        .orderBy(c.created_at, c.id)
    : [];

  return { items, comments, total: Number(counts[0]?.count ?? 0) };
}

export async function repoGetPageFeedback(id: string): Promise<{
  thread: PageFeedbackThreadRow | null;
  comments: PageFeedbackCommentRow[];
}> {
  const rows = await db.select().from(pageFeedbackThreads).where(eq(pageFeedbackThreads.id, id)).limit(1);
  const thread = rows[0] ?? null;
  if (!thread) return { thread: null, comments: [] };

  const comments = await db
    .select()
    .from(pageFeedbackComments)
    .where(eq(pageFeedbackComments.thread_id, id))
    .orderBy(c.created_at, c.id);

  return { thread, comments };
}

export async function repoCreatePageFeedback(
  body: CreatePageFeedbackBody,
  userId: string | null,
): Promise<{ thread: PageFeedbackThreadRow; comments: PageFeedbackCommentRow[]; createdCommentId: string }> {
  const threadId = randomUUID();
  const commentId = randomUUID();
  const userName = await resolveUserName(userId);

  await db.insert(pageFeedbackThreads).values({
    id: threadId,
    page_path: body.pagePath,
    page_title: body.pageTitle || null,
    source_app: body.sourceApp,
    subject: body.subject,
    priority: body.priority,
    created_by_user_id: userId,
    created_by_name: userName,
  });

  await db.insert(pageFeedbackComments).values({
    id: commentId,
    thread_id: threadId,
    message_type: body.messageType,
    body: body.body,
    attachments: body.attachments,
    created_by_user_id: userId,
    created_by_name: userName,
  });

  return {
    ...(await repoGetPageFeedback(threadId)),
    createdCommentId: commentId,
  } as { thread: PageFeedbackThreadRow; comments: PageFeedbackCommentRow[]; createdCommentId: string };
}

export async function repoCreatePageFeedbackComment(
  threadId: string,
  body: CreatePageFeedbackCommentBody,
  userId: string | null,
): Promise<{ thread: PageFeedbackThreadRow | null; comments: PageFeedbackCommentRow[]; createdCommentId?: string }> {
  const existing = await repoGetPageFeedback(threadId);
  if (!existing.thread) return { thread: null, comments: [] };

  const commentId = randomUUID();
  const userName = body.authorName ?? await resolveUserName(userId);
  await db.insert(pageFeedbackComments).values({
    id: commentId,
    thread_id: threadId,
    message_type: body.messageType,
    body: body.body,
    attachments: body.attachments,
    created_by_user_id: userId,
    created_by_name: userName,
  });

  await db
    .update(pageFeedbackThreads)
    .set({
      status: body.messageType === 'question'
        ? 'needs_info'
        : body.messageType === 'solution'
          ? 'planned'
          : existing.thread.status === 'resolved' || existing.thread.status === 'closed'
            ? 'open'
            : existing.thread.status,
      last_comment_at: sql`CURRENT_TIMESTAMP` as any,
      updated_at: sql`CURRENT_TIMESTAMP` as any,
    })
    .where(eq(pageFeedbackThreads.id, threadId));

  return { ...(await repoGetPageFeedback(threadId)), createdCommentId: commentId };
}

export async function repoUpdatePageFeedback(
  id: string,
  body: UpdatePageFeedbackBody,
): Promise<{ thread: PageFeedbackThreadRow | null; comments: PageFeedbackCommentRow[] }> {
  const patch: Partial<typeof pageFeedbackThreads.$inferInsert> = {};
  if (body.status !== undefined) patch.status = body.status;
  if (body.priority !== undefined) patch.priority = body.priority;
  if (body.assignedToUserId !== undefined) patch.assigned_to_user_id = body.assignedToUserId || null;
  patch.updated_at = sql`CURRENT_TIMESTAMP` as any;

  await db.update(pageFeedbackThreads).set(patch).where(eq(pageFeedbackThreads.id, id));
  return repoGetPageFeedback(id);
}
