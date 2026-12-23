import { sideAssemblyContext } from '@/modules/_shared/mamul';
import { loadQueueEstimates } from '@/modules/_shared/kuyruk-tahmin';
import { randomUUID } from 'node:crypto';

import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';

import { db } from '@/db/client';
import { assertKalipMakineUyumlu } from '@/modules/_shared/kalip-makine';
import { makineKuyrugu, makineler } from '@/modules/makine_havuzu/schema';
import { uretimEmirleri, uretimEmriOperasyonlari } from '@/modules/uretim_emirleri/schema';
import { urunler } from '@/modules/urunler/schema';
import { recalcMakineKuyrukTarihleri } from '@/modules/_shared/planlama';

import { activeMachineQueue, pendingInsertionIndex, queueVersion } from './kuyruk-onizleme';
import { assertIsMakinelerArasiTasinabilir } from './makine-aktarma';
import type { IsYukuDto } from './schema';
import type { CreateBody, ListQuery, PatchBody } from './validation';

const mamulUrunler = alias(urunler, 'mamul_urunler');

type QueueJoinRow = {
  kuyrukId: string;
  makineId: string;
  makineKod: string;
  makineAd: string;
  uretimEmriId: string;
  emirNo: string;
  urunKod: string | null;
  urunAd: string | null;
  mamulKod: string | null;
  mamulAd: string | null;
  taraf: Parameters<typeof sideAssemblyContext>[0]['taraf'];
  partiNo: string | null;
  mamulUrunId: string | null;
  operasyonAdi: string | null;
  musteriAd: string | null;
  sira: number;
  planlananSureDk: number;
  hazirlikSuresiDk: number;
  planlananMiktar: string | number | null;
  uretilenMiktar: string | number | null;
  fireMiktar: string | number | null;
  revision?: number;
  montaj: number;
  terminTarihi: Date | string | null;
  planlananBaslangic: Date | string | null;
  gercekBaslangic: Date | string | null;
  operasyonBirim: string | null;
  planlananBitis: Date | string | null;
  durum: string;
  createdAt: Date | string;
  updatedAt: Date | string;
  emirOperasyonId: string | null;
  isMultiOp: number | boolean;
};

function toDateTimeString(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  // MySQL dateStrings:true returns "YYYY-MM-DD HH:MM:SS" without timezone.
  // Append 'Z' so browsers interpret it as UTC, consistent with islemler endpoint.
  const s = String(value);
  return s.includes('T') ? s : s.replace(' ', 'T') + 'Z';
}

function toDateString(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function toDto(row: QueueJoinRow): IsYukuDto {
  return {
    bosMakine: false,
    kuyrukId: row.kuyrukId,
    makineId: row.makineId,
    makineKod: row.makineKod,
    makineAd: row.makineAd,
    uretimEmriId: row.uretimEmriId,
    emirNo: row.emirNo,
    urunKod: row.urunKod,
    urunAd: row.urunAd,
    mamulKod: row.mamulKod,
    mamulAd: row.mamulAd,
    assemblyContext: row.mamulUrunId ? sideAssemblyContext({
      id: row.uretimEmriId, mamulUrunId: row.mamulUrunId, taraf: row.taraf, partiNo: row.partiNo,
    }) : undefined,
    taraf: /-R$/i.test(row.urunKod ?? '') && /(?:^|\s)sağ(?:\s|$)/iu.test(row.urunAd ?? '') ? 'sag'
      : /-L$/i.test(row.urunKod ?? '') && /(?:^|\s)sol(?:\s|$)/iu.test(row.urunAd ?? '') ? 'sol'
      : row.taraf,
    operasyonAdi: row.operasyonAdi,
    musteriAd: row.musteriAd,
    sira: Number(row.sira),
    planlananSureDk: Number(row.planlananSureDk),
    hazirlikSuresiDk: Number(row.hazirlikSuresiDk),
    planlananMiktar: Number(row.planlananMiktar),
    uretilenMiktar: Number(row.uretilenMiktar),
    fireMiktar: Number(row.fireMiktar),
    revision: row.revision,
    montaj: row.montaj === 1,
    terminTarihi: toDateString(row.terminTarihi),
    planlananBaslangic: toDateTimeString(row.planlananBaslangic),
    gercekBaslangic: toDateTimeString(row.gercekBaslangic),
    operasyonBirim: row.operasyonBirim,
    planlananBitis: toDateTimeString(row.planlananBitis),
    durum: row.durum,
    isMultiOp: row.isMultiOp === 1 || row.isMultiOp === true,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function selectQueue(where?: SQL) {
  return db
    .select({
      kuyrukId: makineKuyrugu.id,
      makineId: makineler.id,
      makineKod: makineler.kod,
      makineAd: makineler.ad,
      uretimEmriId: uretimEmirleri.id,
      emirNo: uretimEmirleri.emir_no,
      urunKod: urunler.kod,
      urunAd: urunler.ad,
      mamulKod: mamulUrunler.kod,
      mamulAd: mamulUrunler.ad,
      taraf: uretimEmirleri.taraf,
      partiNo: uretimEmirleri.parti_no,
      mamulUrunId: uretimEmirleri.mamul_urun_id,
      operasyonAdi: uretimEmriOperasyonlari.operasyon_adi,
      musteriAd: uretimEmirleri.musteri_ozet,
      sira: makineKuyrugu.sira,
      planlananSureDk: makineKuyrugu.planlanan_sure_dk,
      hazirlikSuresiDk: makineKuyrugu.hazirlik_suresi_dk,
      planlananMiktar: uretimEmriOperasyonlari.planlanan_miktar,
      uretilenMiktar: uretimEmriOperasyonlari.uretilen_miktar,
      fireMiktar: uretimEmriOperasyonlari.fire_miktar,
      revision: makineKuyrugu.islem_surumu,
      montaj: sql<number>`COALESCE(${uretimEmriOperasyonlari.montaj}, 0)`,
      terminTarihi: uretimEmirleri.termin_tarihi,
      planlananBaslangic: makineKuyrugu.planlanan_baslangic,
      gercekBaslangic: makineKuyrugu.gercek_baslangic,
      operasyonBirim: sql<string | null>`COALESCE((SELECT p.birim FROM urunler p WHERE p.id=${uretimEmriOperasyonlari.uretilen_urun_id}), ${urunler.birim})`,
      planlananBitis: makineKuyrugu.planlanan_bitis,
      durum: makineKuyrugu.durum,
      createdAt: makineKuyrugu.created_at,
      updatedAt: makineKuyrugu.updated_at,
      emirOperasyonId: makineKuyrugu.emir_operasyon_id,
      isMultiOp: sql<number>`(SELECT COUNT(*) FROM uretim_emri_operasyonlari WHERE uretim_emri_id = ${uretimEmirleri.id}) > 1`,
    })
    .from(makineKuyrugu)
    .innerJoin(makineler, eq(makineKuyrugu.makine_id, makineler.id))
    .innerJoin(uretimEmirleri, eq(makineKuyrugu.uretim_emri_id, uretimEmirleri.id))
    .leftJoin(urunler, eq(uretimEmirleri.urun_id, urunler.id))
    .leftJoin(mamulUrunler, eq(uretimEmirleri.mamul_urun_id, mamulUrunler.id))
    .leftJoin(uretimEmriOperasyonlari, eq(makineKuyrugu.emir_operasyon_id, uretimEmriOperasyonlari.id))
    .where(where)
    .orderBy(asc(makineler.gosterim_sira), asc(makineler.kod), asc(makineKuyrugu.sira))
    .$dynamic();
}

// recalcMakineKuyrukTarihleri artik _shared/planlama.ts'den import ediliyor

const TERMINAL_DURUMLAR = ['tamamlandi', 'iptal'] as const;

// Aktif satirlar once (sira 1..N), terminal satirlar sonda (sira N+1..M)
// activeIds verilirse o sira kullanilir; verilmezse DB'den mevcut sira okunur
export async function resequenceMakine(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], makineId: string, activeIds?: string[]) {
  // Terminal satirlari mevcut siraya gore oku (bunlar her zaman DB'den gelir)
  const terminalRows = await tx
    .select({ id: makineKuyrugu.id })
    .from(makineKuyrugu)
    .where(and(
      eq(makineKuyrugu.makine_id, makineId),
      inArray(makineKuyrugu.durum, [...TERMINAL_DURUMLAR]),
    ))
    .orderBy(asc(makineKuyrugu.sira));

  const activeRows = activeIds
    ? activeIds.map((id) => ({ id }))
    : await tx
        .select({ id: makineKuyrugu.id })
        .from(makineKuyrugu)
        .where(and(
          eq(makineKuyrugu.makine_id, makineId),
          sql`${makineKuyrugu.durum} NOT IN ('tamamlandi', 'iptal')`,
        ))
        .orderBy(asc(makineKuyrugu.sira));

  // Aktifler once, terminallar sonda. Biten isler yuzlerce olabilir, bu yuzden satir satir yazilmaz.
  const ids = [...activeRows, ...terminalRows].map((row) => row.id);
  if (!ids.length) return;
  const list = sql.join(ids.map((id) => sql`${id}`), sql`, `);

  // Unique constraint (makine_id, sira) oldugu icin once yuksek offset'e tasi, sonra gercek siralara guncelle
  await tx.execute(sql`UPDATE ${makineKuyrugu} SET ${makineKuyrugu.sira} = ${makineKuyrugu.sira} + 10000
    WHERE ${makineKuyrugu.id} IN (${list}) ORDER BY ${makineKuyrugu.sira} DESC`);
  await tx.execute(sql`UPDATE ${makineKuyrugu} SET ${makineKuyrugu.sira} = FIELD(${makineKuyrugu.id}, ${list})
    WHERE ${makineKuyrugu.id} IN (${list})`);
}

export async function repoList(query: ListQuery): Promise<IsYukuDto[]> {
  const conditions: SQL[] = [eq(makineler.is_yuklerinde_goster, 1)];
  if (query.makineId) conditions.push(eq(makineKuyrugu.makine_id, query.makineId));
  // Varsayilan: tamamlandi + iptal gizle, toggle ile goster
  if (!query.tamamlananlariGoster) {
    conditions.push(sql`${makineKuyrugu.durum} NOT IN ('tamamlandi', 'iptal')`);
  }
  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const rows = await selectQueue(where).limit(query.limit).offset(query.offset);
  const emptyConditions: SQL[] = [
    eq(makineler.is_yuklerinde_goster, 1),
    eq(makineler.is_active, 1),
    eq(makineler.durum, 'aktif'),
    sql`NOT EXISTS (
      SELECT 1 FROM makine_kuyrugu mk
      WHERE mk.makine_id = ${makineler.id}
        AND mk.durum NOT IN ('tamamlandi', 'iptal')
    )`,
  ];
  if (query.makineId) emptyConditions.push(eq(makineler.id, query.makineId));
  const emptyMachines = await db
    .select({
      id: makineler.id,
      kod: makineler.kod,
      ad: makineler.ad,
      createdAt: makineler.created_at,
      updatedAt: makineler.updated_at,
    })
    .from(makineler)
    .where(and(...emptyConditions))
    .orderBy(asc(makineler.gosterim_sira), asc(makineler.kod));

  const estimates = await loadQueueEstimates();
  return [
    ...rows.map((row) => ({ ...toDto(row as QueueJoinRow), ...estimates.get(row.kuyrukId) })),
    ...emptyMachines.map((machine): IsYukuDto => ({
      bosMakine: true,
      kuyrukId: `bos:${machine.id}`,
      makineId: machine.id,
      makineKod: machine.kod,
      makineAd: machine.ad,
      uretimEmriId: '',
      emirNo: '',
      urunKod: null,
      urunAd: null,
      mamulKod: null,
      mamulAd: null,
      taraf: null,
      operasyonAdi: null,
      musteriAd: null,
      sira: 0,
      planlananSureDk: 0,
      hazirlikSuresiDk: 0,
      planlananMiktar: 0,
      uretilenMiktar: 0,
      fireMiktar: 0,
      montaj: false,
      terminTarihi: null,
      planlananBaslangic: null,
      planlananBitis: null,
      durum: 'bos',
      isMultiOp: false,
      createdAt: machine.createdAt,
      updatedAt: machine.updatedAt,
    })),
  ];
}

export async function repoGetById(id: string): Promise<IsYukuDto | null> {
  const rows = await selectQueue(eq(makineKuyrugu.id, id)).limit(1);
  return rows[0] ? toDto(rows[0] as QueueJoinRow) : null;
}

function mapCreateInput(data: CreateBody): typeof makineKuyrugu.$inferInsert {
  return {
    id: randomUUID(),
    makine_id: data.makineId,
    uretim_emri_id: data.uretimEmriId,
    sira: data.sira,
    planlanan_sure_dk: data.planlananSureDk,
    durum: data.durum,
  };
}

function mapPatchInput(data: PatchBody): Partial<typeof makineKuyrugu.$inferInsert> {
  const payload: Partial<typeof makineKuyrugu.$inferInsert> = {};
  if (data.makineId !== undefined) payload.makine_id = data.makineId;
  if (data.uretimEmriId !== undefined) payload.uretim_emri_id = data.uretimEmriId;
  if (data.sira !== undefined) payload.sira = data.sira;
  if (data.planlananSureDk !== undefined) payload.planlanan_sure_dk = data.planlananSureDk;
  if (data.durum !== undefined) payload.durum = data.durum;
  return payload;
}

export async function repoCreate(data: CreateBody): Promise<IsYukuDto> {
  const payload = mapCreateInput(data);
  await db.insert(makineKuyrugu).values(payload);
  await recalcMakineKuyrukTarihleri(payload.makine_id);
  const row = await repoGetById(payload.id);
  if (!row) throw new Error('insert_failed');
  return row;
}

export async function updateQueueInTransaction(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0], id: string, data: PatchBody,
) {
  const [reference] = await tx.select({ makineId: makineKuyrugu.makine_id })
    .from(makineKuyrugu).where(eq(makineKuyrugu.id, id)).limit(1);
  if (!reference) return null;
  const lockedIds = [...new Set([reference.makineId, data.makineId ?? reference.makineId])];
  const lockedMachines = await tx.select().from(makineler).where(inArray(makineler.id, lockedIds))
    .orderBy(asc(makineler.id)).for('update');
  if (data.makineId && !lockedMachines.some((machine) => machine.id === data.makineId && machine.is_active && machine.durum === 'aktif')) {
    throw Error('makine_bulunamadi');
  }
  const [existing] = await tx
    .select({
      id: makineKuyrugu.id,
      makineId: makineKuyrugu.makine_id,
      sira: makineKuyrugu.sira,
      durum: makineKuyrugu.durum,
      gercekBaslangic: makineKuyrugu.gercek_baslangic,
      emirOperasyonId: makineKuyrugu.emir_operasyon_id,
    })
    .from(makineKuyrugu)
    .where(eq(makineKuyrugu.id, id))
    .for('update')
    .limit(1);

  if (!existing) return null;
  if (existing.makineId !== reference.makineId) throw Error('kuyruk_onizleme_degisti');

  const targetMakineId = data.makineId ?? existing.makineId;
  const targetSira = Math.max(1, data.sira ?? existing.sira);
  const movingBetweenMachines = targetMakineId !== existing.makineId;
  const movingInsideQueue = targetSira !== existing.sira;
  const payload = mapPatchInput(data);

  if (data.version) {
    const current = await activeMachineQueue(tx, [...new Set([existing.makineId, targetMakineId])]);
    if (data.version !== queueVersion(current)) throw Error('kuyruk_onizleme_degisti');
  }

  if (movingBetweenMachines) {
    assertIsMakinelerArasiTasinabilir(existing);
    if (existing.emirOperasyonId) {
      const [operation] = await tx
        .select({ kalipId: uretimEmriOperasyonlari.kalip_id })
        .from(uretimEmriOperasyonlari)
        .where(eq(uretimEmriOperasyonlari.id, existing.emirOperasyonId))
        .limit(1);
      await assertKalipMakineUyumlu(tx, operation?.kalipId ?? null, targetMakineId);
    }
  }

  if (movingBetweenMachines || movingInsideQueue) {
    // Sadece aktif satirlar: terminal olanlar resequenceMakine icinde ayri islenir
    const sourceRows = await tx
      .select({ id: makineKuyrugu.id, state: makineKuyrugu.durum })
      .from(makineKuyrugu)
      .where(and(
        eq(makineKuyrugu.makine_id, existing.makineId),
        sql`${makineKuyrugu.id} != ${id}`,
        sql`${makineKuyrugu.durum} NOT IN ('tamamlandi', 'iptal')`,
      ))
      .orderBy(asc(makineKuyrugu.sira));

    const targetRows = movingBetweenMachines
      ? await tx
          .select({ id: makineKuyrugu.id, state: makineKuyrugu.durum })
          .from(makineKuyrugu)
          .where(and(
            eq(makineKuyrugu.makine_id, targetMakineId),
            sql`${makineKuyrugu.durum} NOT IN ('tamamlandi', 'iptal')`,
          ))
          .orderBy(asc(makineKuyrugu.sira))
      : sourceRows;

    const sortedTarget = [...targetRows].sort((a, b) => Number(a.state === 'bekliyor') - Number(b.state === 'bekliyor'));
    const targetIds = sortedTarget.map((row) => row.id);
    targetIds.splice(pendingInsertionIndex(sortedTarget, targetSira), 0, id);

    const [maxPosition] = await tx.select({ value: sql<number>`COALESCE(MAX(${makineKuyrugu.sira}), 0)` })
      .from(makineKuyrugu).where(eq(makineKuyrugu.makine_id, targetMakineId));
    await tx
      .update(makineKuyrugu)
      .set({ ...payload, makine_id: targetMakineId, sira: Number(maxPosition?.value ?? 0) + 1 })
      .where(eq(makineKuyrugu.id, id));

    if (existing.emirOperasyonId && movingBetweenMachines) {
      await tx.update(uretimEmriOperasyonlari).set({ makine_id: targetMakineId })
        .where(eq(uretimEmriOperasyonlari.id, existing.emirOperasyonId));
    }

    if (movingBetweenMachines) await resequenceMakine(tx, existing.makineId, sourceRows.map((row) => row.id));
    await resequenceMakine(tx, targetMakineId, targetIds);
  } else if (Object.keys(payload).length) {
    await tx.update(makineKuyrugu).set(payload).where(eq(makineKuyrugu.id, id));
  }

  return movingBetweenMachines ? [existing.makineId, targetMakineId] : [existing.makineId];
}

export async function repoUpdate(id: string, data: PatchBody): Promise<IsYukuDto | null> {
  const machines = await db.transaction((tx) => updateQueueInTransaction(tx, id, data));
  if (!machines) return null;
  for (const machineId of machines) await recalcMakineKuyrukTarihleri(machineId);
  return repoGetById(id);
}

export async function repoDelete(id: string): Promise<void> {
  const [existing] = await db
    .select({
      id: makineKuyrugu.id,
      makineId: makineKuyrugu.makine_id,
      emirOperasyonId: makineKuyrugu.emir_operasyon_id,
    })
    .from(makineKuyrugu)
    .where(eq(makineKuyrugu.id, id))
    .limit(1);

  if (!existing) return;

  await db.transaction(async (tx) => {
    if (existing.emirOperasyonId) {
      await tx
        .update(uretimEmriOperasyonlari)
        .set({
          makine_id: null,
          planlanan_baslangic: null,
          planlanan_bitis: null,
        })
        .where(eq(uretimEmriOperasyonlari.id, existing.emirOperasyonId));
    }

    await tx.delete(makineKuyrugu).where(eq(makineKuyrugu.id, id));
    await resequenceMakine(tx, existing.makineId);
  });

  await recalcMakineKuyrukTarihleri(existing.makineId);
}
