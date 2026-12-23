import { randomUUID } from 'node:crypto';

import { and, eq, inArray, sql } from 'drizzle-orm';

import type { db } from '@/db/client';
import { hareketler } from '@/modules/hareketler/schema';
import { receteler, receteKalemleri } from '@/modules/receteler/schema';
import { uretimEmirleri, uretimEmriOperasyonlari } from '@/modules/uretim_emirleri/schema';
import { urunler } from '@/modules/urunler/schema';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const EPSILON = 0.0001;

export type MaterialLine = { urunId: string; perUnit: number; stokTakipAktif: number };

/** Writes one stock movement per material line. A negative quantity returns the material. */
export async function writeMaterialConsumption(
  tx: Tx,
  lines: MaterialLine[],
  netMiktar: number,
  meta: { uretimEmriId: string; operatorUserId: string | null; aciklama: string; duzeltmeAciklama: string },
): Promise<void> {
  for (const line of lines) {
    const quantity = line.perUnit * netMiktar;
    if (Math.abs(quantity) < EPSILON) continue;
    if (line.stokTakipAktif === 1) {
      await tx.update(urunler)
        .set({ stok: sql`${urunler.stok} - ${quantity.toFixed(4)}` })
        .where(eq(urunler.id, line.urunId));
    }
    await tx.insert(hareketler).values({
      id: randomUUID(),
      urun_id: line.urunId,
      hareket_tipi: quantity > 0 ? 'cikis' : 'giris',
      referans_tipi: 'uretim',
      referans_id: meta.uretimEmriId,
      miktar: Math.abs(quantity).toFixed(4),
      aciklama: quantity > 0 ? meta.aciklama : meta.duzeltmeAciklama,
      created_by_user_id: meta.operatorUserId,
    });
  }
}

export type PartOrder = {
  urunId: string; mamulUrunId: string; receteId: string | null; stokHedefUrunId: string | null;
};
export type PartOperation = { id: string; montaj: number; uretilenUrunId: string | null };
export type RecipeWithGranule = {
  id: string; urunId: string | null; aktif: boolean; hedefMiktar: number;
  granuller: { urunId: string; miktar: number; stokTakipAktif: number }[];
};

/** Bu operasyonda basılan parça. Emir mamulün kendisiyse ve operasyon parçaya bağlı değilse yoktur. */
export function pressedPartId(order: PartOrder, operations: PartOperation[], operationId: string | null): string | null {
  const current = operations.find((operation) => operation.id === operationId);
  if (current?.uretilenUrunId) return current.uretilenUrunId;
  if (order.urunId === order.mamulUrunId || operations.some((operation) => operation.uretilenUrunId)) return null;
  // Çok operasyonlu parça emrinde adet yalnız montaj operasyonunda kesinleşir.
  return operations.length <= 1 || current?.montaj === 1 ? order.urunId : null;
}

/**
 * Basılan parçanın granülü yalnız başka bir adım düşmeyecekse baskıda düşer.
 * Emrin kendi reçetesi üretim kaydında, mamul reçetesi montajda tüketilir; granül bunlardan
 * birinde yazılıysa parça reçetesi sayılmaz, çünkü birçok mamulde aynı sarf iki yerde de yazılıdır.
 */
export function pressedPartGranules(order: PartOrder, partId: string, recipes: RecipeWithGranule[]): MaterialLine[] {
  const assembledLater = order.urunId !== order.mamulUrunId && order.stokHedefUrunId !== order.mamulUrunId;
  const consumedElsewhere = recipes.some((recipe) => recipe.granuller.length > 0 && (
    recipe.id === order.receteId
    || (assembledLater && recipe.aktif && recipe.urunId === order.mamulUrunId)));
  if (consumedElsewhere) return [];
  const partRecipes = recipes.filter((recipe) => recipe.aktif && recipe.urunId === partId);
  if (partRecipes.length !== 1 || !(partRecipes[0].hedefMiktar > 0)) return [];
  const [recipe] = partRecipes;
  return recipe.granuller.map((line) => ({
    urunId: line.urunId, perUnit: line.miktar / recipe.hedefMiktar, stokTakipAktif: line.stokTakipAktif,
  }));
}

/** Basılan parçanın granülünü stoktan düşer; kayıt azaltılırsa bu emirde düşülenden fazlasını geri vermez. */
export async function consumePressedPartGranule(
  tx: Tx,
  input: { uretimEmriId: string; emirOperasyonId: string | null; netMiktar: number; operatorUserId: string | null },
): Promise<void> {
  if (Math.abs(input.netMiktar) < EPSILON) return;
  const [order] = await tx.select({
    urunId: uretimEmirleri.urun_id,
    mamulUrunId: uretimEmirleri.mamul_urun_id,
    receteId: uretimEmirleri.recete_id,
    stokHedefUrunId: uretimEmirleri.stok_hedef_urun_id,
  }).from(uretimEmirleri).where(eq(uretimEmirleri.id, input.uretimEmriId)).limit(1);
  if (!order) return;
  const operations = await tx.select({
    id: uretimEmriOperasyonlari.id,
    montaj: uretimEmriOperasyonlari.montaj,
    uretilenUrunId: uretimEmriOperasyonlari.uretilen_urun_id,
  }).from(uretimEmriOperasyonlari).where(eq(uretimEmriOperasyonlari.uretim_emri_id, input.uretimEmriId));
  const partId = pressedPartId(order, operations, input.emirOperasyonId);
  if (!partId) return;

  const rows = await tx.select({
    receteId: receteler.id,
    receteUrunId: receteler.urun_id,
    aktif: receteler.is_active,
    hedefMiktar: receteler.hedef_miktar,
    granulId: urunler.id,
    miktar: receteKalemleri.miktar,
    stokTakipAktif: urunler.stok_takip_aktif,
  }).from(receteler)
    .leftJoin(receteKalemleri, eq(receteKalemleri.recete_id, receteler.id))
    .leftJoin(urunler, and(eq(urunler.id, receteKalemleri.urun_id), eq(urunler.urun_grubu, 'Granül')))
    .where(sql`${inArray(receteler.urun_id, [...new Set([partId, order.mamulUrunId])])}
      or ${receteler.id} = ${order.receteId ?? ''}`);
  const recipes = new Map<string, RecipeWithGranule>();
  for (const row of rows) {
    const recipe = recipes.get(row.receteId) ?? {
      id: row.receteId, urunId: row.receteUrunId, aktif: row.aktif === 1, hedefMiktar: Number(row.hedefMiktar), granuller: [],
    };
    if (row.granulId) {
      recipe.granuller.push({ urunId: row.granulId, miktar: Number(row.miktar), stokTakipAktif: Number(row.stokTakipAktif) });
    }
    recipes.set(row.receteId, recipe);
  }

  for (const line of pressedPartGranules(order, partId, [...recipes.values()])) {
    let netMiktar = input.netMiktar;
    if (netMiktar < 0) {
      const [consumed] = await tx.select({
        net: sql<string>`COALESCE(SUM(CASE ${hareketler.hareket_tipi} WHEN 'cikis' THEN ${hareketler.miktar} ELSE -${hareketler.miktar} END), 0)`,
      }).from(hareketler).where(and(
        eq(hareketler.referans_id, input.uretimEmriId),
        eq(hareketler.referans_tipi, 'uretim'),
        eq(hareketler.urun_id, line.urunId),
      ));
      netMiktar = -Math.min(-netMiktar, Math.max(0, Number(consumed?.net ?? 0)) / line.perUnit);
    }
    await writeMaterialConsumption(tx, [line], netMiktar, {
      uretimEmriId: input.uretimEmriId,
      operatorUserId: input.operatorUserId,
      aciklama: 'Parça baskısı — granül sarfı',
      duzeltmeAciklama: 'Parça baskısı — granül sarfı düzeltme',
    });
  }
}
