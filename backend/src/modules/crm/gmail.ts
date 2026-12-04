import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { CodeChallengeMethod, OAuth2Client } from 'google-auth-library';
import type { RowDataPacket } from 'mysql2';
import { z } from 'zod';
import { makeAdminPermissionGuard } from '@/common/middleware/permissions';
import { pool } from '@/db/client';

const base = '/crm/eposta';
const callbackPath = '/api/admin/crm/eposta/google/donus';
const cookie = 'paspas_gmail_oauth';
const scopes = ['https://www.googleapis.com/auth/gmail.send', 'https://www.googleapis.com/auth/gmail.readonly'];
const stateLifetime = 600;
const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, signed: true, path: callbackPath };
const randomToken = () => randomBytes(32).toString('base64url');
const tokenFormat = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const savedState = z.object({ state: tokenFormat, verifier: tokenFormat, actorId: z.string().min(1).max(36), expires: z.number() });
const oauthResult = z.object({ state: tokenFormat, code: z.string().min(1).max(2048) });
const mailboxProfile = z.object({ emailAddress: z.string().email().max(254) });
type ConnectionRow = RowDataPacket & { email: string; refresh_cipher: string; checked_at: string };

function configuration() {
  const clientId = process.env.PASPAS_GMAIL_CLIENT_ID?.trim();
  const clientSecret = process.env.PASPAS_GMAIL_CLIENT_SECRET?.trim();
  const redirect = process.env.PASPAS_GMAIL_REDIRECT_URI?.trim();
  const key = Buffer.from(process.env.PASPAS_GMAIL_TOKEN_KEY?.trim() ?? '', 'base64');
  if (!clientId || !clientSecret || !redirect || key.length !== 32) return undefined;
  try {
    const url = new URL(redirect);
    if (url.pathname !== callbackPath || url.search || url.hash || url.username || url.password) return undefined;
    if (url.protocol !== 'https:' && !(process.env.NODE_ENV !== 'production' && url.hostname === 'localhost')) return undefined;
    return { clientId, redirect, key, client: new OAuth2Client(clientId, clientSecret, redirect) };
  } catch {
    return undefined;
  }
}

function encrypt(refresh: string, key: Buffer, actorId: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(actorId));
  const token = Buffer.concat([cipher.update(refresh, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), token].map(value => value.toString('base64url')).join('.');
}

function decrypt(value: string, key: Buffer, actorId: string) {
  const parts = value.split('.');
  if (parts.length !== 3) throw new Error('invalid_token_cipher');
  const [iv, tag, token] = parts.map(part => Buffer.from(part, 'base64url'));
  const cipher = createDecipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(actorId));
  cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(token), cipher.final()]).toString('utf8');
}

function actor(req: FastifyRequest) {
  return (req.user as { sub: string }).sub;
}

async function getConnection(actorId: string) {
  const [rows] = await pool.execute<ConnectionRow[]>('SELECT email,refresh_cipher,checked_at FROM crm_gmail_connections WHERE user_id = ?', [actorId]);
  return rows[0];
}

export async function getCrmMailbox(actorId: string) {
  const config = configuration();
  const row = config && await getConnection(actorId);
  if (!config || !row) return null;
  config.client.setCredentials({ refresh_token: decrypt(row.refresh_cipher, config.key, actorId) });
  return { email: row.email, client: config.client };
}

async function profile(client: OAuth2Client) {
  const response = await client.request<unknown>({ url: 'https://gmail.googleapis.com/gmail/v1/users/me/profile', timeout: 10000 });
  return mailboxProfile.parse(response.data).emailAddress.toLowerCase();
}

export function registerCrmGmail(app: FastifyInstance) {
  const preHandler = makeAdminPermissionGuard('admin.crm_aktiviteler');
  const limited = { preHandler, config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };
  const next = (status: string) => '/admin/crm/takip?posta=' + status;

  app.get(`${base}/durum`, { preHandler }, async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    if (!configuration()) return { available: false, email: null, checkedAt: null };
    const row = await getConnection(actor(req));
    return { available: true, email: row?.email ?? null, checkedAt: row?.checked_at ?? null };
  });

  app.get(`${base}/google/baslat`, limited, async (req, reply) => {
    const config = configuration();
    if (!config) return reply.redirect(next('kapali'), 303);
    const data = { state: randomToken(), verifier: randomToken(), actorId: actor(req), expires: Date.now() + stateLifetime * 1000 };
    reply.header('Cache-Control', 'no-store').setCookie(cookie, JSON.stringify(data), { ...cookieOptions, maxAge: stateLifetime });
    const url = config.client.generateAuthUrl({
      access_type: 'offline', prompt: 'consent select_account', scope: scopes, state: data.state,
      code_challenge_method: CodeChallengeMethod.S256, code_challenge: createHash('sha256').update(data.verifier).digest('base64url'),
    });
    return reply.redirect(url, 303);
  });

  app.get(`${base}/google/donus`, limited, async (req, reply) => {
    reply.header('Cache-Control', 'no-store').header('Referrer-Policy', 'no-referrer');
    const stored = req.unsignCookie(req.cookies[cookie] ?? '');
    reply.clearCookie(cookie, { path: callbackPath });
    const query = oauthResult.safeParse(req.query);
    const config = configuration();
    const actorId = actor(req);
    if (!config || !stored.valid || !stored.value || !query.success) return reply.redirect(next('oturum'), 303);
    try {
      const data = savedState.parse(JSON.parse(stored.value));
      if (data.actorId !== actorId || data.expires < Date.now() ||
        !timingSafeEqual(Buffer.from(data.state), Buffer.from(query.data.state))) return reply.redirect(next('oturum'), 303);
      const { tokens } = await config.client.getToken({ code: query.data.code, codeVerifier: data.verifier, redirect_uri: config.redirect });
      const granted = new Set((tokens.scope ?? '').split(/\s+/));
      if (!tokens.refresh_token || scopes.some(scope => !granted.has(scope))) return reply.redirect(next('izin'), 303);
      config.client.setCredentials(tokens);
      const email = await profile(config.client);
      await pool.execute(`INSERT INTO crm_gmail_connections (user_id,email,refresh_cipher) VALUES (?,?,?)
        ON DUPLICATE KEY UPDATE email=VALUES(email),refresh_cipher=VALUES(refresh_cipher),connected_at=NOW(),checked_at=NOW()`,
      [actorId, email, encrypt(tokens.refresh_token, config.key, actorId)]);
      return reply.redirect(next('baglandi'), 303);
    } catch (error) {
      req.log.warn({ code: (error as { code?: string }).code ?? null }, 'crm_gmail_connection_failed');
      return reply.redirect(next('hata'), 303);
    }
  });

  app.post(`${base}/test`, limited, async (req, reply) => {
    const config = configuration();
    const actorId = actor(req);
    const row = config && await getConnection(actorId);
    if (!config || !row) return reply.code(409).send({ error: { message: 'Önce Gmail hesabınızı bağlayın.' } });
    try {
      config.client.setCredentials({ refresh_token: decrypt(row.refresh_cipher, config.key, actorId) });
      const email = await profile(config.client);
      if (email !== row.email) return reply.code(409).send({ error: { message: 'Bağlı Gmail hesabı değişmiş. Yeniden bağlayın.' } });
      await pool.execute('UPDATE crm_gmail_connections SET checked_at=NOW() WHERE user_id=? AND refresh_cipher=?', [actorId,row.refresh_cipher]);
      return { ok: true, email };
    } catch {
      return reply.code(409).send({ error: { message: 'Gmail bağlantısı doğrulanamadı. Hesabı yeniden bağlayabilirsiniz.' } });
    }
  });
}
