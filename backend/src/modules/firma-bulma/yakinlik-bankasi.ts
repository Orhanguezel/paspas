import { randomUUID } from 'node:crypto';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { z } from 'zod';
import { pool } from '@/db/client';
import { countryCode, hash, normalizeName } from '@/modules/crm-enrichment/identity';
import { normalizeTerm } from './kelime-bankasi';
import {
  FIRMA_ROLLERI, UYGUNLUK_SINIFLARI, YAKINLIKLAR,
  classifyCompany, relationCoverage, uygunlukSirasi,
} from './musteri-uygunlugu';
import type {
  BankaDurumu, FirmaKaniti, FirmaRolu, IliskiKapsami, MusteriUygunlugu, UygunlukSinifi, Yakinlik, YakinlikIliskisi,
} from './musteri-uygunlugu';

const requiredText = (max: number, message: string) => z.string().trim().min(2, message).max(max, message);
const todayInTurkey = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul' }).format(new Date());

export const iliskiOnerSchema = z.object({
  urunGrubu: requiredText(100, 'Hedef ürün grubunu seçin.'),
  komsuAile: requiredText(160, 'Komşu ürün ailesini yazın.'),
  yakinlik: z.enum(YAKINLIKLAR),
  gerekce: z.string().trim().min(10, 'Gerekçeyi en az 10 karakter yazın.').max(2000, 'Gerekçe en fazla 2000 karakter olabilir.'),
});

export const iliskiGuncelleSchema = iliskiOnerSchema.pick({ yakinlik: true, gerekce: true });
export const kararSchema = z.object({ durum: z.enum(['onayli', 'pasif']) });

/** Shape kept separate from the cross-field rules: MCP needs the plain fields. */
export const kanitAlanlari = z.object({
  firmaAdi: requiredText(255, 'Firma adını yazın.'),
  ulke: requiredText(100, 'Firmanın ülkesini yazın.'),
  aileTuru: z.enum(['hedef', 'komsu']),
  aileAdi: requiredText(160, 'Ürün ailesini seçin.'),
  kanitTuru: z.enum(['satis', 'ithalat']),
  sonuc: z.enum(['var', 'yok']).default('var'),
  yalnizGtip: z.boolean().default(false),
  rol: z.enum(FIRMA_ROLLERI).default('belirsiz'),
  kaynakUrl: z.string().trim().max(1000).url('Geçerli bir kaynak adresi girin.')
    .refine((value) => /^https?:\/\//i.test(value), 'Kaynak adresi http veya https ile başlamalı.').nullish(),
  kanitMetni: requiredText(1000, 'Kısa kanıt metnini yazın.'),
  incelemeTarihi: z.string().date('Geçerli bir inceleme tarihi girin.'),
});

export const kanitEkleSchema = kanitAlanlari.superRefine((value, ctx) => {
  const issue = (path: string, message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
  if (!countryCode(value.ulke)) issue('ulke', 'Ülke tanınmadı. Ülke adı veya iki harfli kod girin.');
  if (value.kanitTuru === 'satis' && !value.kaynakUrl) issue('kaynakUrl', 'Satış kanıtı için kaynak adresi gerekli.');
  if (value.yalnizGtip && value.kanitTuru !== 'ithalat') issue('yalnizGtip', 'Yalnız GTİP kanıtı ithalat kaydı için seçilebilir.');
  if (value.incelemeTarihi > todayInTurkey()) issue('incelemeTarihi', 'İnceleme tarihi ileri bir tarih olamaz.');
});

export const firmaUygunlukSorguSchema = z.object({
  urunGrubu: z.string().trim().max(100).optional(),
  uygunluk: z.enum(UYGUNLUK_SINIFLARI).optional(),
});

export type IliskiKaydi = YakinlikIliskisi & {
  id: string;
  gerekce: string;
  kararAt: string | null;
  updatedAt: string;
};

export type KanitKaydi = FirmaKaniti & {
  id: string;
  firmaAdi: string;
  ulke: string | null;
  kaynakUrl: string | null;
  kanitMetni: string;
  incelemeTarihi: string;
};

export type UygunlukVerisi = { gruplar: string[]; iliskiler: IliskiKaydi[]; kanitlar: KanitKaydi[] };
export type GrupUygunlugu = MusteriUygunlugu & { urunGrubu: string };

/** The same company counts once, whatever the punctuation of its name or the language of its country. */
export function companyKey(name: string, country: string | null | undefined): string {
  const place = country?.trim() ?? '';
  return `${normalizeName(name)}|${countryCode(place) ?? normalizeName(place)}`;
}

function toRelation(row: RowDataPacket): IliskiKaydi {
  return {
    id: String(row.id), urunGrubu: String(row.urun_grubu), komsuAile: String(row.komsu_aile), komsuNorm: String(row.komsu_norm),
    yakinlik: row.yakinlik as Yakinlik, gerekce: String(row.gerekce), durum: row.durum as BankaDurumu,
    kararAt: row.karar_at ? String(row.karar_at) : null, updatedAt: String(row.updated_at),
  };
}

function toEvidence(row: RowDataPacket): KanitKaydi {
  return {
    id: String(row.id), firmaAdi: String(row.firma_adi), firmaAnahtari: String(row.firma_anahtari), ulke: row.ulke ? String(row.ulke) : null,
    aileTuru: row.aile_turu as KanitKaydi['aileTuru'], aileAdi: String(row.aile_adi), aileNorm: String(row.aile_norm),
    kanitTuru: row.kanit_turu as KanitKaydi['kanitTuru'], sonuc: row.sonuc as KanitKaydi['sonuc'], yalnizGtip: Boolean(row.yalniz_gtip),
    rol: row.rol as FirmaRolu, kaynakUrl: row.kaynak_url ? String(row.kaynak_url) : null, kanitMetni: String(row.kanit_metni),
    incelemeTarihi: String(row.inceleme_tarihi).slice(0, 10), durum: row.durum as BankaDurumu,
  };
}

export async function loadAffinityData(): Promise<UygunlukVerisi> {
  const [[groups], [relations], [evidence]] = await Promise.all([
    pool.execute<RowDataPacket[]>('SELECT urun_grubu FROM arastirma_hedef_urun_gruplari ORDER BY urun_grubu'),
    pool.execute<RowDataPacket[]>('SELECT * FROM arastirma_yakinlik_iliskileri ORDER BY urun_grubu, komsu_aile'),
    pool.execute<RowDataPacket[]>('SELECT * FROM arastirma_firma_kanitlari ORDER BY inceleme_tarihi DESC, id'),
  ]);
  return { gruplar: groups.map((row) => String(row.urun_grubu)), iliskiler: relations.map(toRelation), kanitlar: evidence.map(toEvidence) };
}

/** Relations with their sample coverage and the evidence of the neighbour family. */
export function relationsWithCoverage(data: UygunlukVerisi): Array<IliskiKaydi & { kapsam: IliskiKapsami; kanitlar: KanitKaydi[] }> {
  return data.iliskiler.map((relation) => ({
    ...relation,
    kapsam: relationCoverage(normalizeTerm(relation.urunGrubu), relation.komsuNorm, data.kanitlar),
    kanitlar: data.kanitlar.filter((item) => item.aileTuru === 'komsu' && item.aileNorm === relation.komsuNorm),
  }));
}

export function fitsForCompany(data: UygunlukVerisi, evidence: KanitKaydi[]): GrupUygunlugu[] {
  return data.gruplar.map((urunGrubu) => ({ urunGrubu, ...classifyCompany(urunGrubu, normalizeTerm(urunGrubu), evidence, data.iliskiler) }));
}

/** One group when it is given, otherwise the best class over all groups. */
export function selectFit(fits: GrupUygunlugu[], urunGrubu?: string): GrupUygunlugu | null {
  const options = urunGrubu ? fits.filter((item) => item.urunGrubu === urunGrubu) : fits;
  return options.reduce<GrupUygunlugu | null>((best, item) =>
    (!best || uygunlukSirasi(item.sinif) < uygunlukSirasi(best.sinif) ? item : best), null);
}

function evidenceByCompany(evidence: KanitKaydi[]): Map<string, KanitKaydi[]> {
  const byCompany = new Map<string, KanitKaydi[]>();
  for (const item of evidence) {
    const list = byCompany.get(item.firmaAnahtari);
    if (list) list.push(item);
    else byCompany.set(item.firmaAnahtari, [item]);
  }
  return byCompany;
}

export type UygunlukFiltresi = { urunGrubu?: string; uygunluk?: UygunlukSinifi };

/** Adds the fit to listed companies, filters by class and puts the proven ones first. */
export function attachFits<T>(
  data: UygunlukVerisi, rows: T[], identify: (row: T) => { ad: string; ulke: string | null }, filter: UygunlukFiltresi,
): Array<{ row: T; uygunluk: GrupUygunlugu | null }> {
  const byCompany = evidenceByCompany(data.kanitlar);
  return rows
    .map((row) => {
      const { ad, ulke } = identify(row);
      return { row, uygunluk: selectFit(fitsForCompany(data, byCompany.get(companyKey(ad, ulke)) ?? []), filter.urunGrubu) };
    })
    .filter(({ uygunluk }) => !filter.uygunluk || uygunluk?.sinif === filter.uygunluk)
    .sort((a, b) => (a.uygunluk && b.uygunluk ? uygunlukSirasi(a.uygunluk.sinif) - uygunlukSirasi(b.uygunluk.sinif) : 0));
}

/** Per company and product group report over every company that has evidence. */
export async function companyFitReport(filter: UygunlukFiltresi) {
  const data = await loadAffinityData();
  const companies = [...evidenceByCompany(data.kanitlar.filter((item) => item.durum !== 'pasif'))];
  const names = [...new Set(companies.map(([, items]) => items[0].firmaAdi))];
  const crmNames = new Map<string, string>();
  if (names.length) {
    const [rows] = await pool.query<RowDataPacket[]>('SELECT id, ad FROM musteriler');
    for (const row of rows) crmNames.set(normalizeName(String(row.ad)), String(row.id));
  }
  const items = companies.flatMap(([firmaAnahtari, evidence]) => {
    const { firmaAdi, ulke } = evidence[0];
    return fitsForCompany(data, evidence)
      .map((fit) => {
        const norm = normalizeTerm(fit.urunGrubu);
        const neighbours = new Set(data.iliskiler.filter((item) => item.urunGrubu === fit.urunGrubu && item.durum !== 'pasif').map((item) => item.komsuNorm));
        const kanitlar = evidence.filter((item) => (item.aileTuru === 'hedef' ? item.aileNorm === norm : neighbours.has(item.aileNorm)));
        return { firmaAnahtari, firmaAdi, ulke, ...fit, kanitlar, crmMusteriId: crmNames.get(normalizeName(firmaAdi)) ?? null };
      })
      // Groups without any evidence would only repeat "not researched" for every company.
      .filter((item) => item.kanitlar.length > 0);
  });
  return items
    .filter((item) => (!filter.urunGrubu || item.urunGrubu === filter.urunGrubu) && (!filter.uygunluk || item.sinif === filter.uygunluk))
    .sort((a, b) => uygunlukSirasi(a.sinif) - uygunlukSirasi(b.sinif) || a.firmaAdi.localeCompare(b.firmaAdi, 'tr') || a.urunGrubu.localeCompare(b.urunGrubu, 'tr'));
}

export class YakinlikHatasi extends Error {
  constructor(message: string, readonly statusCode: 400 | 404 | 409) { super(message); }
}

async function requireProductGroup(urunGrubu: string): Promise<string> {
  const [rows] = await pool.execute<RowDataPacket[]>('SELECT urun_grubu FROM arastirma_hedef_urun_gruplari WHERE urun_grubu=?', [urunGrubu]);
  if (!rows.length) throw new YakinlikHatasi('Hedef ürün grubu bulunamadı.', 400);
  return String(rows[0].urun_grubu);
}

async function relationById(id: string): Promise<IliskiKaydi> {
  const [rows] = await pool.execute<RowDataPacket[]>('SELECT * FROM arastirma_yakinlik_iliskileri WHERE id=?', [id]);
  if (!rows.length) throw new YakinlikHatasi('İlişki kaydı bulunamadı.', 404);
  return toRelation(rows[0]);
}

/** A new relation is always a proposal. An existing one is never changed from here. */
export async function proposeRelation(input: z.output<typeof iliskiOnerSchema>, actorId: string | null): Promise<IliskiKaydi> {
  const urunGrubu = await requireProductGroup(input.urunGrubu);
  const komsuNorm = normalizeTerm(input.komsuAile);
  if (!komsuNorm) throw new YakinlikHatasi('Komşu ürün ailesini yazın.', 400);
  if (komsuNorm === normalizeTerm(urunGrubu)) throw new YakinlikHatasi('Komşu aile hedef ürün grubuyla aynı olamaz.', 400);
  const id = randomUUID();
  const [result] = await pool.execute<ResultSetHeader>(
    `INSERT IGNORE INTO arastirma_yakinlik_iliskileri (id, urun_grubu, komsu_aile, komsu_norm, yakinlik, gerekce, created_by, updated_by)
     VALUES (?,?,?,?,?,?,?,?)`,
    [id, urunGrubu, input.komsuAile, komsuNorm, input.yakinlik, input.gerekce, actorId, actorId],
  );
  if (!result.affectedRows) throw new YakinlikHatasi('Bu ilişki bankada zaten var.', 409);
  return relationById(id);
}

/** Changing the strength or reason reopens the decision. */
export async function updateRelation(id: string, input: z.output<typeof iliskiGuncelleSchema>, actorId: string | null): Promise<IliskiKaydi> {
  await relationById(id);
  await pool.execute(
    `UPDATE arastirma_yakinlik_iliskileri SET yakinlik=?, gerekce=?, durum='oneri', karar_veren=NULL, karar_at=NULL, updated_by=? WHERE id=?`,
    [input.yakinlik, input.gerekce, actorId, id],
  );
  return relationById(id);
}

export async function decideRelation(id: string, durum: 'onayli' | 'pasif', actorId: string): Promise<IliskiKaydi> {
  await pool.execute(
    'UPDATE arastirma_yakinlik_iliskileri SET durum=?, karar_veren=?, karar_at=NOW(3), updated_by=? WHERE id=?',
    [durum, actorId, actorId, id],
  );
  return relationById(id);
}

async function evidenceFamily(input: z.output<typeof kanitEkleSchema>): Promise<{ ad: string; norm: string }> {
  if (input.aileTuru === 'hedef') {
    const ad = await requireProductGroup(input.aileAdi);
    return { ad, norm: normalizeTerm(ad) };
  }
  const norm = normalizeTerm(input.aileAdi);
  const [rows] = await pool.execute<RowDataPacket[]>('SELECT komsu_aile FROM arastirma_yakinlik_iliskileri WHERE komsu_norm=? ORDER BY created_at, id LIMIT 1', [norm]);
  if (!rows.length) throw new YakinlikHatasi('Önce bu komşu aileyi ilişki önerisi olarak ekleyin.', 400);
  return { ad: String(rows[0].komsu_aile), norm };
}

/** Repeating the same finding does not create a second row. */
export async function addEvidence(input: z.output<typeof kanitEkleSchema>, durum: 'oneri' | 'onayli', actorId: string | null): Promise<{ id: string; yeni: boolean }> {
  const aile = await evidenceFamily(input);
  const firmaAnahtari = companyKey(input.firmaAdi, input.ulke);
  if (firmaAnahtari.startsWith('|')) throw new YakinlikHatasi('Firma adını yazın.', 400);
  const digest = hash([firmaAnahtari, input.aileTuru, aile.norm, input.kanitTuru, input.sonuc, input.yalnizGtip, input.rol,
    input.kaynakUrl ?? '', normalizeTerm(input.kanitMetni)]);
  const id = randomUUID();
  const approved = durum === 'onayli';
  const [result] = await pool.execute<ResultSetHeader>(
    `INSERT IGNORE INTO arastirma_firma_kanitlari
      (id, firma_adi, firma_anahtari, ulke, aile_turu, aile_adi, aile_norm, kanit_turu, sonuc, yalniz_gtip, rol,
       kaynak_url, kanit_metni, inceleme_tarihi, durum, kanit_ozeti, karar_veren, karar_at, created_by)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,${approved ? 'NOW(3)' : 'NULL'},?)`,
    [id, input.firmaAdi, firmaAnahtari, input.ulke, input.aileTuru, aile.ad, aile.norm, input.kanitTuru, input.sonuc, input.yalnizGtip ? 1 : 0,
      input.rol, input.kaynakUrl ?? null, input.kanitMetni, input.incelemeTarihi, durum, digest, approved ? actorId : null, actorId],
  );
  if (result.affectedRows) return { id, yeni: true };
  const [rows] = await pool.execute<RowDataPacket[]>('SELECT id FROM arastirma_firma_kanitlari WHERE kanit_ozeti=?', [digest]);
  if (!rows.length) throw new YakinlikHatasi('Kanıt kaydedilemedi. Alanları kontrol edin.', 400);
  return { id: String(rows[0].id), yeni: false };
}

export async function decideEvidence(id: string, durum: 'onayli' | 'pasif', actorId: string): Promise<{ id: string; durum: BankaDurumu }> {
  const [result] = await pool.execute<ResultSetHeader>(
    'UPDATE arastirma_firma_kanitlari SET durum=?, karar_veren=?, karar_at=NOW(3) WHERE id=?', [durum, actorId, id],
  );
  if (!result.affectedRows) throw new YakinlikHatasi('Kanıt kaydı bulunamadı.', 404);
  return { id, durum };
}
