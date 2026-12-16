import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import fastifyJwt from '@fastify/jwt';
import Fastify from 'fastify';
import type { RowDataPacket } from 'mysql2';

const fixture = process.env.NODE_ENV === 'test' && process.env.RUN_DB_INTEGRATION === '1' &&
  process.env.DB_HOST === '127.0.0.1' && process.env.DB_NAME === 'paspas_task_contact_test';

test.if(fixture)('a linked communication can leave its task open and is recorded once', async () => {
  const { pool } = await import('@/db/client');
  const { taskOutcomeCreate, taskOutcomeList } = await import('../controller');
  const { requireOwnActivity } = await import('../scope');
  const { makeAdminPermissionGuard } = await import('@/common/middleware/permissions');
  const app = Fastify();
  const user = randomUUID();
  const customer = randomUUID();
  const task = randomUUID();
  const contact = randomUUID();
  try {
    await pool.execute('INSERT INTO users (id) VALUES (?)', [user]);
    await pool.execute('INSERT INTO crm_company_contacts (id,customer_id) VALUES (?,?)', [contact, customer]);
    await pool.execute(`
      INSERT INTO crm_activities (id,ref_type,ref_id,type,subject,due_at,due_date_only,waiting_on_customer,owner_user_id)
      VALUES (?,'musteri',?,'task','Teklifi değerlendir','2026-12-10 00:00:00',1,1,?)
    `, [task, customer, user]);
    await app.register(fastifyJwt, { secret: randomUUID() });
    const guarded = { preHandler: [makeAdminPermissionGuard('admin.crm_aktiviteler'), requireOwnActivity] };
    app.patch('/api/admin/crm/aktiviteler/:id/sonuclar', guarded, taskOutcomeCreate);
    app.get('/api/admin/crm/aktiviteler/:id/sonuclar', guarded, taskOutcomeList);
    await app.ready();
    const url = '/api/admin/crm/aktiviteler/' + task + '/sonuclar';
    const headers = { authorization: 'Bearer ' + app.jwt.sign({ sub: user, role: 'admin' }) };
    const contactPayload = {
      outcome: 'completed', requestId: randomUUID(), keepOpen: true, result: 'Teklif gönderildi.',
      actualContact: { contactId: contact, channel: 'email', topic: 'Teklif', subject: 'Teklif gönderildi',
        occurredAt: '2026-11-30T09:30:00Z', details: 'Örnek fiyat listesi iletildi.' },
    };
    const logged = await app.inject({ method: 'PATCH', url, headers, payload: contactPayload });
    expect(logged.statusCode).toBe(204);
    expect((await app.inject({ method: 'PATCH', url, headers, payload: contactPayload })).statusCode).toBe(204);
    const [[saved]] = await pool.execute<RowDataPacket[]>(
      'SELECT done,done_at,due_at,task_resolution,waiting_on_customer FROM crm_activities WHERE id=?', [task],
    );
    expect(saved).toEqual({ done: 0, done_at: null, due_at: '2026-12-10 00:00:00', task_resolution: null, waiting_on_customer: 1 });
    const [communications] = await pool.execute<RowDataPacket[]>(`
      SELECT a.subject, a.body, c.source_task_id, c.channel, c.interaction_kind FROM crm_activities a
        JOIN crm_activity_contacts c ON c.activity_id=a.id WHERE c.source_task_id=?
    `, [task]);
    expect(communications).toEqual([{ subject: 'Teklif gönderildi', body: 'Örnek fiyat listesi iletildi.', source_task_id: task,
      channel: 'email', interaction_kind: 'contact' }]);
    const history = (await app.inject({ method: 'GET', url, headers })).json();
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ outcome: 'completed', kept_open: 1, result: 'Teklif gönderildi.' });

    const moved = await app.inject({ method: 'PATCH', url, headers,
      payload: { outcome: 'rescheduled', nextDueAt: '2026-12-16', result: 'Yeni tarih', requestId: randomUUID() } });
    expect(moved.statusCode).toBe(204);
    const closed = await app.inject({ method: 'PATCH', url, headers,
      payload: { outcome: 'completed', result: 'İş tamamlandı', occurredAt: '2026-11-30T09:45:00Z', requestId: randomUUID() } });
    expect(closed.statusCode).toBe(204);
    const [[ended]] = await pool.execute<RowDataPacket[]>('SELECT done,task_resolution,due_at FROM crm_activities WHERE id=?', [task]);
    expect(ended).toEqual({ done: 1, task_resolution: 'completed', due_at: '2026-12-16 00:00:00' });
    const outcomes = (await app.inject({ method: 'GET', url, headers })).json();
    expect(outcomes).toHaveLength(3);
    expect(outcomes.map((item: { outcome: string; kept_open: number }) => [item.outcome, item.kept_open]))
      .toEqual(expect.arrayContaining([['completed', 1], ['completed', 0], ['rescheduled', 0]]));
  } finally {
    await app.close();
    await pool.end();
  }
}, 30_000);
