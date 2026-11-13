import { createHash, randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { char, datetime, mysqlTable, tinyint, varchar } from "drizzle-orm/mysql-core";
import { db } from "@/db/client";
import { hareketler } from "@/modules/hareketler/schema";
import { sevkiyatlar, sevkiyatKalemleri } from "@/modules/operator/schema";
import { satisSiparisleri, siparisKalemleri } from "@/modules/satis_siparisleri/schema";
import { urunler } from "@/modules/urunler/schema";
import { sevkEmirleri } from "./schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export const sevkiyatAyarlari = mysqlTable("sevkiyat_ayarlari", {
  id: tinyint("id").primaryKey(),
  planlamaAktif: tinyint("planlama_aktif").notNull(),
  updatedAt: datetime("updated_at"),
});
export const sevkiyatIslemleri = mysqlTable("sevkiyat_islemleri", {
  requestId: char("request_id", { length: 36 }).primaryKey(),
  payloadHash: char("payload_hash", { length: 64 }).notNull(),
  sevkiyatId: char("sevkiyat_id", { length: 36 }).notNull(),
  sevkEmriId: char("sevk_emri_id", { length: 36 }),
  kaynak: varchar("kaynak", { length: 32 }).notNull(),
  actorId: char("actor_id", { length: 36 }),
  createdAt: datetime("created_at"),
});
export class ShipmentError extends Error {
  constructor(
    public code: string,
    public details: unknown = null,
  ) {
    super(code);
  }
}
const fail = (code: string): never => {
  throw new ShipmentError(code);
};
const units = (n: number | string) => Math.round(Number(n) * 10000);
const amount = (n: number) => (n / 10000).toFixed(4);
export async function lockShipmentSettings(tx: Tx): Promise<boolean> {
  const [row] = await tx.select().from(sevkiyatAyarlari).where(eq(sevkiyatAyarlari.id, 1)).for("update");
  if (!row) throw new ShipmentError("sevkiyat_ayari_hazir_degil");
  return row.planlamaAktif === 1;
}
export async function getShipmentSettings() {
  const [row] = await db.select().from(sevkiyatAyarlari).where(eq(sevkiyatAyarlari.id, 1));
  if (!row) throw new ShipmentError("sevkiyat_ayari_hazir_degil");
  const acikPlanlar = await db
    .select({
      id: sevkEmirleri.id,
      sevkEmriNo: sevkEmirleri.sevk_emri_no,
      durum: sevkEmirleri.durum,
      miktar: sevkEmirleri.miktar,
    })
    .from(sevkEmirleri)
    .where(inArray(sevkEmirleri.durum, ["bekliyor", "onaylandi"]));
  return { planlamaAktif: row.planlamaAktif === 1, acikPlanlar };
}
export async function setShipmentSettings(active: boolean) {
  await db.transaction(async (tx) => {
    await lockShipmentSettings(tx);
    if (!active) {
      const plans = await tx
        .select({ id: sevkEmirleri.id, sevkEmriNo: sevkEmirleri.sevk_emri_no, durum: sevkEmirleri.durum })
        .from(sevkEmirleri)
        .where(inArray(sevkEmirleri.durum, ["bekliyor", "onaylandi"]));
      if (plans.length) throw new ShipmentError("acik_sevk_planlari_var", plans);
    }
    await tx
      .update(sevkiyatAyarlari)
      .set({ planlamaAktif: active ? 1 : 0 })
      .where(eq(sevkiyatAyarlari.id, 1));
  });
  return getShipmentSettings();
}
export type PhysicalShipmentInput = {
  requestId: string;
  siparisId?: string;
  planId?: string;
  kalemler: Array<{ siparisKalemId: string; miktar: number }>;
  miktar?: number;
  notlar?: string;
};
export async function performPhysicalShipment(input: PhysicalShipmentInput, actor: string | null) {
  const canonical = {
    actor,
    planId: input.planId ?? null,
    siparisId: input.siparisId ?? null,
    kalemler: [...input.kalemler].sort((a, b) => a.siparisKalemId.localeCompare(b.siparisKalemId)),
    miktar: input.miktar ?? null,
    notlar: input.notlar ?? null,
  };
  const hash = createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
  return db.transaction(async (tx) => {
    const planned = await lockShipmentSettings(tx); // Same lock as toggle, manual/automatic plan creation, edits and shipment writes.
    const [replay] = await tx.select().from(sevkiyatIslemleri).where(eq(sevkiyatIslemleri.requestId, input.requestId));
    if (replay) {
      if (replay.payloadHash !== hash) fail("islem_anahtari_farkli_icerik");
      return shipmentResult(tx, replay.sevkiyatId, true);
    }
    let plan: typeof sevkEmirleri.$inferSelect | undefined;
    if (input.planId) {
      if (!planned) fail("sevkiyat_planlama_kapali");
      [plan] = await tx.select().from(sevkEmirleri).where(eq(sevkEmirleri.id, input.planId)).for("update");
      if (!plan) fail("sevk_emri_bulunamadi");
      if (plan!.durum !== "onaylandi") fail("sevk_emri_onay_bekliyor");
    } else if (planned) fail("dogrudan_sevk_kapali");
    const orderId = plan?.siparis_id ?? input.siparisId;
    let order: typeof satisSiparisleri.$inferSelect | undefined;
    if (orderId) {
      [order] = await tx.select().from(satisSiparisleri).where(eq(satisSiparisleri.id, orderId)).for("update");
      if (!order || !order.is_active || ["iptal", "kapali", "taslak"].includes(order.durum))
        fail("siparis_sevke_kapali");
    } else if (!plan) fail("siparis_bulunamadi");
    const requested = plan
      ? [{ siparisKalemId: plan.siparis_kalem_id ?? "", miktar: input.miktar ?? Number(plan.miktar) }]
      : input.kalemler;
    if (!requested.length || new Set(requested.map((x) => x.siparisKalemId)).size !== requested.length)
      fail("gecersiz_sevk_kalemleri");
    const allocations: Array<{
      siparisKalemId: string | null;
      urunId: string;
      musteriId: string;
      miktar: number;
      birim: string;
    }> = [];
    for (const item of [...requested].sort((a, b) => a.siparisKalemId.localeCompare(b.siparisKalemId))) {
      const n = units(item.miktar);
      if (!Number.isFinite(item.miktar) || n <= 0 || Math.abs(item.miktar * 10000 - n) > 0.00001)
        fail("gecersiz_sevk_miktari");
      if (item.siparisKalemId) {
        const [line] = await tx
          .select()
          .from(siparisKalemleri)
          .where(eq(siparisKalemleri.id, item.siparisKalemId))
          .for("update");
        if (
          !line ||
          line.siparis_id !== orderId ||
          (plan && (plan.urun_id !== line.urun_id || plan.musteri_id !== order?.musteri_id))
        )
          fail("siparis_kalemi_eslesmiyor");
        const [sum] = await tx
          .select({ total: sql<string>`coalesce(sum(${sevkiyatKalemleri.miktar}),0)` })
          .from(sevkiyatKalemleri)
          .where(eq(sevkiyatKalemleri.siparis_kalem_id, item.siparisKalemId));
        if (n > units(line.miktar) - units(sum.total)) fail("siparis_kalan_miktari_asildi");
        if (plan && n > units(plan.miktar)) fail("plan_miktari_asildi");
        allocations.push({
          siparisKalemId: line.id,
          urunId: line.urun_id,
          musteriId: order!.musteri_id,
          miktar: n,
          birim: "adet",
        });
      } else if (plan && !orderId) {
        if (n > units(plan.miktar)) fail("plan_miktari_asildi");
        allocations.push({
          siparisKalemId: null,
          urunId: plan.urun_id,
          musteriId: plan.musteri_id,
          miktar: n,
          birim: "adet",
        });
      } else fail("siparis_kalemi_eslesmiyor");
    }
    const totals = new Map<string, number>();
    for (const a of allocations) totals.set(a.urunId, (totals.get(a.urunId) ?? 0) + a.miktar);
    for (const [id, total] of [...totals].sort(([a], [b]) => a.localeCompare(b))) {
      const [product] = await tx.select().from(urunler).where(eq(urunler.id, id)).for("update");
      if (!product || units(product.stok) < total) fail("stok_yetersiz");
      for (const a of allocations) if (a.urunId === id) a.birim = product.birim;
    }
    const id = randomUUID();
    const no = `SVK-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${id.slice(0, 8).toUpperCase()}`;
    await tx
      .insert(sevkiyatlar)
      .values({ id, sevk_no: no, operator_user_id: actor, notlar: input.notlar ?? plan?.notlar ?? null });
    for (const a of allocations) {
      await tx
        .insert(sevkiyatKalemleri)
        .values({
          id: randomUUID(),
          sevkiyat_id: id,
          musteri_id: a.musteriId,
          siparis_id: orderId ?? null,
          siparis_kalem_id: a.siparisKalemId,
          urun_id: a.urunId,
          miktar: amount(a.miktar),
          birim: a.birim,
        });
    }
    for (const [productId, total] of totals) {
      await tx
        .update(urunler)
        .set({
          stok: sql`${urunler.stok}-${amount(total)}`,
          ...(plan ? { rezerve_stok: sql`greatest(0,${urunler.rezerve_stok}-${plan.miktar})` } : {}),
        })
        .where(eq(urunler.id, productId));
      await tx
        .insert(hareketler)
        .values({
          id: randomUUID(),
          urun_id: productId,
          hareket_tipi: "cikis",
          referans_tipi: "sevkiyat",
          referans_id: id,
          miktar: amount(total),
          aciklama: `Sevkiyat: ${no}`,
          created_by_user_id: actor,
        });
    }
    if (plan)
      await tx
        .update(sevkEmirleri)
        .set({ durum: "sevk_edildi", miktar: amount(allocations[0].miktar) })
        .where(eq(sevkEmirleri.id, plan.id));
    if (orderId) {
      const lines = await tx.select().from(siparisKalemleri).where(eq(siparisKalemleri.siparis_id, orderId));
      const shipped = await tx
        .select({ id: sevkiyatKalemleri.siparis_kalem_id, total: sql<string>`sum(${sevkiyatKalemleri.miktar})` })
        .from(sevkiyatKalemleri)
        .where(eq(sevkiyatKalemleri.siparis_id, orderId))
        .groupBy(sevkiyatKalemleri.siparis_kalem_id);
      const amounts = new Map(shipped.map((x) => [x.id, units(x.total)]));
      await tx
        .update(satisSiparisleri)
        .set({ durum: lines.every((x) => (amounts.get(x.id) ?? 0) >= units(x.miktar)) ? "kapali" : "kismen_sevk" })
        .where(eq(satisSiparisleri.id, orderId));
    }
    await tx
      .insert(sevkiyatIslemleri)
      .values({
        requestId: input.requestId,
        payloadHash: hash,
        sevkiyatId: id,
        sevkEmriId: plan?.id ?? null,
        kaynak: plan ? "plan" : "siparis",
        actorId: actor,
      });
    return shipmentResult(tx, id, false);
  });
}
async function shipmentResult(tx: Tx, id: string, replayed: boolean) {
  const [sevkiyat] = await tx.select().from(sevkiyatlar).where(eq(sevkiyatlar.id, id));
  const kalemler = await tx.select().from(sevkiyatKalemleri).where(eq(sevkiyatKalemleri.sevkiyat_id, id));
  return { sevkiyat, kalemler, replayed };
}
