import { gorevler } from '@/modules/gorevler/schema';
import { createHash, randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { char, datetime, mysqlTable, tinyint, varchar } from "drizzle-orm/mysql-core";
import { db } from "@/db/client";
import { hareketler } from "@/modules/hareketler/schema";
import { sevkiyatlar, sevkiyatKalemleri } from "@/modules/operator/schema";
import { satisSiparisleri, siparisKalemleri } from "@/modules/satis_siparisleri/schema";
import { urunBirimDonusumleri, urunler } from "@/modules/urunler/schema";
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
export const sevkiyatPlanBaglari = mysqlTable('sevkiyat_plan_baglari', {
  planId: char('plan_id',{length:36}).primaryKey(),
  sevkiyatId: char('sevkiyat_id',{length:36}).notNull(),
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
export type PackageInput = { koli?: number; takim?: number; beklenenKoliCarpan?: number | null };
export function packageTotal(item: {miktar:number} & PackageInput, factor:number|null) {
  if (item.koli === undefined && item.takim === undefined) return null;
  const koli = item.koli ?? 0, takim = item.takim ?? 0;
  if (!Number.isInteger(koli) || koli < 0 || !Number.isFinite(takim) || takim < 0 || Math.abs(takim*10000-units(takim)) > 0.00001) fail('gecersiz_koli_takim');
  if (koli > 0 && (!factor || factor <= 0)) fail('koli_donusumu_tanimsiz');
  if (koli > 0 && item.beklenenKoliCarpan !== factor) fail('koli_donusumu_degisti');
  const total = koli * units(factor ?? 0) + units(takim);
  if (!Number.isSafeInteger(total) || total > 999999999999 || total !== units(item.miktar)) fail('koli_takim_toplami_uyusmuyor');
  return { koli, takim, factor };
}
export type PhysicalShipmentInput = PackageInput & {
  requestId: string;
  siparisId?: string;
  planId?: string;
  planIds?: string[];
  kalemler: Array<{ siparisKalemId: string; miktar: number; planId?: string } & PackageInput>;
  miktar?: number;
  notlar?: string;
};
export async function performPhysicalShipment(input: PhysicalShipmentInput, actor: string | null) {
  const canonical = {
    actor,
    ...(input.planIds ? { planIds: [...input.planIds].sort() } : {}),
    planId: input.planId ?? null,
    siparisId: input.siparisId ?? null,
    kalemler: [...input.kalemler].sort((a, b) => a.siparisKalemId.localeCompare(b.siparisKalemId)),
    miktar: input.miktar ?? null,
    notlar: input.notlar ?? null,
    ...(input.koli !== undefined ? { koli: input.koli } : {}),
    ...(input.takim !== undefined ? { takim: input.takim } : {}),
    ...(input.beklenenKoliCarpan !== undefined ? { beklenenKoliCarpan: input.beklenenKoliCarpan } : {}),
  };
  const hash = createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
  return db.transaction(async (tx) => {
    const planned = await lockShipmentSettings(tx); // Same lock as toggle, manual/automatic plan creation, edits and shipment writes.
    const [replay] = await tx.select().from(sevkiyatIslemleri).where(eq(sevkiyatIslemleri.requestId, input.requestId));
    if (replay) {
      if (replay.payloadHash !== hash) fail("islem_anahtari_farkli_icerik");
      return shipmentResult(tx, replay.sevkiyatId, true);
    }
    const planIds = input.planId ? [input.planId] : input.planIds ?? [];
    if (new Set(planIds).size !== planIds.length) fail('gecersiz_sevk_planlari');
    const plans = planIds.length ? await tx.select().from(sevkEmirleri)
      .where(inArray(sevkEmirleri.id, planIds)).orderBy(sevkEmirleri.id).for('update') : [];
    if (planIds.length) {
      if (!planned) fail('sevkiyat_planlama_kapali');
      if (plans.length !== planIds.length) fail('sevk_emri_bulunamadi');
      if (plans.some(p=>p.durum !== 'onaylandi')) fail('sevk_emri_onay_bekliyor');
    } else if (planned) fail('dogrudan_sevk_kapali');
    const plan = input.planId ? plans[0] : undefined;
    const orderId = plan?.siparis_id ?? input.siparisId;
    if (input.planIds && plans.some(p=>p.siparis_id !== orderId)) fail('siparis_kalemi_eslesmiyor');
    let order: typeof satisSiparisleri.$inferSelect | undefined;
    if (orderId) {
      [order] = await tx.select().from(satisSiparisleri).where(eq(satisSiparisleri.id, orderId)).for('update');
      if (!order || !order.is_active || ['iptal','kapali','taslak'].includes(order.durum)) fail('siparis_sevke_kapali');
    } else if (!plan) fail('siparis_bulunamadi');
    const requested = plan
      ? [{ siparisKalemId: plan.siparis_kalem_id ?? '', miktar: input.miktar ?? Number(plan.miktar),
          planId: plan.id, koli: input.koli, takim: input.takim, beklenenKoliCarpan: input.beklenenKoliCarpan }]
      : input.kalemler;
    if (!requested.length || new Set(requested.map(x=>x.planId ?? x.siparisKalemId)).size !== requested.length) fail('gecersiz_sevk_kalemleri');
    if (input.planIds && (requested.length !== plans.length || requested.some(x=>!x.planId || !planIds.includes(x.planId)))) fail('gecersiz_sevk_planlari');
    if (!planIds.length && requested.some(x=>x.planId)) fail('gecersiz_sevk_planlari');
    const requestedByLine = new Map<string,number>();
    const allocations: Array<{
      siparisKalemId: string | null;
      urunId: string;
      musteriId: string;
      miktar: number;
      birim: string;
      planId?: string;
      packageInput: PackageInput;
      packageSnapshot?: ReturnType<typeof packageTotal>;
    }> = [];
    for (const item of [...requested].sort((a, b) => a.siparisKalemId.localeCompare(b.siparisKalemId))) {
      const selectedPlan = item.planId ? plans.find(p=>p.id === item.planId) : undefined;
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
          (selectedPlan && (selectedPlan.siparis_kalem_id !== line.id || selectedPlan.urun_id !== line.urun_id || selectedPlan.musteri_id !== order?.musteri_id))
        )
          fail("siparis_kalemi_eslesmiyor");
        const [sum] = await tx
          .select({ total: sql<string>`coalesce(sum(${sevkiyatKalemleri.miktar}),0)` })
          .from(sevkiyatKalemleri)
          .where(eq(sevkiyatKalemleri.siparis_kalem_id, item.siparisKalemId));
        const requestedTotal = (requestedByLine.get(line.id) ?? 0) + n;
        requestedByLine.set(line.id, requestedTotal);
        if (requestedTotal > units(line.miktar) - units(sum.total)) fail('siparis_kalan_miktari_asildi');
        if (selectedPlan && n > units(selectedPlan.miktar)) fail('plan_miktari_asildi');
        allocations.push({
          siparisKalemId: line.id,
          urunId: line.urun_id,
          musteriId: order!.musteri_id,
          miktar: n,
          birim: "adet",
          packageInput: item,
          planId: item.planId,
        });
      } else if (plan && !orderId) {
        if (n > units(plan.miktar)) fail("plan_miktari_asildi");
        allocations.push({
          siparisKalemId: null,
          urunId: plan.urun_id,
          musteriId: plan.musteri_id,
          miktar: n,
          birim: "adet",
          packageInput: item,
          planId: item.planId,
        });
      } else fail("siparis_kalemi_eslesmiyor");
    }
    const totals = new Map<string, number>();
    for (const a of allocations) totals.set(a.urunId, (totals.get(a.urunId) ?? 0) + a.miktar);
    for (const [id, total] of [...totals].sort(([a], [b]) => a.localeCompare(b))) {
      const [product] = await tx.select().from(urunler).where(eq(urunler.id, id)).for("update");
      if (!product) fail('urun_bulunamadi');
      // Only this approved plan owns the entitlement added back here. Other
      // orders' plans and production reservations remain unavailable.
      const ownReservation = plans.filter(p=>p.urun_id===id).reduce((n,p)=>n+units(p.miktar),0);
      const available = units(product.stok) - Math.max(0, units(product.rezerve_stok) - ownReservation);
      if (available < total) fail('kullanilabilir_stok_yetersiz');
      const factors = await tx.select({ carpan: urunBirimDonusumleri.carpan }).from(urunBirimDonusumleri)
        .where(and(eq(urunBirimDonusumleri.urun_id, id), sql`LOWER(TRIM(${urunBirimDonusumleri.hedef_birim})) = 'koli'`)).for('update');
      const distinct = [...new Set(factors.map(f => Number(f.carpan)))];
      const factor = distinct.length === 1 && distinct[0] > 0 ? distinct[0] : null;
      for (const a of allocations) if (a.urunId === id) {
        a.birim = product.birim;
        a.packageSnapshot = packageTotal({ ...a.packageInput, miktar: Number(amount(a.miktar)) }, factor);
      }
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
          koli_sayisi: a.packageSnapshot?.koli ?? null,
          takim_miktari: a.packageSnapshot ? a.packageSnapshot.takim.toFixed(4) : null,
          koli_ici_miktar: a.packageSnapshot?.factor?.toFixed(4) ?? null,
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
          ...(plans.length ? { rezerve_stok: sql`greatest(0,${urunler.rezerve_stok}-${amount(plans.filter(p=>p.urun_id===productId).reduce((n,p)=>n+units(p.miktar),0))})` } : {}),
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
    for (const selected of plans) {
      const actual = allocations.filter(a=>a.planId===selected.id).reduce((n,a)=>n+a.miktar,0);
      await tx.update(sevkEmirleri).set({durum:'sevk_edildi',miktar:amount(actual)}).where(eq(sevkEmirleri.id,selected.id));
      await tx.insert(sevkiyatPlanBaglari).values({planId:selected.id,sevkiyatId:id});
      await tx.update(gorevler).set({durum:'tamamlandi',tamamlandi_at:new Date()}).where(and(eq(gorevler.ilgili_kayit_id,selected.id),eq(gorevler.tip,'sevkiyat'),eq(gorevler.modul,'sevkiyat')));
    }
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
        kaynak: plans.length ? "plan" : "siparis",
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
