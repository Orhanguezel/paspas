import { createHash, randomUUID } from 'node:crypto';
import type { RowDataPacket } from 'mysql2/promise';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import { pool } from '@/db/client';

export const KELIME_SINIFLARI = ['olumlu', 'kosullu', 'yakin', 'eleme'] as const;
export type KelimeSinifi = (typeof KELIME_SINIFLARI)[number];

export const BIRINCIL_YONTEMLER = ['kelime', 'gtip', 'birlikte'] as const;
export type BirincilYontem = (typeof BIRINCIL_YONTEMLER)[number];

export type KelimeKaydi = {
  id: string;
  kelimeId: string;
  urunGrubu: string;
  dil: string;
  kelime: string;
  kelimeNorm: string;
  sinif: KelimeSinifi;
  oncelik: string;
  altGrup: string;
  eslesmeKurali: string;
  kaynakDurum: string;
  aktif: boolean;
  updatedAt: string;
};

export type GtipStratejiKaydi = {
  id: string;
  urunGrubu: string;
  birincilYontem: BirincilYontem;
  birincilHs: string[];
  ikincilHs: string[];
  baglamTerimleri: string[];
  elemeTerimleri: string[];
  notlar: string;
  aktif: boolean;
  updatedAt: string;
};

export type ActiveResearchBank = {
  keywords: KelimeKaydi[];
  strategies: GtipStratejiKaydi[];
};

export type ResearchMatchResult = {
  eslesti: boolean;
  urunGrubu: string | null;
  eslesenKelimeler: string[];
  eslesenBaglamlar: string[];
  eslesenHs: string | null;
  hsOnceligi: 'birincil' | 'ikincil' | null;
  elenenTerimler: string[];
  neden: string;
};

export const kelimeOlusturSchema = z.object({
  kelimeId: z.string().trim().max(64).optional().default(''),
  urunGrubu: z.string().trim().min(1).max(100),
  dil: z.string().trim().min(1).max(64).default('TR'),
  kelime: z.string().trim().min(1).max(255),
  sinif: z.enum(KELIME_SINIFLARI).default('olumlu'),
  oncelik: z.string().trim().max(32).default('orta'),
  altGrup: z.string().trim().max(120).default(''),
  eslesmeKurali: z.string().trim().max(2000).default(''),
  kaynakDurum: z.string().trim().max(160).default('manuel'),
  aktif: z.boolean().default(true),
});

export const kelimeGuncelleSchema = kelimeOlusturSchema.partial();

export const kelimeListeSorguSchema = z.object({
  urunGrubu: z.string().trim().max(100).optional(),
  dil: z.string().trim().max(64).optional(),
  sinif: z.enum(KELIME_SINIFLARI).optional(),
  oncelik: z.string().trim().max(32).optional(),
  aktif: z.enum(['all', 'true', 'false']).default('all'),
  q: z.string().trim().max(120).default(''),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const gtipStratejiGuncelleSchema = z.object({
  birincilYontem: z.enum(BIRINCIL_YONTEMLER),
  birincilHs: z.array(z.string().trim().regex(/^\d{4,12}$/)).max(30),
  ikincilHs: z.array(z.string().trim().regex(/^\d{4,12}$/)).max(30),
  baglamTerimleri: z.array(z.string().trim().min(1).max(120)).max(100),
  elemeTerimleri: z.array(z.string().trim().min(1).max(120)).max(100),
  notlar: z.string().trim().max(2000).default(''),
  aktif: z.boolean().default(true),
});

export const eslesmeTestSchema = z.object({
  urunGrubu: z.string().trim().max(100).optional(),
  aciklama: z.string().trim().min(1).max(2000),
  hsCode: z.string().trim().max(20).optional().default(''),
  dil: z.string().trim().max(64).optional(),
});

export function normalizeTerm(value: string): string {
  return value
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function cleanHsCode(value: string): string {
  return value.replace(/\D/g, '');
}

function parseJsonArray(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((x) => String(x)).filter(Boolean);
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map((x) => String(x)).filter(Boolean) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function mapSinif(raw: unknown): KelimeSinifi {
  const n = normalizeTerm(String(raw ?? ''));
  if (n.includes('eleme') || n.includes('olumsuz') || n.includes('negatif') || n.includes('exclude') || n.includes('hari')) return 'eleme';
  if (n.includes('kosul') || n.includes('baglam') || n.includes('conditional') || n.includes('context')) return 'kosullu';
  if (n.includes('yakin') || n.includes('near') || n.includes('secondary') || n.includes('ikincil')) return 'yakin';
  return 'olumlu';
}

function mapAktif(raw: unknown): boolean {
  if (typeof raw === 'boolean') return raw;
  const n = normalizeTerm(String(raw ?? ''));
  if (!n) return true;
  if (['0', 'false', 'hayir', 'pasif', 'no', 'off', 'inactive'].includes(n)) return false;
  return true;
}

function mapYontem(raw: unknown): BirincilYontem {
  const n = normalizeTerm(String(raw ?? ''));
  if (n.includes('birlikte') || n.includes('together') || n.includes('both') || n.includes('hibrit')) return 'birlikte';
  if (n.includes('gtip') || n.includes('hs')) return 'gtip';
  return 'kelime';
}

function splitList(raw: unknown): string[] {
  return String(raw ?? '')
    .split(/[,;\n|]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

function deterministicKelimeId(urunGrubu: string, dil: string, kelimeNorm: string): string {
  const prefix = urunGrubu.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'KLM';
  const hash = createHash('sha256').update(`${urunGrubu}|${dil}|${kelimeNorm}`).digest('hex').slice(0, 8).toUpperCase();
  return `${prefix}-${hash}`;
}

export type ParsedKeywordRow = {
  satirNo: number;
  kelimeId: string;
  urunGrubu: string;
  dil: string;
  kelime: string;
  kelimeNorm: string;
  sinif: KelimeSinifi;
  oncelik: string;
  altGrup: string;
  eslesmeKurali: string;
  kaynakDurum: string;
  aktif: boolean;
};

export type ParsedGtipRow = {
  urunGrubu: string;
  birincilYontem: BirincilYontem;
  birincilHs: string[];
  ikincilHs: string[];
  baglamTerimleri: string[];
  elemeTerimleri: string[];
  notlar: string;
  aktif: boolean;
};

function pickCell(row: Record<string, unknown>, aliases: string[]): unknown {
  const entries = Object.entries(row);
  for (const alias of aliases) {
    const target = normalizeTerm(alias);
    for (const [k, v] of entries) {
      if (normalizeTerm(k) === target && v !== undefined && v !== null && String(v).trim() !== '') {
        return v;
      }
    }
  }
  for (const alias of aliases) {
    const target = normalizeTerm(alias);
    for (const [k, v] of entries) {
      if (normalizeTerm(k).includes(target) && v !== undefined && v !== null && String(v).trim() !== '') {
        return v;
      }
    }
  }
  return '';
}

export function parseKeywordWorkbook(buffer: Buffer) {
  const wb = XLSX.read(buffer, { type: 'buffer' });
  const sheetNames = wb.SheetNames;
  const keywordSheetName =
    sheetNames.find((name) => normalizeTerm(name).includes('kelime')) ?? sheetNames[0];
  const gtipSheetName =
    sheetNames.find((name) => {
      const n = normalizeTerm(name);
      return n.includes('gtip') || n.includes('hs');
    }) ?? null;

  const keywords: ParsedKeywordRow[] = [];
  const hatalar: Array<{ satirNo: number; neden: string }> = [];
  const seenKeys = new Set<string>();
  let dosyaIciMukerrer = 0;

  if (keywordSheetName) {
    const sheet = wb.Sheets[keywordSheetName];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
    rows.forEach((raw, idx) => {
      const satirNo = idx + 2;
      const urunGrubu = String(pickCell(raw, ['Marka/Grup', 'Marka / Grup', 'Urun Grubu', 'Ürün Grubu', 'Grup', 'Marka', 'Product Group'])).trim();
      const dil = String(pickCell(raw, ['Dil', 'Language', 'Dil Grubu'])).trim() || 'TR';
      const kelime = String(pickCell(raw, ['Özgün Anahtar Kelime', 'Ozgun Anahtar Kelime', 'Anahtar Kelime', 'Kelime', 'Keyword', 'Term'])).trim();
      if (!urunGrubu && !kelime) return;
      if (!urunGrubu || !kelime) {
        hatalar.push({ satirNo, neden: !urunGrubu ? 'Marka/grup alanı boş.' : 'Anahtar kelime boş.' });
        return;
      }
      const kelimeNorm = normalizeTerm(kelime);
      if (!kelimeNorm) {
        hatalar.push({ satirNo, neden: 'Anahtar kelime geçerli karakter içermiyor.' });
        return;
      }
      const dedupKey = `${normalizeTerm(urunGrubu)}|${normalizeTerm(dil)}|${kelimeNorm}`;
      if (seenKeys.has(dedupKey)) {
        dosyaIciMukerrer += 1;
        return;
      }
      seenKeys.add(dedupKey);
      const rawId = String(pickCell(raw, ['Kelime ID', 'ID', 'Kod'])).trim();
      keywords.push({
        satirNo,
        kelimeId: rawId || deterministicKelimeId(urunGrubu, dil, kelimeNorm),
        urunGrubu: urunGrubu.slice(0, 100),
        dil: dil.slice(0, 64),
        kelime: kelime.slice(0, 255),
        kelimeNorm: kelimeNorm.slice(0, 255),
        sinif: mapSinif(pickCell(raw, ['Sınıf', 'Sinif', 'Class', 'Tip', 'Tür'])),
        oncelik: String(pickCell(raw, ['Öncelik', 'Oncelik', 'Priority'])).trim().slice(0, 32) || 'orta',
        altGrup: String(pickCell(raw, ['Alt Grup', 'AltGrup', 'Subgroup'])).trim().slice(0, 120),
        eslesmeKurali: String(pickCell(raw, ['Ajan Eşleşme Kuralı', 'Ajan Eslesme Kurali', 'Eşleşme Kuralı', 'Kural', 'Match Rule'])).trim().slice(0, 2000),
        kaynakDurum: String(pickCell(raw, ['Kaynak/Durum', 'Kaynak / Durum', 'Kaynak', 'Durum', 'Source'])).trim().slice(0, 160),
        aktif: mapAktif(pickCell(raw, ['Aktif', 'Active', 'Etkin'])),
      });
    });
  }

  const gtipStratejileri: ParsedGtipRow[] = [];
  if (gtipSheetName) {
    const sheet = wb.Sheets[gtipSheetName];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
    for (const raw of rows) {
      const urunGrubu = String(pickCell(raw, ['Marka/Grup', 'Ürün Grubu', 'Urun Grubu', 'Grup', 'Marka'])).trim();
      if (!urunGrubu) continue;
      gtipStratejileri.push({
        urunGrubu: urunGrubu.slice(0, 100),
        birincilYontem: mapYontem(pickCell(raw, ['Birincil Yöntem', 'Yöntem', 'Strateji', 'Primary'])),
        birincilHs: splitList(pickCell(raw, ['Birincil HS', 'Birincil GTİP', 'Birincil GTIP', 'Primary HS'])).map(cleanHsCode).filter((c) => c.length >= 4),
        ikincilHs: splitList(pickCell(raw, ['İkincil HS', 'Ikincil HS', 'İkincil GTİP', 'Destekleyici HS', 'Secondary HS'])).map(cleanHsCode).filter((c) => c.length >= 4),
        baglamTerimleri: splitList(pickCell(raw, ['Bağlam Terimleri', 'Baglam', 'Context'])),
        elemeTerimleri: splitList(pickCell(raw, ['Eleme Terimleri', 'Olumsuz Kelimeler', 'Eleme', 'Negative'])),
        notlar: String(pickCell(raw, ['Notlar', 'Not', 'Açıklama', 'Aciklama'])).trim().slice(0, 2000),
        aktif: mapAktif(pickCell(raw, ['Aktif', 'Active'])),
      });
    }
  }

  return { sheetNames, keywordSheetName, gtipSheetName, keywords, gtipStratejileri, dosyaIciMukerrer, hatalar };
}

export async function previewKeywordExcel(buffer: Buffer) {
  const parsed = parseKeywordWorkbook(buffer);
  const [existingRows] = await pool.execute<RowDataPacket[]>(
    'SELECT urun_grubu, dil, kelime_norm, kelime_id, sinif, oncelik, alt_grup, eslesme_kurali, kaynak_durum, aktif FROM arastirma_kelime_bankasi',
  );
  const existingMap = new Map<string, RowDataPacket>();
  for (const row of existingRows) {
    existingMap.set(`${normalizeTerm(String(row.urun_grubu))}|${normalizeTerm(String(row.dil))}|${String(row.kelime_norm)}`, row);
  }

  let yeni = 0;
  let guncellenecek = 0;
  let degismeyen = 0;
  const grupDagilimi: Record<string, number> = {};
  const diller = new Set<string>();

  for (const item of parsed.keywords) {
    grupDagilimi[item.urunGrubu] = (grupDagilimi[item.urunGrubu] ?? 0) + 1;
    diller.add(item.dil);
    const key = `${normalizeTerm(item.urunGrubu)}|${normalizeTerm(item.dil)}|${item.kelimeNorm}`;
    const prev = existingMap.get(key);
    if (!prev) {
      yeni += 1;
    } else if (
      String(prev.kelime_id) !== item.kelimeId
      || String(prev.sinif) !== item.sinif
      || String(prev.oncelik) !== item.oncelik
      || String(prev.alt_grup) !== item.altGrup
      || String(prev.eslesme_kurali) !== item.eslesmeKurali
      || String(prev.kaynak_durum) !== item.kaynakDurum
      || Boolean(prev.aktif) !== item.aktif
    ) {
      guncellenecek += 1;
    } else {
      degismeyen += 1;
    }
  }

  return {
    sekmeler: {
      kelimeSekmesi: parsed.keywordSheetName ?? null,
      gtipSekmesi: parsed.gtipSheetName,
    },
    ozet: {
      toplamGecerli: parsed.keywords.length,
      yeni,
      guncellenecek,
      degismeyen,
      dosyaIciMukerrer: parsed.dosyaIciMukerrer,
      gecersiz: parsed.hatalar.length,
      dilSayisi: diller.size,
      gtipStratejiSayisi: parsed.gtipStratejileri.length,
    },
    grupDagilimi,
    ornekler: parsed.keywords.slice(0, 20),
    gtipStratejileri: parsed.gtipStratejileri,
    hatalar: parsed.hatalar.slice(0, 50),
  };
}

export async function importKeywordExcel(buffer: Buffer, actorId: string | null) {
  const parsed = parseKeywordWorkbook(buffer);
  const conn = await pool.getConnection();
  let eklenen = 0;
  let guncellenen = 0;
  let gtipGuncellenen = 0;
  try {
    await conn.beginTransaction();
    for (const item of parsed.keywords) {
      const [res] = await conn.execute(
        `INSERT INTO arastirma_kelime_bankasi
          (id, kelime_id, urun_grubu, dil, kelime, kelime_norm, sinif, oncelik, alt_grup, eslesme_kurali, kaynak_durum, aktif, created_by, updated_by)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
         ON DUPLICATE KEY UPDATE
          kelime_id = VALUES(kelime_id),
          kelime = VALUES(kelime),
          sinif = VALUES(sinif),
          oncelik = VALUES(oncelik),
          alt_grup = VALUES(alt_grup),
          eslesme_kurali = VALUES(eslesme_kurali),
          kaynak_durum = VALUES(kaynak_durum),
          aktif = VALUES(aktif),
          updated_by = VALUES(updated_by)`,
        [
          randomUUID(),
          item.kelimeId,
          item.urunGrubu,
          item.dil,
          item.kelime,
          item.kelimeNorm,
          item.sinif,
          item.oncelik,
          item.altGrup,
          item.eslesmeKurali,
          item.kaynakDurum,
          item.aktif ? 1 : 0,
          actorId,
          actorId,
        ],
      );
      const affected = (res as { affectedRows?: number }).affectedRows ?? 0;
      if (affected === 1) eklenen += 1;
      else if (affected === 2) guncellenen += 1;
    }

    for (const gtip of parsed.gtipStratejileri) {
      await conn.execute(
        `INSERT INTO arastirma_gtip_stratejileri
          (id, urun_grubu, birincil_yontem, birincil_hs_json, ikincil_hs_json, baglam_terimleri_json, eleme_terimleri_json, notlar, aktif, updated_by)
         VALUES (?,?,?,?,?,?,?,?,?,?)
         ON DUPLICATE KEY UPDATE
          birincil_yontem = VALUES(birincil_yontem),
          birincil_hs_json = VALUES(birincil_hs_json),
          ikincil_hs_json = VALUES(ikincil_hs_json),
          baglam_terimleri_json = VALUES(baglam_terimleri_json),
          eleme_terimleri_json = VALUES(eleme_terimleri_json),
          notlar = VALUES(notlar),
          aktif = VALUES(aktif),
          updated_by = VALUES(updated_by)`,
        [
          randomUUID(),
          gtip.urunGrubu,
          gtip.birincilYontem,
          JSON.stringify(gtip.birincilHs),
          JSON.stringify(gtip.ikincilHs),
          JSON.stringify(gtip.baglamTerimleri),
          JSON.stringify(gtip.elemeTerimleri),
          gtip.notlar,
          gtip.aktif ? 1 : 0,
          actorId,
        ],
      );
      gtipGuncellenen += 1;
    }
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }

  return {
    ok: true,
    eklenen,
    guncellenen,
    degismeyen: Math.max(0, parsed.keywords.length - eklenen - guncellenen),
    dosyaIciMukerrer: parsed.dosyaIciMukerrer,
    gecersiz: parsed.hatalar.length,
    gtipGuncellenen,
  };
}

function rowToKelime(row: RowDataPacket): KelimeKaydi {
  return {
    id: String(row.id),
    kelimeId: String(row.kelime_id),
    urunGrubu: String(row.urun_grubu),
    dil: String(row.dil),
    kelime: String(row.kelime),
    kelimeNorm: String(row.kelime_norm),
    sinif: row.sinif as KelimeSinifi,
    oncelik: String(row.oncelik),
    altGrup: String(row.alt_grup ?? ''),
    eslesmeKurali: String(row.eslesme_kurali ?? ''),
    kaynakDurum: String(row.kaynak_durum ?? ''),
    aktif: Boolean(row.aktif),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at ?? ''),
  };
}

function rowToStrategy(row: RowDataPacket): GtipStratejiKaydi {
  return {
    id: String(row.id),
    urunGrubu: String(row.urun_grubu),
    birincilYontem: row.birincil_yontem as BirincilYontem,
    birincilHs: parseJsonArray(row.birincil_hs_json),
    ikincilHs: parseJsonArray(row.ikincil_hs_json),
    baglamTerimleri: parseJsonArray(row.baglam_terimleri_json),
    elemeTerimleri: parseJsonArray(row.eleme_terimleri_json),
    notlar: String(row.notlar ?? ''),
    aktif: Boolean(row.aktif),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at ?? ''),
  };
}

export async function listKeywords(query: z.output<typeof kelimeListeSorguSchema>) {
  const where: string[] = [];
  const args: Array<string | number> = [];
  if (query.urunGrubu) { where.push('urun_grubu = ?'); args.push(query.urunGrubu); }
  if (query.dil) { where.push('dil = ?'); args.push(query.dil); }
  if (query.sinif) { where.push('sinif = ?'); args.push(query.sinif); }
  if (query.oncelik) { where.push('oncelik = ?'); args.push(query.oncelik); }
  if (query.aktif === 'true') { where.push('aktif = 1'); }
  else if (query.aktif === 'false') { where.push('aktif = 0'); }
  if (query.q) {
    const like = `%${query.q.replace(/[!%_]/g, '!$&')}%`;
    where.push("(kelime LIKE ? ESCAPE '!' OR kelime_id LIKE ? ESCAPE '!' OR alt_grup LIKE ? ESCAPE '!' OR eslesme_kurali LIKE ? ESCAPE '!')");
    args.push(like, like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [[rows], [[countRow]], [groupRows], [langRows]] = await Promise.all([
    pool.query<RowDataPacket[]>(
      `SELECT * FROM arastirma_kelime_bankasi ${whereSql} ORDER BY urun_grubu ASC, oncelik ASC, kelime ASC LIMIT ? OFFSET ?`,
      [...args, query.limit, query.offset],
    ),
    pool.execute<RowDataPacket[]>(`SELECT COUNT(*) total FROM arastirma_kelime_bankasi ${whereSql}`, args),
    pool.execute<RowDataPacket[]>('SELECT urun_grubu, COUNT(*) toplam, SUM(CASE WHEN aktif=1 THEN 1 ELSE 0 END) aktif FROM arastirma_kelime_bankasi GROUP BY urun_grubu ORDER BY urun_grubu ASC'),
    pool.execute<RowDataPacket[]>('SELECT DISTINCT dil FROM arastirma_kelime_bankasi ORDER BY dil ASC'),
  ]);
  return {
    items: rows.map(rowToKelime),
    total: Number(countRow?.total ?? 0),
    gruplar: groupRows.map((r) => ({ urunGrubu: String(r.urun_grubu), toplam: Number(r.toplam), aktif: Number(r.aktif) })),
    diller: langRows.map((r) => String(r.dil)),
  };
}

export async function createKeyword(input: z.output<typeof kelimeOlusturSchema>, actorId: string | null) {
  const kelimeNorm = normalizeTerm(input.kelime);
  if (!kelimeNorm) throw new Error('Geçerli bir anahtar kelime girin.');
  const kelimeId = input.kelimeId || deterministicKelimeId(input.urunGrubu, input.dil, kelimeNorm);
  const id = randomUUID();
  await pool.execute(
    `INSERT INTO arastirma_kelime_bankasi
      (id, kelime_id, urun_grubu, dil, kelime, kelime_norm, sinif, oncelik, alt_grup, eslesme_kurali, kaynak_durum, aktif, created_by, updated_by)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON DUPLICATE KEY UPDATE
      kelime_id = VALUES(kelime_id),
      kelime = VALUES(kelime),
      sinif = VALUES(sinif),
      oncelik = VALUES(oncelik),
      alt_grup = VALUES(alt_grup),
      eslesme_kurali = VALUES(eslesme_kurali),
      kaynak_durum = VALUES(kaynak_durum),
      aktif = VALUES(aktif),
      updated_by = VALUES(updated_by)`,
    [
      id, kelimeId, input.urunGrubu, input.dil, input.kelime, kelimeNorm,
      input.sinif, input.oncelik, input.altGrup, input.eslesmeKurali,
      input.kaynakDurum, input.aktif ? 1 : 0, actorId, actorId,
    ],
  );
  const [[saved]] = await pool.execute<RowDataPacket[]>(
    'SELECT * FROM arastirma_kelime_bankasi WHERE urun_grubu=? AND dil=? AND kelime_norm=?',
    [input.urunGrubu, input.dil, kelimeNorm],
  );
  return rowToKelime(saved);
}

export async function updateKeyword(id: string, input: z.output<typeof kelimeGuncelleSchema>, actorId: string | null) {
  const [[current]] = await pool.execute<RowDataPacket[]>('SELECT * FROM arastirma_kelime_bankasi WHERE id=?', [id]);
  if (!current) return null;
  const kelime = input.kelime ?? String(current.kelime);
  const kelimeNorm = normalizeTerm(kelime);
  await pool.execute(
    `UPDATE arastirma_kelime_bankasi
     SET kelime_id=?, urun_grubu=?, dil=?, kelime=?, kelime_norm=?, sinif=?, oncelik=?, alt_grup=?, eslesme_kurali=?, kaynak_durum=?, aktif=?, updated_by=?
     WHERE id=?`,
    [
      input.kelimeId ?? String(current.kelime_id),
      input.urunGrubu ?? String(current.urun_grubu),
      input.dil ?? String(current.dil),
      kelime,
      kelimeNorm,
      input.sinif ?? String(current.sinif),
      input.oncelik ?? String(current.oncelik),
      input.altGrup ?? String(current.alt_grup),
      input.eslesmeKurali ?? String(current.eslesme_kurali),
      input.kaynakDurum ?? String(current.kaynak_durum),
      (input.aktif ?? Boolean(current.aktif)) ? 1 : 0,
      actorId,
      id,
    ],
  );
  const [[updated]] = await pool.execute<RowDataPacket[]>('SELECT * FROM arastirma_kelime_bankasi WHERE id=?', [id]);
  return updated ? rowToKelime(updated) : null;
}

export async function toggleKeywordActive(id: string, aktif: boolean, actorId: string | null) {
  const [res] = await pool.execute(
    'UPDATE arastirma_kelime_bankasi SET aktif=?, updated_by=? WHERE id=?',
    [aktif ? 1 : 0, actorId, id],
  );
  return ((res as { affectedRows?: number }).affectedRows ?? 0) > 0;
}

export async function listGtipStrategies(): Promise<GtipStratejiKaydi[]> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    'SELECT * FROM arastirma_gtip_stratejileri ORDER BY urun_grubu ASC',
  );
  return rows.map(rowToStrategy);
}

export async function upsertGtipStrategy(
  urunGrubu: string,
  input: z.output<typeof gtipStratejiGuncelleSchema>,
  actorId: string | null,
) {
  await pool.execute(
    `INSERT INTO arastirma_gtip_stratejileri
      (id, urun_grubu, birincil_yontem, birincil_hs_json, ikincil_hs_json, baglam_terimleri_json, eleme_terimleri_json, notlar, aktif, updated_by)
     VALUES (?,?,?,?,?,?,?,?,?,?)
     ON DUPLICATE KEY UPDATE
      birincil_yontem = VALUES(birincil_yontem),
      birincil_hs_json = VALUES(birincil_hs_json),
      ikincil_hs_json = VALUES(ikincil_hs_json),
      baglam_terimleri_json = VALUES(baglam_terimleri_json),
      eleme_terimleri_json = VALUES(eleme_terimleri_json),
      notlar = VALUES(notlar),
      aktif = VALUES(aktif),
      updated_by = VALUES(updated_by)`,
    [
      randomUUID(),
      urunGrubu,
      input.birincilYontem,
      JSON.stringify(input.birincilHs),
      JSON.stringify(input.ikincilHs),
      JSON.stringify(input.baglamTerimleri),
      JSON.stringify(input.elemeTerimleri),
      input.notlar,
      input.aktif ? 1 : 0,
      actorId,
    ],
  );
  const [[saved]] = await pool.execute<RowDataPacket[]>(
    'SELECT * FROM arastirma_gtip_stratejileri WHERE urun_grubu=?',
    [urunGrubu],
  );
  return rowToStrategy(saved);
}

export async function exportKeywordExcel(): Promise<Buffer> {
  const [[kwRows], strategies] = await Promise.all([
    pool.execute<RowDataPacket[]>('SELECT * FROM arastirma_kelime_bankasi ORDER BY urun_grubu ASC, dil ASC, kelime ASC'),
    listGtipStrategies(),
  ]);
  const kwSheetData = kwRows.map((row) => ({
    'Kelime ID': String(row.kelime_id),
    'Marka/Grup': String(row.urun_grubu),
    Dil: String(row.dil),
    'Özgün Anahtar Kelime': String(row.kelime),
    Sınıf: String(row.sinif),
    Öncelik: String(row.oncelik),
    'Alt Grup': String(row.alt_grup ?? ''),
    'Ajan Eşleşme Kuralı': String(row.eslesme_kurali ?? ''),
    'Kaynak/Durum': String(row.kaynak_durum ?? ''),
    Aktif: row.aktif ? 'Evet' : 'Hayır',
  }));
  const gtipSheetData = strategies.map((s) => ({
    'Marka/Grup': s.urunGrubu,
    'Birincil Yöntem': s.birincilYontem,
    'Birincil HS': s.birincilHs.join(', '),
    'İkincil HS': s.ikincilHs.join(', '),
    'Bağlam Terimleri': s.baglamTerimleri.join(', '),
    'Eleme Terimleri': s.elemeTerimleri.join(', '),
    Notlar: s.notlar,
    Aktif: s.aktif ? 'Evet' : 'Hayır',
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(kwSheetData), 'Kelime Bankası');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(gtipSheetData), 'GTİP Stratejisi');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export async function loadActiveResearchBank(): Promise<ActiveResearchBank> {
  try {
    const [[kwRows], [stratRows]] = await Promise.all([
      pool.execute<RowDataPacket[]>('SELECT * FROM arastirma_kelime_bankasi WHERE aktif = 1'),
      pool.execute<RowDataPacket[]>('SELECT * FROM arastirma_gtip_stratejileri WHERE aktif = 1'),
    ]);
    return {
      keywords: kwRows.map(rowToKelime),
      strategies: stratRows.map(rowToStrategy),
    };
  } catch {
    return { keywords: [], strategies: [] };
  }
}

function containsTerm(haystackNorm: string, term: string): boolean {
  const needle = normalizeTerm(term);
  if (!needle) return false;
  return (` ${haystackNorm} `).includes(` ${needle} `) || (needle.length >= 4 && haystackNorm.includes(needle));
}

function hsMatches(hsCode: string, familyList: string[]): string | null {
  const clean = cleanHsCode(hsCode);
  if (!clean) return null;
  for (const fam of familyList) {
    const cleanFam = cleanHsCode(fam);
    if (cleanFam && (clean.startsWith(cleanFam) || cleanFam.startsWith(clean))) {
      return fam;
    }
  }
  return null;
}

export function evaluateAgainstBank(
  input: { aciklama: string; hsCode?: string | null; urunGrubu?: string | null; dil?: string | null },
  bank: ActiveResearchBank,
): ResearchMatchResult {
  const descNorm = normalizeTerm(input.aciklama || '');
  const hsClean = cleanHsCode(input.hsCode ?? '');
  const targetGroupNorm = input.urunGrubu ? normalizeTerm(input.urunGrubu) : null;
  const targetLangNorm = input.dil ? normalizeTerm(input.dil) : null;

  const candidateGroups = bank.strategies
    .filter((s) => s.aktif && (!targetGroupNorm || normalizeTerm(s.urunGrubu) === targetGroupNorm));

  if (!candidateGroups.length && targetGroupNorm) {
    return {
      eslesti: false,
      urunGrubu: input.urunGrubu ?? null,
      eslesenKelimeler: [],
      eslesenBaglamlar: [],
      eslesenHs: null,
      hsOnceligi: null,
      elenenTerimler: [],
      neden: 'Seçilen ürün grubu için aktif strateji bulunamadı.',
    };
  }

  let bestRejection: ResearchMatchResult | null = null;

  for (const strategy of candidateGroups) {
    const groupNorm = normalizeTerm(strategy.urunGrubu);
    const groupKeywords = bank.keywords.filter(
      (k) =>
        k.aktif
        && normalizeTerm(k.urunGrubu) === groupNorm
        && (!targetLangNorm || normalizeTerm(k.dil) === targetLangNorm),
    );

    const positiveTerms = groupKeywords.filter((k) => k.sinif === 'olumlu' || k.sinif === 'yakin');
    const contextTerms = [
      ...strategy.baglamTerimleri,
      ...groupKeywords.filter((k) => k.sinif === 'kosullu').map((k) => k.kelime),
    ];
    const eliminationTerms = [
      ...strategy.elemeTerimleri,
      ...groupKeywords.filter((k) => k.sinif === 'eleme').map((k) => k.kelime),
    ];

    const matchedEliminations = [...new Set(eliminationTerms.filter((t) => containsTerm(descNorm, t)))];
    const matchedPositives = [...new Set(positiveTerms.filter((k) => containsTerm(descNorm, k.kelime)).map((k) => k.kelime))];
    const matchedContexts = [...new Set(contextTerms.filter((t) => containsTerm(descNorm, t)))];

    const primaryHs = hsMatches(hsClean, strategy.birincilHs);
    const secondaryHs = primaryHs ? null : hsMatches(hsClean, strategy.ikincilHs);
    const eslesenHs = primaryHs ?? secondaryHs;
    const hsOnceligi: 'birincil' | 'ikincil' | null = primaryHs ? 'birincil' : secondaryHs ? 'ikincil' : null;

    if (matchedEliminations.length > 0) {
      const rej: ResearchMatchResult = {
        eslesti: false,
        urunGrubu: strategy.urunGrubu,
        eslesenKelimeler: matchedPositives,
        eslesenBaglamlar: matchedContexts,
        eslesenHs,
        hsOnceligi,
        elenenTerimler: matchedEliminations,
        neden: `Ürün grubuna özgü eleme terimi eşleşti: ${matchedEliminations.join(', ')}`,
      };
      if (targetGroupNorm || !bestRejection) bestRejection = rej;
      continue;
    }

    let matched = false;
    let reason = '';

    if (strategy.birincilYontem === 'kelime') {
      if (matchedPositives.length > 0) {
        matched = true;
        reason = primaryHs
          ? `Anahtar kelime + destekleyici HS (${primaryHs}) eşleşti.`
          : 'Aktif anahtar kelime eşleşti.';
      } else if (matchedContexts.length >= 2 || (matchedContexts.length >= 1 && Boolean(eslesenHs))) {
        matched = true;
        reason = `Bağlam terimi${eslesenHs ? ` + HS (${eslesenHs})` : ''} eşleşti.`;
      }
    } else if (strategy.birincilYontem === 'gtip') {
      if (primaryHs && (matchedPositives.length > 0 || matchedContexts.length > 0)) {
        matched = true;
        reason = `Birincil HS (${primaryHs}) + bağlam/kelime eşleşti.`;
      } else if (matchedPositives.length > 0 && matchedContexts.length > 0) {
        matched = true;
        reason = 'Anahtar kelime + bağlam eşleşti.';
      }
    } else if (strategy.birincilYontem === 'birlikte') {
      const hasProductSignal = matchedPositives.length > 0 || matchedContexts.length > 0;
      if (hasProductSignal && (primaryHs || secondaryHs)) {
        matched = true;
        reason = `HS (${eslesenHs}) + ürün bağlamı birlikte eşleşti.`;
      } else if (matchedPositives.length > 0 && matchedContexts.length > 0) {
        matched = true;
        reason = 'Ürün anahtar kelimesi + bağlam birlikte eşleşti.';
      }
    }

    if (matched) {
      return {
        eslesti: true,
        urunGrubu: strategy.urunGrubu,
        eslesenKelimeler: matchedPositives,
        eslesenBaglamlar: matchedContexts,
        eslesenHs,
        hsOnceligi,
        elenenTerimler: [],
        neden: reason,
      };
    }

    if (!bestRejection && (eslesenHs || matchedPositives.length || matchedContexts.length)) {
      bestRejection = {
        eslesti: false,
        urunGrubu: strategy.urunGrubu,
        eslesenKelimeler: matchedPositives,
        eslesenBaglamlar: matchedContexts,
        eslesenHs,
        hsOnceligi,
        elenenTerimler: [],
        neden: eslesenHs
          ? `HS (${eslesenHs}) tek başına yeterli değil; ürün bağlamı veya olumlu anahtar kelime bulunamadı.`
          : 'Eşleşme koşulu (kelime + bağlam) sağlanmadı.',
      };
    }
  }

  return bestRejection ?? {
    eslesti: false,
    urunGrubu: input.urunGrubu ?? null,
    eslesenKelimeler: [],
    eslesenBaglamlar: [],
    eslesenHs: null,
    hsOnceligi: null,
    elenenTerimler: [],
    neden: 'Aktif sözlükte eşleşen kural bulunamadı.',
  };
}
