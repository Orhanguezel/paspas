import { describe, expect, it } from 'bun:test';

import { describeAuditActivity, detectAuditModule } from '../activity';
import { listAdminAuditLogs } from '../controller';
import { listAuditQuerySchema } from '../validation';

type FakeReply = {
  statusCode?: number;
  payload?: unknown;
  code: (statusCode: number) => FakeReply;
  send: (payload: unknown) => unknown;
};

function createFakeReply(): FakeReply {
  return {
    code(statusCode: number) {
      this.statusCode = statusCode;
      return this;
    },
    send(payload: unknown) {
      this.payload = payload;
      return payload;
    },
  };
}

describe('admin_audit validation', () => {
  it('applies default pagination', () => {
    const parsed = listAuditQuerySchema.parse({});
    expect(parsed.limit).toBe(100);
    expect(parsed.offset).toBe(0);
    expect(parsed.order).toBe('desc');
  });

  it('rejects invalid query values', () => {
    expect(listAuditQuerySchema.safeParse({ actorUserId: '' }).success).toBe(false);
    expect(listAuditQuerySchema.safeParse({ method: 'GET' }).success).toBe(false);
    expect(listAuditQuerySchema.safeParse({ moduleKey: 'foo' }).success).toBe(false);
    expect(listAuditQuerySchema.safeParse({ statusCode: 99 }).success).toBe(false);
    expect(listAuditQuerySchema.safeParse({ dateFrom: '04-03-2026' }).success).toBe(false);
  });
});

describe('admin_audit controller', () => {
  it('returns 400 on invalid list query', async () => {
    const req = {
      query: { actorUserId: '' },
      log: { error: () => {} },
    } as any;
    const reply = createFakeReply() as any;

    await listAdminAuditLogs(req, reply);

    expect(reply.statusCode).toBe(400);
    expect(reply.payload).toMatchObject({
      error: { message: 'gecersiz_sorgu_parametreleri' },
    });
  });
});

describe('admin audit activity descriptions', () => {
  it('recognizes stored module paths with and without the API prefix', () => {
    expect(detectAuditModule('/api/admin/stoklar/123/duzelt').key).toBe('stoklar');
    expect(detectAuditModule('/admin/crm/companies').key).toBe('crm');
    expect(detectAuditModule('/api/admin/stoklar-baska-yol').key).toBe('diger');
  });

  it('describes a verified sign-in and an approved MCP theme change', () => {
    expect(describeAuditActivity({
      action: 'AUTH_SIGN_IN', method: 'POST', path: '/api/auth/token', route: '/api/auth/token', status_code: 200,
    })).toBe('Panele giriş yaptı.');
    expect(describeAuditActivity({
      action: 'PANEL_THEME_MCP_SAVED', method: 'SYSTEM', path: '/api/admin/panel-theme', route: null, status_code: 200,
    })).toBe('MCP üzerinden panel temasını kaydetti.');
  });

  it('does not describe a failed write as a completed change', () => {
    expect(describeAuditActivity({
      action: '', method: 'POST', path: '/api/admin/stoklar/123/duzelt',
      route: '/api/admin/stoklar/:id/duzelt', status_code: 403,
    })).toBe('Stoklar bölümündeki işlem tamamlanamadı.');
  });
});
