import { z } from 'zod';
import type { RowDataPacket } from 'mysql2/promise';
import { countryCode, normalizeName } from '@/modules/crm-enrichment/identity';
import { customsReadSource, crmFirmaAdaylari } from './ihracat-motoru';
import { evaluateAgainstBank, loadActiveResearchBank, type ResearchMatchResult } from './kelime-bankasi';

const englishCountries = new Intl.DisplayNames(['en'], { type: 'region' });
const turkishCountries = new Intl.DisplayNames(['tr'], { type: 'region' });
const text = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : null;
const number = (value: unknown) => value === null || value === undefined || value === '' ||
  !Number.isFinite(Number(value)) ? null : Number(value);
const optionalText = z.string().trim().min(2).max(120).optional();
export const customsFilters = z.object({
  product: optionalText.describe('Sorudaki ürün adı. Örnek: oto paspası, PVC oto paspası, car floor mats.'),
  origin: optionalText.describe('Çıkış ülkesi, ad veya ISO kodu. “Türkiye’den satılan/ihraç edilen” için TR.'),
  destination: optionalText.describe('Varış ülkesi, ad veya ISO kodu. Belirtilmediyse boş bırak.'),
  buyer: optionalText.describe('Soruda belirtilen alıcı veya ithalatçı firma.'),
  seller: optionalText.describe('Soruda belirtilen satıcı, tedarikçi veya ihracatçı firma.'),
  hsCode: z.string().regex(/^\d{6,12}$/).optional().describe('İsteğe bağlı 6–12 haneli GTİP/HS filtresi. Ürün adıyla aramada zorunlu değildir.'),
  from: z.string().date().optional().describe('Soruda belirtilen dönemin ilk günü, YYYY-MM-DD.'),
  to: z.string().date().optional().describe('Soruda belirtilen dönemin son günü, YYYY-MM-DD.'),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
  limit: z.coerce.number().int().min(1).max(50).default(20),
}).strict();
export type CustomsFilters = z.infer<typeof customsFilters>;
const mats = ['oto paspas', 'araç paspas', 'otomobil paspas', 'car mat', 'car floor mat',
  'automotive floor mat', 'auto floor mat', 'vehicle floor mat', 'covorase auto', 'covorașe auto', 'fußmatten auto'];
const chains = ['kar zincir', 'snow chain', 'tire chain', 'lanturi zapada', 'lanțuri zăpadă', 'schneeketten'];
const matDescriptionHints = ['mat', 'paspas', 'covora', 'alfombr', 'revêtement', 'tapet', 'коврик'];
const namedVehicleMat = /\b(?:OTO|ARAC|OTOMOBIL) PASPAS(?:I|LAR|LARI)?\b|\b(?:CAR|AUTO|AUTOMOTIVE|VEHICLE) (?:FLOOR )?MATS?\b|\bCOVORASE AUTO\b|\bFUSSMATTEN AUTO\b/;
const matDescription = /\b(mats?|floormats?|carpets?|floor coverings?|paspas\w*|alfombras?|covorase|tapetes?)\b/i;
const vehicleDescription = /\b(car interiors?|automotive|automobiles?|motor vehicles?|vehicles?|lhd|rhd|vehiculos automotores?|automotriz|autovehicule|vehicules?|automobilele)\b/i;
const descriptionWords = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').toUpperCase().trim();

function isVehicleMat(description: string) {
  const words = descriptionWords(description);
  return namedVehicleMat.test(words) || (matDescription.test(words) && vehicleDescription.test(words));
}

export function productPatterns(query: string) {
  const normalized = normalizeName(query);
  const includes = (terms: string[]) => terms.some(term => normalized.includes(normalizeName(term)));
  if (includes(mats) || normalized === 'PASPAS' || isVehicleMat(query)) {
    return { descriptions: mats, material: normalized.includes('PVC') ? ['PVC', 'vinyl', 'polyvinyl'] : [] };
  }
  if (includes(chains)) return { descriptions: chains, material: [] };
  return { descriptions: [query], material: [] };
}

function legacyProductFamilies(input: CustomsFilters) {
  if (input.hsCode) return [input.hsCode];
  if (!input.product) return [];
  const { descriptions } = productPatterns(input.product);
  if (descriptions === mats) return ['401691', '392690979018', '57033999'];
  if (descriptions === chains) return ['731520', '731589'];
  return [];
}

export function productDescriptionMatches(query: string, value: string | null) {
  if (!value) return false;
  const description = normalizeName(value);
  const { descriptions, material } = productPatterns(query);
  const matches = (terms: string[]) => terms.some(term => description.includes(normalizeName(term)));
  const matchesProduct = descriptions === mats ? isVehicleMat(value) : matches(descriptions);
  return matchesProduct && (!material.length || matches(material));
}

function countryLabels(value: string) {
  const code = countryCode(value);
  if (!code) throw Error('Ülke tanınmadı.');
  return [...new Set([code, englishCountries.of(code), turkishCountries.of(code),
    ...(code === 'TR' ? ['Turkey', 'Turkiye'] : [])].filter(Boolean))] as string[];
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

function addHsFamilies(where: Where, column: string, families: string[]) {
  where.sql.push('(' + families.map(() => `${column} LIKE ?`).join(' OR ') + ')');
  where.args.push(...families.map(code => code + '%'));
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
  if (input.hsCode) addHsFamilies(where, 'r.hs_code', [input.hsCode]);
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
  const observation = !hasObservation ? '' : relation === 'customs_records'
    ? `LEFT JOIN trade_observation obs ON obs.legacy_customs_id=r.id AND EXISTS (
         SELECT 1 FROM trade_import_batch batch WHERE batch.batch_id=obs.batch_id AND batch.state='published'
       )`
    : `LEFT JOIN trade_observation obs ON r.id>=${source.recoveredOffset} AND obs.trade_id=CAST(r.id AS SIGNED)-${source.recoveredOffset}`;
  const observed = (field: string) => hasObservation ? 'obs.' + field : 'NULL';
  const [rows] = await source.pool.query<RowDataPacket[]>(
    `SELECT /*+ MAX_EXECUTION_TIME(12000) */ r.id,r.shipment_date,r.month_year,r.buyer_name,r.exporter_name,
       ${source.destination} destination,${source.departure} departure,r.hs_code,
       COALESCE(NULLIF(r.hs_description,''),${observed('goods_description')}) hs_description,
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

async function selectRecoveredProducts(source: Source, input: CustomsFilters, hsFamilies: string[]) {
  if (source.recoveredOffset === null) return { rows: [] as Entry[], truncated: false };
  const where: Where = { sql: ["batch.state='published'", 'obs.legacy_customs_id IS NULL'], args: [] };
  // An indexed HS range keeps searches across all destinations bounded. On a
  // specified route, also look for product descriptions outside mapped codes.
  const useRouteText = Boolean(input.product && input.origin && input.destination && !input.hsCode);
  const useHsIndex = hsFamilies.length > 0 && !useRouteText;
  if (input.origin) {
    const origin = countryCode(input.origin);
    if (useHsIndex) {
      where.sql.push('COALESCE(obs.departure_country_code,obs.origin_country_code)=?');
      where.args.push(origin ?? '');
    } else {
      where.sql.push('obs.origin_country_code=?', '(obs.departure_country_code IS NULL OR obs.departure_country_code=?)');
      where.args.push(origin ?? '', origin ?? '');
    }
  }
  if (input.destination) {
    where.sql.push('obs.destination_country_code=?');
    where.args.push(countryCode(input.destination) ?? '');
  }
  if (input.from) { where.sql.push('obs.period_month>=?'); where.args.push(input.from.slice(0, 7)); }
  if (input.to) { where.sql.push('obs.period_month<=?'); where.args.push(input.to.slice(0, 7)); }
  if (input.buyer) { where.sql.push("obs.buyer_name_raw LIKE ? ESCAPE '!'"); where.args.push(like(input.buyer)); }
  if (input.seller) { where.sql.push("obs.seller_name_raw LIKE ? ESCAPE '!'"); where.args.push(like(input.seller)); }
  const productScope: Where = { sql: [], args: [] };
  if (hsFamilies.length) addHsFamilies(productScope, 'obs.hs_code', hsFamilies);
  if (input.product && (useRouteText || !hsFamilies.length)) {
    const patterns = productPatterns(input.product);
    addDescription(productScope, 'obs.goods_description',
      patterns.descriptions === mats ? matDescriptionHints : patterns.descriptions);
  }
  where.sql.push('(' + productScope.sql.join(' OR ') + ')');
  where.args.push(...productScope.args);
  const observationIndex = useHsIndex ? ' FORCE INDEX (ix_trade_observation_hs_period)' : '';
  const [rows] = await source.pool.query<RowDataPacket[]>(
    `SELECT /*+ MAX_EXECUTION_TIME(9500) */ obs.trade_id+${source.recoveredOffset} id,
       obs.shipment_date,obs.period_month month_year,COALESCE(buyer.display_name,obs.buyer_name_raw) buyer_name,
       COALESCE(seller.display_name,obs.seller_name_raw) exporter_name,obs.destination_country_code destination,
       COALESCE(obs.departure_country_code,obs.origin_country_code) departure,obs.hs_code,
       obs.goods_description hs_description,obs.reported_quantity quantity,obs.quantity_unit,
       IF(obs.weight_kind='net',obs.reported_weight,NULL) net_weight,obs.weight_unit,
       obs.reported_value amount,obs.currency,batch.source_label source_provider,obs.shipment_reference,obs.record_grain
     FROM trade_observation obs${observationIndex} JOIN trade_import_batch batch ON batch.batch_id=obs.batch_id
     LEFT JOIN trade_party_identity buyer ON buyer.party_id=obs.buyer_party_id
     LEFT JOIN trade_party_identity seller ON seller.party_id=obs.seller_party_id
     WHERE ${where.sql.join(' AND ')} ORDER BY obs.shipment_date DESC,obs.trade_id DESC LIMIT ?`,
    [...where.args, maxSummaryRows + 1],
  );
  const entries = rows.slice(0, maxSummaryRows).map(shipmentDto).filter(row =>
    (!row.date || !input.from || row.date >= input.from) && (!row.date || !input.to || row.date <= input.to));
  return { rows: entries, truncated: rows.length > maxSummaryRows };
}

export async function searchCustomsShipments(input: CustomsFilters) {
  if (!input.product && !input.hsCode) throw Error('Ürün adı veya GTİP girin.');
  const hsFamilies = legacyProductFamilies(input);
  if (!input.origin && !input.destination && !hsFamilies.length && !input.buyer && !input.seller) {
    throw Error('Ürün aramasını ülke, firma veya GTİP ile daraltın.');
  }
  const source = customsReadSource();
  const legacy = filtersWhere(source, { ...input, product: undefined }, true);
  if (hsFamilies.length && !input.hsCode) addHsFamilies(legacy, 'r.hs_code', hsFamilies);
  if (input.destination && countryCode(input.destination) !== 'TR') addCountry(legacy, 'r.buyer_country', input.destination);
  const [historical, recovered, researchBank] = await Promise.all([
    hsFamilies.length ? selectRows(source, 'customs_records', legacy) : Promise.resolve({ rows: [] as Entry[], truncated: false }),
    selectRecoveredProducts(source, input, hsFamilies),
    loadActiveResearchBank(),
  ]);
  const allRows = [...historical.rows, ...recovered.rows]
    .sort((a,b) => (b.date ?? b.period ?? '').localeCompare(a.date ?? a.period ?? '') || b.id.localeCompare(a.id));
  const matches: Array<Entry & { eslesmeKaniti?: ResearchMatchResult }> = [];
  const category: Entry[] = [];
  const seenShipmentKeys = new Set<string>();
  for (const row of allRows) {
    const dedupKey = `${row.date ?? row.period ?? ''}|${(row.buyer ?? '').toLowerCase()}|${(row.seller ?? '').toLowerCase()}|${row.hsCode ?? ''}|${(row.description ?? '').slice(0, 80).toLowerCase()}`;
    if (seenShipmentKeys.has(dedupKey)) continue;
    seenShipmentKeys.add(dedupKey);
    const bankEval = researchBank.strategies.length && row.description
      ? evaluateAgainstBank({ aciklama: row.description, hsCode: row.hsCode }, researchBank)
      : null;
    if (bankEval?.urunEslesmesi === 'elendi') {
      continue;
    }
    const legacyOk = !input.product || productDescriptionMatches(input.product, row.description);
    if (legacyOk || bankEval?.urunEslesmesi === 'hedef' || bankEval?.urunEslesmesi === 'kosullu') {
      matches.push(bankEval ? { ...row, eslesmeKaniti: bankEval } : row);
    } else if (hsFamilies.some(code => row.hsCode?.startsWith(code))) {
      category.push(row);
    }
  }
  const rows = matches.slice(0, maxSummaryRows);
  const candidates = category.slice(0, maxSummaryRows);
  const sourceScanLimited = historical.truncated || recovered.truncated;
  const truncated = sourceScanLimited || matches.length > maxSummaryRows;
  const sources = (entries: Entry[]) => [...new Set(entries.map(row => row.source).filter(Boolean))];
  const nextOffset = (entries: Entry[]) => input.offset + input.limit < entries.length ? input.offset + input.limit : null;
  const years = (entries: Entry[]) => splitBy(entries, row => [row.date?.slice(0, 4) ?? row.period?.slice(0, 4) ?? null]);
  const destinations = (entries: Entry[]) => splitBy(entries, row => [countryCode(row.destination) ?? row.destination]);
  return {
    filters: input, totals: totals(rows), truncated, countUnit: 'source_record',
    coverage: { legacyHsFamilies: hsFamilies, recovered: source.recoveredOffset !== null,
      legacyFreeTextRequiresHsCoverage: true, sourceScanLimited,
      kelimeBankasiAktifKelime: researchBank.keywords.length,
      kelimeBankasiAktifStrateji: researchBank.strategies.length },
    categoryCandidates: { count: candidates.length, rows: candidates.slice(input.offset, input.offset + input.limit),
      totals: totals(candidates), destinations: destinations(candidates), years: years(candidates),
      sources: sources(candidates), nextOffset: nextOffset(candidates), truncated: sourceScanLimited || category.length > maxSummaryRows,
      meaning: 'GTİP ailesi benzer; kaynak açıklaması ürün veya malzeme eşleşmesini doğrulamıyor.' },
    rows: rows.slice(input.offset, input.offset + input.limit), nextOffset: nextOffset(rows),
    parties: splitBy(rows, row => [row.buyer, row.seller]).slice(0, 100),
    years: years(rows), destinations: destinations(rows), sources: sources(rows),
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
  return { status: matched.length ? 'matched' as const : review.length ? 'review' as const : 'not_found' as const,
    matched: page(matched), review: page(review), summary: totals(matched), latestDate: matched[0]?.date ?? null,
    origins: [...new Set(matched.map(row => row.origin).filter(Boolean))],
    sellers: [...new Set(matched.map(row => row.seller).filter(Boolean))],
    fromTurkey: { records: turkishTrade.length, mats: turkishTrade.filter(row => productDescriptionMatches('oto paspası', row.description)).length,
      chains: turkishTrade.filter(row => productDescriptionMatches('kar zinciri', row.description)).length },
    matchedCount: matched.length, reviewCount: review.length, truncated: truncated || candidates.hasMore };
}
