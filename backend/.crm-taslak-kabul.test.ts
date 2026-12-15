import { expect, spyOn, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import jwt from '@fastify/jwt';
import Fastify from 'fastify';
import { pool } from './src/db/client';
import { registerCrmGmailDrafts } from './src/modules/crm/gmail-drafts';
import { registerCrmGmail } from './src/modules/crm/gmail';
import * as yapayZeka from './src/modules/llm/provider';

test('Gmail kapalıyken taslak okunabilir ve öneri kullanıcı değişikliğini kaydetmez', async () => {
  expect(process.env.SMTP_PASS).toBeUndefined();
  expect(process.env.PASPAS_GMAIL_CLIENT_SECRET).toBeUndefined();
  const app = Fastify();
  const actor = randomUUID();
  const companyId = randomUUID();
  const draftId = randomUUID();
  const draft = { id: draftId, revision: 3, state: 'draft', content: {
    to: '', cc: [], subject: 'Kurgusal düzenleme', text: 'Kullanıcının yerel taslağı', nextAction: 'Manuel takip', attachments: [],
  } };
  const loopbackFetch = globalThis.fetch;
  const providerCalls = spyOn(globalThis, 'fetch').mockImplementation(async () => { throw Error('Network called'); });
  const chat = spyOn(yapayZeka, 'chat').mockImplementation(async request => {
    const context = JSON.parse(request.user);
    expect(context).toMatchObject({ company: 'Kurgusal firma', correspondence: [{ excerpt: 'Kurgusal yanıt' }] });
    return { content: JSON.stringify({ subject: 'Öneri konusu', text: 'Kurgusal öneri', nextAction: 'Önerilen takip', missing: [] }) } as never;
  });
  const sql = spyOn(pool, 'execute').mockImplementation(async (statement, values) => {
    if (typeof statement !== 'string') throw Error('Expected fixture SQL string');
    if (statement.includes('SELECT m.id,m.ad,m.email FROM musteriler')) {
      expect(values).toEqual([companyId, true, actor, actor]);
      return [[{ id: companyId, ad: 'Kurgusal firma', email: null }], []] as never;
    }
    if (statement.startsWith('SELECT * FROM crm_gmail_drafts')) {
      expect(values).toEqual([actor, companyId, 'company']);
      return [[draft], []] as never;
    }
    if (statement.includes('FROM crm_communications c')) {
      expect(values).toEqual([actor, companyId, actor]);
      expect(statement).toContain('CAST(d.sender AS BINARY)=CAST(mailbox.email AS BINARY)');
      return [[{ direction: 'incoming', subject: 'Kurgusal konuşma', body: 'Kurgusal yanıt' }], []] as never;
    }
    if (statement.includes('FROM crm_company_contacts') || statement.includes('FROM crm_gmail_replies') ||
        statement.includes('FROM crm_company_product_interest') || statement.includes('FROM crm_activities a')) return [[], []] as never;
    throw Error('Unexpected non-fixture database request');
  });
  try {
    await app.register(jwt, { secret: randomUUID() });
    await app.register(async routes => {
      registerCrmGmail(routes);
      registerCrmGmailDrafts(routes);
    }, { prefix: '/api/admin' });
    const origin = await app.listen({ host: '127.0.0.1', port: 0 });
    const headers = { authorization: 'Bearer ' + app.jwt.sign({ sub: actor, role: 'admin' }) };
    const base = `${origin}/api/admin/crm/eposta/firmalar/${companyId}`;
    const status = await loopbackFetch(origin + '/api/admin/crm/eposta/durum', { headers });
    expect(status.status).toBe(200);
    expect(await status.json()).toEqual({ available: false, email: null, checkedAt: null });
    expect((await loopbackFetch(base + '/taslak')).status).toBe(401);
    const before = await loopbackFetch(base + '/taslak', { headers });
    expect(before.status).toBe(200);
    expect(before.headers.get('cache-control')).toBe('private, no-store');
    expect(await before.json()).toMatchObject({ draft, recipient: '' });
    const suggestion = await loopbackFetch(base + '/oneri', { method: 'POST', headers });
    expect(suggestion.status).toBe(200);
    expect(suggestion.headers.get('cache-control')).toBe('private, no-store');
    expect(await suggestion.json()).toEqual({ subject: 'Öneri konusu', text: 'Kurgusal öneri', nextAction: 'Önerilen takip', missing: [] });
    const after = await loopbackFetch(base + '/taslak', { headers });
    expect((await after.json()).draft).toEqual(draft);
    expect(sql.mock.calls.every(([statement]) => /^SELECT\b/.test(String(statement)))).toBe(true);
    expect(providerCalls).not.toHaveBeenCalled();
  } finally {
    sql.mockRestore();
    chat.mockRestore();
    providerCalls.mockRestore();
    await app.close();
  }
});
