import { createHash, randomUUID } from 'node:crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import { patchOf } from '../_shared/patch-schema';
import { pool } from '@/db/client';
import type { TeklifKalemRow, TeklifRow } from './schema';

const currency = z.enum(['TRY', 'EUR', 'USD']);
export const quoteUnitCost = z.object({
  productId: z.string().trim().min(1).max(36),
  unit: z.string().trim().min(1).max(16),
  currency,
  date: z.string().date(),
  amount: z.number().positive().max(100_000_000),
});
const quotePolicyFields = z.object({
  minimumMargin: z.number().min(0).max(100),
  approvalThreshold: z.number().min(0).max(1_000_000_000),
  thresholdCurrency: currency.nullable(),
  thresholdBase: z.enum(['net_products', 'total']),
  dateBasis: z.enum(['quote_date', 'fixed_date']),
  fixedDate: z.string().date().nullable(),
  unitCosts: z.array(quoteUnitCost).max(2000),
}).strict();
export const quotePolicySettingsPatch = patchOf(quotePolicyFields.omit({ unitCosts: true }));
export const quotePolicySchema = quotePolicyFields.superRefine((policy, context) => {
  if (policy.approvalThreshold > 0 && !policy.thresholdCurrency) {
    context.addIssue({ code: 'custom', path: ['thresholdCurrency'], message: 'Onay eşiğinin para birimini seçin.' });
  }
  if (policy.dateBasis === 'fixed_date' && !policy.fixedDate) {
    context.addIssue({ code: 'custom', path: ['fixedDate'], message: 'Sabit kur tarihini seçin.' });
  }
  const slots = policy.unitCosts.map(({productId, unit, date}) => [productId, unit.toLowerCase(), date].join(':'));
  if (new Set(slots).size !== slots.length) {
    context.addIssue({code:'custom',path:['unitCosts'],message:'Aynı ürün, birim ve tarih için tek maliyet girin.'});
  }
});
export type QuotePolicy = z.infer<typeof quotePolicySchema>;
const empty: QuotePolicy = {
  minimumMargin: 0, approvalThreshold: 0, thresholdCurrency: null, thresholdBase: 'net_products',
  dateBasis: 'quote_date', fixedDate: null, unitCosts: [],
};
const exchangeRate = z.object({ source: currency, target: currency, date: z.string().date(), rate: z.coerce.number().positive() });
type ExchangeRate = z.infer<typeof exchangeRate>;
export type QuotePolicyDecision = {
  approvalNeeded: boolean; approved: boolean; issues: string[]; blockers: string[]; margin: number | null;
  thresholdValue: number | null; thresholdCurrency: string | null; referenceDate: string; signature: string;
};
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

function parse(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return null; }
}

type StoredPolicy = RowDataPacket & { policy: unknown; revision: string };
export const quotePolicyChange = z.object({ revision: z.string().guid(), policy: quotePolicySchema }).strict();

export async function readQuotePolicy() {
  const [[row]] = await pool.execute<StoredPolicy[]>('SELECT policy, revision FROM promats_quote_policy WHERE id=1');
  return { policy: row ? quotePolicySchema.parse(parse(row.policy)) : empty, revision: row?.revision ?? '' };
}

export class QuotePolicyConflict extends Error {
  constructor() { super('Teklif kuralları değişti. Güncel ayarları okuyun.'); }
}

export async function saveQuotePolicy(policy: QuotePolicy, revision: string, actor: string) {
  const conn = await pool.getConnection();
  const next = randomUUID();
  try {
    await conn.beginTransaction();
    const [[row]] = await conn.execute<StoredPolicy[]>('SELECT policy, revision FROM promats_quote_policy WHERE id=1 FOR UPDATE');
    if (!row || row.revision !== revision) throw new QuotePolicyConflict();
    await conn.execute('UPDATE promats_quote_policy SET policy=?, revision=? WHERE id=1', [JSON.stringify(policy), next]);
    await conn.execute(`INSERT INTO admin_audit_logs
      (id,actor_user_id,action,resource,method,path,status_code,payload) VALUES (?,?,'TEKLIF_KURALI_GUNCELLENDI','quote-policy','SYSTEM','/api/admin/firma-kurulumu/teklif-kurallari',200,?)`,
      [randomUUID(),actor,JSON.stringify({before:parse(row.policy),after:policy})]);
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally { conn.release(); }
  return { policy, revision: next };
}

function rateOn(rates: ExchangeRate[], source: string, target: string, date: string) {
  if (source === target) return { factor: 1, evidence: [] as ExchangeRate[] };
  const relevant = rates.filter((row) => row.date <= date && (
    (row.source === source && row.target === target) || (row.source === target && row.target === source)
  )).sort((a,b) => b.date.localeCompare(a.date) || Number(b.source === source) - Number(a.source === source));
  const first = relevant[0];
  if (!first) return null;
  const same = relevant.filter((row) => row.date === first.date && row.source === first.source);
  if (same.some((row) => row.rate !== first.rate)) return null;
  return { factor: first.source === source ? first.rate : 1 / first.rate, evidence: [first] };
}

function resolveRate(rates: ExchangeRate[], source: string, target: string, date: string) {
  const direct = rateOn(rates, source, target, date);
  if (direct || source === 'TRY' || target === 'TRY') return direct;
  const first = rateOn(rates, source, 'TRY', date);
  const second = rateOn(rates, 'TRY', target, date);
  return first && second ? { factor: first.factor * second.factor, evidence: [...first.evidence, ...second.evidence] } : null;
}

export function evaluateQuotePolicy(row: TeklifRow, lines: TeklifKalemRow[], policy: QuotePolicy, rates: ExchangeRate[], discountSignature: string | null): QuotePolicyDecision | null {
  if (!policy.minimumMargin && !policy.approvalThreshold) return null;
  const createdAt: Date | string = row.created_at;
  const quoteDate = createdAt instanceof Date
    ? createdAt.toISOString().slice(0, 10)
    : String(createdAt).slice(0, 10);
  const referenceDate = policy.dateBasis === 'fixed_date' ? policy.fixedDate ?? quoteDate : quoteDate;
  const options = lines.slice().sort((a,b) => a.id.localeCompare(b.id));
  const net = options.reduce((total,line) => total + Number(line.miktar)*Number(line.birim_fiyat)*(1-Number(line.iskonto_orani)/100),0)
    * (1-Number(row.iskonto_orani)/100);
  const netBeforeTax = row.kdv_dahil === 1 ? net / (1 + Number(row.kdv_orani) / 100) : net;
  const signedInputs: unknown[] = [];
  const issues: string[] = [];
  const blockers: string[] = [];
  let margin: number | null = null, thresholdValue: number | null = null;

  if (policy.minimumMargin > 0) {
    const costs = options.map((line) => {
      const expectedUnit = line.birim?.trim().toLowerCase();
      const cost = policy.unitCosts.filter((item) => item.productId === line.urun_id && item.unit.toLowerCase() === expectedUnit &&
        item.date <= referenceDate).sort((a,b) => b.date.localeCompare(a.date))[0];
      const conversion = cost ? resolveRate(rates, cost.currency, row.para_birimi, referenceDate) : null;
      if (!cost || !conversion) {
        blockers.push(`${line.urun_ad || line.urun_id || line.id}: ${cost ? 'maliyet kuru bulunamadı' : 'kayıtlı birim maliyeti bulunamadı'}.`);
        return null;
      }
      signedInputs.push({ line:line.id, cost, rate:conversion.evidence });
      return cost.amount * Number(line.miktar) * conversion.factor;
    });
    const sales = netBeforeTax;
    if (sales <= 0) blockers.push('Asgari marj için ürün satış tutarı pozitif olmalı.');
    if (sales > 0 && costs.every((cost): cost is number => cost !== null)) {
      margin = Number(((sales - costs.reduce((total,cost) => total+cost,0))/sales*100).toFixed(6));
      if (margin < policy.minimumMargin) issues.push('Asgari marj sınırının altında.');
    }
  }

  if (policy.approvalThreshold > 0 && policy.thresholdCurrency) {
    const conversion = resolveRate(rates,row.para_birimi,policy.thresholdCurrency,referenceDate);
    if (!conversion) blockers.push(`${row.para_birimi} → ${policy.thresholdCurrency} kuru bulunamadı.`);
    else {
      const base = policy.thresholdBase === 'total' ? Number(row.genel_toplam) : netBeforeTax;
      thresholdValue = Number((base * conversion.factor).toFixed(2));
      if (thresholdValue > policy.approvalThreshold) issues.push('Teklif tutarı onay eşiğini aşıyor.');
      signedInputs.push({ threshold:thresholdValue,rate:conversion.evidence });
    }
  }

  const signature = hash({ id:row.id, customer:row.musteri_id, discountSignature, referenceDate,
    lines:options.map((line) => [line.id,line.urun_id,line.birim,line.miktar,line.birim_fiyat,line.iskonto_orani]),
    currency:row.para_birimi, net, shipping:row.nakliye, tax:row.kdv_orani, kdvDahil:row.kdv_dahil,
    minimum:policy.minimumMargin, threshold:policy.approvalThreshold, thresholdBase:policy.thresholdBase,
    thresholdCurrency:policy.thresholdCurrency,signedInputs });
  return { approvalNeeded: issues.length>0, approved: row.iskonto_onaylandi === 1 && row.iskonto_onay_imzasi === signature,
    issues, blockers, margin, thresholdValue, thresholdCurrency: policy.thresholdCurrency, referenceDate, signature };
}

export async function quoteApprovalDecision(row: TeklifRow, lines: TeklifKalemRow[], discountSignature: string | null) {
  const { policy } = await readQuotePolicy();
  if (!policy.minimumMargin && !policy.approvalThreshold) return null;
  const [[settings]] = await pool.execute<RowDataPacket[]>('SELECT value FROM site_settings WHERE `key`=?', ['promats_setup_currency']);
  const payload = z.object({ rates: z.unknown().optional() }).safeParse(parse(settings?.value));
  const raw = payload.success ? parse(payload.data.rates) : null;
  const rates = Array.isArray(raw) ? raw.flatMap((item) => {
    const parsed = exchangeRate.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  }) : [];
  return evaluateQuotePolicy(row, lines, policy, rates, discountSignature);
}
