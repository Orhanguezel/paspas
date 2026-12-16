import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import cookie from '@fastify/cookie';
import Fastify, { type FastifyInstance } from 'fastify';
import { OAuth2Client } from 'google-auth-library';
import { isGoogleAuthoritative, registerGoogleLogin } from '../google';

let app: FastifyInstance;
const envKeys = ['PASPAS_GOOGLE_LOGIN_CLIENT_ID', 'PASPAS_GOOGLE_LOGIN_CLIENT_SECRET', 'PASPAS_GOOGLE_LOGIN_REDIRECT_URI'] as const;
const previous = envKeys.map(key => process.env[key]);

beforeEach(async () => {
  process.env.PASPAS_GOOGLE_LOGIN_CLIENT_ID = 'fixture-client';
  process.env.PASPAS_GOOGLE_LOGIN_CLIENT_SECRET = 'fixture-secret';
  process.env.PASPAS_GOOGLE_LOGIN_REDIRECT_URI = 'http://localhost/api/auth/google/donus';
  app = Fastify();
  await app.register(cookie, { secret: 'isolated-test-cookie-secret' });
  await app.register(async api => registerGoogleLogin(api), { prefix: '/api' });
});

afterEach(async () => {
  await app.close();
  for (const [index, key] of envKeys.entries()) {
    if (previous[index] === undefined) delete process.env[key];
    else process.env[key] = previous[index];
  }
});

describe('Paspas Google login', () => {
  it('only treats Gmail and Google Workspace addresses as authoritative', () => {
    expect(isGoogleAuthoritative({email_verified:true}, 'a@gmail.com')).toBe(true);
    expect(isGoogleAuthoritative({email_verified:true,hd:'company.test'}, 'a@company.test')).toBe(true);
    expect(isGoogleAuthoritative({email_verified:true}, 'a@company.test')).toBe(false);
    expect(isGoogleAuthoritative({email_verified:false}, 'a@gmail.com')).toBe(false);
  });

  it('requests login scopes and binds state, nonce and PKCE to the session', async () => {
    const response = await app.inject('/api/auth/google/baslat');
    expect(response.statusCode).toBe(303);
    const next = new URL(response.headers.location!);
    expect(next.origin).toBe('https://accounts.google.com');
    expect(new Set(next.searchParams.get('scope')?.split(' '))).toEqual(new Set(['openid','email']));
    expect(next.searchParams.get('code_challenge_method')).toBe('S256');
    expect(next.searchParams.get('state')).toHaveLength(43);
    expect(next.searchParams.get('nonce')).toHaveLength(43);
    expect(String(response.headers['set-cookie']).includes('HttpOnly')).toBe(true);
    expect(String(response.headers['set-cookie']).includes('SameSite=Lax')).toBe(true);
  });

  it('rejects callback state from a different browser and malformed state before token exchange', async () => {
    const started = await app.inject('/api/auth/google/baslat');
    const query = new URL(started.headers.location!).searchParams;
    const session = String(started.headers['set-cookie']).split(';')[0];
    const exchange = spyOn(OAuth2Client.prototype, 'getToken');
    try {
      for (const [state, cookieValue] of [[query.get('state'), undefined], ['c'.repeat(43), session], ['å'.repeat(43), session]]) {
        const answer = await app.inject({ url: `/api/auth/google/donus?code=unused&state=${encodeURIComponent(state ?? '')}`, ...(cookieValue ? { headers: { cookie: cookieValue } } : {}) });
        expect(answer.statusCode).toBe(303);
        expect(answer.headers.location).toBe('/auth/login?google=oturum');
      }
      expect(exchange).not.toHaveBeenCalled();
    } finally { exchange.mockRestore(); }
  });
});
