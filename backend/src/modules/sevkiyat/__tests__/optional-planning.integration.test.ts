import { beforeEach, describe, expect, it } from "bun:test";
import Fastify from "fastify";
import jwt from "@fastify/jwt";
import { registerSevkiyat } from "../router";
import { registerOperator } from "@/modules/operator/router";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db, pool } from "@/db/client";
import {
  performPhysicalShipment,
  setShipmentSettings,
  getShipmentSettings,
  sevkiyatAyarlari,
  sevkiyatIslemleri,
} from "../flow";
import { repoCreateSevkEmri, repoPatchSevkEmri, repoListBekleyenler } from "../repository";
import { sevkEmirleri } from "../schema";
import { musteriler } from "@/modules/musteriler/schema";
import { urunler } from "@/modules/urunler/schema";
import { satisSiparisleri, siparisKalemleri } from "@/modules/satis_siparisleri/schema";
import { sevkiyatlar, sevkiyatKalemleri } from "@/modules/operator/schema";
import { hareketler } from "@/modules/hareketler/schema";
import { directShipmentSchema } from "../validation";
const enabled = process.env.RUN_DB_INTEGRATION === "1";
const suite = enabled ? describe : describe.skip;
let customer: string, product: string, order: string, line: string;
suite("optional shipment planning with real transactions", () => {
  beforeEach(async () => {
    if (process.env.DB_NAME !== "paspas_00873_test" || process.env.DB_PORT !== "33079")
      throw Error("Refusing non-isolated DB");
    const c = await pool.getConnection();
    try {
      await c.query("SET FOREIGN_KEY_CHECKS=0");
      for (const t of [
        "sevkiyat_islemleri",
        "hareketler",
        "sevkiyat_kalemleri",
        "sevkiyatlar",
        "gorevler",
        "sevk_emirleri",
        "siparis_kalemleri",
        "satis_siparisleri",
        "urun_birim_donusumleri",
        "urunler",
        "musteriler",
      ])
        await c.query(`TRUNCATE TABLE ${t}`);
    } finally {
      await c.query("SET FOREIGN_KEY_CHECKS=1");
      c.release();
    }
    await db.update(sevkiyatAyarlari).set({ planlamaAktif: 0 });
    customer = randomUUID();
    product = randomUUID();
    order = randomUUID();
    line = randomUUID();
    await db.insert(musteriler).values({ id: customer, kod: "IT-00873", ad: "Test müşteri", is_active: 1 });
    await db
      .insert(urunler)
      .values({
        id: product,
        kategori: "urun",
        tedarik_tipi: "uretim",
        kod: "IT-00873-U",
        ad: "Test ürün",
        birim: "takim",
        stok: "100.0000",
        rezerve_stok: "0.0000",
        is_active: 1,
      });
    await db
      .insert(satisSiparisleri)
      .values({
        id: order,
        siparis_no: "IT-00873-S",
        musteri_id: customer,
        siparis_tarihi: new Date(),
        durum: "onaylandi",
        is_active: 1,
      });
    await db
      .insert(siparisKalemleri)
      .values({ id: line, siparis_id: order, urun_id: product, miktar: "10.0000", birim_fiyat: "1.0000", sira: 1 });
  });
  const send = (n: number, key = randomUUID()) =>
    performPhysicalShipment(
      { requestId: key, siparisId: order, kalemler: [{ siparisKalemId: line, miktar: n }] },
      null,
    );
  const plan = () =>
    repoCreateSevkEmri(
      { siparisId: order, siparisKalemId: line, musteriId: customer, urunId: product, miktar: 10 },
      null,
    );
  const stock = async () => Number((await db.select().from(urunler).where(eq(urunler.id, product)))[0].stok);
  it("ships partially, updates stock/movement/order atomically, then completes", async () => {
    await send(4);
    expect(await stock()).toBe(96);
    expect((await db.select().from(hareketler)).length).toBe(1);
    expect((await db.select().from(satisSiparisleri))[0].durum).toBe("kismen_sevk");
    expect((await repoListBekleyenler({ stokFiltre: "tumu", limit: 200, offset: 0 })).items[0].kalanMiktar).toBe(6);
    await send(6);
    expect(await stock()).toBe(90);
    expect((await db.select().from(satisSiparisleri))[0].durum).toBe("kapali");
    expect((await db.select().from(sevkiyatIslemleri)).every((x) => x.kaynak === "siparis")).toBe(true);
  });
  it("deduplicates concurrent identical requests, rejects a changed payload for same key", async () => {
    const key = randomUUID();
    const r = await Promise.all([send(4, key), send(4, key)]);
    expect(r[0].sevkiyat.id).toBe(r[1].sevkiyat.id);
    expect(await stock()).toBe(96);
    expect((await db.select().from(sevkiyatlar)).length).toBe(1);
    await expect(send(5, key)).rejects.toThrow("islem_anahtari_farkli_icerik");
  });
  it("serializes different concurrent requests against remaining quantity", async () => {
    const r = await Promise.allSettled([send(7), send(7)]);
    expect(r.filter((x) => x.status === "fulfilled").length).toBe(1);
    expect(await stock()).toBe(93);
    expect((await db.select().from(sevkiyatKalemleri)).length).toBe(1);
  });
  it("rejects insufficient stock and rolls back all state", async () => {
    await db.update(urunler).set({ stok: "2.0000" }).where(eq(urunler.id, product));
    await expect(send(4)).rejects.toThrow("stok_yetersiz");
    expect(await stock()).toBe(2);
    expect((await db.select().from(sevkiyatlar)).length).toBe(0);
    expect((await db.select().from(hareketler)).length).toBe(0);
    expect((await db.select().from(satisSiparisleri))[0].durum).toBe("onaylandi");
  });
  it("rejects aggregate stock overdraw across two lines using the same product", async () => {
    const second = randomUUID();
    await db
      .insert(siparisKalemleri)
      .values({ id: second, siparis_id: order, urun_id: product, miktar: "10.0000", birim_fiyat: "1.0000", sira: 2 });
    await db.update(urunler).set({ stok: "10.0000" });
    await expect(
      performPhysicalShipment(
        {
          requestId: randomUUID(),
          siparisId: order,
          kalemler: [
            { siparisKalemId: line, miktar: 7 },
            { siparisKalemId: second, miktar: 7 },
          ],
        },
        null,
      ),
    ).rejects.toThrow("stok_yetersiz");
    expect(await stock()).toBe(10);
  });
  it("blocks stale plan creation in off mode, and direct shipping in planned mode", async () => {
    await expect(plan()).rejects.toThrow("sevkiyat_planlama_kapali");
    await setShipmentSettings(true);
    await expect(send(1)).rejects.toThrow("dogrudan_sevk_kapali");
  });
  it("requires approval, blocks disabling with open plans, completes existing planned physical shipment", async () => {
    await setShipmentSettings(true);
    const p = await plan();
    await expect(repoPatchSevkEmri(p.id, { durum: "sevk_edildi", miktar: 4 }, null)).rejects.toThrow(
      "sevk_emri_onay_bekliyor",
    );
    await expect(setShipmentSettings(false)).rejects.toThrow("acik_sevk_planlari_var");
    expect((await getShipmentSettings()).acikPlanlar[0].id).toBe(p.id);
    await repoPatchSevkEmri(p.id, { durum: "onaylandi" }, null);
    await repoPatchSevkEmri(p.id, { durum: "sevk_edildi", miktar: 4 }, null);
    await repoPatchSevkEmri(p.id, { durum: "sevk_edildi", miktar: 4 }, null);
    expect(await stock()).toBe(96);
    expect((await db.select().from(sevkiyatlar)).length).toBe(1);
    await setShipmentSettings(false);
    await send(6);
    expect(await stock()).toBe(90);
    expect((await db.select().from(satisSiparisleri))[0].durum).toBe("kapali");
    expect((await db.select().from(sevkiyatIslemleri)).map((x) => x.kaynak).sort()).toEqual(["plan", "siparis"]);
  });
  it("cancels a plan explicitly, releases reservation, allows toggling again", async () => {
    await setShipmentSettings(true);
    const p = await plan();
    await repoPatchSevkEmri(p.id, { durum: "iptal" }, null);
    expect(Number((await db.select().from(urunler))[0].rezerve_stok)).toBe(0);
    await setShipmentSettings(false);
    expect((await getShipmentSettings()).planlamaAktif).toBe(false);
    await setShipmentSettings(true);
    expect((await getShipmentSettings()).planlamaAktif).toBe(true);
  });
  it("makes disabling and concurrent plan creation mutually consistent", async () => {
    await setShipmentSettings(true);
    const r = await Promise.allSettled([setShipmentSettings(false), plan()]);
    expect(r.filter((x) => x.status === "fulfilled").length).toBe(1);
    const s = await getShipmentSettings();
    expect(!s.planlamaAktif && s.acikPlanlar.length > 0).toBe(false);
  });
  it("rolls back when a later invalid line follows a valid line", async () => {
    await expect(
      performPhysicalShipment(
        {
          requestId: randomUUID(),
          siparisId: order,
          kalemler: [
            { siparisKalemId: line, miktar: 1 },
            { siparisKalemId: randomUUID(), miktar: 1 },
          ],
        },
        null,
      ),
    ).rejects.toThrow();
    expect(await stock()).toBe(100);
    expect((await db.select().from(sevkiyatlar)).length).toBe(0);
  });
  it("rejects duplicate line IDs and invalid precision", async () => {
    await expect(
      performPhysicalShipment(
        {
          requestId: randomUUID(),
          siparisId: order,
          kalemler: [
            { siparisKalemId: line, miktar: 1 },
            { siparisKalemId: line, miktar: 1 },
          ],
        },
        null,
      ),
    ).rejects.toThrow("gecersiz_sevk_kalemleri");
    await expect(send(0.00001)).rejects.toThrow("gecersiz_sevk_miktari");
    expect(
      directShipmentSchema.safeParse({
        requestId: "bad",
        siparisId: order,
        kalemler: [{ siparisKalemId: line, miktar: 1 }],
      }).success,
    ).toBe(false);
  });
  it("enforces real HTTP roles, rejects legacy bypass, and allows the shipping role in direct mode", async () => {
    const app = Fastify();
    await app.register(jwt, { secret: "isolated-http-test" });
    await app.register(registerSevkiyat, { prefix: "/admin" });
    await app.register(registerOperator, { prefix: "/admin" });
    const auth = (role: string) => ({
      authorization: `Bearer ${app.jwt.sign({ sub: "http-test", role, roles: [role] })}`,
    });
    try {
      expect((await app.inject({ method: "GET", url: "/admin/sevkiyat/ayarlar" })).statusCode).toBe(401);
      expect(
        (
          await app.inject({
            method: "PATCH",
            url: "/admin/sevkiyat/ayarlar",
            headers: auth("sevkiyatci"),
            payload: { planlamaAktif: true },
          })
        ).statusCode,
      ).toBe(403);
      const body = { requestId: randomUUID(), siparisId: order, kalemler: [{ siparisKalemId: line, miktar: 2 }] };
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/admin/sevkiyat/fiziksel-sevk",
            headers: auth("operator"),
            payload: body,
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/admin/sevkiyat/fiziksel-sevk",
            headers: auth("sevkiyatci"),
            payload: body,
          })
        ).statusCode,
      ).toBe(201);
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/admin/sevkiyat/fiziksel-sevk",
            headers: auth("sevkiyatci"),
            payload: body,
          })
        ).statusCode,
      ).toBe(200);
      await setShipmentSettings(true);
      const bypass = await app.inject({
        method: "POST",
        url: "/admin/operator/sevkiyat",
        headers: auth("admin"),
        payload: { ...body, requestId: randomUUID() },
      });
      expect(bypass.statusCode).toBe(409);
      expect(bypass.json().error.message).toBe("dogrudan_sevk_kapali");
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/admin/sevkiyat/emri",
            headers: auth("sevkiyatci"),
            payload: { musteriId: customer, urunId: product, miktar: 1 },
          })
        ).statusCode,
      ).toBe(403);
    } finally {
      await app.close();
    }
  });
  it("rejects mismatched/overbooked order plans and preserves reservations", async () => {
    await setShipmentSettings(true);
    await expect(
      repoCreateSevkEmri(
        { siparisId: order, siparisKalemId: line, musteriId: customer, urunId: product, miktar: 11 },
        null,
      ),
    ).rejects.toThrow("siparis_kalan_miktari_asildi");
    expect((await db.select().from(sevkEmirleri)).length).toBe(0);
    const p = await plan();
    await repoPatchSevkEmri(p.id, { durum: "onaylandi" }, null);
    await db.update(urunler).set({ stok: "2.0000" });
    await expect(repoPatchSevkEmri(p.id, { durum: "sevk_edildi", miktar: 3 }, null)).rejects.toThrow("stok_yetersiz");
    expect((await db.select().from(sevkEmirleri))[0].durum).toBe("onaylandi");
    expect((await db.select().from(sevkiyatlar)).length).toBe(0);
  });
});
