import { afterAll, beforeAll, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { randomBytes, randomUUID } from 'node:crypto';
import jwt from '@fastify/jwt';
import Fastify from 'fastify';
import nodemailer, { type Transporter } from 'nodemailer';
import type { RowDataPacket } from 'mysql2';
import { registerAdminAuditHook } from '@/common/hooks/adminAudit';
import { env } from '@/core/env';
import { registerRequestLoggingHooks } from '@/core/logger';
import { db, pool } from '@/db/client';
import { registerAdminAudit } from '@/modules/admin_audit/router';
import * as offerAutomation from '@/modules/crm/automation.repository';
import * as offerCommunications from '@/modules/crm/communications.repository';
import * as offerReminders from '@/modules/crm/reminders.repository';
import { registerSiteSettingsAdmin } from '@/modules/siteSettings/admin.routes';
import { registerSiteSettings } from '@/modules/siteSettings/router';
import * as offerRepository from '@/modules/teklifler/repository';
import { registerTeklifler } from '@/modules/teklifler/router';
import * as offerPdf from '@/modules/teklifler/teklif-pdf';
import { registerMail } from '../router';

const isolated = env.NODE_ENV === 'test' && process.env.RUN_DB_INTEGRATION === '1' &&
  env.DB.host === '127.0.0.1' && env.DB.name === 'paspas_smtp_334b1bd9_test';
const suite = isolated ? describe : describe.skip;

suite('SMTP settings and mail boundary', () => {
  const app = Fastify();
  const credential = 'fixture-original-smtp-password';
  const replacement = 'fixture-rotated-smtp-password';
  const recipient = 'recipient@example.invalid';
  const adminUser = randomUUID();
  const operatorUser = randomUUID();
  const loggedIn = (sub: string, role: string) => ({ authorization: 'Bearer ' + app.jwt.sign({ sub, role, email: recipient }) });
  const mailPayload = { to: recipient, subject: 'Fixture', text: 'Fixture body' };
  const orderPayload = { to: recipient, customer_name: 'Fixture User', order_number: 'FIXTURE-1', final_amount: '125.00', status: 'pending' };
  const adminSettings = '/api/admin/site_settings';
  const publicSettings = '/api/site_settings';
  const attempts: Array<{ password?: string; username?: string; host?: string; port?: number; secure?: boolean; requireTLS?: boolean }> = [];
  const sends: Array<{ to: string; from?: string; attachments?: Array<{ filename: string }> }> = [];
  let simulateFailure = false;
  let origin: string;
  let transportMock: ReturnType<typeof spyOn<typeof nodemailer, 'createTransport'>>;

  beforeAll(async () => {
    transportMock = spyOn(nodemailer, 'createTransport').mockImplementation((options: unknown) => {
      const { auth, host, port, secure, requireTLS } = options as { auth?: { user?: string; pass?: string };
        host?: string; port?: number; secure?: boolean; requireTLS?: boolean };
      attempts.push({ password: auth?.pass, username: auth?.user, host, port, secure, requireTLS });
      return { sendMail: async (message: (typeof sends)[number]) => {
        sends.push(message);
        if (simulateFailure) throw new Error('simulated-provider-internal-detail');
        return { accepted: [message.to] };
      } } as Transporter;
    });
    await app.register(jwt, { secret: randomBytes(32).toString('hex') });
    registerRequestLoggingHooks(app);
    registerAdminAuditHook(app);
    await app.register(async api => {
      await registerSiteSettings(api);
      await registerMail(api);
      await api.register(registerSiteSettingsAdmin, { prefix: '/admin' });
      await api.register(registerAdminAudit, { prefix: '/admin' });
      await api.register(registerTeklifler, { prefix: '/admin' });
    }, { prefix: '/api' });
    origin = await app.listen({ host: '127.0.0.1', port: 0 });
  });

  beforeEach(async () => {
    sends.length = 0;
    await pool.execute(
      'INSERT INTO site_settings (id,`key`,value) VALUES (?,?,?), (?,?,?), (?,?,?), (?,?,?) ON DUPLICATE KEY UPDATE value=VALUES(value)',
      [randomUUID(), 'smtp_password', JSON.stringify(credential), randomUUID(), 'smtp_host', JSON.stringify('smtp.example.invalid'),
        randomUUID(), 'smtp_username', JSON.stringify('smtp@example.invalid'), randomUUID(), 'brand_name', JSON.stringify('Fixture brand')]);
  });

  afterAll(async () => {
    transportMock?.mockRestore();
    await app.close();
  });

  async function request(options: { url: string; method?: string; headers?: Record<string, string>; payload?: unknown }) {
    const headers = new Headers(options.headers);
    if (options.payload !== undefined) headers.set('content-type', 'application/json');
    const response = await fetch(origin + options.url, { method: options.method, headers,
      body: options.payload === undefined ? undefined : JSON.stringify(options.payload), signal: AbortSignal.timeout(6000) });
    const body = await response.text();
    return { statusCode: response.status, headers: response.headers, body, json: () => JSON.parse(body) };
  }

  async function passwordMatches(expected: string) {
    const [[row]] = await pool.query<(RowDataPacket & { value: string })[]>(
      'SELECT value FROM site_settings WHERE `key` = ?', ['smtp_password']);
    return Boolean(row && JSON.parse(row.value) === expected);
  }

  const environmentSmtp = {
    SMTP_HOST: 'server-managed.example.invalid', SMTP_PORT: '587', SMTP_USER: 'environment-account',
    SMTP_PASS: 'fixture-environment-password', MAIL_FROM: 'environment-sender@example.invalid', SMTP_SECURE: 'false',
  };

  async function withSmtpEnvironment(source: string | undefined, run: () => Promise<void>) {
    const values = { ...environmentSmtp, SMTP_CONFIG_SOURCE: source };
    const saved = Object.keys(values).map(key => [key, process.env[key]] as const);
    try {
      for (const [key, value] of Object.entries(values)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      await run();
    } finally {
      for (const [key, value] of saved) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  }

  it('omits SMTP settings from public single, filtered, and unfiltered reads', async () => {
    for (const url of [publicSettings, publicSettings + '?keys=SMTP_PASSWORD,brand_name', publicSettings + '?prefix=smtp']) {
      const result = await request({ url });
      expect(result.statusCode).toBe(200);
      expect(result.body.includes(credential)).toBe(false);
      expect(result.json().some((row: { key: string }) => /^smtp_/i.test(row.key))).toBe(false);
    }
    expect((await request({ url: publicSettings + '/SMTP_PASSWORD' })).statusCode).toBe(404);
    expect((await request({ url: publicSettings + '/brand_name' })).json().value).toBe('Fixture brand');
  });

  it('hides the password in authorized list and single readback', async () => {
    const headers = loggedIn(adminUser, 'admin');
    const selected = await request({ url: adminSettings + '/SMTP_PASSWORD', headers });
    expect(selected.statusCode).toBe(200);
    expect(selected.body.includes(credential)).toBe(false);
    expect(selected.json().value).toBeNull();
    const list = await request({ url: adminSettings + '/list?prefix=smtp', headers });
    expect(list.json().find((row: { key: string }) => row.key === 'smtp_password').value).toBeNull();
    expect(list.json().find((row: { key: string }) => row.key === 'smtp_host').value).toBe('smtp.example.invalid');
  });

  it('keeps the existing secret through create, update and bulk masks', async () => {
    const headers = loggedIn(adminUser, 'admin');
    const inputs: Array<{ method: 'PUT' | 'POST'; path: string; payload: object }> = [
      { method: 'PUT', path: '/SMTP_PASSWORD', payload: { value: '  \t ' } },
      { method: 'POST', path: '', payload: { key: 'smtp_password', value: '••••••••' } },
      { method: 'POST', path: '/bulk-upsert', payload: { items: [
        { key: 'smtṕ_password', value: '********' }, { key: 'brand_name', value: 'Fixture brand updated' },
      ] } },
    ];
    for (const { method, path, payload } of inputs) {
      const result = await request({ method, url: adminSettings + path, headers, payload });
      expect(result.statusCode).toBeGreaterThanOrEqual(200);
      expect(result.statusCode).toBeLessThan(300);
      expect(await passwordMatches(credential)).toBe(true);
      expect(result.body.includes(credential)).toBe(false);
    }
    expect((await request({ url: publicSettings + '/brand_name' })).json().value).toBe('Fixture brand updated');
  });

  it('rejects anonymous and settings-view-only callers before the sender runs', async () => {
    const headers = loggedIn(operatorUser, 'operator');
    await pool.execute('INSERT IGNORE INTO role_permissions (id,role,permission_key,is_allowed) VALUES (?, ?, ?, 1)',
      [randomUUID(), 'operator', 'admin.app_settings.view']);
    expect((await request({ url: adminSettings + '/smtp_host', headers })).statusCode).toBe(200);
    for (const [path, payload] of [['test', { to: recipient }], ['send', mailPayload], ['order-created', orderPayload]] as const) {
      expect((await request({ method: 'POST', url: '/api/mail/' + path, payload })).statusCode).toBe(401);
      expect((await request({ method: 'POST', url: '/api/mail/' + path, payload, headers })).statusCode).toBe(403);
    }
    expect(sends).toHaveLength(0);

    const grantId = randomUUID();
    await pool.execute('INSERT INTO role_permissions (id,role,permission_key,is_allowed) VALUES (?, ?, ?, 1)',
      [grantId, 'operator', 'admin.app_settings.create']);
    try {
      expect((await request({ method: 'POST', url: '/api/mail/test', headers, payload: { to: recipient } })).statusCode).toBe(200);
      expect(sends).toHaveLength(1);
    } finally {
      await pool.execute('DELETE FROM role_permissions WHERE id=?', [grantId]);
    }
  });

  it('retains the authorized test and mail behavior and picks up a rotated credential', async () => {
    const headers = loggedIn(adminUser, 'admin');
    expect((await request({ method: 'POST', url: '/api/mail/test', headers, payload: { to: recipient } })).statusCode).toBe(200);
    expect((await request({ method: 'POST', url: '/api/mail/send', headers, payload: mailPayload })).statusCode).toBe(201);
    expect((await request({ method: 'POST', url: '/api/mail/order-created', headers, payload: orderPayload })).statusCode).toBe(201);
    const update = await request({ method: 'PUT', url: adminSettings + '/smtp_password', headers, payload: { value: replacement } });
    expect(update.statusCode).toBe(200);
    expect(await passwordMatches(replacement)).toBe(true);
    expect((await request({ method: 'POST', url: '/api/mail/test', headers, payload: {} })).statusCode).toBe(200);
    expect(sends.map(row => row.to)).toEqual([recipient, recipient, recipient, recipient]);
    expect(attempts.at(-1)?.password === replacement).toBe(true);
    expect(update.body.includes(replacement)).toBe(false);
  });

  it('keeps the existing database account when complete SMTP variables are present without explicit selection', async () => {
    const headers = loggedIn(adminUser, 'admin');
    await withSmtpEnvironment(undefined, async () => {
      expect((await request({ url: '/api/mail/settings-source', headers })).json()).toEqual({ source: 'database' });
      expect((await request({ method: 'POST', url: '/api/mail/test', headers, payload: { to: recipient } })).statusCode).toBe(200);
      expect(attempts.at(-1)?.password === credential).toBe(true);
      expect(attempts.at(-1)?.host).toBe('smtp.example.invalid');
      expect(sends.at(-1)?.from).toBe('smtp@example.invalid');
    });
  });

  it('uses the selected environment account and mandatory TLS without reading site settings', async () => {
    const headers = loggedIn(adminUser, 'admin');
    await withSmtpEnvironment('environment', async () => {
      const select = spyOn(db, 'select');
      try {
        expect((await request({ url: '/api/mail/settings-source' })).statusCode).toBe(401);
        const status = await request({ url: '/api/mail/settings-source', headers });
        expect(status.headers.get('cache-control')).toBe('private, no-store');
        expect(status.json()).toEqual({ source: 'environment', configured: true });
        expect((await request({ method: 'POST', url: '/api/mail/test', headers, payload: { to: recipient } })).statusCode).toBe(200);
        expect(attempts.at(-1)).toMatchObject({ host: environmentSmtp.SMTP_HOST, port: 587,
          username: environmentSmtp.SMTP_USER, secure: false, requireTLS: true });
        expect(attempts.at(-1)?.password === environmentSmtp.SMTP_PASS).toBe(true);
        expect(sends.at(-1)?.from).toBe(environmentSmtp.MAIL_FROM);

        process.env.SMTP_SECURE = 'true';
        process.env.SMTP_PORT = '465';
        process.env.SMTP_PASS = 'fixture-rotated-environment-password';
        expect((await request({ method: 'POST', url: '/api/mail/send', headers, payload: mailPayload })).statusCode).toBe(201);
        expect(attempts.at(-1)).toMatchObject({ port: 465, secure: true, requireTLS: false });
        expect(attempts.at(-1)?.password === process.env.SMTP_PASS).toBe(true);
        expect(select.mock.calls).toHaveLength(0);
      } finally {
        select.mockRestore();
      }
      expect(await passwordMatches(credential)).toBe(true);
      const settings = await request({ url: adminSettings + '/list?prefix=smtp', headers });
      expect(settings.body.includes(environmentSmtp.SMTP_PASS)).toBe(false);
      expect(settings.body.includes(process.env.SMTP_PASS ?? '')).toBe(false);
    });
  });

  it('fails closed on missing environment values or an invalid source even with a usable database account', async () => {
    const headers = loggedIn(adminUser, 'admin');
    const previousAttempts = attempts.length;
    await withSmtpEnvironment('environment', async () => {
      for (const [key, value] of Object.entries(environmentSmtp)) {
        delete process.env[key];
        expect((await request({ url: '/api/mail/settings-source', headers })).json()).toEqual({ source: 'environment', configured: false });
        expect((await request({ method: 'POST', url: '/api/mail/test', headers, payload: { to: recipient } })).statusCode).toBe(500);
        process.env[key] = value;
      }
      process.env.SMTP_CONFIG_SOURCE = 'fixture-invalid';
      expect((await request({ url: '/api/mail/settings-source', headers })).json()).toEqual({ source: 'invalid' });
      expect((await request({ method: 'POST', url: '/api/mail/send', headers, payload: mailPayload })).statusCode).toBe(500);
      expect(sends).toHaveLength(0);
      expect(attempts).toHaveLength(previousAttempts);
      expect(await passwordMatches(credential)).toBe(true);
    });
  });

  it('lets the authorized offer owner deliver a PDF without granting generic mail access', async () => {
    const offerId = randomUUID();
    const owner = randomUUID();
    const other = randomUUID();
    const ownHeaders = loggedIn(owner, 'sevkiyatci');
    const unrelatedHeaders = loggedIn(other, 'sevkiyatci');
    await pool.execute('INSERT INTO teklifler (id,created_by) VALUES (?,?)', [offerId, owner]);
    const offer = { id: offerId, teklifNo: 'FIXTURE-1', musteriAd: 'Fixture company', iskontoOrani: 0, iskontoOnaylandi: false };
    const savedDeliveryErrors: Array<string | null> = [];
    const spies = [
      spyOn(offerRepository, 'repoGetTeklif').mockResolvedValue(offer as NonNullable<Awaited<ReturnType<typeof offerRepository.repoGetTeklif>>>),
      spyOn(offerRepository, 'repoLogGonderim').mockImplementation(async (_id, _channel, _email, _state, error) => {
        savedDeliveryErrors.push(error);
      }),
      spyOn(offerRepository, 'repoMarkGonderildi').mockResolvedValue(undefined),
      spyOn(offerPdf, 'buildTeklifPdf').mockResolvedValue({ teklifNo: offer.teklifNo, pdf: Buffer.from('%PDF-1.4 fixture') }),
      spyOn(offerReminders, 'scheduleOfferFollowup').mockResolvedValue(null),
      spyOn(offerCommunications, 'recordOfferCommunication').mockImplementation(async () => undefined as never),
      spyOn(offerAutomation, 'emitAutomationEvent').mockResolvedValue({ eventId: randomUUID(), executed: 0, skipped: 0, failed: 0 }),
    ];
    try {
      const url = '/api/admin/teklifler/' + offerId + '/gonder';
      const payload = { kanal: 'email', aliciEmail: recipient };
      expect((await request({ method: 'POST', url: '/api/mail/send', headers: ownHeaders, payload: mailPayload })).statusCode).toBe(403);
      expect((await request({ method: 'POST', url, headers: unrelatedHeaders, payload })).statusCode).toBe(403);
      expect(sends).toHaveLength(0);
      expect((await request({ method: 'POST', url, headers: ownHeaders, payload })).statusCode).toBe(200);
      expect(sends).toHaveLength(1);
      expect(sends[0].attachments?.[0]?.filename).toBe('FIXTURE-1.pdf');
      simulateFailure = true;
      const failure = await request({ method: 'POST', url, headers: ownHeaders, payload });
      expect(failure.statusCode).toBe(502);
      expect(failure.body.includes('simulated-provider-internal-detail')).toBe(false);
      expect(savedDeliveryErrors).toEqual([null, 'smtp_delivery_failed']);
    } finally {
      simulateFailure = false;
      for (const spy of spies.reverse()) spy.mockRestore();
      await pool.execute('DELETE FROM teklifler WHERE id=?', [offerId]);
    }
  });

  it('keeps SMTP internals out of mail failures and settings audit payloads', async () => {
    const headers = loggedIn(adminUser, 'admin');
    simulateFailure = true;
    const failed = await request({ method: 'POST', url: '/api/mail/test', headers, payload: { to: recipient } });
    simulateFailure = false;
    expect(failed.statusCode).toBe(500);
    expect(failed.body.includes('simulated-provider-internal-detail')).toBe(false);
    const stored = await request({ method: 'PUT', url: adminSettings + '/smtp_password', headers, payload: { value: replacement } });
    let audit: (RowDataPacket & { payload: unknown }) | undefined;
    for (let attempt = 0; attempt < 20 && !audit; attempt++) {
      [[audit]] = await pool.query<(RowDataPacket & { payload: unknown })[]>(
        "SELECT payload FROM admin_audit_logs WHERE request_id=? AND resource='site_settings'", [stored.headers.get('x-request-id')]);
      if (!audit) await new Promise(resolve => setTimeout(resolve, 10));
    }
    expect(Boolean(audit)).toBe(true);
    expect(JSON.stringify(audit?.payload).includes(replacement)).toBe(false);
    await pool.execute('INSERT INTO admin_audit_logs (id,actor_user_id,action,resource,method,path,status_code,payload) VALUES (?,?,?,?,?,?,?,?)',
      [randomUUID(), adminUser, 'PUT /api/admin/site_settings/:key', 'site_settings', 'PUT', adminSettings + '/smtp_password', 200,
        JSON.stringify({ body: { value: credential } })]);
    const past = await request({ url: '/api/admin/audit-logs', headers });
    expect(past.statusCode).toBe(200);
    expect(past.body.includes(credential)).toBe(false);
    expect(past.body.includes(replacement)).toBe(false);
  });
});
