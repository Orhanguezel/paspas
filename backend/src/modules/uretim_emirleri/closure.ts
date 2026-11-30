import { randomUUID } from 'node:crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';

import { db } from '@/db/client';
import { adminAuditLogs } from '@/modules/admin_audit/schema';
import { hareketler } from '@/modules/hareketler/schema';
import { makineKuyrugu } from '@/modules/makine_havuzu/schema';
import { receteKalemleri, receteler } from '@/modules/receteler/schema';

import { iptalRezervasyon } from './hammadde_service';
import { uretimEmirleri, uretimEmriOperasyonlari, uretimEmriSiparisKalemleri } from './schema';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const CLOSE_ACTION = 'uretim_emri_montaj_kapatma';

export async function hasExplicitAssemblyClosure(id: string, tx: Tx): Promise<boolean> {
  const [closure] = await tx.select({ id: adminAuditLogs.id }).from(adminAuditLogs)
    .where(and(eq(adminAuditLogs.resource_id, id), eq(adminAuditLogs.action, CLOSE_ACTION))).limit(1);
  return Boolean(closure);
}

export async function readAssemblyQuantities(ids: string[], conn: Tx | typeof db = db) {
  if (!ids.length) return [];
  return conn.select({
    id: uretimEmirleri.id,
    takim: sql<number>`coalesce((select sum(case h.hareket_tipi when 'giris' then h.miktar when 'cikis' then -h.miktar else 0 end) from ${hareketler} h
      where h.referans_id = ${uretimEmirleri}.id and h.urun_id = ${uretimEmirleri}.mamul_urun_id
      and h.referans_tipi in ('montaj', 'operator_geri_al')), 0)`.mapWith(Number),
    parcaPerTakim: sql<number>`coalesce((select sum(rk.miktar / nullif(r.hedef_miktar, 0)) from ${receteKalemleri} rk
      join ${receteler} r on r.id = rk.recete_id
      where rk.urun_id = ${uretimEmirleri}.urun_id
      and r.urun_id = ${uretimEmirleri}.mamul_urun_id and r.is_active = 1
      having count(distinct r.id) = 1), 0)`.mapWith(Number),
  }).from(uretimEmirleri).where(inArray(uretimEmirleri.id, ids));
}

export async function closeWaitingProduction(
  id: string,
  mode: 'dogrula' | 'kalan_iptal',
  reason: string | undefined,
  actorId: string,
): Promise<{ status: number; message: string }> {
  return db.transaction(async (tx) => {
    // Operator actions lock the queue before the parent order.
    const queue = await tx.select().from(makineKuyrugu)
      .where(eq(makineKuyrugu.uretim_emri_id, id)).for('update');
    const [order] = await tx.select().from(uretimEmirleri)
      .where(eq(uretimEmirleri.id, id)).for('update');
    if (!order) return { status: 404, message: 'Üretim emri bulunamadı.' };
    if (order.durum !== 'montaj_bekliyor') {
      return { status: 409, message: 'Emrin durumu değişti. Üretim emrini yenileyin.' };
    }

    const operations = await tx.select().from(uretimEmriOperasyonlari)
      .where(eq(uretimEmriOperasyonlari.uretim_emri_id, id)).for('update');
    const active = queue.some((job) => ['calisiyor', 'duraklatildi'].includes(job.durum)) ||
      operations.some((op) => ['uretimde', 'calisiyor', 'duraklatildi'].includes(op.durum) || (op.gercek_baslangic && !op.gercek_bitis));
    if (active) {
      return { status: 409, message: 'Çalışan veya duraklatılmış operasyon var. Önce Operatör ekranından işi sonlandırın.' };
    }
    if (queue.some((job) => job.durum === 'bekliyor') || operations.some((op) => !['tamamlandi', 'iptal'].includes(op.durum))) {
      return { status: 409, message: 'Açık üretim operasyonu var. Kapatmadan önce operasyonları ve makine kuyruğunu kontrol edin.' };
    }

    const [assembly] = await readAssemblyQuantities([id], tx);
    if (mode === 'dogrula') {
      const [allocation] = await tx.select({
        takim: sql<number>`coalesce(sum(${uretimEmriSiparisKalemleri.miktar}), 0)`.mapWith(Number),
      }).from(uretimEmriSiparisKalemleri).where(eq(uretimEmriSiparisKalemleri.uretim_emri_id, id));
      const target = Math.max(allocation.takim, assembly.parcaPerTakim > 0
        ? Math.floor(Math.max(Number(order.planlanan_miktar), Number(order.uretilen_miktar)) / assembly.parcaPerTakim + 1e-9)
        : 0);
      if (target <= 0 || assembly.takim < target) {
        return { status: 409, message: 'Kayıtlı mamul girişi montaj hedefini karşılamıyor. Kalan montaj yapılmayacaksa gerekçeli kapatmayı kullanın.' };
      }
    }

    await iptalRezervasyon(id, tx);
    const durum = 'tamamlandi';
    await tx.update(uretimEmirleri).set({ durum })
      .where(and(eq(uretimEmirleri.id, id), eq(uretimEmirleri.durum, 'montaj_bekliyor')));
    await tx.insert(adminAuditLogs).values({
      id: randomUUID(),
      actor_user_id: actorId,
      action: CLOSE_ACTION,
      resource: 'uretim-emirleri',
      resource_id: id,
      method: 'POST',
      path: `/admin/uretim-emirleri/${id}/kapat`,
      status_code: 200,
      payload: { reason, mode, durum, kayitliTakim: assembly.takim },
    });
    return { status: 200, message: 'Üretim emri kapatıldı.' };
  });
}
