import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import type { RowDataPacket } from 'mysql2';
import { z } from 'zod';
import { countryCode, domainOf } from '@/modules/crm-enrichment/identity';
import { firmaBilgileriToplu, firmaVeriDb, gumrukFirmaEslesmesi, jsonListe, ortakFirmaAdi } from './ihracat-motoru';

const publicLink = z.string().trim().max(1000).url().refine(value => {
  const url = new URL(value);
  return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password &&
    url.hostname.includes('.') && !isIP(url.hostname) && !url.hostname.endsWith('.local');
}, 'Herkese açık bir web adresi girin.');
const englishRegion = new Intl.DisplayNames(['en'], { type: 'region' });
const phoneKey = (value: string) => value.replace(/\D/g, '').replace(/^00/, '');

export const ortakFirmaSchema = z.object({
  name: z.string().trim().min(2).max(255),
  country: z.string().trim().min(2).max(120),
  role: z.enum(['alici', 'tedarikci']).optional(),
});

export const ortakIletisimSchema = ortakFirmaSchema.extend({
  revision: z.number().int().min(0).max(4_294_967_294),
  sourceUrl: publicLink,
  website: publicLink.optional(),
  address: z.string().trim().min(5).max(1000).optional(),
  emails: z.array(z.string().trim().email().max(254).transform(value => value.toLowerCase())).max(15).default([]),
  phones: z.array(z.string().trim().max(40).refine(value => /^\+?[\d\s().-]+$/.test(value) &&
    /^\d{7,15}$/.test(phoneKey(value)), 'Telefon numarasını kontrol edin.')).max(15).default([]),
}).refine(value => value.website || value.address || value.emails.length || value.phones.length,
  'En az bir iletişim bilgisi girin.');

export class OrtakIletisimHatasi extends Error {
  constructor(public statusCode: number, message: string) { super(message); }
}

export async function ortakIletisimKaydet(input: z.infer<typeof ortakIletisimSchema>, actor: string) {
  const country = countryCode(input.country);
  if (!country) throw new OrtakIletisimHatasi(422, 'Firma için geçerli bir ülke adı veya kodu girin.');
  let name = input.name;
  let customsCountry: string | null = null;
  if (input.role) {
    const customs = await gumrukFirmaEslesmesi(input.name, input.country, input.role);
    if (!customs) throw new OrtakIletisimHatasi(422, 'Bu unvan ve ülkeyle eşleşen gümrük kaydı bulunamadı.');
    name = String(customs.company_name).trim();
    customsCountry = String(customs.country).trim();
  }
  const db = firmaVeriDb();
  if (!db) throw new OrtakIletisimHatasi(503, 'Ortak iletişim havuzu bağlı değil.');
  const fingerprint = createHash('sha256').update(JSON.stringify(['shared-company-contact-v1', ortakFirmaAdi(name), country])).digest('hex');
  const conflict = () => new OrtakIletisimHatasi(409, 'Firma bilgileri başka bir oturumda değişti. Güncel kartı yükleyip tekrar deneyin.');
  try {
    const [[saved], profiles] = await Promise.all([
      db.execute<RowDataPacket[]>(`SELECT s.revision,e.country,e.website,e.domain,e.address,e.emails,e.phones,e.source_urls
        FROM shared_company_contacts s JOIN company_enrichment e ON e.fingerprint=s.fingerprint WHERE s.fingerprint=?`, [fingerprint]),
      firmaBilgileriToplu([{ name, country }]),
    ]);
    const current = profiles.get(0) ?? null;
    const previous = saved[0];
    if (Number(previous?.revision ?? 0) !== input.revision) throw conflict();

    if (input.emails.length) {
      const marks = input.emails.map(() => '?').join(',');
      const [blocked] = await db.query<RowDataPacket[]>(`SELECT email FROM email_suppression WHERE email IN (${marks})
        UNION SELECT email FROM email_pool WHERE deliverability='undeliverable' AND email IN (${marks})`, [...input.emails, ...input.emails]);
      if (blocked.length) throw new OrtakIletisimHatasi(422, 'Bu e-posta teslim edilemediği veya iletişim dışında bırakıldığı için kaydedilemedi.');
    }
    const emails = [...new Set(input.emails)].filter(value => !current?.emails.includes(value));
    const knownPhones = new Set((current?.phones ?? []).map(phoneKey));
    const phones = [...new Map(input.phones.map(value => [phoneKey(value), value])).entries()]
      .filter(([key]) => !knownPhones.has(key)).map(([, value]) => value);
    const website = input.website ? new URL(input.website).href : null;
    const changedWebsite = website && website !== current?.website ? website : null;
    const changedAddress = input.address && input.address !== current?.address ? input.address : null;
    const changedCountry = previous && customsCountry && customsCountry !== previous.country ? customsCountry : null;
    if (!emails.length && !phones.length && !changedWebsite && !changedAddress && !changedCountry) return { changed: false, contact: current };

    const publishedCountry = customsCountry ?? previous?.country ??
      (country === 'TR' ? 'TURKEY' : englishRegion.of(country)?.toUpperCase() ?? country);
    await db.execute('CALL paspas_save_shared_contact_v2(?,?,?,?,?,?,?,?,?,?,?,?,?)', [
      fingerprint, name, publishedCountry, input.revision, actor, input.sourceUrl,
      changedWebsite ? domainOf(changedWebsite) : previous?.domain ?? null,
      changedWebsite ?? previous?.website ?? null,
      changedAddress ?? previous?.address ?? null,
      JSON.stringify([...jsonListe(previous?.emails), ...emails]),
      JSON.stringify([...jsonListe(previous?.phones), ...phones]),
      JSON.stringify([...new Set([...jsonListe(previous?.source_urls), input.sourceUrl])]),
      JSON.stringify({ emails, phones, website: changedWebsite, address: changedAddress, country: changedCountry }),
    ]);
  } catch (error) {
    if (error instanceof OrtakIletisimHatasi) throw error;
    const mysqlError = error as { code?: string; sqlMessage?: string };
    if (mysqlError.sqlMessage === 'shared_contact_changed') throw conflict();
    if (['ER_NO_SUCH_TABLE', 'ER_SP_DOES_NOT_EXIST', 'ER_TABLEACCESS_DENIED_ERROR', 'ER_PROCACCESS_DENIED_ERROR'].includes(mysqlError.code ?? '')) {
      throw new OrtakIletisimHatasi(503, 'Ortak iletişim havuzuna şu anda kayıt yapılamıyor.');
    }
    throw error;
  }
  const contacts = await firmaBilgileriToplu([{ name, country }]);
  return { changed: true, contact: contacts.get(0) ?? null };
}
