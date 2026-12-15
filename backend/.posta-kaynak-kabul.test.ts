import { expect, spyOn, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import jwt from '@fastify/jwt';
import Fastify from 'fastify';
import nodemailer from 'nodemailer';
import { registerMail } from './src/modules/mail/router';
import { getSmtpConfigSource, readEnvironmentSmtpSettings } from './src/modules/siteSettings/smtp-settings';
import { getSmtpSettings } from './src/modules/siteSettings/service';

test('kurumsal posta kaynağı eksik yapılandırmada kapalı kalır', async () => {
  expect(process.env.SMTP_PASS).toBeUndefined();
  const app = Fastify();
  const loopbackFetch = globalThis.fetch;
  const smtp = spyOn(nodemailer, 'createTransport').mockImplementation(() => { throw Error('SMTP transport called'); });
  const fetcher = spyOn(globalThis, 'fetch').mockImplementation(async () => { throw Error('Network called'); });
  try {
    await app.register(jwt, { secret: randomUUID() });
    await app.register(registerMail, { prefix: '/api' });
    const origin = await app.listen({ host: '127.0.0.1', port: 0 });
    const url = origin + '/api/mail/settings-source';
    const headers = { authorization: 'Bearer ' + app.jwt.sign({ sub: randomUUID(), role: 'admin' }) };
    expect(getSmtpConfigSource()).toBe('environment');
    expect(readEnvironmentSmtpSettings()).toBeNull();
    await expect(getSmtpSettings()).rejects.toThrow('smtp_environment_not_configured');
    expect((await loopbackFetch(url)).status).toBe(401);
    const selected = await loopbackFetch(url, { headers });
    expect(selected.status).toBe(200);
    expect(await selected.json()).toEqual({ source: 'environment', configured: false });
    expect(selected.headers.get('cache-control')).toBe('private, no-store');
    expect(getSmtpConfigSource('database')).toBe('database');
    expect(getSmtpConfigSource('yanlis')).toBe('invalid');
    expect(smtp).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    fetcher.mockRestore();
    smtp.mockRestore();
    await app.close();
  }
});
