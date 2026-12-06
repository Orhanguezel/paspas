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
