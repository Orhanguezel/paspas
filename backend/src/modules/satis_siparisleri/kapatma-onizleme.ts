import type { RowDataPacket } from 'mysql2';
import { pool } from '@/db/client';
import type { RouteHandler } from 'fastify';

export const getKapatmaOnizleme: RouteHandler = async (req, reply) => {
  const { id } = req.params as { id: string };
  const connection = await pool.getConnection();
  try {
    await connection.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
    await connection.beginTransaction();

    const [[order]] = await connection.execute<RowDataPacket[]>(
      'SELECT siparis_no, durum FROM satis_siparisleri WHERE id=?', [id],
    );
    if (!order) {
      await connection.rollback();
      return reply.code(404).send({ error: { message: 'satis_siparisi_bulunamadi' } });
    }

    const [lines] = await connection.execute<RowDataPacket[]>(`
      SELECT sk.id, sk.miktar, u.ad, u.kod, u.birim,
        COALESCE((SELECT SUM(s.miktar) FROM sevkiyat_kalemleri s
          WHERE s.siparis_kalem_id=sk.id AND s.siparis_id=sk.siparis_id),0) AS sevk
      FROM siparis_kalemleri sk LEFT JOIN urunler u ON u.id=sk.urun_id
      WHERE sk.siparis_id=? ORDER BY sk.sira, sk.id
    `, [id]);
    const [allocations] = await connection.execute<RowDataPacket[]>(`
      SELECT a.siparis_kalem_id, a.miktar AS tahsis, e.id, e.emir_no, e.durum,
        e.planlanan_miktar, e.uretilen_miktar, u.kod, u.ad, u.birim,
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
        o.montaj,m.ad AS makine,u.kod AS urun_kod,u.birim
      FROM uretim_emri_operasyonlari o
      LEFT JOIN makineler m ON m.id=o.makine_id
      LEFT JOIN urunler u ON u.id=o.uretilen_urun_id
      WHERE o.uretim_emri_id IN (?) ORDER BY o.sira,o.id
    `, [orderIds]) : [[]];
    const [reservations] = orderIds.length ? await connection.query<RowDataPacket[]>(`
      SELECT r.uretim_emri_id,r.urun_id,u.ad,u.birim,SUM(r.miktar) AS miktar
      FROM hammadde_rezervasyonlari r LEFT JOIN urunler u ON u.id=r.urun_id
      WHERE r.uretim_emri_id IN (?) AND r.durum='rezerve'
      GROUP BY r.uretim_emri_id,r.urun_id,u.ad,u.birim
    `, [orderIds]) : [[]];
    const [shipments] = await connection.execute<RowDataPacket[]>(`
      SELECT s.id,s.siparis_kalem_id,s.sevk_emri_no,s.durum,s.miktar,u.ad,u.birim
      FROM sevk_emirleri s LEFT JOIN urunler u ON u.id=s.urun_id
      WHERE (s.siparis_id=? OR EXISTS(
        SELECT 1 FROM siparis_kalemleri sk WHERE sk.id=s.siparis_kalem_id AND sk.siparis_id=?
      )) AND s.durum IN ('bekliyor','onaylandi')
      ORDER BY s.tarih,s.id
    `, [id, id]);
    await connection.commit();

    return reply.send({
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
          })),
          rezervasyonlar: reservations.filter((r) => r.uretim_emri_id === a.id).map((r) => ({
            urunId: r.urun_id, urunAd: r.ad, birim: r.birim, miktar: Number(r.miktar),
          })),
        })),
      })),
      bekleyenSevkler: shipments.map((shipment) => ({
        id: shipment.id, emirNo: shipment.sevk_emri_no, durum: shipment.durum,
        urunAd: shipment.ad, birim: shipment.birim, miktar: Number(shipment.miktar),
      })),
    });
  } catch (error) {
    await connection.rollback();
    req.log.error({ error }, 'siparis_kapatma_onizleme_failed');
    return reply.code(500).send({ error: { message: 'siparis_kapatma_onizleme_alinamadi' } });
  } finally {
    connection.release();
  }
};
