import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { eq, inArray, sql } from "drizzle-orm";

import { db } from "@/db/client";
import { hareketler } from "@/modules/hareketler/schema";
import { makineler, makineKuyrugu } from "@/modules/makine_havuzu/schema";
import { vardiyalar } from "@/modules/tanimlar/schema";
import { uretimEmirleri, uretimEmriOperasyonlari } from "@/modules/uretim_emirleri/schema";
import { urunler } from "@/modules/urunler/schema";

import { operatorGunlukKayitlari, vardiyaKayitlari } from "../schema";
import { repoGunlukUretimGir, repoUpdateGunlukUretimKaydi } from "../repository";

const runIntegration = process.env.RUN_DB_INTEGRATION === "1";
const describeIntegration = runIntegration ? describe : describe.skip;

const ids = {
  urun: "it-vardiya-urun-00000000000001",
  makine: "it-vardiya-mak-000000000000001",
  emir: "it-vardiya-emir-00000000000001",
  emirOp: "it-vardiya-emop-0000000000001",
  kuyruk: "it-vardiya-kuy-00000000000001",
  vardiya: "it-vardiya-vrd-00000000000001",
  expiredVardiya: "it-vardiya-vrd-expired-0000001",
  dayDefinition: "it-vardiya-tanim-gunduz",
  nightDefinition: "it-vardiya-tanim-gece",
} as const;

async function cleanup() {
  await db.execute(sql`DELETE FROM makine_takvimleri WHERE makine_id=${ids.makine}`);
  await db.delete(hareketler).where(eq(hareketler.referans_id, ids.emir));
  await db.delete(operatorGunlukKayitlari).where(eq(operatorGunlukKayitlari.uretim_emri_id, ids.emir));
  await db.delete(vardiyaKayitlari).where(eq(vardiyaKayitlari.makine_id, ids.makine));
  await db.delete(makineKuyrugu).where(eq(makineKuyrugu.id, ids.kuyruk));
  await db.delete(uretimEmriOperasyonlari).where(eq(uretimEmriOperasyonlari.id, ids.emirOp));
  await db.delete(uretimEmirleri).where(eq(uretimEmirleri.id, ids.emir));
  await db.delete(urunler).where(eq(urunler.id, ids.urun));
  await db.delete(makineler).where(eq(makineler.id, ids.makine));
  await db.delete(vardiyalar).where(inArray(vardiyalar.id, [ids.dayDefinition, ids.nightDefinition]));
}

async function seed() {
  await db.insert(makineler).values({
    id: ids.makine,
    kod: "IT-VARD-MAK",
    ad: "IT Vardiya Makinesi",
  });
  await db.execute(sql`INSERT INTO makine_takvimleri (id,makine_id,gecerli_baslangic,haftalik,kaynak)
    VALUES (${ids.makine},${ids.makine},'2000-01-01',JSON_OBJECT('legacy24',true),'test')`);
  await db.insert(vardiyalar).values([
    { id: ids.dayDefinition, ad: "IT Gündüz", baslangic_saati: "07:30", bitis_saati: "19:30", is_active: 1 },
    { id: ids.nightDefinition, ad: "IT Gece", baslangic_saati: "19:30", bitis_saati: "07:30", is_active: 1 },
  ]);
  await db.insert(urunler).values({
    id: ids.urun,
    kategori: "urun",
    tedarik_tipi: "uretim",
    kod: "IT-VARD-URUN",
    ad: "IT Vardiya Ürünü",
    birim: "adet",
    stok: "0.0000",
    kritik_stok: "0.0000",
    kdv_orani: "20.00",
    operasyon_tipi: "tek_tarafli",
  });
  await db.insert(uretimEmirleri).values({
    id: ids.emir,
    emir_no: "IT-VARD-001",
    urun_id: ids.urun,
    mamul_urun_id: ids.urun,
    planlanan_miktar: "100.0000",
    uretilen_miktar: "0.0000",
    durum: "uretimde",
  });
  await db.insert(uretimEmriOperasyonlari).values({
    id: ids.emirOp,
    uretim_emri_id: ids.emir,
    sira: 1,
    operasyon_adi: "IT Vardiya Baskı",
    makine_id: ids.makine,
    hazirlik_suresi_dk: 10,
    cevrim_suresi_sn: "6.00",
    planlanan_miktar: "100.0000",
    durum: "calisiyor",
  });
  await db.insert(makineKuyrugu).values({
    id: ids.kuyruk,
    makine_id: ids.makine,
    uretim_emri_id: ids.emir,
    emir_operasyon_id: ids.emirOp,
    sira: 1,
    planlanan_sure_dk: 10,
    durum: "calisiyor",
  });
  await db.insert(vardiyaKayitlari).values({
    id: ids.vardiya,
    makine_id: ids.makine,
    vardiya_tipi: "gunduz",
    baslangic: new Date("2026-04-30T04:30:00Z"),
    bitis: new Date("2026-04-30T16:30:00Z"),
    notlar: "Otomatik kapanmış vardiya",
  });
}

describeIntegration("vardiya DB integration", () => {
  beforeEach(async () => {
    await cleanup();
    await seed();
  });

  afterEach(async () => {
    await cleanup();
  });

  it("admin tarih düzeltmesinde eski vardiya bağlantısını bırakır, miktarı korur", async () => {
    const entry = await repoGunlukUretimGir({
      makineId: ids.makine,
      vardiyaKayitId: ids.vardiya,
      uretilenMiktar: 3,
      fireMiktar: 1,
      birimTipi: "adet",
    }, null);
    const updated = await repoUpdateGunlukUretimKaydi(entry.id, {
      kayitTarihi: "2026-05-01T09:00:00.000Z",
    }, null);
    expect(updated?.vardiyaKayitId).toBeNull();
    expect(updated?.kayitTarihi).toBe("2026-05-01T09:00:00.000Z");
    expect(updated?.netMiktar).toBe(2);
  });

  it("allows production quantity entry on a closed shift", async () => {
    const entry = await repoGunlukUretimGir({
      makineId: ids.makine,
      vardiyaKayitId: ids.vardiya,
      uretilenMiktar: 15,
      fireMiktar: 2,
      birimTipi: "adet",
      notlar: "Kapanan vardiyaya sonradan giriş",
    }, null);

    // V16: operatör açıkça bir vardiya seçtiğinde (kapalı olsa bile) kayıt o vardiyaya bağlanır.
    expect(entry.vardiyaKayitId).toBe(ids.vardiya);
    expect(entry.uretimEmriId).toBe(ids.emir);
    expect(entry.makineId).toBe(ids.makine);
    expect(entry.emirOperasyonId).toBe(ids.emirOp);
    expect(entry.ekUretimMiktari).toBe(15);
    expect(entry.fireMiktari).toBe(2);
    expect(entry.netMiktar).toBe(13);
    expect(entry.kayitTarihi).toBe("2026-04-30T16:29:59.000Z");
    expect(+new Date(entry.createdAt)).toBeGreaterThan(+new Date(entry.kayitTarihi));

    const [emir] = await db
      .select({ uretilenMiktar: uretimEmirleri.uretilen_miktar })
      .from(uretimEmirleri)
      .where(eq(uretimEmirleri.id, ids.emir))
      .limit(1);
    expect(Number(emir.uretilenMiktar)).toBe(13);

    const [op] = await db
      .select({ uretilenMiktar: uretimEmriOperasyonlari.uretilen_miktar })
      .from(uretimEmriOperasyonlari)
      .where(eq(uretimEmriOperasyonlari.id, ids.emirOp))
      .limit(1);
    expect(Number(op.uretilenMiktar)).toBe(13);

    const [stock] = await db
      .select({ stok: urunler.stok })
      .from(urunler)
      .where(eq(urunler.id, ids.urun))
      .limit(1);
    expect(Number(stock.stok)).toBe(13);

    const [movementCount] = await db
      .select({ count: sql<number>`count(*)` })
      .from(hareketler)
      .where(eq(hareketler.referans_id, ids.emir));
    expect(Number(movementCount.count)).toBe(1);
  });

  it("allows closed calendar periods only with a reason and attributes an overnight shift to its own window", async () => {
    await db.execute(sql`DELETE FROM makine_takvimleri WHERE makine_id=${ids.makine}`);
    await db.update(vardiyaKayitlari).set({
      vardiya_tipi: "gece",
      baslangic: new Date("2026-05-02T16:30:00Z"),
      bitis: new Date("2026-05-03T04:30:00Z"),
    }).where(eq(vardiyaKayitlari.id, ids.vardiya));
    const body = { makineId: ids.makine, vardiyaKayitId: ids.vardiya, uretilenMiktar: 4, fireMiktar: 1, birimTipi: "adet" as const };
    await expect(repoGunlukUretimGir(body, null)).rejects.toThrow("takvim_disi_gerekce_gerekli");
    const entry = await repoGunlukUretimGir({ ...body, takvimDisiGerekce: "Onaylanan istisnai üretim" }, null);
    expect(entry.vardiyaKayitId).toBe(ids.vardiya);
    expect(entry.kayitTarihi).toBe("2026-05-03T04:29:59.000Z");
    expect(entry.notlar).toContain("Onaylanan istisnai üretim");
  });

  it("closes an expired open shift before recording a new daily production entry", async () => {
    await db.delete(vardiyaKayitlari).where(eq(vardiyaKayitlari.id, ids.vardiya));

    const expiredStart = new Date();
    expiredStart.setDate(expiredStart.getDate() - 2);
    expiredStart.setUTCHours(4, 30, 0, 0);

    await db.insert(vardiyaKayitlari).values({
      id: ids.expiredVardiya,
      makine_id: ids.makine,
      vardiya_tipi: "gunduz",
      baslangic: expiredStart,
      planlanan_bitis: new Date(+expiredStart + 12 * 3600000),
      bitis: null,
      notlar: "Açık kalmış eski vardiya",
    });

    const entry = await repoGunlukUretimGir({
      makineId: ids.makine,
      uretilenMiktar: 8,
      fireMiktar: 1,
      birimTipi: "adet",
      notlar: "Açık kalmış vardiyadan sonra günlük giriş",
    }, null);

    expect(entry.uretimEmriId).toBe(ids.emir);
    expect(entry.makineId).toBe(ids.makine);
    expect(entry.netMiktar).toBe(7);

    const [expiredShift] = await db
      .select({ bitis: vardiyaKayitlari.bitis })
      .from(vardiyaKayitlari)
      .where(eq(vardiyaKayitlari.id, ids.expiredVardiya))
      .limit(1);
    expect(expiredShift.bitis).not.toBeNull();
    expect(new Date(expiredShift.bitis!).getUTCHours()).toBe(16);
    expect(new Date(expiredShift.bitis!).getUTCMinutes()).toBe(30);

    const [shiftCount] = await db
      .select({ count: sql<number>`count(*)` })
      .from(vardiyaKayitlari)
      .where(eq(vardiyaKayitlari.makine_id, ids.makine));
    expect(Number(shiftCount.count)).toBeGreaterThanOrEqual(2);

    const [emir] = await db
      .select({ uretilenMiktar: uretimEmirleri.uretilen_miktar })
      .from(uretimEmirleri)
      .where(eq(uretimEmirleri.id, ids.emir))
      .limit(1);
    expect(Number(emir.uretilenMiktar)).toBe(7);
  });
});
