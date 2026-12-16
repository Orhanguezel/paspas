import { createHash, randomUUID } from 'node:crypto';
import type { PoolConnection } from 'mysql2/promise';
import type { RowDataPacket } from 'mysql2';
import { z } from 'zod';
import { pool } from '@/db/client';
import { recalcMakineKuyrukTarihleri } from '@/modules/_shared/planlama';
import { applyProductionChoices, cancelUnshippedPlans, compatibleLines, isOpenProduction, OrderCloseConflict } from './kapatma-uretim';
import type { RouteHandler } from 'fastify';

async function readPreview(connection: PoolConnection, id: string) {
  const [[order]] = await connection.execute<RowDataPacket[]>(
    'SELECT siparis_no, durum, is_active FROM satis_siparisleri WHERE id=?', [id],
  );
  if (!order) return null;

  const [lines] = await connection.execute<RowDataPacket[]>(`
    SELECT sk.id, sk.miktar, u.ad, u.kod, u.birim,
      COALESCE((SELECT SUM(s.miktar) FROM sevkiyat_kalemleri s
        WHERE s.siparis_kalem_id=sk.id AND s.siparis_id=sk.siparis_id),0) AS sevk
    FROM siparis_kalemleri sk LEFT JOIN urunler u ON u.id=sk.urun_id
    WHERE sk.siparis_id=? ORDER BY sk.sira, sk.id
  `, [id]);
  const [allocations] = await connection.execute<RowDataPacket[]>(`
    SELECT a.siparis_kalem_id, a.miktar AS tahsis, e.id, e.emir_no, e.durum,
      e.planlanan_miktar, e.uretilen_miktar, e.mamul_urun_id, e.parti_no, u.kod, u.ad, u.birim,
      COALESCE((SELECT SUM(CASE h.hareket_tipi WHEN 'giris' THEN h.miktar WHEN 'cikis' THEN -h.miktar ELSE 0 END)
        FROM hareketler h WHERE h.referans_id=e.id AND h.urun_id=e.mamul_urun_id
          AND h.referans_tipi IN ('montaj','uretim','operator_geri_al')),0) AS kayitli_mamul,
      COALESCE((SELECT SUM(oa.miktar) FROM uretim_emri_siparis_kalemleri oa
        JOIN siparis_kalemleri os ON os.id=oa.siparis_kalem_id
        WHERE oa.uretim_emri_id=e.id AND os.siparis_id<>sk.siparis_id),0) AS diger_siparis_tahsisi
    FROM uretim_emri_siparis_kalemleri a
    JOIN siparis_kalemleri sk ON sk.id=a.siparis_kalem_id
    JOIN uretim_emirleri e ON e.id=a.uretim_emri_id
    LEFT JOIN urunler u ON u.id=e.urun_id
    WHERE sk.siparis_id=? ORDER BY e.emir_no, sk.sira
  `, [id]);
  const orderIds = [...new Set(allocations.map((item) => String(item.id)))];
  const [operations] = orderIds.length ? await connection.query<RowDataPacket[]>(`
    SELECT o.id,o.uretim_emri_id,o.operasyon_adi,o.durum,o.planlanan_miktar,o.uretilen_miktar,
      o.montaj,o.gercek_baslangic,o.gercek_bitis,o.fire_miktar,m.ad AS makine,u.kod AS urun_kod,u.birim
    FROM uretim_emri_operasyonlari o
    LEFT JOIN makineler m ON m.id=o.makine_id
    LEFT JOIN urunler u ON u.id=o.uretilen_urun_id
    WHERE o.uretim_emri_id IN (?) ORDER BY o.sira,o.id
  `, [orderIds]) : [[]];
  const [queue] = orderIds.length ? await connection.query<RowDataPacket[]>(`
    SELECT id,uretim_emri_id,durum,makine_id,gercek_baslangic FROM makine_kuyrugu WHERE uretim_emri_id IN (?)
      AND durum IN ('bekliyor','calisiyor','duraklatildi') ORDER BY id
  `, [orderIds]) : [[]];
  const [reservations] = orderIds.length ? await connection.query<RowDataPacket[]>(`
    SELECT r.uretim_emri_id,r.urun_id,u.ad,u.birim,SUM(r.miktar) AS miktar
    FROM hammadde_rezervasyonlari r LEFT JOIN urunler u ON u.id=r.urun_id
    WHERE r.uretim_emri_id IN (?) AND r.durum='rezerve'
    GROUP BY r.uretim_emri_id,r.urun_id,u.ad,u.birim ORDER BY r.uretim_emri_id,r.urun_id
  `, [orderIds]) : [[]];
  const [shipments] = await connection.execute<RowDataPacket[]>(`
    SELECT s.id,s.siparis_kalem_id,s.sevk_emri_no,s.durum,s.miktar,s.urun_id,u.ad,u.birim
    FROM sevk_emirleri s LEFT JOIN urunler u ON u.id=s.urun_id
    WHERE (s.siparis_id=? OR EXISTS(
      SELECT 1 FROM siparis_kalemleri sk WHERE sk.id=s.siparis_kalem_id AND sk.siparis_id=?
    )) AND s.durum IN ('bekliyor','onaylandi')
    ORDER BY s.tarih,s.id
  `, [id, id]);
  const [[closure]] = order.durum === 'kapali' ? await connection.execute<RowDataPacket[]>(`
    SELECT payload,created_at FROM admin_audit_logs
    WHERE resource_id=? AND action='siparis_kalan_bakiye_kapatma' ORDER BY created_at DESC,id DESC LIMIT 1
  `, [id]) : [[]];
  const targets = await compatibleLines(connection, id, [...new Set(allocations
    .filter((entry) => !['tamamlandi', 'iptal'].includes(entry.durum))
    .map((entry) => String(entry.mamul_urun_id)))]);
  return {
    isActive: Boolean(order.is_active),
    kapanis: closure ? { reason: closure.payload?.reason, date: closure.created_at, lines: closure.payload?.kalemler } : null,
    targets,
    siparisNo: order.siparis_no,
    durum: order.durum,
    kalemler: lines.map((line) => ({
      id: line.id,
      urunAd: line.ad,
      urunKod: line.kod,
      birim: line.birim,
      siparisMiktari: Number(line.miktar),
      sevkMiktari: Number(line.sevk),
      bakiye: Number(Math.max(0, Number(line.miktar) - Number(line.sevk)).toFixed(4)),
      uretim: allocations.filter((a) => a.siparis_kalem_id === line.id).map((a) => ({
        id: a.id,
        emirNo: a.emir_no,
        durum: a.durum,
        mamulId: String(a.mamul_urun_id),
        batch: a.parti_no == null ? null : String(a.parti_no),
        kayitliMamul: Number(a.kayitli_mamul),
        acikKuyruk: queue.filter((job) => job.uretim_emri_id === a.id).map((job) => ({
          id: job.id, durum: job.durum, makineId: job.makine_id, gercekBaslangic: job.gercek_baslangic,
        })),
        urunAd: a.ad,
        urunKod: a.kod,
        birim: a.birim,
        tahsis: Number(a.tahsis),
        digerSiparisTahsisi: Number(a.diger_siparis_tahsisi),
        planlanan: Number(a.planlanan_miktar),
        gerceklesen: Number(a.uretilen_miktar),
        operasyonlar: operations.filter((o) => o.uretim_emri_id === a.id).map((o) => ({
          id: o.id,
          ad: o.operasyon_adi,
          makine: o.makine,
          urunKod: o.urun_kod,
          durum: o.durum,
          birim: o.birim ?? (o.montaj ? 'takim' : 'adet'),
          planlanan: Number(o.planlanan_miktar),
          gerceklesen: Number(o.uretilen_miktar),
          gercekBaslangic: o.gercek_baslangic,
          gercekBitis: o.gercek_bitis,
          fire: Number(o.fire_miktar),
        })),
        rezervasyonlar: reservations.filter((r) => r.uretim_emri_id === a.id).map((r) => ({
          urunId: r.urun_id, urunAd: r.ad, birim: r.birim, miktar: Number(r.miktar),
        })),
      })),
    })),
    bekleyenSevkler: shipments.map((shipment) => ({
      id: shipment.id, urunId: shipment.urun_id, emirNo: shipment.sevk_emri_no, durum: shipment.durum,
      urunAd: shipment.ad, birim: shipment.birim, miktar: Number(shipment.miktar),
    })),
  };
}

function previewVersion(preview: NonNullable<Awaited<ReturnType<typeof readPreview>>>) {
  return createHash('sha256').update(JSON.stringify(preview)).digest('hex');
}

export const getKapatmaOnizleme: RouteHandler = async (req, reply) => {
  const { id } = req.params as { id: string };
  const connection = await pool.getConnection();
  try {
    await connection.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
    await connection.beginTransaction();
    const preview = await readPreview(connection, id);
    await connection.commit();
    if (!preview) return reply.code(404).send({ error: { message: 'Sipariş bulunamadı.' } });
    return reply.send({ ...preview, version: previewVersion(preview),
      openProduction: orderProduction(preview).filter(isOpenProduction) });
  } catch (error) {
    await connection.rollback();
    req.log.error({ error }, 'siparis_kapatma_onizleme_failed');
    return reply.code(500).send({ error: { message: 'Sipariş önizlemesi yüklenemedi.' } });
  } finally {
    connection.release();
  }
};

const decisionSchema = z.discriminatedUnion('action', [
  z.object({ id: z.string().uuid(), action: z.literal('iptal'), stopConfirmed: z.boolean().optional() }),
  z.object({ id: z.string().uuid(), action: z.literal('stok'), amount: z.number().positive().max(99999999) }),
  z.object({ id: z.string().uuid(), action: z.literal('tahsis'), lineId: z.string().uuid(), amount: z.number().positive().max(99999999) }),
]);

function orderProduction(preview: NonNullable<Awaited<ReturnType<typeof readPreview>>>) {
  const unique = new Map<string, (typeof preview.kalemler)[number]['uretim'][number] & { transferLimit: number }>();
  for (const line of preview.kalemler) {
    for (const job of line.uretim) {
      const current = unique.get(job.id);
      if (current) {
        current.tahsis += job.tahsis;
        current.transferLimit += Math.min(job.tahsis, line.bakiye);
      } else {
        unique.set(job.id, { ...job, transferLimit: Math.min(job.tahsis, line.bakiye) });
      }
    }
  }
  return [...unique.values()].map((job) => ({ ...job,
    transferLimit: Math.max(0, Math.min(job.transferLimit, job.tahsis - Math.max(0, job.kayitliMamul))) }));
}

const closeSchema = z.object({
  version: z.string().regex(/^[a-f0-9]{64}$/),
  reason: z.string().trim().min(1).max(500),
  decisions: z.array(decisionSchema).max(500).default([]),
  cancelShipments: z.boolean().default(false),
});

export const closeSalesOrder: RouteHandler = async (req, reply) => {
  const { id } = req.params as { id: string };
  const parsed = closeSchema.safeParse(req.body);
  if (!parsed.success) return reply.code(400).send({ error: { message: 'Güncel önizleme ve kapatma gerekçesi gereklidir.' } });
  const user = req.user as { sub?: string; id?: string } | undefined;
  const actor = user?.sub ?? user?.id;
  if (!actor) return reply.code(401).send();
  const connection = await pool.getConnection();

  try {
    await connection.query('SET TRANSACTION ISOLATION LEVEL SERIALIZABLE');
    await connection.beginTransaction();
    const [[order]] = await connection.execute<RowDataPacket[]>(
      'SELECT durum FROM satis_siparisleri WHERE id=? FOR UPDATE', [id],
    );
    if (!order) return reply.code(404).send({ error: { message: 'Sipariş bulunamadı.' } });
    const preview = await readPreview(connection, id);
    if (!preview || previewVersion(preview) !== parsed.data.version) {
      return reply.code(409).send({ error: { message: 'Sipariş kayıtları değişti. Önizlemeyi yenileyin.' } });
    }
    if (!preview.isActive || ['kapali', 'iptal', 'taslak'].includes(order.durum)) {
      return reply.code(409).send({ error: { message: 'Siparişin bu durumunda kapatma uygulanamaz.' } });
    }
    if (preview.bekleyenSevkler.length && !parsed.data.cancelShipments) {
      return reply.code(409).send({ error: { message: 'Açık sevk emirleri için iptal seçimini doğrulayın.' } });
    }
    const production = orderProduction(preview);
    const dirtyMachines = await applyProductionChoices(connection, id, production, parsed.data.decisions);
    if (preview.bekleyenSevkler.length) await cancelUnshippedPlans(connection, preview.bekleyenSevkler);

    await connection.execute('UPDATE satis_siparisleri SET durum=? WHERE id=?', ['kapali', id]);
    await connection.execute(`
      INSERT INTO admin_audit_logs
        (id, actor_user_id, action, resource, resource_id, method, path, status_code, payload)
      VALUES (?, ?, 'siparis_kalan_bakiye_kapatma', 'satis-siparisleri', ?, 'POST', ?, 200, ?)
    `, [randomUUID(), actor, id, `/admin/satis-siparisleri/${id}/kapat`, JSON.stringify({
      reason: parsed.data.reason,
      oncekiDurum: order.durum,
      uretimKararlari: parsed.data.decisions,
      oncekiTahsisler: preview.kalemler.flatMap((line) => line.uretim.map((job) => ({
        kalemId: line.id, emirId: job.id, tahsis: job.tahsis, durum: job.durum,
        miktar: job.gerceklesen, digerSiparisTahsisi: job.digerSiparisTahsisi,
      }))),
      iptalSevkEmirleri: preview.bekleyenSevkler,
      kalemler: preview.kalemler.map(({ id, birim, siparisMiktari, sevkMiktari, bakiye }) =>
        ({ id, birim, siparisMiktari, sevkMiktari, iptalEdilenMiktar: bakiye })),
    })]);
    await connection.commit();
    const planning = await Promise.allSettled(dirtyMachines.map((id) => recalcMakineKuyrukTarihleri(id)));
    for (const result of planning) {
      if (result.status === 'rejected') req.log.error({ error: result.reason }, 'siparis_kapatma_takvim_failed');
    }
    return reply.send({ durum: 'kapali' });
  } catch (error) {
    if (error instanceof OrderCloseConflict) return reply.code(409).send({ error: { message: error.message } });
    if (['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes((error as { code?: string }).code ?? '')) {
      return reply.code(409).send({ error: { message: 'Başka bir işlem sürüyor. Önizlemeyi yenileyin.' } });
    }
    req.log.error({ error }, 'siparis_kapatma_failed');
    return reply.code(500).send({ error: { message: 'Sipariş kapatılamadı.' } });
  } finally {
    try { await connection.rollback(); } finally { connection.release(); }
  }
};
