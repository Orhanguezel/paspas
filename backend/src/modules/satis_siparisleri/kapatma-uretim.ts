import { randomUUID } from 'node:crypto';
import type { PoolConnection } from 'mysql2/promise';
import type { RowDataPacket } from 'mysql2';

type Operation = { durum: string; gercekBaslangic: Date | null; gercekBitis: Date | null };
type Queue = { id: string; durum: string; makineId: string; gercekBaslangic: Date | null };
export type OpenProduction = {
  id: string;
  emirNo: string;
  durum: string;
  mamulId: string;
  batch: string | null;
  tahsis: number;
  digerSiparisTahsisi: number;
  planlanan: number;
  gerceklesen: number;
  kayitliMamul: number;
  operasyonlar: Operation[];
  acikKuyruk: Queue[];
};

export type ProductionChoice =
  | { id: string; action: 'iptal'; stopConfirmed?: boolean }
  | { id: string; action: 'stok'; amount: number }
  | { id: string; action: 'tahsis'; lineId: string; amount: number };

export class OrderCloseConflict extends Error {}
const finished = ['tamamlandi', 'iptal'];
export function isOpenProduction(job: OpenProduction) {
  return job.acikKuyruk.length > 0 || !finished.includes(job.durum) ||
    job.operasyonlar.some((op) => !finished.includes(op.durum));
}

export async function compatibleLines(connection: PoolConnection, orderId: string, productIds: string[]) {
  if (!productIds.length) return [];
  const [lines] = await connection.query<RowDataPacket[]>(`
    SELECT l.id, l.urun_id AS productId, o.siparis_no AS number, m.ad AS customer,
      GREATEST(0, l.miktar -
        COALESCE((SELECT SUM(a.miktar) FROM uretim_emri_siparis_kalemleri a
          JOIN uretim_emirleri e ON e.id=a.uretim_emri_id
          WHERE a.siparis_kalem_id=l.id AND e.durum<>'iptal'),0) -
        COALESCE((SELECT SUM(s.miktar) FROM sevkiyat_kalemleri s WHERE s.siparis_kalem_id=l.id),0)
      ) AS free
    FROM siparis_kalemleri l JOIN satis_siparisleri o ON o.id=l.siparis_id
      JOIN musteriler m ON m.id=o.musteri_id
    WHERE l.urun_id IN (?) AND o.id<>? AND o.is_active=1
      AND o.durum NOT IN ('taslak','tamamlandi','kapali','iptal')
    HAVING free>0 ORDER BY o.termin_tarihi, o.siparis_no, l.sira, l.id
  `, [productIds, orderId]);
  return lines.map((row) => ({ id: String(row.id), productId: String(row.productId),
    number: String(row.number), customer: String(row.customer), free: Number(row.free) }));
}

async function releaseMaterial(connection: PoolConnection, id: string) {
  await connection.execute(`
    UPDATE urunler u
    JOIN (SELECT urun_id,SUM(miktar) AS releaseAmount FROM hammadde_rezervasyonlari
          WHERE uretim_emri_id=? AND durum='rezerve' GROUP BY urun_id) r ON u.id=r.urun_id
    SET u.rezerve_stok=GREATEST(0,u.rezerve_stok-r.releaseAmount)
    WHERE u.stok_takip_aktif=1
  `, [id]);
  await connection.execute("UPDATE hammadde_rezervasyonlari SET durum='iptal' WHERE uretim_emri_id=? AND durum='rezerve'", [id]);
}

export async function cancelUnshippedPlans(
  connection: PoolConnection,
  plans: { id: string; urunId: string; miktar: number }[],
) {
  for (const plan of plans) {
    await connection.execute("UPDATE sevk_emirleri SET durum='iptal' WHERE id=? AND durum IN ('bekliyor','onaylandi')", [plan.id]);
    await connection.execute('UPDATE urunler SET rezerve_stok=GREATEST(0,rezerve_stok-?) WHERE id=?', [plan.miktar, plan.urunId]);
  }
}

export async function applyProductionChoices(
  connection: PoolConnection,
  orderId: string,
  jobs: Array<OpenProduction & { transferLimit: number }>,
  choices: ProductionChoice[],
) {
  const active = jobs.filter(isOpenProduction);
  const selected = new Map(choices.map((choice) => [choice.id, choice]));
  if (selected.size !== choices.length || selected.size !== active.length ||
      active.some((job) => !selected.has(job.id))) {
    throw new OrderCloseConflict('Her açık üretim emri için bir karar seçin.');
  }
  // Bağlı iki yarı mamulü kullanıcının birbiriyle çelişen kararlarıyla ayırmayın.
  for (const job of active) {
    if (!job.batch) continue;
    const decision = selected.get(job.id)!;
    const relatives = active.filter((candidate) =>
      candidate.id !== job.id && candidate.batch === job.batch && candidate.mamulId === job.mamulId);
    if (relatives.some((relative) => {
      const other = selected.get(relative.id);
      return other?.action !== decision.action ||
        (decision.action === 'tahsis' && other?.action === 'tahsis' && other.lineId !== decision.lineId);
    })) throw new OrderCloseConflict(`${job.emirNo} ve aynı partideki açık eş operasyonlar için uyumlu kararlar seçin.`);
    if (decision.action === 'iptal' && !job.digerSiparisTahsisi) {
      const [siblings] = await connection.execute<RowDataPacket[]>(`
        SELECT e.id FROM uretim_emirleri e
        WHERE e.parti_no=? AND e.mamul_urun_id=? AND e.id<>?
          AND e.durum NOT IN ('tamamlandi','iptal')
      `, [job.batch, job.mamulId, job.id]);
      if (siblings.some((sibling) => !relatives.some((relative) =>
        relative.id === sibling.id && !relative.digerSiparisTahsisi))) {
        throw new OrderCloseConflict(`${job.emirNo} için aynı partinin açık montaj bağımlılığı var. Ortak işi koruyan bir karar seçin.`);
      }
    }
  }
  const dirtyMachines = new Set<string>();
  for (const job of jobs) {
    const decision = selected.get(job.id);
    if (!decision) {
      if (!job.digerSiparisTahsisi) await releaseMaterial(connection, job.id);
      continue;
    }

    if (decision.action === 'iptal') {
      const running = job.acikKuyruk.some((row) => row.durum === 'calisiyor') ||
        job.operasyonlar.some((op) => ['calisiyor', 'uretimde'].includes(op.durum));
      if (running) throw new OrderCloseConflict(`${job.emirNo} çalışıyor. Operatör son adet ve fireyi kaydedip işi duraklatmalı.`);
      const pausedJobs = job.acikKuyruk.filter((row) => row.durum === 'duraklatildi');
      const pausedOperation = job.operasyonlar.some((op) => op.durum === 'duraklatildi' ||
        (op.gercekBaslangic && !op.gercekBitis && !finished.includes(op.durum)));
      if ((pausedJobs.length || pausedOperation) && !decision.stopConfirmed) throw new OrderCloseConflict(`${job.emirNo} için fiziksel duruşu ve kayıtlı son miktarı doğrulayın.`);
      if (!job.digerSiparisTahsisi) {
        for (const row of job.acikKuyruk) {
          if (row.durum === 'duraklatildi') {
            const [pauses] = await connection.execute<RowDataPacket[]>(
              "SELECT id,baslangic FROM durus_kayitlari WHERE makine_kuyruk_id=? AND durus_tipi='durus' AND bitis IS NULL FOR UPDATE", [row.id]);
            if (pauses.length !== 1) throw new OrderCloseConflict(`${job.emirNo} için duraklatma kaydı doğrulanamadı.`);
            await connection.execute('UPDATE durus_kayitlari SET bitis=NOW(),sure_dk=GREATEST(0,TIMESTAMPDIFF(MINUTE,baslangic,NOW())) WHERE id=?', [pauses[0].id]);
            await connection.execute('UPDATE makine_kuyrugu SET gercek_bitis=? WHERE id=?', [pauses[0].baslangic, row.id]);
          }
          dirtyMachines.add(row.makineId);
        }
        await connection.execute("UPDATE makine_kuyrugu SET durum='iptal',islem_surumu=islem_surumu+1 WHERE uretim_emri_id=? AND durum IN ('bekliyor','duraklatildi')", [job.id]);
        await connection.execute(`
          UPDATE uretim_emri_operasyonlari op
          SET op.durum='iptal',op.gercek_bitis=COALESCE(op.gercek_bitis,
            (SELECT MAX(q.gercek_bitis) FROM makine_kuyrugu q WHERE q.emir_operasyon_id=op.id))
          WHERE op.uretim_emri_id=? AND op.durum NOT IN ('tamamlandi','iptal')
        `, [job.id]);
        await connection.execute("UPDATE uretim_emirleri SET durum='iptal' WHERE id=?", [job.id]);
        await releaseMaterial(connection, job.id);
        continue;
      }
    } else if (decision.action === 'stok') {
      const remaining = Math.max(0, job.planlanan - job.gerceklesen);
      if (remaining <= 0 || Math.abs(decision.amount - remaining) > 0.00005) {
        throw new OrderCloseConflict(`${job.emirNo} için mevcut kalan üretim miktarını doğrulayın.`);
      }
      await connection.execute('UPDATE uretim_emirleri SET stok_devam_miktari=COALESCE(stok_devam_miktari,0)+? WHERE id=?', [job.tahsis, job.id]);
    } else {
      const [targets] = await connection.execute<RowDataPacket[]>(`
        SELECT l.id, l.siparis_id, l.urun_id, l.miktar, o.durum, o.is_active,
          COALESCE((SELECT SUM(z.miktar) FROM uretim_emri_siparis_kalemleri z
            JOIN uretim_emirleri e ON e.id=z.uretim_emri_id WHERE z.siparis_kalem_id=l.id AND e.durum<>'iptal'),0) AS allocated,
          COALESCE((SELECT SUM(s.miktar) FROM sevkiyat_kalemleri s WHERE s.siparis_kalem_id=l.id),0) AS shipped
        FROM siparis_kalemleri l JOIN satis_siparisleri o ON o.id=l.siparis_id WHERE l.id=? FOR UPDATE
      `, [decision.lineId]);
      const target = targets[0];
      if (!target || target.siparis_id === orderId || target.urun_id !== job.mamulId ||
          !target.is_active || ['taslak','tamamlandi','kapali','iptal'].includes(target.durum) ||
          decision.amount - job.transferLimit > 0.00005 ||
          decision.amount - (Number(target.miktar) - Number(target.allocated) - Number(target.shipped)) > 0.00005) {
        throw new OrderCloseConflict(`${job.emirNo} için seçilen siparişin ürünü veya boş tahsis miktarı uygun değil.`);
      }
      await connection.execute(`
        INSERT INTO uretim_emri_siparis_kalemleri (id,uretim_emri_id,siparis_kalem_id,miktar)
        VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE miktar=miktar+?
      `, [randomUUID(), job.id, target.id, decision.amount, decision.amount]);
      await connection.execute(`
        UPDATE siparis_kalemleri SET uretim_durumu=CASE
          WHEN uretim_durumu='beklemede' THEN ? ELSE uretim_durumu END WHERE id=?
      `, [job.durum === 'uretimde' ? 'uretiliyor' : job.durum === 'planlandi' ? 'makineye_atandi' : 'uretime_aktarildi', target.id]);
      await connection.execute('UPDATE uretim_emirleri SET stok_devam_miktari=COALESCE(stok_devam_miktari,0)+? WHERE id=?',
        [Math.max(0, job.tahsis - decision.amount), job.id]);
    }

    // Aktif tahsisi kaldır, eski miktarlar kapanış kaydında korunur.
    await connection.execute(`
      DELETE a FROM uretim_emri_siparis_kalemleri a JOIN siparis_kalemleri l ON l.id=a.siparis_kalem_id
      WHERE a.uretim_emri_id=? AND l.siparis_id=?
    `, [job.id, orderId]);
    const [remaining] = await connection.execute<RowDataPacket[]>(`
      SELECT l.id,l.siparis_id FROM uretim_emri_siparis_kalemleri a JOIN siparis_kalemleri l ON l.id=a.siparis_kalem_id
      WHERE a.uretim_emri_id=? ORDER BY a.created_at,a.id LIMIT 1
    `, [job.id]);
    await connection.execute('UPDATE uretim_emirleri SET siparis_id=?,siparis_kalem_id=? WHERE id=?',
      [remaining[0]?.siparis_id ?? null, remaining[0]?.id ?? null, job.id]);
  }
  return [...dirtyMachines];
}
