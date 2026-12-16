import { inArray } from 'drizzle-orm';
import { db } from '@/db/client';
import { siteSettings } from '@/modules/siteSettings/schema';
import type { PackagePolicy } from './packaging';

function packagePolicy(value: unknown): PackagePolicy {
  return value === 'warn' || value === 'enforce' ? value : 'allow';
}

export async function salesDefaults() {
  const rows = await db.select({ key: siteSettings.key, value: siteSettings.value })
    .from(siteSettings).where(inArray(siteSettings.key, ['promats_setup_quote', 'promats_setup_numbers']));
  const get = (key: string): Record<string, unknown> => {
    try { return JSON.parse(rows.find((row) => row.key === key)?.value ?? '{}') as Record<string, unknown>; }
    catch { return {}; }
  };
  const quote = get('promats_setup_quote');
  const numbers = get('promats_setup_numbers');
  let seriesRows: unknown = numbers.rows;
  if (typeof seriesRows === 'string') { try { seriesRows = JSON.parse(seriesRows); } catch { seriesRows = []; } }
  const offerSeries = Array.isArray(seriesRows) ? seriesRows.find((row) => Array.isArray(row) && String(row[0]).toLocaleLowerCase('tr') === 'teklif') : null;
  const rawPrefix = String((offerSeries as unknown[])?.[1] ?? quote.quote_prefix ?? 'TK').trim().toUpperCase();
  const prefix = /^[A-Z0-9-]{1,8}$/.test(rawPrefix) ? rawPrefix : 'TK';
  const requestedNext = Number((offerSeries as unknown[])?.[2] ?? 0);
  const nextNumber = Number.isSafeInteger(requestedNext) && requestedNext > 0 && requestedNext <= 999999 ? requestedNext : 1;
  const validity = Number(quote.validity_days);
  const validityDays = Number.isInteger(validity) && validity > 0 && validity <= 365 ? validity : null;
  const delivery = Number(quote.delivery_days);
  const deliveryDays = Number.isInteger(delivery) && delivery > 0 && delivery <= 365 ? delivery : null;
  const incoterm = String(quote.incoterm ?? '').trim().toUpperCase();
  const maximumDiscount = String(quote.maximum_discount_percent ?? '').trim();
  const limit = maximumDiscount ? Number(maximumDiscount) : NaN;
  return {
    prefix, nextNumber, validityDays, deliveryDays,
    packaging: { koli: packagePolicy(quote.full_carton_policy), palet: packagePolicy(quote.full_pallet_policy) },
    incoterm: new Set(['EXW', 'FCA', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP', 'FAS', 'FOB', 'CFR', 'CIF']).has(incoterm) ? incoterm : null,
    paymentTerms: String(quote.payment_terms ?? '').trim().slice(0, 500) || null,
    maximumDiscount: Number.isFinite(limit) && limit >= 0 && limit <= 100 ? limit : null,
  };
}

export function deliveryTerms(defaults: { deliveryDays: number | null; incoterm: string | null }, language: string): string | null {
  const unit = language === 'tr' ? 'gün' : language === 'de' ? 'Tage' : 'days';
  return [defaults.incoterm, defaults.deliveryDays ? `${defaults.deliveryDays} ${unit}` : null].filter(Boolean).join(' · ') || null;
}
