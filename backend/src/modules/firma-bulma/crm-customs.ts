import { z } from 'zod';
import type { RowDataPacket } from 'mysql2/promise';
import { countryCode, normalizeName } from '@/modules/crm-enrichment/identity';
import { customsReadSource, crmFirmaAdaylari } from './ihracat-motoru';

const countries = new Intl.DisplayNames(['en'], { type: 'region' });
const text = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : null;
const number = (value: unknown) => value === null || value === undefined || value === '' ||
  !Number.isFinite(Number(value)) ? null : Number(value);
const optionalText = z.string().trim().min(2).max(120).optional();
export const customsFilters = z.object({
  product: optionalText, origin: optionalText, destination: optionalText,
  buyer: optionalText, seller: optionalText, hsCode: z.string().regex(/^\d{6,12}$/).optional(),
  from: z.string().date().optional(), to: z.string().date().optional(),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
  limit: z.coerce.number().int().min(1).max(50).default(20),
}).strict();
export type CustomsFilters = z.infer<typeof customsFilters>;
const mats = ['oto paspas', 'araç paspas', 'otomobil paspas', 'car mat', 'car floor mat',
  'automotive floor mat', 'auto floor mat', 'covorase auto', 'covorașe auto', 'fußmatten auto'];
const chains = ['kar zincir', 'snow chain', 'tire chain', 'lanturi zapada', 'lanțuri zăpadă', 'schneeketten'];

export function productPatterns(query: string) {
  const normalized = normalizeName(query);
  const includes = (terms: string[]) => terms.some(term => normalized.includes(normalizeName(term)));
  if (includes(mats) || normalized === 'PASPAS') return { descriptions: mats, material: normalized.includes('PVC') ? ['PVC', 'vinyl', 'polyvinyl'] : [] };
  if (includes(chains)) return { descriptions: chains, material: [] };
  return { descriptions: [query], material: [] };
}

function countryLabels(value: string) {
  const code = countryCode(value);
  if (!code) throw Error('Ülke tanınmadı.');
  return [...new Set([code, countries.of(code), code === 'TR' ? 'Turkey' : undefined].filter(Boolean))] as string[];
}

const like = (value: string) => '%' + value.replace(/[!%_]/g, part => '!' + part) + '%';
type Where = { sql: string[]; args: Array<string | number> };

function addCountry(where: Where, expression: string, value: string) {
  const labels = countryLabels(value);
  where.sql.push(`${expression} IN (${labels.map(() => '?').join(',')})`);
  where.args.push(...labels);
}

function addDescription(where: Where, column: string, terms: string[]) {
  if (!terms.length) return;
  where.sql.push('(' + terms.map(() => `${column} LIKE ? ESCAPE '!'`).join(' OR ') + ')');
  where.args.push(...terms.map(like));
}

function filtersWhere(source: ReturnType<typeof customsReadSource>, input: CustomsFilters, withDestination: boolean): Where {
  if (input.from && input.to && input.from > input.to) throw Error('Tarih aralığı geçersiz.');
  const where: Where = { sql: [], args: [] };
  if (input.origin) addCountry(where, source.departure, input.origin);
  if (withDestination && input.destination) addCountry(where, source.destination, input.destination);
  if (input.from) { where.sql.push('r.shipment_date>=?'); where.args.push(input.from); }
  if (input.to) { where.sql.push('r.shipment_date<=?'); where.args.push(input.to); }
  if (input.buyer) { where.sql.push("r.buyer_name LIKE ? ESCAPE '!'"); where.args.push(like(input.buyer)); }
  if (input.seller) { where.sql.push("r.exporter_name LIKE ? ESCAPE '!'"); where.args.push(like(input.seller)); }
  if (input.hsCode) { where.sql.push('r.hs_code LIKE ?'); where.args.push(input.hsCode + '%'); }
  if (input.product) {
    const patterns = productPatterns(input.product);
    addDescription(where, 'r.hs_description', patterns.descriptions);
    addDescription(where, 'r.hs_description', patterns.material);
  }
  return where;
}

const maxSummaryRows = 10_000;
type Source = ReturnType<typeof customsReadSource>;
type Entry = ReturnType<typeof shipmentDto>;

function shipmentDto(row: RowDataPacket) {
  const hsCode = text(row.hs_code);
  const date = row.shipment_date ? new Date(row.shipment_date) : null;
  return {
    id: String(row.id), date: date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : null,
    period: text(row.month_year), buyer: text(row.buyer_name), destination: text(row.destination),
    seller: text(row.exporter_name), origin: text(row.departure), description: text(row.hs_description),
    hsCode, hsDigits: hsCode?.replace(/\D/g, '').length ?? null,
    quantity: number(row.quantity), quantityUnit: text(row.quantity_unit),
    netWeight: number(row.net_weight), weightUnit: text(row.weight_unit),
    value: number(row.amount), currency: text(row.currency),
    source: text(row.source_provider), sourceReference: text(row.shipment_reference),
    recordKind: text(row.record_grain),
  };
}

function totals(rows: Entry[]) {
  let unclassifiedQuantity = 0;
  const byQuantityUnit = new Map<string, number>();
  const byWeightUnit = new Map<string, number>();
  const byCurrency = new Map<string, number>();
  for (const row of rows) {
    if (row.quantity !== null) {
      if (row.quantityUnit) byQuantityUnit.set(row.quantityUnit, (byQuantityUnit.get(row.quantityUnit) ?? 0) + row.quantity);
      else unclassifiedQuantity++;
    }
    if (row.netWeight !== null && row.weightUnit) byWeightUnit.set(row.weightUnit, (byWeightUnit.get(row.weightUnit) ?? 0) + row.netWeight);
    if (row.value !== null && row.currency) byCurrency.set(row.currency, (byCurrency.get(row.currency) ?? 0) + row.value);
  }
  return { records: rows.length, byQuantityUnit: Object.fromEntries(byQuantityUnit),
    byWeightUnit: Object.fromEntries(byWeightUnit), byCurrency: Object.fromEntries(byCurrency), unclassifiedQuantity };
}

function splitBy(rows: Entry[], labels: (row: Entry) => (string | null)[]) {
  const grouped = new Map<string, { labels: (string | null)[]; rows: Entry[] }>();
  for (const row of rows) {
    const groupLabels = labels(row);
    const key = JSON.stringify(groupLabels);
    const existing = grouped.get(key);
    if (existing) existing.rows.push(row);
    else grouped.set(key, { labels: groupLabels, rows: [row] });
  }
  return [...grouped.values()].map(group => ({ labels: group.labels, ...totals(group.rows) }));
}

async function selectRows(source: Source, relation: string, where: Where) {
  const hasObservation = source.recoveredOffset !== null;
  const observation = hasObservation
    ? `LEFT JOIN trade_observation obs ON r.id>=${source.recoveredOffset} AND obs.trade_id=CAST(r.id AS SIGNED)-${source.recoveredOffset}`
    : '';
  const observed = (field: string) => hasObservation ? 'obs.' + field : 'NULL';
  const [rows] = await source.pool.query<RowDataPacket[]>(
    `SELECT /*+ MAX_EXECUTION_TIME(12000) */ r.id,r.shipment_date,r.month_year,r.buyer_name,r.exporter_name,
       ${source.destination} destination,${source.departure} departure,r.hs_code,r.hs_description,
       r.total_quantity quantity,${observed('quantity_unit')} quantity_unit,
       r.net_weight,IF(${observed('weight_kind')}='net',${observed('weight_unit')},NULL) weight_unit,
       r.total_value amount,${observed('currency')} currency,r.source_provider,
       ${observed('shipment_reference')} shipment_reference,${observed('record_grain')} record_grain
     FROM ${relation} r${source.routeJoin} ${observation}
     WHERE ${where.sql.join(' AND ')} ORDER BY r.shipment_date DESC,r.id DESC LIMIT ?`,
    [...where.args, maxSummaryRows + 1],
  );
  const records = new Map(rows.slice(0, maxSummaryRows).map(row => [String(row.id), shipmentDto(row)]));
  return { rows: [...records.values()], truncated: rows.length > maxSummaryRows };
}

export async function searchCustomsShipments(input: CustomsFilters) {
  if (!input.product && !input.hsCode) throw Error('Ürün adı veya GTİP girin.');
  if (!input.origin && !input.destination && !input.hsCode && !input.buyer && !input.seller) {
    throw Error('Ürün aramasını ülke, firma veya GTİP ile daraltın.');
  }
  const source = customsReadSource();
  const { rows, truncated } = await selectRows(source, source.all, filtersWhere(source, input, true));
  return {
    filters: input, totals: totals(rows), truncated, countUnit: 'source_record',
    rows: rows.slice(input.offset, input.offset + input.limit), nextOffset: input.offset + input.limit < rows.length
      ? input.offset + input.limit : null,
    parties: splitBy(rows, row => [row.buyer, row.seller]).slice(0, 100),
    years: splitBy(rows, row => [row.date?.slice(0, 4) ?? row.period?.slice(0, 4) ?? null]),
    sources: [...new Set(rows.map(row => row.source).filter(Boolean))],
  };
}

export async function companyCustomsShipments(identity: { name: string; country: string | null; aliases: string[] }, input: CustomsFilters) {
  const source = customsReadSource();
  const candidates = await crmFirmaAdaylari(identity.name, identity.country, identity.aliases);
  const buyerMatches = candidates.matches.filter(row => row.role === 'alici');
  const buyerReview = candidates.review.filter(row => row.role === 'alici');
  const names = [...new Set([...buyerMatches, ...buyerReview].map(row => row.name))];
  if (!names.length) return { status: 'not_found' as const, matched: [], review: [],
    summary: totals([]), latestDate: null, truncated: candidates.hasMore, matchedCount: 0, reviewCount: 0 };
  const where = filtersWhere(source, input, false);
  where.sql.push(`r.buyer_name IN (${names.map(() => '?').join(',')})`);
  where.args.push(...names);
  const { rows, truncated } = await selectRows(source, source.buyers, where);
  const matchKeys = new Set(buyerMatches.map(row => normalizeName(row.name) + ':' + row.countryCode));
  const matched: Entry[] = [];
  const review: Entry[] = [];
  for (const row of rows) {
    const country = countryCode(row.destination);
    if (input.destination && country && country !== countryCode(input.destination)) continue;
    if (country && row.buyer && matchKeys.has(normalizeName(row.buyer) + ':' + country)) matched.push(row);
    else review.push(row);
  }
  const page = (entries: Entry[]) => entries.slice(input.offset, input.offset + input.limit);
  const turkishTrade = matched.filter(row => countryCode(row.origin) === 'TR');
  const hasProduct = (row: Entry, terms: string[]) => Boolean(row.description && terms.some(
    term => normalizeName(row.description!).includes(normalizeName(term))));
  return { status: matched.length ? 'matched' as const : review.length ? 'review' as const : 'not_found' as const,
    matched: page(matched), review: page(review), summary: totals(matched), latestDate: matched[0]?.date ?? null,
    origins: [...new Set(matched.map(row => row.origin).filter(Boolean))],
    sellers: [...new Set(matched.map(row => row.seller).filter(Boolean))],
    fromTurkey: { records: turkishTrade.length, mats: turkishTrade.filter(row => hasProduct(row, mats)).length,
      chains: turkishTrade.filter(row => hasProduct(row, chains)).length },
    matchedCount: matched.length, reviewCount: review.length, truncated: truncated || candidates.hasMore };
}
