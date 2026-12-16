import { and, asc, desc, eq, gte, lt, like, lte, not, or, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';

import { db } from '@/db/client';
import { users } from '@/modules/auth/schema';

import { adminAuditLogs } from './schema';
import type { NewAdminAuditLog } from './schema';
import type { ListAuditQuery } from './validation';

import { AUDIT_MODULES, describeAuditActivity, detectAuditModule, type AuditModuleKey } from './activity';

type AuditImpactLevel = 'bilgi' | 'uyari' | 'kritik';

export type AdminAuditLogListItem = {
  id: string;
  actor_user_id: string | null;
  actor_email: string | null;
  actor_name: string | null;
  activity_text: string;
  actor_role: string | null;
  action: string;
  resource: string | null;
  resource_id: string | null;
  method: string;
  path: string;
  route: string | null;
  status_code: number;
  request_id: string | null;
  ip: string | null;
  user_agent: string | null;
  payload: unknown;
  created_at: Date;
  module_key: AuditModuleKey;
  module_label: string;
  impact_level: AuditImpactLevel;
  success: boolean;
};

export type AuditSummary = {
  totalKayit: number;
  basarili: number;
  hatali: number;
  kritik: number;
  bugun: number;
};

type ListResult = {
  items: AdminAuditLogListItem[];
  total: number;
  summary: AuditSummary;
};

function matchesPath(prefix: string): SQL {
  return or(...['', '/api', '/api/v1'].flatMap((base) => {
    const path = base + prefix;
    return [
      eq(adminAuditLogs.path, path),
      sql`left(${adminAuditLogs.path}, ${path.length + 1}) = ${path + '/'}`,
    ];
  }))!;
}

function buildWhere(query: ListAuditQuery): SQL | undefined {
  const conditions: SQL[] = [];

  if (query.q) {
    conditions.push(or(
      like(users.full_name, `%${query.q}%`),
      like(users.email, `%${query.q}%`),
      like(adminAuditLogs.actor_email, `%${query.q}%`),
      like(adminAuditLogs.action, `%${query.q}%`),
      like(adminAuditLogs.resource, `%${query.q}%`),
      like(adminAuditLogs.path, `%${query.q}%`),
      like(adminAuditLogs.request_id, `%${query.q}%`),
    ) as SQL);
  }
  if (query.actorUserId) {
    conditions.push(eq(adminAuditLogs.actor_user_id, query.actorUserId));
  }
  if (query.method) {
    conditions.push(eq(adminAuditLogs.method, query.method));
  }
  if (query.resource) {
    conditions.push(eq(adminAuditLogs.resource, query.resource));
  }
  if (query.moduleKey === 'diger') {
    conditions.push(not(or(...AUDIT_MODULES.flatMap(([, , ...paths]) => paths.map(matchesPath)))!));
  } else if (query.moduleKey) {
    const rule = AUDIT_MODULES.find(([key]) => key === query.moduleKey);
    if (rule) conditions.push(or(...rule.slice(2).map(matchesPath))!);
  }
  if (query.result === 'success') conditions.push(lt(adminAuditLogs.status_code, 400));
  if (query.result === 'failed') conditions.push(gte(adminAuditLogs.status_code, 400));
  if (query.statusCode !== undefined) {
    conditions.push(eq(adminAuditLogs.status_code, query.statusCode));
  }
  if (query.dateFrom) {
    conditions.push(gte(adminAuditLogs.created_at, new Date(`${query.dateFrom}T00:00:00.000+03:00`)));
  }
  if (query.dateTo) {
    conditions.push(lte(adminAuditLogs.created_at, new Date(`${query.dateTo}T23:59:59.999+03:00`)));
  }

  if (conditions.length === 0) return undefined;
  if (conditions.length === 1) return conditions[0];
  return and(...conditions);
}

function detectImpactLevel(method: string, statusCode: number): AuditImpactLevel {
  if (statusCode >= 500) return 'kritik';
  if (statusCode >= 400) return 'uyari';
  if (method === 'DELETE') return 'uyari';
  return 'bilgi';
}

export async function repoListAuditLogs(query: ListAuditQuery): Promise<ListResult> {
  const where = buildWhere(query);
  const orderBy = query.order === 'asc' ? asc : desc;
  const actorJoin = eq(adminAuditLogs.actor_user_id, users.id);

  const [items, countResult, summaryRows] = await Promise.all([
    db.select({ log: adminAuditLogs, actorName: users.full_name, actorEmail: users.email })
      .from(adminAuditLogs).leftJoin(users, actorJoin).where(where)
      .orderBy(orderBy(adminAuditLogs.created_at), orderBy(adminAuditLogs.id)).limit(query.limit).offset(query.offset),
    db.select({ count: sql<number>`count(*)` }).from(adminAuditLogs).leftJoin(users, actorJoin).where(where),
    db.select({
      total_kayit: sql<number>`count(*)`,
      basarili: sql<number>`sum(case when ${adminAuditLogs.status_code} < 400 then 1 else 0 end)`,
      hatali: sql<number>`sum(case when ${adminAuditLogs.status_code} >= 400 then 1 else 0 end)`,
      kritik: sql<number>`sum(case when ${adminAuditLogs.status_code} >= 500 then 1 else 0 end)`,
      bugun: sql<number>`sum(case when date(date_add(${adminAuditLogs.created_at}, interval 3 hour)) = date(date_add(utc_timestamp(), interval 3 hour)) then 1 else 0 end)`,
    }).from(adminAuditLogs).leftJoin(users, actorJoin).where(where),
  ]);

  const mappedItems = items.map(({ log: item, actorName, actorEmail }) => {
    const moduleInfo = detectAuditModule(item.path);
    return {
      ...item,
      actor_name: actorName,
      actor_email: item.actor_email ?? actorEmail,
      activity_text: describeAuditActivity(item),
      module_key: moduleInfo.key,
      module_label: moduleInfo.label,
      impact_level: detectImpactLevel(item.method, item.status_code),
      success: item.status_code < 400,
    };
  }) as AdminAuditLogListItem[];

  const summary = summaryRows[0];
  return {
    items: mappedItems,
    total: Number(countResult[0]?.count ?? 0),
    summary: {
      totalKayit: Number(summary?.total_kayit ?? 0),
      basarili: Number(summary?.basarili ?? 0),
      hatali: Number(summary?.hatali ?? 0),
      kritik: Number(summary?.kritik ?? 0),
      bugun: Number(summary?.bugun ?? 0),
    },
  };
}

export async function insertAdminAuditLog(payload: NewAdminAuditLog): Promise<void> {
  await db.insert(adminAuditLogs).values(payload);
}
