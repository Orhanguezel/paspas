import { z } from 'zod';

export const SMTP_PASSWORD_KEY = 'smtp_password';
export const SMTP_SETTING_KEYS = [
  'smtp_host',
  'smtp_port',
  'smtp_username',
  SMTP_PASSWORD_KEY,
  'smtp_from_email',
  'smtp_from_name',
  'smtp_ssl',
] as const;

export const SMTP_PASSWORD_PLACEHOLDER = String.raw`^\s*(?:[*•]*|__SET_IN_ENV__)\s*$`;
const placeholder = new RegExp(SMTP_PASSWORD_PLACEHOLDER, 'i');

export function isUsableSmtpPassword(value: unknown): value is string {
  return typeof value === 'string' && !placeholder.test(value);
}

export function getSmtpConfigSource(source = process.env.SMTP_CONFIG_SOURCE) {
  const selected = source?.trim();
  if (!selected || selected === 'database') return 'database';
  if (selected === 'environment') return 'environment';
  return 'invalid';
}

const emailAddress = z.string().email();

export function readEnvironmentSmtpSettings(input = process.env) {
  const host = input.SMTP_HOST?.trim() ?? '';
  const portText = input.SMTP_PORT?.trim() ?? '';
  const port = Number(portText);
  const username = input.SMTP_USER?.trim() ?? '';
  const password = input.SMTP_PASS;
  const from = emailAddress.safeParse(input.MAIL_FROM?.trim());
  const tls = input.SMTP_SECURE?.trim().toLowerCase() ?? '';

  if (!host || /[\s/\\]/.test(host) || !/^\d+$/.test(portText) || port < 1 || port > 65535 ||
      !username || !isUsableSmtpPassword(password) || !from.success ||
      !/^(?:1|0|true|false|yes|no|on|off)$/.test(tls)) return null;

  const secure = /^(?:1|true|yes|on)$/.test(tls);
  return { host, port, username, password, fromEmail: from.data, fromName: null, secure, requireTLS: !secure };
}
