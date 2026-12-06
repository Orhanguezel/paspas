export function redactSettingsAuditBody(path: string | null, payload: unknown): unknown {
  if (!path || !/^\/(?:api\/)?admin\/site_settings(?:\/|$)/i.test(path) || payload == null) return payload;
  if (typeof payload !== 'object' || Array.isArray(payload)) return '[redacted]';
  const { body, ...metadata } = payload as Record<string, unknown>;
  return { ...metadata, body: body == null ? body : '[redacted]' };
}
