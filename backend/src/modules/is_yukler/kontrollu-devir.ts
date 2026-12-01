import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { RouteHandler } from 'fastify';
import { z } from 'zod';

import { db } from '@/db/client';
import { assertKalipMakineUyumlu } from '@/modules/_shared/kalip-makine';
import { recalcMakineKuyrukTarihleri } from '@/modules/_shared/planlama';
import { adminAuditLogs } from '@/modules/admin_audit/schema';
import { makineKuyrugu, makineler } from '@/modules/makine_havuzu/schema';
import { durusKayitlari } from '@/modules/operator/schema';
import { uretimEmirleri, uretimEmriOperasyonlari } from '@/modules/uretim_emirleri/schema';

import { activeMachineQueue, pendingInsertionIndex, queueVersion } from './kuyruk-onizleme';
import { resequenceMakine } from './repository';

const transferSchema = z.object({
  makineId: z.string().uuid(),
  sourceMakineId: z.string().uuid(),
  revision: z.number().int().nonnegative(),
  produced: z.number().nonnegative(),
  scrap: z.number().nonnegative(),
  reason: z.string().trim().min(1).max(500),
  physicalStopConfirmed: z.literal(true),
  position: z.number().int().min(1).max(10000),
  version: z.string().regex(/^[a-f0-9]{64}$/),
});

export const controlledTransfer: RouteHandler = async (req, reply) => {
  const params = z.object({ id: z.string().uuid() }).safeParse(req.params);
  const input = transferSchema.safeParse(req.body);
  if (!params.success || !input.success || input.data.makineId === input.data.sourceMakineId) {
    return reply.code(400).send({ error: { message: 'Hedef makine, doğrulanmış son miktarlar ve duruş gerekçesi gereklidir.' } });
  }
  const user = req.user as { sub?: string; id?: string } | undefined;
  const actor = user?.sub ?? user?.id;
  if (!actor) return reply.code(401).send();
  const { id } = params.data;
  const data = input.data;

  try {
    const result = await db.transaction(async (tx) => {
      const machineIds = [data.sourceMakineId, data.makineId];
      const machines = await tx.select().from(makineler)
        .where(inArray(makineler.id, machineIds)).orderBy(asc(makineler.id)).for('update');
      const target = machines.find((machine) => machine.id === data.makineId);
      if (!target || target.is_active !== 1 || target.durum !== 'aktif') throw Error('Hedef makine aktif değil.');
      const [source] = await tx.select().from(makineKuyrugu).where(eq(makineKuyrugu.id, id)).for('update');
      if (!source || source.makine_id !== data.sourceMakineId || source.islem_surumu !== data.revision) {
        throw Error('Kaynak iş değişti. Listeyi yenileyin.');
      }
      if (source.durum !== 'duraklatildi' || !source.gercek_baslangic || !source.emir_operasyon_id) {
        throw Error('Önce Operatör ekranında son adet ve fireyi kaydedip işi duraklatın.');
      }
      const [order] = await tx.select().from(uretimEmirleri)
        .where(eq(uretimEmirleri.id, source.uretim_emri_id)).for('update');
      const [op] = await tx.select().from(uretimEmriOperasyonlari)
        .where(eq(uretimEmriOperasyonlari.id, source.emir_operasyon_id)).for('update');
      if (!order || !op || order.durum !== 'uretimde' ||
          op.makine_id !== source.makine_id || op.durum !== 'duraklatildi' ||
          Number(op.uretilen_miktar) !== data.produced || Number(op.fire_miktar) !== data.scrap) {
        throw Error('Üretim kaydı değişti. Güncel miktarları doğrulayın.');
      }
      const remaining = Math.max(0, Number(op.planlanan_miktar) - data.produced);
      if (!remaining) throw Error('Devredilecek üretim kalmadı.');

      const pauses = await tx.select().from(durusKayitlari)
        .where(and(eq(durusKayitlari.makine_kuyruk_id, id), eq(durusKayitlari.durus_tipi, 'durus'),
          isNull(durusKayitlari.bitis))).for('update');
      if (pauses.length !== 1) throw Error('Kaynak operasyonun açık duraklatma kaydı doğrulanamadı.');
      const [pause] = pauses;
      await assertKalipMakineUyumlu(tx, op.kalip_id, target.id);
      const targetQueue = await tx.select().from(makineKuyrugu)
        .where(eq(makineKuyrugu.makine_id, target.id)).orderBy(asc(makineKuyrugu.sira)).for('update');
      if (targetQueue.some((job) => job.emir_operasyon_id === op.id &&
        ['bekliyor', 'calisiyor', 'duraklatildi'].includes(job.durum))) throw Error('Operasyon hedefte zaten açık.');

      const active = await activeMachineQueue(tx, machineIds);
      if (queueVersion(active) !== data.version) throw Error('Kuyruk değişti. Önizlemeyi yenileyin.');
      const ordered = active.filter((row) => row.makineId === target.id)
        .sort((a, b) => Number(a.state === 'bekliyor') - Number(b.state === 'bekliyor') || a.position - b.position);
      const position = pendingInsertionIndex(ordered, data.position) + 1;
      const nextId = randomUUID();
      const targetIds = ordered.map((row) => row.id);
      targetIds.splice(position - 1, 0, nextId);
      const appliedAt = new Date();
      await tx.update(durusKayitlari).set({
        bitis: appliedAt,
        sure_dk: sql`GREATEST(0, TIMESTAMPDIFF(MINUTE, ${durusKayitlari.baslangic},
          ${appliedAt.toISOString().replace('T', ' ').slice(0, 19)}))`,
      }).where(eq(durusKayitlari.id, pause.id));
      await tx.update(makineKuyrugu).set({
        durum: 'iptal',
        gercek_bitis: pause.baslangic,
        islem_surumu: sql`${makineKuyrugu.islem_surumu} + 1`,
      }).where(eq(makineKuyrugu.id, id));
      await tx.insert(makineKuyrugu).values({
        id: nextId, makine_id: target.id, uretim_emri_id: order.id, emir_operasyon_id: op.id,
        sira: (targetQueue.at(-1)?.sira ?? 0) + 1, durum: 'bekliyor',
        planlanan_sure_dk: Math.ceil(remaining * Number(op.cevrim_suresi_sn) / 60),
        hazirlik_suresi_dk: op.hazirlik_suresi_dk,
      });
      await tx.update(uretimEmriOperasyonlari).set({ makine_id: target.id, durum: 'bekliyor' })
        .where(eq(uretimEmriOperasyonlari.id, op.id));
      await resequenceMakine(tx, target.id, targetIds);
      await resequenceMakine(tx, source.makine_id);
      for (const machineId of machineIds) await recalcMakineKuyrukTarihleri(machineId, tx, appliedAt);
      await tx.insert(adminAuditLogs).values({
        id: randomUUID(), actor_user_id: actor, action: 'kontrollu_makine_devri',
        resource: 'is-yukler', resource_id: id, method: 'POST',
        path: `/admin/is-yukler/${id}/kontrollu-devir`, status_code: 200,
        payload: { reason: data.reason, orderId: order.id, operationId: op.id, nextId,
          sourceMakineId: source.makine_id, targetMakineId: target.id, position,
          produced: data.produced, scrap: data.scrap, remaining, stop: pause.baslangic, appliedAt,
          originalStart: source.planlanan_baslangic, originalEnd: source.planlanan_bitis },
      });
      return { nextId, remaining };
    });
    return reply.send(result);
  } catch (error) {
    req.log.warn({ error }, 'controlled_machine_transfer_failed');
    const message = (error as Error).message;
    if (message === 'kalip_makine_uyumsuz') {
      return reply.code(409).send({ error: { message: 'Seçilen makine kalıpla uyumlu değil.' } });
    }
    if (error instanceof Error && error.constructor === Error) {
      return reply.code(409).send({ error: { message } });
    }
    return reply.code(409).send({ error: { message: 'Devir uygulanamadı. Güncel iş yükünü yenileyin.' } });
  }
};
