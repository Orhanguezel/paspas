import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';

import { makeAdminPermissionGuard, resolveRolePermissionKeys } from '@/common/middleware/permissions';
import { pool } from '@/db/client';
import { writeCrmAudit } from './audit';
import { crmScope } from './scope';
import { taskDateOnly, taskNeedsClarification } from './activities.repository';
import { taskDateValue } from './task-outcomes.repository';
import { taskDateSchema } from './validation';

type Row = RowDataPacket & Record<string, unknown>;
const paramsSchema = z.object({ id: z.string().guid(), stepId: z.string().guid().optional() });
const title = z.string().trim().min(1).max(255);
const detailsPatch = z.object({
  subject: title.optional(),
  body: z.string().trim().max(5000).nullable().optional(),
  ownerUserId: z.string().guid().nullable().optional(),
  dueAt: taskDateSchema.nullable().optional(),
}).strict().refine(value => Object.keys(value).length > 0);
const stepCreate = z.object({ id: z.string().guid(), title }).strict();
const stepPatch = z.object({ title: title.optional(), completed: z.boolean().optional() })
  .strict().refine(value => Object.keys(value).length > 0);

class TaskError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new TaskError(400, 'gecersiz_istek');
  return result.data;
}

async function handle(reply: FastifyReply, work: () => Promise<unknown>) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof TaskError) return reply.code(error.status).send({ error: { message: error.message } });
    throw error;
  }
}

async function assignableRoles() {
  const roles = ['admin', 'sevkiyatci', 'operator', 'satin_almaci'] as const;
  const permissions = await Promise.all(roles.map(resolveRolePermissionKeys));
  return roles.filter((_, index) => permissions[index].includes('admin.crm_aktiviteler.view'));
}

async function withTask<T>(req: FastifyRequest, id: string, work: (conn: PoolConnection, task: Row) => Promise<T>) {
  const scope = crmScope(req);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.execute<Row[]>(
      'SELECT id, owner_user_id, subject, original_subject, done, task_resolution FROM crm_activities WHERE id = ? AND type = ? FOR UPDATE', [id, 'task'],
    );
    const task = rows[0];
    if (!task) throw new TaskError(404, 'gorev_bulunamadi');
    if (!scope.isTeam && (!scope.userId || task.owner_user_id !== scope.userId)) throw new TaskError(403, 'forbidden');

    const result = await work(conn, task);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

export function registerTaskDetails(app: FastifyInstance) {
  const preHandler = makeAdminPermissionGuard('admin.crm_aktiviteler');
  const root = '/crm/aktiviteler/:id/gorev';

  app.get('/crm/gorev-sorumlulari', { preHandler }, async (req, reply) => handle(reply, async () => {
    if (!crmScope(req).isTeam) throw new TaskError(403, 'forbidden');
    const roles = await assignableRoles();
    if (!roles.length) return [];
    const [rows] = await pool.execute<Row[]>(
      `SELECT u.id, COALESCE(NULLIF(TRIM(u.full_name), ''), u.email) name
       FROM users u WHERE u.is_active = 1
       AND EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = u.id AND ur.role IN (${roles.map(() => '?').join(',')}))
       ORDER BY name, u.id`, roles,
    );
    return rows;
  }));

  app.get(root, { preHandler }, async (req, reply) => handle(reply, async () => {
    const { id } = parse(paramsSchema, req.params);
    const scope = crmScope(req);
    const [rows] = await pool.execute<Row[]>(
      `SELECT a.*, COALESCE(NULLIF(TRIM(u.full_name), ''), u.email) owner_name,
       d.title deal_title, c.id company_id, c.ad company_name, person.name contact_name, x.channel, x.topic,
       ${taskDateOnly} date_only, ${taskNeedsClarification} needs_clarification
       FROM crm_activities a LEFT JOIN users u ON u.id = a.owner_user_id
       LEFT JOIN crm_deals d ON a.ref_type = 'firsat' AND d.id = a.ref_id
       LEFT JOIN musteriler c ON c.id = CASE WHEN a.ref_type = 'musteri' THEN a.ref_id ELSE d.musteri_id END
       LEFT JOIN crm_activity_contacts x ON x.activity_id=a.id
       LEFT JOIN crm_company_contacts person ON person.id=x.contact_id AND person.customer_id=c.id
       WHERE a.id = ? AND a.type = 'task' AND (? OR a.owner_user_id = ?)`,
      [id, scope.isTeam ? 1 : 0, scope.userId],
    );
    if (!rows[0]) throw new TaskError(404, 'gorev_bulunamadi');
    const [steps] = await pool.execute<Row[]>(
      'SELECT id, title, completed_at FROM crm_task_steps WHERE activity_id = ? ORDER BY created_at, id', [id],
    );
    return { task: rows[0], steps, canAssign: scope.isTeam };
  }));

  app.patch(root, { preHandler }, async (req, reply) => handle(reply, async () => {
    const { id } = parse(paramsSchema, req.params);
    const input = parse(detailsPatch, req.body);
    const scope = crmScope(req);
    if (input.ownerUserId !== undefined && !scope.isTeam) throw new TaskError(403, 'forbidden');
    const roles = input.ownerUserId ? await assignableRoles() : [];
    const previousOwner = await withTask(req, id, async (conn, task) => {
      if (task.done || task.task_resolution === 'cancelled') throw new TaskError(409, 'gorev_zaten_tamamlandi');
      if (input.ownerUserId && input.ownerUserId !== task.owner_user_id) {
        const [users] = roles.length ? await conn.execute<Row[]>(
          `SELECT u.id FROM users u WHERE u.id = ? AND u.is_active = 1
           AND EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = u.id AND ur.role IN (${roles.map(() => '?').join(',')})) FOR UPDATE`,
          [input.ownerUserId, ...roles],
        ) : [[]];
        if (!users.length) throw new TaskError(422, 'gorev_sorumlusu_uygun_degil');
      }
      const changes = Object.entries({ subject: input.subject, body: input.body, owner_user_id: input.ownerUserId,
        original_subject: input.subject && input.subject !== task.subject && !task.original_subject ? task.subject : undefined,
        due_at: input.dueAt === undefined ? undefined : input.dueAt ? taskDateValue(input.dueAt) : null,
        due_date_only: input.dueAt === undefined ? undefined : Number(input.dueAt?.length === 10),
      })
        .filter(([, value]) => value !== undefined);
      await conn.execute(
        `UPDATE crm_activities SET ${changes.map(([column]) => column + ' = ?').join(', ')} WHERE id = ?`,
        [...changes.map(([, value]) => value), id],
      );
      return task.owner_user_id;
    });
    if (input.ownerUserId !== undefined && previousOwner !== input.ownerUserId) {
      await writeCrmAudit({
        actorUserId: scope.userId, action: 'CRM_TASK_ASSIGNED', resource: 'activities', resourceId: id,
        before: { ownerUserId: previousOwner }, after: { ownerUserId: input.ownerUserId },
      }).catch(error => req.log.warn({ error }, 'crm_task_assignment_audit_failed'));
    }
    return reply.code(204).send();
  }));

  app.post(root + '/adimlar', { preHandler }, async (req, reply) => handle(reply, async () => {
    const { id } = parse(paramsSchema, req.params);
    const input = parse(stepCreate, req.body);
    await withTask(req, id, async (conn) => {
      await conn.execute(
        'INSERT INTO crm_task_steps (id, activity_id, title) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE id = id',
        [input.id, id, input.title],
      );
      const [existing] = await conn.execute<Row[]>('SELECT activity_id FROM crm_task_steps WHERE id = ? FOR UPDATE', [input.id]);
      if (existing[0]?.activity_id !== id) throw new TaskError(409, 'gorev_adimi_cakismasi');
    });
    return reply.code(204).send();
  }));

  app.patch(root + '/adimlar/:stepId', { preHandler }, async (req, reply) => handle(reply, async () => {
    const { id, stepId } = parse(paramsSchema.required({ stepId: true }), req.params);
    const input = parse(stepPatch, req.body);
    await withTask(req, id, async (conn) => {
      const [existing] = await conn.execute<Row[]>('SELECT id FROM crm_task_steps WHERE id = ? AND activity_id = ?', [stepId, id]);
      if (!existing[0]) throw new TaskError(404, 'gorev_adimi_bulunamadi');
      await conn.execute(
        `UPDATE crm_task_steps SET title = COALESCE(?, title),
         completed_at = CASE WHEN ? IS NULL THEN completed_at WHEN ? THEN COALESCE(completed_at, UTC_TIMESTAMP(6)) ELSE NULL END
         WHERE id = ? AND activity_id = ?`,
        [input.title ?? null, input.completed ?? null, input.completed ?? null, stepId, id],
      );
    });
    return reply.code(204).send();
  }));
}
