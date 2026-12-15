import { afterAll, beforeAll, describe, expect, it, spyOn } from 'bun:test';
import { randomUUID } from 'node:crypto';
import fastifyCookie from '@fastify/cookie';
import fastifyJwt from '@fastify/jwt';
import Fastify, { type FastifyInstance } from 'fastify';
import { OAuth2Client } from 'google-auth-library';
import type { RowDataPacket } from 'mysql2';

const fixtureDatabase = 'paspas_334b1bd9_iletisim_test';
const enabled = process.env.NODE_ENV === 'test' && process.env.RUN_DB_INTEGRATION === '1' &&
  process.env.DB_HOST === '127.0.0.1' && process.env.DB_PORT === '33399' &&
  process.env.DB_NAME === fixtureDatabase;
const describeIntegration = enabled ? describe : describe.skip;
const prefix = '/api/admin';
const gmailApi = 'https://gmail.googleapis.com/gmail/v1/users/me';
const mailboxPath = prefix + '/crm/eposta';
const recipient = 'contact@customer.example';
const first = { id: randomUUID(), email: 'first@one.example', token: 'fixture-first', company: randomUUID() };
const second = { id: randomUUID(), email: 'second@two.example', token: 'fixture-second', company: randomUUID() };
const mailboxes = [first, second];
type Mailbox = (typeof mailboxes)[number];
type Version = { id: string; revision: number };
type ProviderId = { id: string; threadId: string };
type SentNotice = ProviderId & { messageId: string };
type Incoming = ReturnType<typeof incoming>;

function incoming(id: string, threadId: string, from: string, reference: string) {
  return {
    id,
    threadId,
    internalDate: String(Date.now()),
    payload: {
      mimeType: 'text/plain',
      headers: [
        { name: 'From', value: from },
        { name: 'Subject', value: 'Re: Fixture conversation' },
        { name: 'In-Reply-To', value: reference },
      ],
      body: { data: Buffer.from('Synthetic reply').toString('base64url') },
    },
  };
}

describeIntegration('CRM Gmail account ownership and conversation history', () => {
  let app: FastifyInstance | undefined;
  let pool: (typeof import('@/db/client'))['pool'] | undefined;
  let origin: string;
  const tokens = new Map<string, string>();
  const sent = new Map<string, SentNotice[]>();
  const threads = new Map<string, Incoming[]>();
  const calls: { owner: string; method: string; path: string }[] = [];
  const restore: (() => void)[] = [];
  const rawFetch = globalThis.fetch;
  let uncertain = false;
  let searchResults: ProviderId[] = [];
  let oauthExchanges = 0;
  let unexpectedRequests = 0;
  const operatorId = randomUUID();

  async function request(actorId: string, method: string, path: string, body?: unknown, cookie?: string) {
    return rawFetch(origin + path, {
      method,
      redirect: 'manual',
      headers: {
        Authorization: 'Bearer ' + tokens.get(actorId),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  }

  const companyPath = (company: string) => mailboxPath + '/firmalar/' + company;
  const history = (mailbox: Mailbox, company: string) =>
    request(mailbox.id, 'GET', prefix + '/crm/iletisimler?channel=email&customerId=' + company);

  async function createDraft(mailbox: Mailbox, subject: string) {
    const response = await request(mailbox.id, 'PUT', companyPath(mailbox.company) + '/taslak', {
      previous: null,
      content: { to: recipient, cc: mailbox.id === first.id ? [second.email] : [], subject, text: 'Synthetic message', attachments: [] },
    });
    expect(response.status).toBe(200);
    const { id, revision } = await response.json() as Version;
    return { id, revision };
  }

  async function connect(mailbox: Mailbox, checkForeignActor = false) {
    const start = await request(mailbox.id, 'GET', mailboxPath + '/google/baslat');
    expect(start.status).toBe(303);
    const state = new URL(start.headers.get('location')!).searchParams.get('state');
    const cookie = start.headers.get('set-cookie')!.split(';')[0];
    const callback = mailboxPath + '/google/donus?' + new URLSearchParams({ state: state!, code: mailbox.token });
    if (checkForeignActor) {
      const previous = oauthExchanges;
      const foreign = await request(second.id, 'GET', callback, undefined, cookie);
      expect(foreign.headers.get('location')).toBe('/admin/crm/takip?posta=oturum');
      expect(oauthExchanges).toBe(previous);
    }
    const result = await request(mailbox.id, 'GET', callback, undefined, cookie);
    expect(result.status).toBe(303);
    expect(result.headers.get('location')).toBe('/admin/crm/takip?posta=baglandi');
    const status = await request(mailbox.id, 'GET', mailboxPath + '/durum');
    expect(status.status).toBe(200);
    expect(await status.json()).toMatchObject({ available: true, email: mailbox.email });
  }

  beforeAll(async () => {
    const { env } = await import('@/core/env');
    if (env.DB.host !== '127.0.0.1' || env.DB.port !== 33399 || env.DB.name !== fixtureDatabase) {
      throw new Error('CRM Gmail integration requires its dedicated local fixture.');
    }
    const settings = {
      PASPAS_GMAIL_CLIENT_ID: 'fixture-client',
      PASPAS_GMAIL_CLIENT_SECRET: 'fixture-secret',
      PASPAS_GMAIL_REDIRECT_URI: 'http://localhost' + mailboxPath + '/google/donus',
      PASPAS_GMAIL_TOKEN_KEY: Buffer.alloc(32, 7).toString('base64'),
    };
    for (const [key, value] of Object.entries(settings)) {
      const previous = process.env[key];
      process.env[key] = value;
      restore.push(() => {
        if (previous === undefined) delete process.env[key];
        else process.env[key] = previous;
      });
    }

    const getToken = spyOn(OAuth2Client.prototype, 'getToken').mockImplementation((async (options: { code: string }) => {
      const mailbox = mailboxes.find(item => item.token === options.code);
      if (!mailbox) throw new Error('Unexpected fixture OAuth code');
      oauthExchanges++;
      return { tokens: { refresh_token: mailbox.token, scope: 'https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly' } };
    }) as OAuth2Client['getToken']);
    const getAccessToken = spyOn(OAuth2Client.prototype, 'getAccessToken').mockImplementation((async function (this: OAuth2Client) {
      return { token: this.credentials.refresh_token };
    }) as OAuth2Client['getAccessToken']);
    const profile = spyOn(OAuth2Client.prototype, 'request').mockImplementation((async function (this: OAuth2Client, options: { url: string }) {
      if (options.url !== gmailApi + '/profile') throw new Error('Unexpected fixture OAuth request');
      const mailbox = mailboxes.find(item => item.token === this.credentials.refresh_token);
      if (!mailbox) throw new Error('Unknown fixture credential');
      return { data: { emailAddress: mailbox.email } };
    }) as OAuth2Client['request']);
    restore.push(() => getToken.mockRestore(), () => getAccessToken.mockRestore(), () => profile.mockRestore());

    const providerFetch = spyOn(globalThis, 'fetch').mockImplementation((async (input: string, init?: RequestInit) => {
      const url = new URL(input);
      if (url.origin !== 'https://gmail.googleapis.com' || !url.pathname.startsWith('/gmail/v1/users/me/')) {
        unexpectedRequests++;
        throw new Error('Out-of-fixture network request');
      }
      const mailbox = mailboxes.find(item => new Headers(init?.headers).get('authorization') === 'Bearer ' + item.token);
      if (!mailbox) throw new Error('Unknown fixture mailbox token');
      const path = url.pathname.slice('/gmail/v1/users/me'.length) + url.search;
      const method = init?.method ?? 'GET';
      calls.push({ owner: mailbox.id, method, path });
      if (path === '/messages/send' && method === 'POST') {
        const { raw } = JSON.parse(String(init?.body)) as { raw: string };
        const mime = Buffer.from(raw, 'base64url').toString();
        expect(mime).toContain('From: ' + mailbox.email + '\r\n');
        expect(mime).toContain('To: ' + recipient + '\r\n');
        if (mailbox.id === first.id) expect(mime).toContain('Cc: ' + second.email + '\r\n');
        const messageId = /^Message-ID: (<[^>]+>)/im.exec(mime)?.[1];
        if (!messageId) throw new Error('Fixture email has no Message-ID');
        const prior = sent.get(mailbox.id) ?? [];
        const notice = { id: mailbox.token + '-mail-' + prior.length, threadId: mailbox.token + '-thread-' + prior.length, messageId };
        sent.set(mailbox.id, [...prior, notice]);
        threads.set(notice.threadId, []);
        return uncertain ? new Response(null, { status: 503 }) : Response.json({ id: notice.id, threadId: notice.threadId });
      }
      if (url.pathname.endsWith('/messages') && method === 'GET') return Response.json({ messages: searchResults });
      const threadId = url.pathname.split('/').at(-1)!;
      if (url.pathname.includes('/threads/') && threadId.startsWith(mailbox.token + '-thread-') && method === 'GET') {
        return Response.json({ messages: threads.get(threadId) ?? [] });
      }
      throw new Error('Unexpected fixture Gmail endpoint');
    }) as typeof fetch);
    restore.push(() => providerFetch.mockRestore());

    ({ pool } = await import('@/db/client'));
    const { registerCrm } = await import('../router');
    app = Fastify();
    await app.register(fastifyCookie, { secret: 'fixture-cookie-signing-key' });
    await app.register(fastifyJwt, { secret: 'fixture-jwt-signing-key' });
    await app.register(registerCrm, { prefix });
    origin = await app.listen({ host: '127.0.0.1', port: 0 });
    for (const mailbox of mailboxes) {
      tokens.set(mailbox.id, app.jwt.sign({ sub: mailbox.id, role: 'sevkiyatci' }));
      await pool.execute('INSERT INTO users (id,email,password_hash) VALUES (?,?,?)',
        [mailbox.id, mailbox.email, 'fixture-not-a-password-hash']);
      await pool.execute('INSERT INTO musteriler (id,kod,ad,email) VALUES (?,?,?,?)',
        [mailbox.company, mailbox.token, 'Synthetic company ' + mailbox.token, recipient]);
      await pool.execute("INSERT INTO crm_activities (id,ref_type,ref_id,type,subject,owner_user_id) VALUES (?,'musteri',?,'task','Fixture scope',?)",
        [randomUUID(), mailbox.company, mailbox.id]);
    }
    tokens.set(operatorId, app.jwt.sign({ sub: operatorId, role: 'operator' }));
    await connect(first, true);
    await connect(second);
  });

  afterAll(async () => {
    try {
      await app?.close();
      if (pool) {
        const owners = mailboxes.map(mailbox => mailbox.id);
        const companies = mailboxes.map(mailbox => mailbox.company);
        await pool.execute('DELETE FROM crm_gmail_replies WHERE user_id IN (?,?)', owners);
        await pool.execute('DELETE FROM crm_gmail_drafts WHERE user_id IN (?,?)', owners);
        await pool.execute('DELETE FROM crm_gmail_connections WHERE user_id IN (?,?)', owners);
        await pool.execute('DELETE FROM crm_communications WHERE created_by IN (?,?)', owners);
        await pool.execute('DELETE FROM crm_activities WHERE owner_user_id IN (?,?)', owners);
        await pool.execute('DELETE FROM musteriler WHERE id IN (?,?)', companies);
        await pool.execute('DELETE FROM users WHERE id IN (?,?)', owners);
      }
    } finally {
      await pool?.end();
      for (const undo of restore.reverse()) undo();
    }
  });

  it('uses the actor mailbox, keeps a foreign conversation private, and logs one exact reply only for its company', async () => {
    const original = await createDraft(first, 'Fixture conversation');
    const foreign = await request(second.id, 'POST', companyPath(first.company) + '/gonder', original);
    expect(foreign.status).toBe(404);
    expect((await request(operatorId, 'GET', mailboxPath + '/durum')).status).toBe(403);
    expect(calls).toHaveLength(0);

    await pool!.execute("INSERT INTO crm_activities (id,ref_type,ref_id,type,subject,owner_user_id) VALUES (?,'musteri',?,'task','Shared firm fixture scope',?)",
      [randomUUID(), first.company, second.id]);
    const shared = await request(second.id, 'GET', companyPath(first.company) + '/taslak');
    expect(shared.status).toBe(200);
    expect(await shared.json()).toMatchObject({ draft: null, pending: [] });
    expect((await request(second.id, 'POST', companyPath(first.company) + '/gonder', original)).status).toBe(409);

    const otherOriginal = await createDraft(second, 'Fixture conversation');
    for (const [mailbox, version] of [[first, original], [second, otherOriginal]] as const) {
      const result = await request(mailbox.id, 'POST', companyPath(mailbox.company) + '/gonder', version);
      expect(result.status).toBe(200);
      expect(await result.json()).toEqual({ state: 'sent' });
      const duplicate = await request(mailbox.id, 'POST', companyPath(mailbox.company) + '/gonder', version);
      expect(await duplicate.json()).toEqual({ state: 'sent' });
      expect(sent.get(mailbox.id)).toHaveLength(1);
    }

    const [firstSent] = sent.get(first.id)!;
    const [secondSent] = sent.get(second.id)!;
    threads.set(firstSent.threadId, [
      incoming('reply-exact', firstSent.threadId, second.email, firstSent.messageId),
      incoming('review-no-reference', firstSent.threadId, recipient, '<unrelated@one.example>'),
      incoming('review-other-sender', firstSent.threadId, 'other@customer.example', firstSent.messageId),
    ]);
    const beforeForeignCheck = calls.length;
    expect(await (await request(second.id, 'POST', companyPath(first.company) + '/yanitlari-kontrol-et')).json())
      .toEqual({ checked: 0, replies: 0, review: 0 });
    expect(calls).toHaveLength(beforeForeignCheck);
    const checks = await Promise.all([
      request(first.id, 'POST', companyPath(first.company) + '/yanitlari-kontrol-et'),
      request(first.id, 'POST', companyPath(first.company) + '/yanitlari-kontrol-et'),
    ]);
    expect(checks.map(result => result.status)).toEqual([200, 200]);
    const outcomes = await Promise.all(checks.map(result => result.json() as Promise<{ checked: number; replies: number; review: number }>));
    expect(outcomes.reduce((total, result) => total + result.replies, 0)).toBe(1);
    expect(outcomes.reduce((total, result) => total + result.review, 0)).toBe(2);

    const correspondences = await history(first, first.company);
    expect(correspondences.headers.get('x-total-count')).toBe('2');
    expect(await correspondences.json()).toEqual(expect.arrayContaining([
      expect.objectContaining({ direction: 'outgoing', sender: first.email, provider_message_id: firstSent.id }),
      expect.objectContaining({ direction: 'incoming', provider_message_id: 'reply-exact', body: 'Synthetic reply', recipient: second.email, customer_id: first.company }),
    ]));
    expect(await (await history(second, first.company)).json()).toEqual([]);
    expect(await (await history(second, second.company)).json()).toEqual([
      expect.objectContaining({ direction: 'outgoing', sender: second.email, provider_message_id: secondSent.id }),
    ]);
    expect(await (await history(first, second.company)).json()).toEqual([]);
    expect(unexpectedRequests).toBe(0);
  });

  it('keeps ambiguous delivery unconfirmed until a unique Sent match and never submits it again', async () => {
    const version = await createDraft(first, 'Uncertain fixture delivery');
    const sendDraft = () => request(first.id, 'POST', companyPath(first.company) + '/gonder', version);
    const priorSends = calls.filter(call => call.method === 'POST' && call.path === '/messages/send').length;
    uncertain = true;
    try {
      expect((await sendDraft()).status).toBe(409);
    } finally {
      uncertain = false;
    }
    const [notice] = sent.get(first.id)!.slice(-1);
    expect((await sendDraft()).status).toBe(409);
    expect(await (await request(first.id, 'GET', companyPath(first.company) + '/taslak')).json())
      .toMatchObject({ draft: { ...version, state: 'unconfirmed' } });
    searchResults = [{ id: notice.id, threadId: notice.threadId }, { id: 'alternative', threadId: 'unknown' }];
    expect((await sendDraft()).status).toBe(409);

    const [[unrecorded]] = await pool!.execute<RowDataPacket[]>('SELECT COUNT(*) AS count FROM crm_communications WHERE id=?', [version.id]);
    expect(Number(unrecorded.count)).toBe(0);
    searchResults = [{ id: notice.id, threadId: notice.threadId }];
    const confirmed = await sendDraft();
    expect(confirmed.status).toBe(200);
    expect(await confirmed.json()).toEqual({ state: 'sent' });
    expect(await (await sendDraft()).json()).toEqual({ state: 'sent' });

    const [[recorded]] = await pool!.execute<RowDataPacket[]>('SELECT COUNT(*) AS count FROM crm_communications WHERE id=? AND customer_id=? AND provider_message_id=?',
      [version.id, first.company, notice.id]);
    expect(Number(recorded.count)).toBe(1);
    expect(calls.filter(call => call.method === 'POST' && call.path === '/messages/send')).toHaveLength(priorSends + 1);
    const search = calls.filter(call => call.path.startsWith('/messages?'));
    expect(search).toHaveLength(3);
    for (const call of search) {
      expect(call.owner).toBe(first.id);
      expect(new URLSearchParams(call.path.split('?')[1]).get('q')).toBe('in:sent rfc822msgid:' + notice.messageId.slice(1, -1));
    }
    expect(unexpectedRequests).toBe(0);
  });
});
