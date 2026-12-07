import { expect, spyOn, test } from 'bun:test';
import { randomBytes, randomUUID } from 'node:crypto';
import fastifyJwt from '@fastify/jwt';
import Fastify from 'fastify';
import { ImapFlow } from 'imapflow';
import type { RowDataPacket } from 'mysql2';
import nodemailer from 'nodemailer';

const enabled = process.env.NODE_ENV === 'test' && process.env.DB_HOST === '127.0.0.1' &&
  process.env.DB_NAME === 'paspas_corporate_mail_test' && process.env.RUN_DB_INTEGRATION === '1';

test.if(enabled)('corporate mailbox is scoped, encrypted, and records each send and reply once', async () => {
  const { pool } = await import('@/db/client');
  const { registerCorporateMail } = await import('../corporate-mail');
  const { registerCrmGmailDrafts } = await import('../gmail-drafts');
  const user = randomUUID();
  const other = randomUUID();
  const customer = randomUUID();
  const credential = randomBytes(16).toString('hex');
  const email = 'fixture@promats.com.tr';
  const to = 'recipient@example.test';
  const setup = { email, password: credential, readReplies: true };
  const keyBefore = process.env.PASPAS_CRM_SMTP_KEY;
  process.env.PASPAS_CRM_SMTP_KEY = randomBytes(32).toString('base64');
  const app = Fastify();
  let sends = 0;
  let sentMessageId = '';
  let uncertain = false;
  const smtp = spyOn(nodemailer, 'createTransport').mockImplementation((options: unknown) => {
    expect(options).toMatchObject({ host: 'srvm16.trwww.com', port: 465, secure: true, auth: { user: email, pass: credential } });
    return {
      verify: async () => true,
      sendMail: async (message: { from: string; to: string; messageId: string; text: string }) => {
        sends++;
        expect(message).toMatchObject({ from: email, to, text: 'Deneme metni' });
        sentMessageId = message.messageId;
        if (uncertain) throw new Error('test_connection_dropped');
        return { accepted: [to] };
      },
    } as never;
  });
  const imap = [
    spyOn(ImapFlow.prototype, 'connect').mockResolvedValue(undefined),
    spyOn(ImapFlow.prototype, 'close').mockImplementation(() => {}),
    spyOn(ImapFlow.prototype, 'mailboxOpen').mockImplementation(async (name, options) => {
      expect(name).toBe('INBOX');
      expect(options).toEqual({ readOnly: true });
      return {} as never;
    }),
    spyOn(ImapFlow.prototype, 'search').mockResolvedValue([1, 2]),
    spyOn(ImapFlow.prototype, 'fetch').mockImplementation(async function* () {
      for (const [uid, sender] of [[1, to], [2, 'unrelated@example.test']] as const) {
        const source = Buffer.from([
          'From: ' + sender, 'To: ' + email, 'Subject: Re: Deneme', 'In-Reply-To: ' + sentMessageId,
          'Message-ID: <fixture-' + uid + '@example.test>', 'Content-Type: text/plain; charset=utf-8', '', 'Fixture text',
        ].join('\r\n'));
        yield { seq: uid, uid, source, internalDate: new Date() };
      }
    }),
  ];
  try {
    await pool.execute('INSERT INTO users (id) VALUES (?),(?)', [user, other]);
    await pool.execute('INSERT INTO musteriler (id,tur,kod,ad) VALUES (?,\'musteri\',?,?)', [customer, customer.slice(0, 8), 'Fixture']);
    await app.register(fastifyJwt, { secret: randomUUID() });
    await app.register(async routes => {
      registerCorporateMail(routes);
      registerCrmGmailDrafts(routes);
    }, { prefix: '/api/admin' });
    const corporate = '/api/admin/crm/eposta/kurumsal';
    const company = '/api/admin/crm/eposta/firmalar/' + customer;
    const call = (method: 'GET' | 'PUT' | 'POST' | 'DELETE', url: string, actor?: string, payload?: object) =>
      app.inject({ method, url, payload, headers: actor ? { authorization: 'Bearer ' + app.jwt.sign({ sub: actor, role: 'admin' }) } : {} });

    expect((await call('PUT', corporate, undefined, setup)).statusCode).toBe(401);
    expect((await call('PUT', corporate, user, { ...setup, email: 'person@other.example' })).statusCode).toBe(400);
    expect((await call('PUT', corporate, user, setup)).json()).toEqual({ email, readReplies: true });
    expect((await call('GET', corporate, other)).json()).toMatchObject({ email: null, readReplies: false });
    expect((await call('GET', corporate, user)).json()).toMatchObject({ email, readReplies: true });
    expect((await call('POST', corporate + '/test', user)).statusCode).toBe(200);
    expect(sends).toBe(0);
    const [[stored]] = await pool.execute<RowDataPacket[]>('SELECT password_cipher FROM crm_smtp_connections WHERE user_id=?', [user]);
    expect(String(stored.password_cipher)).not.toContain(credential);

    const makeDraft = async () => {
      const response = await call('PUT', company + '/taslak', user, {
        previous: null, content: { to, cc: [], subject: 'Deneme', text: 'Deneme metni', nextAction: '', attachments: [] },
      });
      expect(response.statusCode).toBe(200);
      const { id, revision } = response.json();
      return { id, revision, provider: 'smtp' };
    };
    const draft = await makeDraft();
    expect((await call('POST', company + '/gonder', other, draft)).statusCode).toBe(409);
    expect((await call('POST', company + '/gonder', user, draft)).json()).toEqual({ state: 'sent' });
    expect((await call('POST', company + '/gonder', user, draft)).json()).toEqual({ state: 'sent' });
    expect(sends).toBe(1);

    const sync = () => call('POST', company + '/yanitlari-kontrol-et', user, { provider: 'smtp' });
    expect((await sync()).json()).toEqual({ checked: 1, replies: 1, review: 1 });
    expect((await sync()).json()).toEqual({ checked: 1, replies: 0, review: 0 });
    const [history] = await pool.execute<RowDataPacket[]>('SELECT direction,body FROM crm_communications WHERE customer_id=? ORDER BY direction', [customer]);
    expect(history).toEqual([{ direction: 'incoming', body: 'Fixture text' }, { direction: 'outgoing', body: 'Deneme metni' }]);

    uncertain = true;
    const attempt = await makeDraft();
    expect((await call('POST', company + '/gonder', user, attempt)).statusCode).toBe(409);
    expect((await call('POST', company + '/gonder', user, { ...attempt, provider: 'gmail' })).statusCode).toBe(409);
    expect(sends).toBe(2);

    expect((await call('DELETE', corporate, user)).statusCode).toBe(204);
    expect((await call('GET', corporate, user)).json()).toMatchObject({ email: null });
    expect((await sync()).statusCode).toBe(409);
  } finally {
    smtp.mockRestore();
    imap.forEach(mock => mock.mockRestore());
    if (keyBefore) process.env.PASPAS_CRM_SMTP_KEY = keyBefore;
    else delete process.env.PASPAS_CRM_SMTP_KEY;
    await app.close();
    await pool.end();
  }
}, 20_000);
