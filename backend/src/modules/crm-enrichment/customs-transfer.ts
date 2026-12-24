import { z } from 'zod';
import { customsFilters, searchCustomsShipments } from '@/modules/firma-bulma/crm-customs';
import { countryCode, hash, normalizeName } from './identity';
import { companies, createJob, snapshot } from './repository';
import type { ImportRow } from './types';

export const customsTransferMode = 'customs_party_transfer';
const fields = z.enum(['buyer', 'seller', 'period', 'hsCode', 'description']);
const policySchema = z.record(z.string(), z.array(fields));
function transferPolicy() {
  const raw = process.env.PASPAS_CUSTOMS_CRM_TRANSFER_FIELDS;
  if (!raw) return {};
  try { return policySchema.parse(JSON.parse(raw)); }
  catch { throw Error('Gümrük kaynak aktarım yetkileri yapılandırılamadı.'); }
}

export function requireCustomsTransferPolicy(declarations: { source: string; fields: string[] }[]) {
  const policy = transferPolicy();
  for (const declaration of declarations) {
    const granted = policy[declaration.source] ?? [];
    if (!declaration.fields.length || !declaration.fields.every(field => (granted as string[]).includes(field))) {
      throw Error('Bu gümrük kaynağının gerekli CRM aktarım alanları doğrulanmadı.');
    }
  }
}

export const customsTransferPreview = z.object({
  query: customsFilters,
  parties: z.array(z.object({ recordId: z.string().regex(/^\d{1,20}$/), role: z.enum(['buyer', 'seller']) }).strict()).min(1).max(15),
}).strict();

export async function previewCustomsTransfer(actor: string, input: z.infer<typeof customsTransferPreview>) {
  const result = await searchCustomsShipments(input.query);
  const policy = transferPolicy();
  const rows: ImportRow[] = [];
  const seen = new Set<string>();
  const declarations: { source: string; fields: string[] }[] = [];
  for (const selection of input.parties) {
    const record = result.rows.find(row => row.id === selection.recordId);
    if (!record?.source) throw Error('Seçilen satır kaynaklı arama sayfasında bulunamadı.');
    const name = record[selection.role];
    const country = countryCode(selection.role === 'buyer' ? record.destination : record.origin);
    if (!name || !country || /^(UNKNOWN|N\/?A|NONE|TO ORDER|-|\.)$/i.test(name)
      || /masked|anonim/i.test(name)) throw Error('Firma adı ve ülke kaynaktan doğrulanmalı.');
    const granted = policy[record.source] ?? [];
    requireCustomsTransferPolicy([{ source: record.source, fields: [selection.role, 'period', 'hsCode'] }]);
    declarations.push({ source: record.source, fields: granted });
    const key = normalizeName(name) + ':' + country;
    if (seen.has(key)) throw Error('Önizlemede firma başına tek kaynak satırı seçin.');
    seen.add(key);
    const similar = (await companies(name)).filter(company => normalizeName(company.legal_name || company.ad) === normalizeName(name));
    const matches = similar.filter(company => company.country_code === country);
    if (matches.length > 1 || (similar.length && !matches.length)) throw Error('Firma eşleşmesi inceleme gerektiriyor.');
    const existing = matches[0] ? await snapshot(String(matches[0].id)) : null;
    const value = [
      `Taraf: ${selection.role === 'buyer' ? 'Alıcı' : 'Tedarikçi'} · ${name} (${country})`,
      `Dönem: ${record.date ?? record.period ?? 'Kaynakta belirtilmemiş'}`,
      `Sorgu dönemi: ${input.query.from ?? 'Başlangıç filtresi yok'} – ${input.query.to ?? 'Bitiş filtresi yok'}`,
      `GTİP: ${record.hsCode ?? 'Kaynakta belirtilmemiş'}`,
      granted.includes('description') && record.description ? `Ürün: ${record.description}` : null,
    ].filter(Boolean).join(' · ');
    rows.push({
      row: rows.length + 2, sheet: 'Gümrük', values: { name, country, note: value, source: record.source, recordId: record.id },
      errors: [], warnings: [], action: existing ? 'existing' : 'create',
      targetId: existing?.company.id ?? null, targetRevision: existing?.revision ?? null,
    });
  }
  return createJob(actor, 'import', 'Gümrük sorgusundan CRM firmaları',
    { origin: 'assistant', mode: customsTransferMode, declarations, sha256: hash(input) },
    { rows, summary: { existing: rows.filter(row => row.action === 'existing').length,
      new: rows.filter(row => row.action === 'create').length } });
}
