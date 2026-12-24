import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { ImapFlow, type SearchObject } from 'imapflow';
import { simpleParser } from 'mailparser';
import type { RowDataPacket } from 'mysql2';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import { makeAdminPermissionGuard } from '@/common/middleware/permissions';
import { pool } from '@/db/client';
import { inspectCrmReply, type MailContent } from './gmail-message';

const host = 'srvm16.trwww.com';
const domain = 'promats.com.tr';
const base = '/crm/eposta/kurumsal';
const address = z.string().trim().toLowerCase().email().max(254).regex(/^[!-~]+$/);
const connectionSchema = z.object({
  email: address.refine(value => value.endsWith('@' + domain)),
  password: z.string().min(1).max(1024),
  readReplies: z.boolean().default(false),
}).strict();

type Connection = RowDataPacket & { email: string; password_cipher: string; imap_enabled: number; checked_at: string };
type Account = { email: string; password: string; readReplies: boolean };

function key() {
  const value = Buffer.from(process.env.PASPAS_CRM_SMTP_KEY?.trim() ?? '', 'base64');
  return value.length === 32 ? value : null;
}

function binding(user: string, email: string) {
  return Buffer.from('paspas-crm-smtp:' + user + ':' + email);
}

function encrypt(password: string, secret: Buffer, user: string, email: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', secret, iv);
  cipher.setAAD(binding(user, email));
  const content = Buffer.concat([cipher.update(password, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), content].map(part => part.toString('base64url')).join('.');
}

function decrypt(row: Connection, secret: Buffer, user: string) {
  const [iv, tag, content] = row.password_cipher.split('.').map(part => Buffer.from(part, 'base64url'));
  const cipher = createDecipheriv('aes-256-gcm', secret, iv);
  cipher.setAAD(binding(user, row.email));
  cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(content), cipher.final()]).toString('utf8');
}

async function connection(user: string) {
  const [[row]] = await pool.execute<Connection[]>(
    'SELECT email,password_cipher,imap_enabled,checked_at FROM crm_smtp_connections WHERE user_id=?',
    [user],
  );
  return row;
}

export async function getCorporateMailbox(user: string): Promise<Account | null> {
  const secret = key();
  if (!secret) return null;
  const row = await connection(user);
  if (!row) return null;
  try {
    return { email: row.email, password: decrypt(row, secret, user), readReplies: Boolean(row.imap_enabled) };
  } catch {
    return null;
  }
}

function smtp(account: Account) {
  return nodemailer.createTransport({
    host, port: 465, secure: true,
    auth: { user: account.email, pass: account.password },
    tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
    connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 12000,
    disableFileAccess: true, disableUrlAccess: true,
  });
}

function imap(account: Account) {
  const client = new ImapFlow({
    host, port: 993, secure: true,
    auth: { user: account.email, pass: account.password },
    tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
    connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 12000,
    disableAutoIdle: true, logger: false,
  });
  client.on('error', () => {});
  return client;
}

async function verify(account: Account) {
  const tasks: Promise<unknown>[] = [smtp(account).verify()];
  if (account.readReplies) {
    const client = imap(account);
    tasks.push((async () => {
      try {
        await client.connect();
        await client.mailboxOpen('INBOX', { readOnly: true });
      } finally {
        client.close();
      }
    })());
  }
  const [outgoing, incoming] = await Promise.allSettled(tasks);
  if (outgoing.status === 'rejected') return 'SMTP doğrulanamadı. Posta adresini ve parolasını kontrol edin.';
  if (incoming?.status === 'rejected') return 'IMAP doğrulanamadı. Yanıt kontrolünü kapatarak yalnız gönderim için bağlanabilirsiniz.';
  return null;
}

export async function submitCorporateMail(account: Account, content: MailContent, id: string) {
  try {
    const result = await smtp(account).sendMail({
      from: account.email, to: content.to, cc: content.cc, subject: content.subject,
      text: content.text, messageId: '<' + id + '>',
      attachments: content.attachments.map(file => ({ filename: file.name, content: Buffer.from(file.data, 'base64') })),
    });
    const accepted = (result.accepted as Array<string | { address: string }>).map(recipient => (typeof recipient === 'string' ? recipient : recipient.address).toLowerCase());
    return accepted.includes(content.to.toLowerCase())
      ? { state: 'sent' as const, rejectedCc: content.cc.filter(recipient => !accepted.includes(recipient.toLowerCase())) }
      : { state: 'unconfirmed' as const };
  } catch (error) {
    const { code, command, responseCode } = error as { code?: string; command?: string; responseCode?: number };
    const rejected = code === 'EAUTH' || code === 'EENVELOPE' ||
      (command === 'DATA' && responseCode !== undefined && responseCode >= 400 && responseCode < 600);
    return { state: rejected ? 'rejected' as const : 'unconfirmed' as const };
  }
}

type SentMail = { id: string; messageId: string; participants: string[]; attemptedAt: string };
type Reply = NonNullable<ReturnType<typeof inspectCrmReply>>;

export async function readCorporateReplies(account: Account, sent: SentMail[]) {
  if (!sent.length) return [];

  const client = imap(account);
  try {
    await client.connect();
    await client.mailboxOpen('INBOX', { readOnly: true });
    const or = sent.flatMap(({ messageId }): SearchObject[] => [
      { header: { 'In-Reply-To': '<' + messageId + '>' } },
      { header: { References: '<' + messageId + '>' } },
    ]);
    const since = new Date(Math.min(...sent.map(item => Date.parse(item.attemptedAt.replace(' ', 'T') + 'Z'))));
    const uids = await client.search({ since, or }, { uid: true });
    if (!uids || uids.length === 0) return [];

    const replies: { draftId: string; reply: Reply }[] = [];
    for await (const item of client.fetch(uids.slice(-100), {
      source: { start: 0, maxLength: 256_000 }, internalDate: true,
    }, { uid: true })) {
      if (!item.source || !item.internalDate) continue;
      const parsed = await simpleParser(item.source, { skipHtmlToText: true, skipTextToHtml: true, skipImageLinks: true });
      const references = [parsed.inReplyTo, ...(Array.isArray(parsed.references) ? parsed.references : [parsed.references])];
      const draft = references.map(value => sent.find(entry => '<' + entry.messageId.toLowerCase() + '>' === value?.trim().toLowerCase())).find(Boolean);
      if (!draft) continue;
      const sender = parsed.from?.value.length === 1 ? parsed.from.value[0].address : null;
      if (!sender) continue;
      const inboxId = parsed.messageId || String(client.mailbox && client.mailbox.uidValidity) + ':' + item.uid;
      const id = 'smtp-' + createHash('sha256').update(account.email + ':' + inboxId).digest('hex');
      const headers = [
        { name: 'from', value: sender },
        { name: 'subject', value: parsed.subject ?? '' },
        { name: 'in-reply-to', value: '<' + draft.messageId + '>' },
        ...['auto-submitted', 'precedence'].map(name => ({ name, value: String(parsed.headers.get(name) ?? '') })),
      ];
      const type = parsed.headers.get('content-type') as { params?: Record<string, string> } | undefined;
      if (type?.params?.['report-type']) headers.push({ name: 'content-type', value: 'report-type=' + type.params['report-type'] });
      const reply = inspectCrmReply({
        id, threadId: draft.id, internalDate: String(new Date(item.internalDate).getTime()),
        payload: { mimeType: 'text/plain', headers, body: { data: Buffer.from(parsed.text ?? '').toString('base64url') } },
      }, draft.messageId, draft.participants, account.email);
      if (reply) replies.push({ draftId: draft.id, reply });
    }
    return replies;
  } finally {
    client.close();
  }
}

const actor = (req: FastifyRequest) => (req.user as { sub: string }).sub;

export function registerCorporateMail(app: FastifyInstance) {
  const preHandler = makeAdminPermissionGuard('admin.crm_aktiviteler');
  const limited = { preHandler, bodyLimit: 4096, config: { rateLimit: { max: 8, timeWindow: '1 minute' } } };

  app.get(base, { preHandler }, async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const available = Boolean(key());
    const row = available ? await connection(actor(req)) : null;
    return { available, host, domain, email: row?.email ?? null, checkedAt: row?.checked_at ?? null, readReplies: Boolean(row?.imap_enabled) };
  });

  app.put(base, limited, async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const secret = key();
    if (!secret) return reply.code(503).send({ error: { message: 'Kurumsal e-posta bağlantısı şu anda kullanılamıyor.' } });
    const input = connectionSchema.safeParse(req.body);
    if (!input.success) return reply.code(400).send({ error: { message: '@promats.com.tr posta adresinizi ve posta parolanızı girin.' } });
    const error = await verify(input.data);
    if (error) return reply.code(422).send({ error: { message: error } });
    const user = actor(req);
    const { email, password, readReplies } = input.data;
    await pool.execute(`
      INSERT INTO crm_smtp_connections (user_id,email,password_cipher,imap_enabled) VALUES (?,?,?,?)
      ON DUPLICATE KEY UPDATE email=VALUES(email),password_cipher=VALUES(password_cipher),imap_enabled=VALUES(imap_enabled),checked_at=NOW()
    `, [user, email, encrypt(password, secret, user, email), readReplies]);
    return { email, readReplies };
  });

  app.post(base + '/test', limited, async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const user = actor(req);
    const secret = key();
    const row = secret ? await connection(user) : null;
    if (!secret || !row) return reply.code(409).send({ error: { message: 'Önce kurumsal e-posta hesabınızı bağlayın.' } });
    let password: string;
    try {
      password = decrypt(row, secret, user);
    } catch {
      return reply.code(409).send({ error: { message: 'Hesabı yeniden bağlayarak parolanızı güncelleyin.' } });
    }
    const error = await verify({ email: row.email, password, readReplies: Boolean(row.imap_enabled) });
    if (error) return reply.code(422).send({ error: { message: error } });
    await pool.execute('UPDATE crm_smtp_connections SET checked_at=NOW() WHERE user_id=? AND password_cipher=?', [user, row.password_cipher]);
    return { ok: true };
  });

  app.delete(base, limited, async (req, reply) => {
    await pool.execute('DELETE FROM crm_smtp_connections WHERE user_id=?', [actor(req)]);
    return reply.code(204).send();
  });
}
