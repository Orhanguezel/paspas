import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import type { z } from 'zod';
import { pool } from '@/db/client';
import {
  SANDBOX_GECISLERI,
  type SandboxDetay,
  type SandboxPlan,
  type SandboxSatir,
  type SandboxSonucu,
} from './types';
import type { sandboxSonuc, sandboxSorgu } from './sozlesme';

const TENANT = 'paspas';

const satirAlanlari = `s.id,s.baslik,s.kapsam,s.durum,s.surum,s.not_id notId,COALESCE(u.full_name,u.email) olusturan,
  DATE_FORMAT(s.updated_at, '%Y-%m-%dT%H:%i:%s.000Z') guncellendi`;
const kaynak = 'FROM sandbox_senaryolari s LEFT JOIN users u ON u.id=s.olusturan_id';

export class SandboxHatasi extends Error {
  constructor(message: string, readonly durum: number) {
    super(message);
  }
}

export async function listele(sorgu: z.output<typeof sandboxSorgu>) {
  const kosullar = ['s.tenant_key=?'];
  const params: Array<string | number> = [TENANT];
  if (sorgu.durum) {
    kosullar.push('s.durum=?');
    params.push(sorgu.durum);
  }
  if (sorgu.notId) {
    kosullar.push('s.not_id=?');
    params.push(sorgu.notId);
  }
  if (sorgu.q) {
    const arama = `%${sorgu.q.replace(/[!%_]/g, '!$&')}%`;
    kosullar.push("(s.baslik LIKE ? ESCAPE '!' OR s.kapsam LIKE ? ESCAPE '!')");
    params.push(arama, arama);
  }
  const where = `WHERE ${kosullar.join(' AND ')}`;
  const yon = sorgu.siralama === 'eski' ? 'ASC' : 'DESC';
  const [[items], [[countRow]]] = await Promise.all([
    pool.query<Array<RowDataPacket & SandboxSatir>>(
      `SELECT ${satirAlanlari} ${kaynak} ${where} ORDER BY s.updated_at ${yon},s.id ${yon} LIMIT ? OFFSET ?`,
      [...params, sorgu.limit, sorgu.offset],
    ),
    pool.execute<RowDataPacket[]>(`SELECT COUNT(*) total FROM sandbox_senaryolari s ${where}`, params),
  ]);
  return { items, total: Number(countRow?.total ?? 0) };
}

export async function oku(id: string): Promise<SandboxDetay | null> {
  const [[senaryo]] = await pool.execute<Array<RowDataPacket & SandboxSatir & SandboxPlan>>(
    `SELECT ${satirAlanlari},s.adimlar,s.beklenen ${kaynak} WHERE s.tenant_key=? AND s.id=?`,
    [TENANT, id],
  );
  if (!senaryo) return null;
  const [sonuclar] = await pool.execute<Array<RowDataPacket & SandboxSonucu>>(
    `SELECT r.surum,r.durum,r.sonuc,r.kanit,COALESCE(u.full_name,u.email) uygulayan,
      DATE_FORMAT(r.uygulama_tarihi, '%Y-%m-%d') uygulamaTarihi,
      DATE_FORMAT(r.created_at, '%Y-%m-%dT%H:%i:%s.000Z') kaydedildi
      FROM sandbox_sonuclari r LEFT JOIN users u ON u.id=r.uygulayan_id
      WHERE r.tenant_key=? AND r.senaryo_id=? AND r.surum<=? ORDER BY r.surum DESC`,
    [TENANT, id, senaryo.surum],
  );
  return { ...senaryo, sonuclar };
}

export async function olustur(actor: string, id: string, plan: SandboxPlan) {
  try {
    await pool.execute(
      `INSERT INTO sandbox_senaryolari
        (tenant_key,id,baslik,kapsam,adimlar,beklenen,not_id,olusturan_id)
        VALUES (?,?,?,?,?,?,?,?)`,
      [TENANT, id, plan.baslik, plan.kapsam, plan.adimlar, plan.beklenen, plan.notId, actor],
    );
    return { id, tekrar: false };
  } catch (error) {
    if ((error as { code?: string }).code !== 'ER_DUP_ENTRY') throw error;
    const [[kayit]] = await pool.execute<RowDataPacket[]>(
      `SELECT id FROM sandbox_senaryolari
        WHERE tenant_key=? AND id=? AND olusturan_id=? AND baslik=? AND kapsam=? AND adimlar=? AND beklenen=? AND not_id <=> ?`,
      [TENANT, id, actor, plan.baslik, plan.kapsam, plan.adimlar, plan.beklenen, plan.notId],
    );
    if (!kayit) throw new SandboxHatasi('Bu kayıt anahtarı başka bir senaryo için kullanılmış.', 409);
    return { id, tekrar: true };
  }
}

async function yaz<T>(
  id: string,
  surum: number,
  islem: (conn: PoolConnection, kayit: SandboxSatir) => Promise<T>,
) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[kayit]] = await conn.execute<Array<RowDataPacket & SandboxSatir>>(
      'SELECT durum,surum FROM sandbox_senaryolari WHERE tenant_key=? AND id=? FOR UPDATE',
      [TENANT, id],
    );
    if (!kayit) throw new SandboxHatasi('Test senaryosu bulunamadı.', 404);
    if (kayit.surum !== surum) throw new SandboxHatasi('Senaryo değişti. Güncel kaydı açıp yeniden deneyin.', 409);
    const sonuc = await islem(conn, kayit);
    await conn.commit();
    return sonuc;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

export async function duzenle(id: string, surum: number, plan: SandboxPlan) {
  return yaz(id, surum, async (conn, kayit) => {
    if (kayit.durum !== 'bekliyor') {
      throw new SandboxHatasi('Yalnız bekleyen senaryonun planı değiştirilebilir.', 409);
    }
    await conn.execute<ResultSetHeader>(
      `UPDATE sandbox_senaryolari SET baslik=?,kapsam=?,adimlar=?,beklenen=?,not_id=?,surum=surum+1
        WHERE tenant_key=? AND id=?`,
      [plan.baslik, plan.kapsam, plan.adimlar, plan.beklenen, plan.notId, TENANT, id],
    );
  });
}

export async function sonucKaydet(id: string, actor: string, form: z.output<typeof sandboxSonuc>) {
  return yaz(id, form.surum, async (conn, kayit) => {
    if (!SANDBOX_GECISLERI[kayit.durum].includes(form.durum)) {
      throw new SandboxHatasi('Bu durum değişikliği testin mevcut aşamasında yapılamaz.', 409);
    }
    const surum = form.surum + 1;
    await conn.execute(
      'UPDATE sandbox_senaryolari SET durum=?,surum=? WHERE tenant_key=? AND id=?',
      [form.durum, surum, TENANT, id],
    );
    await conn.execute(
      `INSERT INTO sandbox_sonuclari
        (tenant_key,senaryo_id,surum,durum,sonuc,kanit,uygulayan_id,uygulama_tarihi)
        VALUES (?,?,?,?,?,?,?,?)`,
      [TENANT, id, surum, form.durum, form.sonuc, form.kanit, actor, form.uygulamaTarihi],
    );
    return { id, surum, durum: form.durum };
  });
}
