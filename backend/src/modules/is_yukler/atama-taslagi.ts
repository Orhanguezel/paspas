import { createHash } from 'node:crypto';
import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm';
import type { RouteHandler } from 'fastify';
import { z } from 'zod';

import { db } from '@/db/client';
import { assertKalipMakineUyumlu } from '@/modules/_shared/kalip-makine';
import { loadQueueEstimates } from '@/modules/_shared/kuyruk-tahmin';
import { recalcMakineKuyrukTarihleri } from '@/modules/_shared/planlama';
import { adminAuditLogs } from '@/modules/admin_audit/schema';
import { hareketler } from '@/modules/hareketler/schema';
import { assignOperationInTransaction, removeQueueInTransaction, validateAssignedPairs } from '@/modules/makine_havuzu/repository';
import { makineKuyrugu, makineler } from '@/modules/makine_havuzu/schema';
import { durusKayitlari } from '@/modules/operator/schema';
import { receteKalemleri, receteler } from '@/modules/receteler/schema';
import { urunler } from '@/modules/urunler/schema';
import { assemblyShortages } from '@/modules/uretim_emirleri/assembly-materials';
import { readAssemblyQuantities } from '@/modules/uretim_emirleri/closure';
import { checkHammaddeYeterlilik } from '@/modules/uretim_emirleri/hammadde_service';
import { uretimEmirleri, uretimEmriOperasyonlari } from '@/modules/uretim_emirleri/schema';

import { transferQueueInTransaction } from './kontrollu-devir';
import { activeMachineQueue, pendingInsertionIndex, queueVersion } from './kuyruk-onizleme';
import { updateQueueInTransaction } from './repository';

const id = z.string().guid();
const machineId = z.string().regex(/^[A-Za-z0-9-]{1,36}$/);
const version = z.string().regex(/^[a-f0-9]{64}$/);
const draftSchema = z.object({
  moves: z.array(z.object({
    id, unassigned: z.boolean(), target: machineId.nullable(), position: z.number().int().min(1).max(10000),
  })).max(60),
  assembly: z.array(z.object({ id, unassigned: z.boolean(), enabled: z.boolean() })).max(60),
}).refine(({ moves, assembly }) => moves.length + assembly.length > 0 &&
  new Set(moves.map((item) => item.id)).size === moves.length &&
  new Set(assembly.map((item) => item.id)).size === assembly.length);
const confirmationSchema = z.object({
  id, revision: z.number().int().nonnegative(), produced: z.number().nonnegative(),
  scrap: z.number().nonnegative(), reason: z.string().trim().min(1).max(500),
  physicalStopConfirmed: z.literal(true),
});
const applySchema = z.object({ draft: draftSchema, version, confirmations: z.array(confirmationSchema).max(60) });
type Draft = z.infer<typeof draftSchema>;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Confirmation = z.infer<typeof confirmationSchema>;

function orderedQueue<T extends { state: string; position: number }>(rows: T[]) {
  return rows.sort((a, b) => Number(a.state === 'bekliyor') - Number(b.state === 'bekliyor') || a.position - b.position);
}

async function applyAssembly(
  tx: Tx,
  flags: Draft['assembly'],
  operationId: (item: Draft['assembly'][number]) => string,
) {
  const operationIds = flags.map(operationId);
  if (!operationIds.length) return;
  const edited = await tx.select().from(uretimEmriOperasyonlari)
    .where(inArray(uretimEmriOperasyonlari.id, operationIds));
  if (edited.length !== operationIds.length) throw Error('Montaj seçimi tekrarlı veya geçersiz.');
  const selectedIds = [...new Set(edited.map((item) => item.uretim_emri_id))];
  const selected = await tx.select().from(uretimEmirleri).where(inArray(uretimEmirleri.id, selectedIds));
  const paired = selected.filter(row => row.parti_no && (row.taraf === 'sag' || row.taraf === 'sol'));
  const orders = await tx.select().from(uretimEmirleri).where(or(
    inArray(uretimEmirleri.id, selectedIds),
    ...paired.map(row => and(
      eq(uretimEmirleri.parti_no, row.parti_no!), eq(uretimEmirleri.mamul_urun_id, row.mamul_urun_id),
      inArray(uretimEmirleri.taraf, ['sag', 'sol']), eq(uretimEmirleri.is_active, 1),
    )),
  ))
    .orderBy(asc(uretimEmirleri.id)).for('update');
  const orderIds = orders.map(row => row.id);
  const siblings = await tx.select().from(uretimEmriOperasyonlari)
    .where(inArray(uretimEmriOperasyonlari.uretim_emri_id, orderIds))
    .orderBy(asc(uretimEmriOperasyonlari.id)).for('update');
  const [consumed] = await tx.select({ id: hareketler.id }).from(hareketler)
    .where(and(inArray(hareketler.referans_id, orderIds), eq(hareketler.referans_tipi, 'montaj'))).limit(1);
  const changes = new Map(flags.map((flag) => [operationId(flag), flag.enabled]));
  if (consumed || orders.some((order) => !order.is_active || ['montaj_bekliyor', 'tamamlandi', 'iptal'].includes(order.durum))) {
    throw Error('Montajı başlamış veya kapanmış emrin montaj tercihi değiştirilemez.');
  }
  for (const row of paired) {
    const pair = orders.filter(other => other.parti_no === row.parti_no &&
      other.mamul_urun_id === row.mamul_urun_id && (other.taraf === 'sag' || other.taraf === 'sol'));
    const pairOps = siblings.filter(op => pair.some(order => op.uretim_emri_id === order.id));
    if (pair.length !== 2 || pair[0].taraf === pair[1].taraf ||
      pairOps.filter(op => changes.get(op.id) ?? op.montaj === 1).length !== 1) {
      throw Error('Aynı partideki sağ ve sol için yalnız bir montaj operasyonu seçin.');
    }
  }
  for (const order of orders) {
    const group = siblings.filter((op) => op.uretim_emri_id === order.id);
    const enabled = group.filter((op) => changes.get(op.id) ?? op.montaj === 1);
    if (enabled.length > 1) throw Error('Bir emirde yalnız bir montaj operasyonu olabilir. Önce mevcut seçimi kaldırın.');
    if (group.some((op) => (op.montaj === 1 || changes.get(op.id) === true) &&
      (op.durum !== 'bekliyor' || op.gercek_baslangic || Number(op.uretilen_miktar) || Number(op.fire_miktar)))) {
      throw Error('Başlamış bir operasyonun montaj tercihi değiştirilemez.');
    }
  }
  for (const [opId, enabled] of changes) {
    const op = siblings.find((row) => row.id === opId);
    if (!op) throw Error('Montaj operasyonu değişti. Listeyi yenileyin.');
    await tx.update(uretimEmriOperasyonlari).set({
      montaj: Number(enabled), montaj_makine_id: enabled ? op.montaj_makine_id ?? op.makine_id : null,
    }).where(eq(uretimEmriOperasyonlari.id, opId));
  }
}

async function previewMaterials(tx: Tx, orders: (typeof uretimEmirleri.$inferSelect)[]) {
  const ids = orders.map(order => order.id);
  const selected = await tx.select({ id: uretimEmriOperasyonlari.uretim_emri_id })
    .from(uretimEmriOperasyonlari).where(and(inArray(uretimEmriOperasyonlari.uretim_emri_id, ids),
      eq(uretimEmriOperasyonlari.montaj, 1)));
  const posted = await readAssemblyQuantities(selected.map(row => row.id), tx);
  const recipes = selected.length ? await tx.select({
    recipeId: receteler.id, productId: receteler.urun_id, target: receteler.hedef_miktar,
    urun_id: urunler.id, miktar: receteKalemleri.miktar, kategori: urunler.kategori, birim: urunler.birim,
    ad: urunler.ad, stok: urunler.stok, stokTakipAktif: urunler.stok_takip_aktif,
  }).from(receteler).innerJoin(receteKalemleri, eq(receteKalemleri.recete_id, receteler.id))
    .innerJoin(urunler, eq(urunler.id, receteKalemleri.urun_id))
    .where(and(inArray(receteler.urun_id, orders.map(row => row.mamul_urun_id)), eq(receteler.is_active, 1))) : [];
  return Promise.all(orders.map(async order => {
    const production = await checkHammaddeYeterlilik(order.id, tx);
    const assembly = posted.find(row => row.id === order.id);
    const lines = recipes.filter(row => row.productId === order.mamul_urun_id);
    const shortages = assembly && new Set(lines.map(row => row.recipeId)).size === 1
      ? assemblyShortages(lines, Number(lines[0].target), order.urun_id, Number(order.planlanan_miktar), assembly.takim)
      : [];
    return { number: order.emir_no, items: [...production.map(row => ({ ...row, stage: 'Üretim' })), ...shortages] };
  }));
}

async function runDraft(
  tx: Tx, draft: Draft, actor: string, expected?: { version: string; confirmations: Confirmation[] },
) {
  const requestKey = expected ? createHash('sha256').update(actor + ':' + expected.version).digest('hex').slice(0, 36) : null;
  const resultAlreadyApplied = { version: expected?.version, stops: [], times: {}, material: [] };
  const confirmationHash = expected?.confirmations.length
    ? createHash('sha256').update(JSON.stringify(expected.confirmations)).digest('hex') : undefined;
  async function alreadyApplied() {
    if (!requestKey || !expected) return false;
    const [existing] = await tx.select({ payload: adminAuditLogs.payload }).from(adminAuditLogs)
      .where(and(eq(adminAuditLogs.id, requestKey), eq(adminAuditLogs.action, 'makine_atama_taslagi_uygulandi')));
    if (!existing) return false;
    // MySQL JSON nesne anahtarlarını yeniden sıralayabilir. İki taslağı da aynı şemayla karşılaştır.
    const logged = z.object({ draft: draftSchema, version, confirmationHash: z.string().optional() }).safeParse(existing.payload);
    if (!logged.success || logged.data.version !== expected.version ||
      JSON.stringify(logged.data.draft) !== JSON.stringify(draft) || logged.data.confirmationHash !== confirmationHash) {
      throw Error('Bu sürüm farklı bir taslakla uygulandı. Güncel işleri yükleyip değişiklikleri yeniden inceleyin.');
    }
    return true;
  }
  if (await alreadyApplied()) return resultAlreadyApplied;
  const items = [...draft.moves, ...draft.assembly];
  const queuedIds = [...new Set(items.filter((item) => !item.unassigned).map((item) => item.id))];
  const references = queuedIds.length ? await tx.select().from(makineKuyrugu)
    .where(inArray(makineKuyrugu.id, queuedIds)) : [];
  const machineIds = [...new Set([...references.map((row) => row.makine_id),
    ...draft.moves.flatMap((move) => move.target ? [move.target] : [])])].sort();
  const machines = machineIds.length ? await tx.select().from(makineler)
    .where(inArray(makineler.id, machineIds)).orderBy(asc(makineler.id)).for('update') : [];
  const queue = machineIds.length ? await tx.select().from(makineKuyrugu)
    .where(inArray(makineKuyrugu.makine_id, machineIds)).orderBy(asc(makineKuyrugu.id)).for('update') : [];
  if (await alreadyApplied()) return resultAlreadyApplied;
  const jobs = new Map(queue.map((row) => [row.id, row]));
  if (queuedIds.some((key) => !jobs.get(key)?.emir_operasyon_id ||
    jobs.get(key)?.makine_id !== references.find((row) => row.id === key)?.makine_id)) {
    throw Error('Kaynak kuyruk değişti. Listeyi yenileyin.');
  }
  function operationId(item: { id: string; unassigned: boolean }) {
    return item.unassigned ? item.id : jobs.get(item.id)!.emir_operasyon_id!;
  }
  const touched = [...new Set(items.map(operationId))];
  const ops = await tx.select().from(uretimEmriOperasyonlari).where(inArray(uretimEmriOperasyonlari.id, touched));
  if (ops.length !== touched.length) throw Error('Bir operasyon artık mevcut değil. Listeyi yenileyin.');
  const orderIds = [...new Set(ops.map((op) => op.uretim_emri_id))];
  const orders = await tx.select().from(uretimEmirleri).where(inArray(uretimEmirleri.id, orderIds))
    .orderBy(asc(uretimEmirleri.id)).for('update');
  if (await alreadyApplied()) return resultAlreadyApplied;
  const orderSet = new Set(orderIds);
  const queueOperationIds = queue.flatMap((row) => row.emir_operasyon_id ? [row.emir_operasyon_id] : []);
  const allOps = await tx.select().from(uretimEmriOperasyonlari).where(inArray(uretimEmriOperasyonlari.id,
    [...new Set([...touched, ...queueOperationIds])])).orderBy(asc(uretimEmriOperasyonlari.id)).for('update');
  const opMap = new Map(allOps.map((op) => [op.id, op]));
  if (items.some((item) => !orderSet.has(opMap.get(operationId(item))?.uretim_emri_id ?? '') ||
    (item.unassigned && opMap.get(item.id)?.makine_id))) {
    throw Error('Operasyon ataması değişti. Listeyi yenileyin.');
  }
  const fingerprint = createHash('sha256').update(JSON.stringify({ draft, machines, queue, allOps, orders })).digest('hex');
  if (expected && expected.version !== fingerprint) throw Error('Kuyruk veya üretim bilgisi değişti. Taslağı yeniden inceleyin.');
  const now = new Date();
  const before = !expected && machineIds.length ? await loadQueueEstimates(now, { conn: tx, machineIds }) : new Map();
  const displayIds = new Map<string, string>();
  const stops: Array<{
    id: string; running: boolean; revision: number; produced: number; scrap: number; started: string | null; stopped: string | null;
  }> = [];
  const runningMoves: Draft['moves'] = [];

  for (const move of draft.moves) {
    const source = jobs.get(move.id);
    const op = opMap.get(operationId(move))!;
    const target = machines.find((row) => row.id === move.target);
    if (move.target && (!target || target.is_active !== 1 || target.durum !== 'aktif')) throw Error('Hedef makine aktif değil.');
    if (target && target.is_yuklerinde_goster !== 1) throw Error('Hedef makine iş yüklerinde gizli.');
    if (target) await assertKalipMakineUyumlu(tx, op.kalip_id, target.id);
    if (move.unassigned && target) {
      displayIds.set(await assignOperationInTransaction(tx, { emirOperasyonId: op.id, makineId: target.id, position: move.position }), move.id);
    } else if (source?.durum === 'bekliyor') {
      if (target) {
        if (source.gercek_baslangic) throw Error('Başlamış üretim için kontrollü devir gereklidir.');
        await updateQueueInTransaction(tx, source.id, { makineId: target.id, sira: move.position });
      } else {
        await removeQueueInTransaction(tx, source.id);
      }
    } else if (source && target && target.id !== source.makine_id && ['calisiyor', 'duraklatildi'].includes(source.durum)) {
      const running = source.durum === 'calisiyor';
      const [pause] = await tx.select({ started: durusKayitlari.baslangic }).from(durusKayitlari).where(and(
        eq(durusKayitlari.makine_kuyruk_id, source.id), eq(durusKayitlari.durus_tipi, 'durus'), isNull(durusKayitlari.bitis),
      ));
      stops.push({ id: source.id, running, revision: source.islem_surumu, produced: Number(op.uretilen_miktar),
        scrap: Number(op.fire_miktar), started: source.gercek_baslangic?.toISOString() ?? null, stopped: pause?.started.toISOString() ?? null });
      if (running) {
        if (expected) throw Error('Operatör ekranında son adet ve fireyi kaydedip işi duraklatın.');
        runningMoves.push(move);
        continue;
      }
      const confirmation = expected?.confirmations.find((item) => item.id === source.id);
      if (expected && !confirmation) throw Error('Devir için duruşu ve son miktarları doğrulayıp gerekçe yazın.');
      const current = await activeMachineQueue(tx, [source.makine_id, target.id]);
      const result = await transferQueueInTransaction(tx, source.id, {
        makineId: target.id, sourceMakineId: source.makine_id, revision: confirmation?.revision ?? source.islem_surumu,
        produced: confirmation?.produced ?? Number(op.uretilen_miktar), scrap: confirmation?.scrap ?? Number(op.fire_miktar),
        reason: confirmation?.reason ?? 'Taslak hesaplama', physicalStopConfirmed: true, position: move.position, version: queueVersion(current),
      }, actor);
      displayIds.set(result.nextId, move.id);
    } else {
      throw Error('Bu operasyon seçilen konuma taşınamaz. İş durumunu kontrol edin.');
    }
  }

  await applyAssembly(tx, draft.assembly, operationId);
  await validateAssignedPairs(tx, draft.moves.filter(move => move.unassigned && move.target).map(operationId));
  if (expected) {
    for (const machineId of machineIds) await recalcMakineKuyrukTarihleri(machineId, tx, now);
    await tx.insert(adminAuditLogs).values({
      id: requestKey!, actor_user_id: actor, action: 'makine_atama_taslagi_uygulandi',
      resource: 'is-yukler', resource_id: null, method: 'POST', path: '/admin/is-yukler/atama-taslagi/uygula', status_code: 200,
      payload: { draft, version: fingerprint, confirmationHash },
    });
    return { version: fingerprint, stops, times: {}, material: [] };
  }

  const projectedQueue = machineIds.length ? await activeMachineQueue(tx, machineIds) : [];
  const drafts = runningMoves.map((move) => {
    const targetRows = orderedQueue(projectedQueue.filter((row) => row.id !== move.id && row.makineId === move.target));
    const selected = projectedQueue.find((row) => row.id === move.id)!;
    const index = pendingInsertionIndex(targetRows, move.position);
    const positions = new Map(targetRows.map((row, i) => [row.id, i + 1 + Number(i >= index)]));
    selected.makineId = move.target!;
    selected.position = index + 1;
    selected.state = 'bekliyor';
    for (const row of targetRows) row.position = positions.get(row.id)!;
    return { id: move.id, targetId: move.target!, position: index + 1, positions };
  });
  const after = machineIds.length ? await loadQueueEstimates(now, { conn: tx, machineIds, drafts }) : new Map();
  const times = Object.fromEntries([...after].flatMap(([key, result]) => {
    const original = displayIds.get(key) ?? key;
    const earlier = before.get(original);
    return displayIds.has(key) || result.tahminiBaslangic !== earlier?.tahminiBaslangic || result.tahminiBitis !== earlier?.tahminiBitis
      ? [[original, { start: result.tahminiBaslangic, end: result.tahminiBitis }]] : [];
  }));
  const material = await previewMaterials(tx, orders);
  return { version: fingerprint, stops, times, material: material.filter((item) => item.items.length) };
}

export function assignmentDraft(apply: boolean): RouteHandler {
  return async (req, reply) => {
    const input = (apply ? applySchema : draftSchema).safeParse(req.body);
    if (!input.success) return reply.code(400).send({ error: { message: 'Geçerli taslak değişiklikleri gerekli.' } });
    const data = input.data;
    const user = req.user as { sub?: string; id?: string } | undefined;
    const actor = user?.sub ?? user?.id;
    if (!actor) return reply.code(401).send();
    let preview: Awaited<ReturnType<typeof runDraft>> | undefined;
    try {
      return await db.transaction(async (tx) => {
        if ('draft' in data) return runDraft(tx, data.draft, actor, data);
        preview = await runDraft(tx, data, actor);
        // Reuse the same constraints and planning calculations. No simulated row survives.
        tx.rollback();
      }, { isolationLevel: 'read committed' });
    } catch (error) {
      if (preview && error instanceof Error && error.constructor.name === 'TransactionRollbackError') return reply.send(preview);
      req.log.warn({ err: error, event: 'machine_assignment_draft_failed' }, 'machine_assignment_draft_failed');
      const message = (error as Error).message;
      if (message === 'montaj_cifti_taslak_gerekli') {
        return reply.code(409).send({ error: { message: 'Atama için sağ ve sol kartlarından yalnız birinde montaj seçin.' } });
      }
      return reply.code(409).send({ error: { message: message === 'kalip_makine_uyumsuz'
        ? 'Seçilen makine kalıpla uyumlu değil.' : error instanceof Error && error.constructor === Error
          ? message : 'Taslak hesaplanamadı veya uygulanamadı. Listeyi yenileyin.' } });
    }
  };
}
