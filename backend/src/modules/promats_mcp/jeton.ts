import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { pool } from '@/db/client';

export const KAPSAMLAR = [
  { kod: 'ofis_oku', ad: 'Ajan Ofisi okuma', aciklama: 'Seçili bağlantı ile projeleri, ajanları, görev ve bildirimleri okur.' },
  { kod: 'ofis_yaz', ad: 'Ajan Ofisi yazma (onaylı)', aciklama: 'Görev, yorum ve koordinatör talimatını önizler. Açık onay ve ofis okuma kapsamı gerekir.' },
  { kod: 'okuma', ad: 'ERP ve görev okuma', aciklama: 'Ürün, sipariş, stok, üretim emri ve yazılım görevlerini okur.' },
  {kod:'crm_okuma',ad:'CRM firma ve iletişim okuma',aciklama:'Aday firmaları, iletişimleri ve araştırma kaynaklarını okur.'},
  {kod:'crm_gumruk_oku',ad:'CRM gümrük sorgulama',aciklama:'Gümrük kaynağında ürün ve firma sorgular. CRM gümrük aktarım yetkisi vermez.'},
  {kod:'crm_arastirma',ad:'CRM bilgi tamamlama (onaylı)',aciklama:'GTİP, iletişim ve web araştırması; onaylanan alanları uygular. CRM okuma da seçilmelidir.'},
  {kod:'crm_aktarim',ad:'Excel/CSV aday aktarımı (onaylı)',aciklama:'Dosyayı önizler ve onaylanan satırları aday olarak aktarır. CRM okuma da seçilmelidir.'},
  { kod: 'tema_oku', ad: 'Panel temasını okuma', aciklama: 'Panel temalarını, rollerini ve sürüm geçmişini okur.' },
  { kod: 'tema_yaz', ad: 'Panel teması yönetimi (onaylı)', aciklama: 'Tema değişikliği ve geri yükleme önizler. Tema okuma kapsamı ile birlikte kullanılır.' },
  { kod: 'panel_sayfa', ad: 'Özel ERP sayfaları', aciklama: 'Panel sayfalarını okur ve onayla taslak kaydeder. Yayın işlemi panelden yapılır.' },
  { kod: 'teklif_kurali_oku', ad: 'Teklif kurallarını ve maliyetleri okuma', aciklama: 'Marj, tutar eşiği, kur tarihi ve kayıtlı ürün maliyetlerini okur.' },
  { kod: 'teklif_kurali_yaz', ad: 'Teklif kurallarını ve maliyetleri düzenleme (onaylı)', aciklama: 'Kuralları ve kayıtlı maliyetleri önizler. Açık onay ve teklif kuralı okuma kapsamı gerekir.' },
  { kod: 'not', ad: 'Yazılım görevi (onaylı)', aciklama: 'Görev açma, yorum ve durum değişikliği için önce önizleme hazırlar.' },
] as const;
export type Kapsam = typeof KAPSAMLAR[number]['kod'];
export const SURELER = [30, 90, 180, 365] as const;
export const AKTIF_KAPSAMLAR = KAPSAMLAR.map((scope) => scope.kod) as Kapsam[];
const TOKEN_PATTERN = /^pmcp_[A-Za-z0-9_-]{43}$/;
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

type JetonRow = RowDataPacket & {
  id: string; user_id: string; ad: string; onek: string; kapsamlar: string | Kapsam[];
  son_kullanma: Date; son_kullanim_at: Date | null; son_kullanim_ip: string | null;
  kullanim_sayisi: number; iptal_at: Date | null; created_at: Date; kullanici_ad: string | null; kullanici_email: string;
};
export type JetonDto = {
  id: string; ad: string; onek: string; kapsamlar: Kapsam[]; sonKullanma: string;
  sonKullanimAt: string | null; sonKullanimIp: string | null; kullanimSayisi: number;
  iptalAt: string | null; createdAt: string; kullanici: { id: string; ad: string; email: string };
};
export type JetonBaglami = {
  jetonId: string; userId: string; onek: string; kapsamlar: Kapsam[];
  readonly adminBinding?: Readonly<{ jetonId: string; userId: string }>;
};

function parseScopes(value: string | Kapsam[]): Kapsam[] {
  let parsed: unknown = value;
  if (typeof value === 'string') { try { parsed = JSON.parse(value); } catch { return []; } }
  return Array.isArray(parsed) ? parsed.filter((v): v is Kapsam => AKTIF_KAPSAMLAR.includes(v as Kapsam)) : [];
}

// Bind the verified role to the actual connection owner, including OAuth and catalog checks.
function tokenContext(jetonId: string, row: { user_id: string; onek: string; kapsamlar: string | Kapsam[] },
  activeAdmin: boolean): JetonBaglami {
  const userId = row.user_id;
  return { jetonId, userId, onek: row.onek, kapsamlar: parseScopes(row.kapsamlar),
    adminBinding: activeAdmin ? { jetonId, userId } : undefined };
}

const iso = (value: Date | null) => value ? new Date(value).toISOString() : null;
function dto(row: JetonRow): JetonDto {
  return { id: row.id, ad: row.ad, onek: row.onek, kapsamlar: parseScopes(row.kapsamlar),
    sonKullanma: iso(row.son_kullanma)!, sonKullanimAt: iso(row.son_kullanim_at),
    sonKullanimIp: row.son_kullanim_ip, kullanimSayisi: Number(row.kullanim_sayisi),
    iptalAt: iso(row.iptal_at), createdAt: iso(row.created_at)!,
    kullanici: { id: row.user_id, ad: row.kullanici_ad || row.kullanici_email, email: row.kullanici_email } };
}
const SELECT = `SELECT j.*, u.full_name AS kullanici_ad, u.email AS kullanici_email
  FROM promats_mcp_jeton j JOIN users u ON u.id = j.user_id`;

export async function jetonListele(userId: string, hepsi: boolean, iptalDahil: boolean): Promise<JetonDto[]> {
  const where = [hepsi ? '1=1' : 'j.user_id = ?', ...(!iptalDahil ? ['j.iptal_at IS NULL'] : [])].join(' AND ');
  const [rows] = await pool.query<JetonRow[]>(`${SELECT} WHERE ${where} ORDER BY j.created_at DESC LIMIT 500`, hepsi ? [] : [userId]);
  return rows.map(dto);
}
export async function baglantiTestVerisi(id: string) {
  type TestRow = RowDataPacket & {
    user_id: string; onek: string; kapsamlar: string | Kapsam[]; iptal_at: Date | null;
    aktif: number; admin: number; gecerli: number; zaman: Date;
    erisim_son: Date | null; yenileme_son: Date | null;
    katalog_surumu: string | null; arac_sayisi: number | null; katalog_at: Date | null; test_at: Date | null;
  };
  const [[row]] = await pool.query<TestRow[]>(
    `SELECT j.user_id, j.onek, j.kapsamlar, j.iptal_at, u.is_active AS aktif,
       EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role='admin') AS admin,
       j.son_kullanma > NOW(3) AS gecerli, NOW(3) AS zaman,
       (SELECT MAX(o.son_gecerlilik) FROM promats_mcp_oauth o
          WHERE o.jeton_id=j.id AND o.tur='erisim' AND o.kullanildi_at IS NULL) AS erisim_son,
       (SELECT MAX(o.son_gecerlilik) FROM promats_mcp_oauth o
          WHERE o.jeton_id=j.id AND o.tur='yenileme' AND o.kullanildi_at IS NULL) AS yenileme_son,
       t.katalog_surumu, t.arac_sayisi, t.katalog_at, t.test_at
     FROM promats_mcp_jeton j JOIN users u ON u.id=j.user_id
     LEFT JOIN promats_mcp_baglanti_testi t ON t.jeton_id=j.id
     WHERE j.id=?`, [id],
  );
  if (!row) return null;
  const zaman = new Date(row.zaman).toISOString();
  const erisimSon = iso(row.erisim_son);
  const yenilemeSon = iso(row.yenileme_son);
  const baglam = tokenContext(id, row, Boolean(row.aktif && row.admin && row.gecerli && !row.iptal_at));
  return {
    baglam, zaman, iptal: Boolean(row.iptal_at), gecerli: Boolean(row.gecerli),
    hesapAktif: Boolean(row.aktif), yonetici: Boolean(row.admin),
    oauth: row.onek === 'chatgpt' || row.onek === 'claude.ai' ? {
      erisimGecerli: !!erisimSon && erisimSon > zaman,
      yenilenebilir: !!yenilemeSon && yenilemeSon > zaman,
    } : null,
    sonKatalog: row.katalog_surumu && row.katalog_at && row.arac_sayisi !== null
      ? { surum: row.katalog_surumu, aracSayisi: row.arac_sayisi, zaman: iso(row.katalog_at)! } : null,
    sonSohbetTesti: iso(row.test_at),
  };
}

export async function jetonOlustur(userId: string, ad: string, kapsamlar: Kapsam[], gun: number) {
  const jeton = `pmcp_${randomBytes(32).toString('base64url')}`;
  const id = randomUUID();
  await pool.query<ResultSetHeader>(
    'INSERT INTO promats_mcp_jeton (id,user_id,ad,onek,ozet,kapsamlar,son_kullanma) VALUES (?,?,?,?,?,?,DATE_ADD(NOW(3), INTERVAL ? DAY))',
    [id, userId, ad, jeton.slice(0, 12), digest(jeton), JSON.stringify(kapsamlar), gun],
  );
  const [rows] = await pool.query<JetonRow[]>(`${SELECT} WHERE j.id=?`, [id]);
  return { jeton, item: dto(rows[0]!) };
}
const sameScopes = (left: Kapsam[], right: Kapsam[]) =>
  left.length === right.length && left.every((scope) => right.includes(scope));

export async function jetonKapsamlariniGuncelle(id: string, actorId: string, scopes: Kapsam[], expected: Kapsam[]) {
  const roleCheck = `EXISTS(SELECT 1 FROM users actor
    JOIN user_roles ar ON ar.user_id=actor.id AND ar.role='admin'
    WHERE actor.id=? AND actor.is_active=1)`;
  const [[actor]] = await pool.query<(RowDataPacket & { yetkili: number })[]>(`SELECT ${roleCheck} AS yetkili`, [actorId]);
  if (!actor?.yetkili) return { error: 'yonetici_gerekli', status: 403 } as const;

  const [[row]] = await pool.query<(JetonRow & { etkin: number })[]>(
    `SELECT j.*, u.full_name AS kullanici_ad, u.email AS kullanici_email,
      (j.iptal_at IS NULL AND j.son_kullanma>NOW(3) AND u.is_active=1
       AND EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role='admin')) AS etkin
     FROM promats_mcp_jeton j JOIN users u ON u.id=j.user_id WHERE j.id=?`, [id],
  );
  if (!row) return { error: 'jeton_bulunamadi', status: 404 } as const;
  if (!row.etkin) return { error: 'baglanti_etkin_degil', status: 409 } as const;
  const previous = parseScopes(row.kapsamlar);
  if (sameScopes(previous, scopes)) return { item: dto(row) } as const;
  if (!sameScopes(previous, expected)) return { error: 'kapsamlar_degisti', status: 409 } as const;

  const [change] = await pool.query<ResultSetHeader>(
    `UPDATE promats_mcp_jeton j JOIN users u ON j.user_id=u.id AND u.is_active=1
     SET j.kapsamlar=? WHERE j.id=? AND j.iptal_at IS NULL AND j.son_kullanma>NOW(3)
       AND EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role='admin')
       AND ${roleCheck} AND j.kapsamlar=CAST(? AS JSON)`,
    [JSON.stringify(scopes), id, actorId, typeof row.kapsamlar === 'string' ? row.kapsamlar : JSON.stringify(row.kapsamlar)],
  );
  if (change.affectedRows !== 1) return { error: 'kapsamlar_degisti', status: 409 } as const;
  return { item: dto({ ...row, kapsamlar: scopes }) } as const;
}

export async function jetonIptal(id: string, userId: string, hepsi = false): Promise<boolean> {
  const [result] = await pool.query<ResultSetHeader>(
    'UPDATE promats_mcp_jeton SET iptal_at=NOW(3) WHERE id=? AND (user_id=? OR ?=1) AND iptal_at IS NULL', [id, userId, hepsi ? 1 : 0]);
  return result.affectedRows === 1;
}
export async function jetonDogrula(jeton: string, ip: string): Promise<JetonBaglami | null> {
  if (!TOKEN_PATTERN.test(jeton)) return null;
  const [rows] = await pool.query<(RowDataPacket & { id: string; user_id: string; onek: string; kapsamlar: string | Kapsam[] })[]>(
    `SELECT j.id,j.user_id,j.onek,j.kapsamlar FROM promats_mcp_jeton j
      JOIN users u ON u.id=j.user_id AND u.is_active=1
      JOIN user_roles r ON r.user_id=u.id AND r.role='admin'
      WHERE j.ozet=? AND j.iptal_at IS NULL AND j.son_kullanma>NOW(3) LIMIT 1`, [digest(jeton)]);
  const row = rows[0];
  if (!row) return null;
  await pool.query('UPDATE promats_mcp_jeton SET son_kullanim_at=NOW(3), son_kullanim_ip=?, kullanim_sayisi=kullanim_sayisi+1 WHERE id=?', [ip.slice(0, 64), row.id]);
  return tokenContext(row.id, row, true);
}

export async function jetonBaglamiById(jetonId: string, ip: string | null): Promise<JetonBaglami | null> {
  const [rows] = await pool.query<(RowDataPacket & { id: string; user_id: string; onek: string; kapsamlar: string | Kapsam[] })[]>(
    `SELECT j.id,j.user_id,j.onek,j.kapsamlar FROM promats_mcp_jeton j
      JOIN users u ON u.id=j.user_id AND u.is_active=1 JOIN user_roles r ON r.user_id=u.id AND r.role='admin'
      WHERE j.id=? AND j.iptal_at IS NULL AND j.son_kullanma>NOW(3) LIMIT 1`, [jetonId]);
  const row = rows[0];
  if (!row) return null;
  await pool.query('UPDATE promats_mcp_jeton SET son_kullanim_at=NOW(3),son_kullanim_ip=?,kullanim_sayisi=kullanim_sayisi+1 WHERE id=?', [ip?.slice(0, 64) ?? null, row.id]);
  return tokenContext(row.id, row, true);
}

export async function baglantiSatiriAc(input: { userId: string; ad: string; onek: string; kapsamlar: Kapsam[]; gun: number }): Promise<JetonDto> {
  const id = randomUUID();
  await pool.query<ResultSetHeader>(
    'INSERT INTO promats_mcp_jeton (id,user_id,ad,onek,ozet,kapsamlar,son_kullanma) VALUES (?,?,?,?,?,?,DATE_ADD(NOW(3),INTERVAL ? DAY))',
    [id, input.userId, input.ad, input.onek.slice(0, 16), digest(`oauth:${randomBytes(32).toString('hex')}`), JSON.stringify(input.kapsamlar), input.gun]);
  const [rows] = await pool.query<JetonRow[]>(`${SELECT} WHERE j.id=?`, [id]);
  return dto(rows[0]!);
}

export function codeDigest(code: string) { return digest(code); }
