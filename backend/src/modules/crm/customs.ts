import { z } from 'zod';
import { pool } from '@/db/client';
import { snapshot } from '@/modules/crm-enrichment/repository';
import { companyCustomsShipments, customsFilters, searchCustomsShipments, type CustomsFilters } from '@/modules/firma-bulma/crm-customs';
import { writeCrmAudit } from './audit';

export async function customsProductSearch(actor: string, filters: CustomsFilters) {
  const result = await searchCustomsShipments(filters);
  await writeCrmAudit({ actorUserId: actor, action: 'CRM_CUSTOMS_PRODUCT_SEARCH', resource: 'gumruk',
    resourceId: 'product-search', meta: { filters, count: result.totals.records, truncated: result.truncated } });
  return result;
}

export async function customsCompanySearch(actor: string | null, id: string, filters: CustomsFilters) {
  const company = await snapshot(id);
  const result = await companyCustomsShipments({
    name: company.identity.legal_name,
    country: company.identity.country_code,
    aliases: company.identity.verification_status === 'verified' ? company.identity.aliases : [],
  }, filters);
  const meta = { status: result.status, matched: result.matchedCount, review: result.reviewCount,
    latestDate: result.latestDate, truncated: result.truncated };
  await writeCrmAudit({ actorUserId: actor, action: 'CRM_CUSTOMS_COMPANY_SEARCH', resource: 'gumruk',
    resourceId: id, meta: { ...meta, filters } });
  return { ...result, checkedAt: new Date().toISOString(), company: { id, code: company.company.kod, name: company.company.ad } };
}

export const companyCustomsBatch = z.object({ ids: z.array(z.string().guid()).min(1).max(10) }).strict();
export async function customsBatchSearch(actor: string | null, rawIds: string[]) {
  const ids = [...new Set(rawIds)];
  const items = [];
  for (let index = 0; index < ids.length; index += 2) {
    const chunk = await Promise.all(ids.slice(index, index + 2).map(async id => {
      try {
        const result = await customsCompanySearch(actor, id, customsFilters.parse({ limit: 1 }));
        return { id, status: result.status, matched: result.matchedCount, review: result.reviewCount };
      } catch {
        return { id, status: 'failed' as const, matched: 0, review: 0 };
      }
    }));
    items.push(...chunk);
  }
  const counts = { matched: 0, review: 0, not_found: 0, failed: 0 };
  for (const item of items) counts[item.status]++;
  return { items, counts };
}

export async function lastCompanyCustomsSearch(id: string) {
  const [rows] = await pool.query<import('mysql2/promise').RowDataPacket[]>(
    `SELECT created_at,payload FROM admin_audit_logs WHERE action='CRM_CUSTOMS_COMPANY_SEARCH'
     AND resource='gumruk' AND resource_id=? ORDER BY created_at DESC LIMIT 1`, [id]);
  const row = rows[0];
  if (!row) return null;
  const payload = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
  return { checkedAt: row.created_at, summary: payload?.meta ?? null };
}
