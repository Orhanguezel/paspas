import { createHash } from 'node:crypto';
import { and, asc, eq, inArray, or } from 'drizzle-orm';
import type { RouteHandler } from 'fastify';
import { z } from 'zod';

import { db } from '@/db/client';
import type { TxOrDb } from '@/modules/_shared/planlama';
import { assertKalipMakineUyumlu } from '@/modules/_shared/kalip-makine';
import { loadQueueEstimates, productionFinishEstimate } from '@/modules/_shared/kuyruk-tahmin';
import { makineKuyrugu, makineler } from '@/modules/makine_havuzu/schema';
import { checkHammaddeYeterlilik } from '@/modules/uretim_emirleri/hammadde_service';
import { uretimEmriOperasyonlari, uretimEmirleri } from '@/modules/uretim_emirleri/schema';

const activeStates = ['bekliyor', 'calisiyor', 'duraklatildi'];
const draftSchema = z.object({
  kind: z.enum(['assign', 'remove', 'move', 'reorder']),
  id: z.string().uuid(),
  target: z.string().uuid().optional(),
  position: z.number().int().min(1).max(10000).optional(),
});

export async function activeMachineQueue(conn: TxOrDb, machines: string[]) {
  return conn.select({
    id: makineKuyrugu.id, makineId: makineKuyrugu.makine_id, state: makineKuyrugu.durum,
    position: makineKuyrugu.sira, revision: makineKuyrugu.islem_surumu,
    operation: makineKuyrugu.emir_operasyon_id, order: makineKuyrugu.uretim_emri_id,
    updated: makineKuyrugu.updated_at, machine: makineler.ad,
    label: uretimEmriOperasyonlari.operasyon_adi, number: uretimEmirleri.emir_no,
  }).from(makineKuyrugu)
    .innerJoin(makineler, eq(makineler.id, makineKuyrugu.makine_id))
    .innerJoin(uretimEmirleri, eq(uretimEmirleri.id, makineKuyrugu.uretim_emri_id))
    .leftJoin(uretimEmriOperasyonlari, eq(uretimEmriOperasyonlari.id, makineKuyrugu.emir_operasyon_id))
    .where(and(inArray(makineKuyrugu.makine_id, machines), inArray(makineKuyrugu.durum, activeStates)))
    .orderBy(asc(makineKuyrugu.makine_id), asc(makineKuyrugu.sira), asc(makineKuyrugu.id));
}

export function queueVersion(rows: Awaited<ReturnType<typeof activeMachineQueue>>) {
  return createHash('sha256').update(JSON.stringify(rows)).digest('hex');
}

export function pendingInsertionIndex(rows: { state: string }[], position: number) {
  const locked = rows.filter((row) => row.state !== 'bekliyor').length;
  return Math.min(rows.length, Math.max(locked, position - 1));
}

export const previewQueueChange: RouteHandler = async (req, reply) => {
  const parsed = draftSchema.safeParse(req.body);
  if (!parsed.success) return reply.code(400).send({ error: { message: 'Geçerli bir atama seçin.' } });
  const draft = parsed.data;
  try {
    const data = await db.transaction(async (tx) => {
      const [job] = draft.kind === 'assign' ? [] : await tx.select().from(makineKuyrugu)
        .where(eq(makineKuyrugu.id, draft.id));
      const operationId = draft.kind === 'assign' ? draft.id : job?.emir_operasyon_id;
      if (!operationId) throw Error('Üretim operasyonu bulunamadı.');
      const [operation] = await tx.select().from(uretimEmriOperasyonlari)
        .where(eq(uretimEmriOperasyonlari.id, operationId));
      if (!operation) throw Error('Üretim operasyonu bulunamadı.');
      const [order] = await tx.select().from(uretimEmirleri)
        .where(eq(uretimEmirleri.id, operation.uretim_emri_id));
      if (!order) throw Error('Üretim emri bulunamadı.');
      const targetId = draft.kind === 'remove' ? undefined : draft.target ?? job?.makine_id;
      const [target] = targetId ? await tx.select().from(makineler).where(eq(makineler.id, targetId)) : [];
      if (targetId && (!target || !target.is_active || target.durum !== 'aktif')) throw Error('Hedef makine aktif değil.');
      if (targetId) await assertKalipMakineUyumlu(tx, operation.kalip_id, targetId);
      const machineIds = [...new Set([job?.makine_id, targetId].filter((id): id is string => !!id))];
      if (!machineIds.length) throw Error('Makine seçin.');
      const rows = await activeMachineQueue(tx, machineIds);
      const relatedCondition = order.parti_no
        ? or(eq(uretimEmirleri.id, order.id), and(eq(uretimEmirleri.parti_no, order.parti_no), eq(uretimEmirleri.mamul_urun_id, order.mamul_urun_id)))
        : eq(uretimEmirleri.id, order.id);
      const related = await tx.select({ id: uretimEmriOperasyonlari.id, name: uretimEmriOperasyonlari.operasyon_adi,
        assembly: uretimEmriOperasyonlari.montaj, finished: uretimEmriOperasyonlari.gercek_bitis,
        queueId: makineKuyrugu.id, machine: makineKuyrugu.makine_id, number: uretimEmirleri.emir_no })
        .from(uretimEmriOperasyonlari)
        .innerJoin(uretimEmirleri, eq(uretimEmirleri.id, uretimEmriOperasyonlari.uretim_emri_id))
        .leftJoin(makineKuyrugu, and(eq(makineKuyrugu.emir_operasyon_id, uretimEmriOperasyonlari.id), inArray(makineKuyrugu.durum, activeStates)))
        .where(relatedCondition);
      const allMachines = [...new Set([...machineIds, ...related.flatMap((row) => row.machine ? [row.machine] : [])])];
      const now = new Date();
      const previewId = job?.id ?? operation.id;
      const targetQueue = rows.filter((row) => row.makineId === targetId && row.id !== job?.id)
        .sort((a, b) => Number(a.state === 'bekliyor') - Number(b.state === 'bekliyor') || a.position - b.position);
      const index = pendingInsertionIndex(targetQueue, draft.position ?? targetQueue.length + 1);
      const positions = new Map(targetQueue.map((row, i) => [row.id, i + 1 + Number(i >= index)]));
      const before = await loadQueueEstimates(now, { conn: tx, machineIds: allMachines });
      const after = await loadQueueEstimates(now, { conn: tx, machineIds: allMachines, draft: {
        id: previewId, targetId, positions, position: index + 1,
        ...(job ? {} : { orderId: order.id, operation }),
      } });
      const jobs = rows.filter((row) => row.id !== previewId).map((row) => ({
        id: row.id, name: row.label ?? row.number, machine: row.machine, number: row.number,
        before: before.get(row.id)?.tahminiBitis ?? null, after: after.get(row.id)?.tahminiBitis ?? null,
      })).filter((row) => row.before !== row.after);
      jobs.unshift({ id: previewId, name: operation.operasyon_adi, machine: target?.ad ?? 'Atanmamış',
        number: order.emir_no, before: before.get(previewId)?.tahminiBitis ?? null, after: after.get(previewId)?.tahminiBitis ?? null });
      const assembly = related.some((row) => row.assembly === 1);
      function ready(estimates: typeof before, moved: boolean) {
        const dates = related.map((row) => row.finished?.toISOString() ??
          estimates.get(moved && row.id === operationId ? previewId : row.queueId ?? '')?.tahminiBitis);
        return dates.every((date): date is string => Boolean(date)) ? dates.sort().at(-1) ?? null : null;
      }
      const assemblyQueue = related.find((row) => row.assembly === 1)?.queueId;
      const material = await checkHammaddeYeterlilik(order.id, tx);
      return { position: index + 1, version: queueVersion(rows), jobs, material,
        assembly: assembly ? { before: ready(before, false), after: ready(after, true),
          operations: related.filter((row) => row.id !== operationId).map((row) => ({ id: row.id, name: row.name, number: row.number })),
          finishBefore: assemblyQueue ? productionFinishEstimate([assemblyQueue], before) : null,
          finishAfter: assemblyQueue ? productionFinishEstimate([assemblyQueue], after) : null,
        } : null,
      };
    });
    return reply.send(data);
  } catch (error) {
    req.log.warn({ error }, 'machine_queue_preview_failed');
    const message = (error as Error).message;
    return reply.code(409).send({ error: { message: message === 'kalip_makine_uyumsuz'
      ? 'Seçilen makine kalıpla uyumlu değil.' : error instanceof Error && error.constructor === Error
        ? message : 'Kuyruk önizlemesi hesaplanamadı.' } });
  }
};
