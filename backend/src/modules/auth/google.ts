import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { CodeChallengeMethod, OAuth2Client, type TokenPayload } from 'google-auth-library';
import { eq } from 'drizzle-orm';
import type { RowDataPacket } from 'mysql2';
import { z } from 'zod';
import { db, pool } from '@/db/client';
import { users } from './schema';
import { ensureProfileRow, getJWT, issueTokens, setAccessCookie, setRefreshCookie } from './controller';
import { getPrimaryRole } from '@/modules/userRoles/service';
import { setSignInAuditActor } from '@/common/hooks/adminAudit';

const callbackPath = '/api/auth/google/donus';
const cookieName = 'paspas_google_signin';
const stateLifetime = 600;
const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, signed: true, path: callbackPath };
const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const stateSchema = z.object({ state: tokenSchema, nonce: tokenSchema, verifier: tokenSchema, expires: z.number(), actorId: z.string().max(36).nullable() });
const callbackSchema = z.object({ state: tokenSchema, code: z.string().min(1).max(2048) });
const panelHomes: Record<string, string> = { admin: '/admin/dashboard', operator: '/admin/operator', sevkiyatci: '/admin/sevkiyat', satin_almaci: '/admin/satin-alma' };
const randomToken = () => randomBytes(32).toString('base64url');

type Binding = RowDataPacket & { user_id: string; google_email: string };

function credentials() {
  const clientId = process.env.PASPAS_GOOGLE_LOGIN_CLIENT_ID?.trim();
  const secret = process.env.PASPAS_GOOGLE_LOGIN_CLIENT_SECRET?.trim();
  const redirectUri = process.env.PASPAS_GOOGLE_LOGIN_REDIRECT_URI?.trim();
  if (!clientId || !secret || !redirectUri) return undefined;
  try {
    const url = new URL(redirectUri);
    if (url.pathname !== callbackPath || url.search || url.hash || url.username || url.password) return undefined;
    if (url.protocol !== 'https:' && !(process.env.NODE_ENV !== 'production' && url.hostname === 'localhost')) return undefined;
    return { clientId, redirectUri, client: new OAuth2Client(clientId, secret, redirectUri) };
  } catch {
    return undefined;
  }
}

function signedInActor(req: FastifyRequest) {
  const token = req.cookies.access_token ?? req.cookies.accessToken;
  if (!token) return null;
  try {
    const value = getJWT(req.server).verify(token);
    return !value.purpose && typeof value.sub === 'string' ? value.sub : null;
  } catch {
    return null;
  }
}

// Google's domain claim establishes authoritative ownership for Workspace identities.
// A separately verified address in a consumer Google account must be linked from Paspas first.
export function isGoogleAuthoritative(profile: Pick<TokenPayload, 'email_verified' | 'hd'>, email: string) {
  const domain = email.split('@').at(-1);
  return profile.email_verified === true && (domain === 'gmail.com' || Boolean(profile.hd));
}

function replyResult(reply: FastifyReply, result: string, linkedFlow: boolean) {
  const path = linkedFlow ? '/admin/profile' : '/auth/login';
  return reply.redirect(`${path}?google=${encodeURIComponent(result)}`, 303);
}

export function registerGoogleLogin(app: FastifyInstance) {
  const base = '/auth/google';
  const limit = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };
  app.get(`${base}/durum`, async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const config = credentials();
    if (!config) return { available: false, linkedEmail: null };
    const actor = signedInActor(req);
    if (!actor) return { available: true, linkedEmail: null };
    const [rows] = await pool.execute<Binding[]>('SELECT google_email FROM auth_google_bindings WHERE user_id = ?', [actor]);
    return { available: true, linkedEmail: rows[0]?.google_email ?? null };
  });

  app.get(`${base}/baslat`, limit, async (req, reply) => {
    const linkedFlow = (req.query as { bagla?: string }).bagla === '1';
    const config = credentials();
    if (!config) return replyResult(reply, 'kapali', linkedFlow);
    const actorId = linkedFlow ? signedInActor(req) : null;
    if (linkedFlow && !actorId) return replyResult(reply, 'oturum', false);
    const state = { state: randomToken(), nonce: randomToken(), verifier: randomToken(), expires: Date.now() + stateLifetime * 1000, actorId };
    const challenge = createHash('sha256').update(state.verifier).digest('base64url');
    const url = new URL(config.client.generateAuthUrl({
      scope: ['openid', 'email'], state: state.state, prompt: 'select_account',
      code_challenge: challenge, code_challenge_method: CodeChallengeMethod.S256,
    }));
    url.searchParams.set('nonce', state.nonce);
    reply.header('Cache-Control', 'no-store').setCookie(cookieName, JSON.stringify(state), { ...cookieOptions, maxAge: stateLifetime });
    return reply.redirect(url.toString(), 303);
  });

  app.get(`${base}/donus`, limit, async (req, reply) => {
    reply.header('Cache-Control', 'no-store').header('Referrer-Policy', 'no-referrer');
    const signed = req.unsignCookie(req.cookies[cookieName] ?? '');
    reply.clearCookie(cookieName, { path: callbackPath });
    let saved: z.infer<typeof stateSchema> | undefined;
    if (signed.valid && signed.value) {
      try { saved = stateSchema.parse(JSON.parse(signed.value)); } catch { saved = undefined; }
    }
    const linkedFlow = Boolean(saved?.actorId);
    const query = callbackSchema.safeParse(req.query);
    if (!saved || saved.expires < Date.now() || !query.success ||
      !timingSafeEqual(Buffer.from(query.data.state), Buffer.from(saved.state))) return replyResult(reply, 'oturum', linkedFlow);
    if (linkedFlow && saved.actorId !== signedInActor(req)) return replyResult(reply, 'oturum', false);
    const config = credentials();
    if (!config) return replyResult(reply, 'kapali', linkedFlow);

    try {
      const { tokens } = await config.client.getToken({ code: query.data.code, codeVerifier: saved.verifier, redirect_uri: config.redirectUri });
      if (!tokens.id_token) return replyResult(reply, 'dogrulama', linkedFlow);
      const ticket = await config.client.verifyIdToken({ idToken: tokens.id_token, audience: config.clientId });
      const profile = ticket.getPayload();
      const email = z.string().email().max(254).safeParse(profile?.email?.trim().toLowerCase());
      if (!profile?.sub || profile.nonce !== saved.nonce || !email.success || profile.email_verified !== true) {
        return replyResult(reply, 'dogrulama', linkedFlow);
      }
      const [bindings] = await pool.execute<Binding[]>('SELECT user_id, google_email FROM auth_google_bindings WHERE google_subject = ?', [profile.sub]);
      const linkedId = bindings[0]?.user_id;
      if (linkedFlow && linkedId && linkedId !== saved.actorId) return replyResult(reply, 'bagli', true);
      const userId = saved.actorId ?? linkedId;
      if (!userId && !isGoogleAuthoritative(profile, email.data)) return replyResult(reply, 'baglama_gerekli', false);
      const [user] = await db.select().from(users).where(userId ? eq(users.id, userId) : eq(users.email, email.data)).limit(1);
      if (!user?.is_active) return replyResult(reply, 'hesap', linkedFlow);
      const role = await getPrimaryRole(user.id);
      const destination = panelHomes[role];
      if (!destination) return replyResult(reply, 'hesap', linkedFlow);

      if (!linkedId) {
        const [current] = await pool.execute<Binding[]>('SELECT user_id FROM auth_google_bindings WHERE user_id = ?', [user.id]);
        if (current.length) return replyResult(reply, 'bagli', linkedFlow);
        try {
          await pool.execute('INSERT INTO auth_google_bindings (google_subject,user_id,google_email) VALUES (?,?,?)', [profile.sub,user.id,email.data]);
        } catch (error) {
          if ((error as { code?: string }).code === 'ER_DUP_ENTRY') return replyResult(reply, 'bagli', linkedFlow);
          throw error;
        }
      }
      if (linkedFlow) return replyResult(reply, 'baglandi', true);
      await db.update(users).set({ last_sign_in_at: new Date(), updated_at: new Date() }).where(eq(users.id, user.id));
      await ensureProfileRow(user.id);
      const { access, refresh } = await issueTokens(req.server, user, role);
      setAccessCookie(reply, access, req);
      setRefreshCookie(reply, refresh, req);
      setSignInAuditActor(req, { userId: user.id, email: user.email, role });
      return reply.redirect(destination, 303);
    } catch (error) {
      req.log.warn({ code: (error as { code?: string }).code ?? null }, 'google_signin_failed');
      return replyResult(reply, 'dogrulama', linkedFlow);
    }
  });
}
