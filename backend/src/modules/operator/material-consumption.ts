import { randomUUID } from 'node:crypto';

import { and, eq, inArray, or, sql } from 'drizzle-orm';

import type { db } from '@/db/client';
import { hareketler } from '@/modules/hareketler/schema';
import { receteler, receteKalemleri } from '@/modules/receteler/schema';
import { uretimEmirleri, uretimEmriOperasyonlari } from '@/modules/uretim_emirleri/schema';
import { GRANUL_GRUBU, urunler } from '@/modules/urunler/schema';

import {
  granuleDropsAtPress, granulePerPart, partsPerSet, pressedPart,
  type GranuleRecipe, type PressOperation, type PressOrder,
} from './press-granule';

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

const isGranule = eq(urunler.urun_grubu, GRANUL_GRUBU);

async function loadPressContext(tx: Tx, uretimEmriId: string): Promise<{ order: PressOrder; operations: PressOperation[] } | null> {
  const [order] = await tx.select({
    urunId: uretimEmirleri.urun_id,
    mamulUrunId: uretimEmirleri.mamul_urun_id,
    receteId: uretimEmirleri.recete_id,
    stokHedefUrunId: uretimEmirleri.stok_hedef_urun_id,
  }).from(uretimEmirleri).where(eq(uretimEmirleri.id, uretimEmriId)).limit(1);
  if (!order) return null;
  const operations = await tx.select({
    id: uretimEmriOperasyonlari.id,
    montaj: uretimEmriOperasyonlari.montaj,
    uretilenUrunId: uretimEmriOperasyonlari.uretilen_urun_id,
  }).from(uretimEmriOperasyonlari).where(eq(uretimEmriOperasyonlari.uretim_emri_id, uretimEmriId));
  return { order, operations };
}

/** Granülü baskıda düşen emirde üretim reçetesinin granül satırları ikinci kez tüketilmez. */
export async function orderDropsGranuleAtPress(tx: Tx, uretimEmriId: string): Promise<boolean> {
  const context = await loadPressContext(tx, uretimEmriId);
  return context !== null && granuleDropsAtPress(context.order, context.operations);
}

/** Verilen ürünlerin aktif reçetelerini ve ayrıca istenen reçeteleri granül ve parça satırlarıyla okur. */
export async function loadGranuleRecipes(tx: Tx, urunIds: string[], receteIds: string[] = []): Promise<GranuleRecipe[]> {
  const products = [...new Set(urunIds)];
  const extra = [...new Set(receteIds)];
  if (!products.length && !extra.length) return [];
  const rows = await tx.select({
    receteId: receteler.id,
    receteUrunId: receteler.urun_id,
    aktif: receteler.is_active,
    hedefMiktar: receteler.hedef_miktar,
    urunId: urunler.id,
    urunGrubu: urunler.urun_grubu,
    miktar: receteKalemleri.miktar,
  }).from(receteler)
    .leftJoin(receteKalemleri, eq(receteKalemleri.recete_id, receteler.id))
    .leftJoin(urunler, and(eq(urunler.id, receteKalemleri.urun_id), or(isGranule, eq(urunler.kategori, 'operasyonel_ym'))))
    .where(or(
    products.length ? and(eq(receteler.is_active, 1), inArray(receteler.urun_id, products)) : undefined,
    extra.length ? inArray(receteler.id, extra) : undefined,
  ));
  const recipes = new Map<string, GranuleRecipe>();
  for (const row of rows) {
    const recipe = recipes.get(row.receteId) ?? {
      id: row.receteId, urunId: row.receteUrunId, aktif: row.aktif === 1, hedefMiktar: Number(row.hedefMiktar),
      granuller: [], parcalar: [],
    };
    if (row.urunId && Number(row.miktar) > 0) {
      (row.urunGrubu === GRANUL_GRUBU ? recipe.granuller : recipe.parcalar).push({ urunId: row.urunId, miktar: Number(row.miktar) });
    }
    recipes.set(row.receteId, recipe);
  }
  return [...recipes.values()];
}

/** Basılan parçanın granülünü stoktan düşer; kayıt azaltılırsa bu emirde düşülenden fazlasını geri vermez. */
export async function consumePressedPartGranule(
  tx: Tx,
  input: { uretimEmriId: string; emirOperasyonId: string | null; netMiktar: number; operatorUserId: string | null },
): Promise<void> {
  if (Math.abs(input.netMiktar) < EPSILON) return;
  const context = await loadPressContext(tx, input.uretimEmriId);
  const pressed = context && pressedPart(context.order, context.operations, input.emirOperasyonId);
  if (!pressed) return;
  const { order } = context;
  const { partId, countsSets } = pressed;

  let recipes = await loadGranuleRecipes(tx, [partId, order.mamulUrunId], order.receteId ? [order.receteId] : []);
  // Paylaştırma oranı için takımın diğer parçalarının reçetesi de gerekir.
  const known = new Set(recipes.map((recipe) => recipe.urunId));
  const siblings = recipes.flatMap((recipe) => recipe.parcalar.map((part) => part.urunId)).filter((id) => !known.has(id));
  if (siblings.length) recipes = [...recipes, ...await loadGranuleRecipes(tx, siblings)];

  const granules = granulePerPart(order, partId, recipes);
  if (!granules.length) return;
  const products = await tx.select({ id: urunler.id, stokTakipAktif: urunler.stok_takip_aktif })
    .from(urunler).where(inArray(urunler.id, granules.map((line) => line.urunId)));
  const parts = input.netMiktar * (countsSets ? partsPerSet(order, partId, recipes) : 1);

  for (const line of granules) {
    let quantity = parts;
    if (quantity < 0) {
      const [consumed] = await tx.select({
        net: sql<string>`COALESCE(SUM(CASE ${hareketler.hareket_tipi} WHEN 'cikis' THEN ${hareketler.miktar} ELSE -${hareketler.miktar} END), 0)`,
      }).from(hareketler).where(and(
        eq(hareketler.referans_id, input.uretimEmriId),
        // Eski kayıtlarda granül montajda düşüyordu.
        inArray(hareketler.referans_tipi, ['uretim', 'montaj', 'operator_geri_al']),
        eq(hareketler.urun_id, line.urunId),
      ));
      quantity = -Math.min(-quantity, Math.max(0, Number(consumed?.net ?? 0)) / line.perPart);
    }
    const product = products.find(({ id }) => id === line.urunId);
    await writeMaterialConsumption(tx, [{
      urunId: line.urunId, perUnit: line.perPart, stokTakipAktif: Number(product?.stokTakipAktif ?? 0),
    }], quantity, {
      uretimEmriId: input.uretimEmriId,
      operatorUserId: input.operatorUserId,
      aciklama: 'Parça baskısı — granül sarfı',
      duzeltmeAciklama: 'Parça baskısı — granül sarfı düzeltme',
    });
  }
}
