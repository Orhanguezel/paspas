import { afterAll, afterEach, beforeEach, describe, expect, it } from "bun:test";
import { and, eq, inArray, sql } from "drizzle-orm";

import { db, pool } from "@/db/client";
import { hareketler } from "@/modules/hareketler/schema";
import { makineler, makineKuyrugu } from "@/modules/makine_havuzu/schema";
import { notifications } from "@/modules/notifications/schema";
import { receteKalemleri, receteler } from "@/modules/receteler/schema";
import {
  ensureMakineCalisirBugun,
  restoreCalismaGunu,
  type CalismaGunuYedek,
} from "@/modules/_shared/test_calisma_gunu";
import { durusNedenleri, vardiyalar } from "@/modules/tanimlar/schema";
import { uretimEmirleri, uretimEmriOperasyonlari } from "@/modules/uretim_emirleri/schema";
import { urunler, urunOperasyonlari } from "@/modules/urunler/schema";

import {
  durusKayitlari,
  operatorGunlukKayitlari,
  vardiyaKayitlari,
} from "../schema";
import {
  repoGeriAl,
  repoDevamEt,
  repoDuraklat,
  repoGunlukUretimGir,
  repoListMakineKuyrugu,
  repoUretimBaslat,
  repoUretimBitir,
} from "../repository";

const runIntegration = process.env.RUN_DB_INTEGRATION === "1";
const describeIntegration = runIntegration ? describe : describe.skip;

const ids = {
  vardiya: "it-real-op-vrd-000000000001",
  durusNedeni: "it-real-op-drs-000000000001",
  makine: "it-real-op-mak-000000000001",
  urun: "it-real-op-urun-00000000001",
  hammadde: "it-real-op-hm-000000000001",
  recete: "it-real-op-rec-00000000001",
  receteKalem: "it-real-op-rk-000000000001",
  urunOperasyon: "it-real-op-uop-00000000001",
  emir: "it-real-op-emir-00000000001",
  emirOp: "it-real-op-emop-00000000001",
  kuyruk: "it-real-op-kuy-000000000001",
  haftaSonuPlani: "it-real-op-hsp-000000000001",
} as const;

// Tatil/hafta sonu override yedegi — afterEach icinde geri yuklenir.
let calismaGunuYedek: CalismaGunuYedek = {
  silinenTatiller: [],
  eklenenHaftaSonuPlaniId: null,
};

const codes = {
  durus: "IT-REAL-OP-DURUS",
  makine: "IT-REAL-OP-MAK",
  urun: "IT-REAL-OP-URUN",
  hammadde: "IT-REAL-OP-HM",
  recete: "IT-REAL-OP-REC",
  emir: "UE-IT-REAL-OP-001",
} as const;

async function cleanup() {
  await db.execute(sql`DELETE FROM makine_takvimleri WHERE makine_id=${ids.makine}`);
  await db.delete(operatorGunlukKayitlari).where(eq(operatorGunlukKayitlari.uretim_emri_id, ids.emir + '-2'));
  await db.delete(makineKuyrugu).where(eq(makineKuyrugu.id, ids.kuyruk + '-2'));
  await db.delete(uretimEmriOperasyonlari).where(eq(uretimEmriOperasyonlari.id, ids.emirOp + '-2'));
  await db.delete(uretimEmirleri).where(eq(uretimEmirleri.id, ids.emir + '-2'));
  await db.delete(notifications).where(inArray(notifications.title, ["Uretim tamamlandi", "Gunluk uretim girisi alindi"]));
  await db.delete(durusKayitlari).where(eq(durusKayitlari.makine_kuyruk_id, ids.kuyruk));
  await db.delete(operatorGunlukKayitlari).where(eq(operatorGunlukKayitlari.uretim_emri_id, ids.emir));
  await db.delete(vardiyaKayitlari).where(eq(vardiyaKayitlari.makine_id, ids.makine));
  await db.delete(makineKuyrugu).where(eq(makineKuyrugu.id, ids.kuyruk));
  await db.delete(hareketler).where(eq(hareketler.referans_id, ids.emir));
  await db.delete(uretimEmriOperasyonlari).where(eq(uretimEmriOperasyonlari.id, ids.emirOp));
  await db.delete(uretimEmirleri).where(eq(uretimEmirleri.id, ids.emir));
  await db.delete(receteKalemleri).where(eq(receteKalemleri.recete_id, ids.recete));
  await db.delete(receteler).where(eq(receteler.id, ids.recete));
  await db.delete(urunOperasyonlari).where(eq(urunOperasyonlari.id, ids.urunOperasyon));
  await db.delete(urunler).where(inArray(urunler.id, [ids.urun, ids.hammadde]));
  await db.delete(makineler).where(eq(makineler.id, ids.makine));
  await db.delete(durusNedenleri).where(eq(durusNedenleri.id, ids.durusNedeni));
  await db.delete(vardiyalar).where(eq(vardiyalar.id, ids.vardiya));
  // Tatil/hafta sonu override'lerini geri al
  await restoreCalismaGunu(calismaGunuYedek);
}

async function seed() {
  await db.insert(vardiyalar).values({
    id: ids.vardiya,
    ad: "IT Gerçek Operatör Gündüz",
    baslangic_saati: "00:00",
    bitis_saati: "23:59",
    is_active: 1,
    aciklama: "Gerçek operatör testi için gün boyu vardiya",
  });
  await db.insert(durusNedenleri).values({
    id: ids.durusNedeni,
    kod: codes.durus,
    ad: "IT Gerçek Operatör Duruş",
    kategori: "makine",
    is_active: 1,
  });
  await db.insert(makineler).values({
    id: ids.makine,
    kod: codes.makine,
    ad: "IT Gerçek Operatör Makinesi",
    durum: "aktif",
    is_active: 1,
  });
  await db.insert(urunler).values([
    {
      id: ids.urun,
      kategori: "urun",
      tedarik_tipi: "uretim",
      kod: codes.urun,
      ad: "IT Gerçek Operatör Ürünü",
      birim: "adet",
      stok: "0.0000",
      kritik_stok: "0.0000",
      kdv_orani: "20.00",
      operasyon_tipi: "tek_tarafli",
      stok_takip_aktif: 1,
      is_active: 1,
    },
    {
      id: ids.hammadde,
      kategori: "hammadde",
      tedarik_tipi: "satin_alma",
      kod: codes.hammadde,
      ad: "IT Gerçek Operatör Hammaddesi",
      birim: "kg",
      stok: "100.0000",
      kritik_stok: "0.0000",
      rezerve_stok: "0.0000",
      kdv_orani: "20.00",
      stok_takip_aktif: 1,
      is_active: 1,
    },
  ]);
  await db.insert(urunOperasyonlari).values({
    id: ids.urunOperasyon,
    urun_id: ids.urun,
    sira: 1,
    operasyon_adi: "IT Gerçek Operatör Baskı",
    hazirlik_suresi_dk: 5,
    cevrim_suresi_sn: "6.00",
    montaj: 0,
    is_active: 1,
  });
  await db.insert(receteler).values({
    id: ids.recete,
    kod: codes.recete,
    ad: "IT Gerçek Operatör Reçetesi",
    urun_id: ids.urun,
    hedef_miktar: "1.0000",
    is_active: 1,
  });
  await db.insert(receteKalemleri).values({
    id: ids.receteKalem,
    recete_id: ids.recete,
    urun_id: ids.hammadde,
    miktar: "2.0000",
    fire_orani: "0.00",
    sira: 1,
  });
  await db.insert(uretimEmirleri).values({
    id: ids.emir,
    emir_no: codes.emir,
    urun_id: ids.urun,
    mamul_urun_id: ids.urun,
    recete_id: ids.recete,
    planlanan_miktar: "20.0000",
    uretilen_miktar: "0.0000",
    durum: "planlandi",
    is_active: 1,
  });
  await db.insert(uretimEmriOperasyonlari).values({
    id: ids.emirOp,
    uretim_emri_id: ids.emir,
    urun_operasyon_id: ids.urunOperasyon,
    sira: 1,
    operasyon_adi: "IT Gerçek Operatör Baskı",
    makine_id: ids.makine,
    hazirlik_suresi_dk: 5,
    cevrim_suresi_sn: "6.00",
    planlanan_miktar: "20.0000",
    uretilen_miktar: "0.0000",
    fire_miktar: "0.0000",
    montaj: 0,
    durum: "bekliyor",
  });
  await db.insert(makineKuyrugu).values({
    id: ids.kuyruk,
    makine_id: ids.makine,
    uretim_emri_id: ids.emir,
    emir_operasyon_id: ids.emirOp,
    sira: 1,
    planlanan_sure_dk: 2,
    hazirlik_suresi_dk: 5,
    durum: "bekliyor",
  });

  await db.execute(sql`INSERT INTO makine_takvimleri (id,makine_id,gecerli_baslangic,haftalik,kaynak) VALUES (${ids.makine},${ids.makine},'2000-01-01',JSON_OBJECT('legacy24',true),'test')`);

  // Tatil/hafta sonu olsa bile bu makinenin bugun calismasini garanti et.
  calismaGunuYedek = await ensureMakineCalisirBugun(ids.makine, ids.haftaSonuPlani);
}

async function getStocks() {
  const rows = await db
    .select({ id: urunler.id, stok: urunler.stok })
    .from(urunler)
    .where(inArray(urunler.id, [ids.urun, ids.hammadde]));
  return Object.fromEntries(rows.map((row) => [row.id, Number(row.stok)]));
}

describeIntegration("gerçek veri operatör akışı", () => {
  beforeEach(async () => {
    if (process.env.DB_NAME !== "paspas_624_test" || process.env.DB_PORT !== "33079") throw Error("Requires isolated 624 DB");
    await cleanup();
    await seed();
  });

  async function context(id = ids.kuyruk as string) {
    const { items } = await repoListMakineKuyrugu({ makineId: ids.makine, limit: 500, offset: 0 });
    const j = items.find(j => j.id === id)!;
    return { makineKuyrukId: id, makineId: j.makineId, uretimEmriId: j.uretimEmriId,
      emirOperasyonId: j.emirOperasyonId, beklenenSurum: j.islemSurumu };
  }
  async function secondJob() {
    await db.insert(uretimEmirleri).values({ id: ids.emir+'-2', emir_no: codes.emir+'-2', urun_id: ids.urun, mamul_urun_id: ids.urun,
      planlanan_miktar: '20', durum: 'planlandi' });
    await db.insert(uretimEmriOperasyonlari).values({ id: ids.emirOp+'-2', uretim_emri_id: ids.emir+'-2',
      sira: 1, operasyon_adi: 'Silver', planlanan_miktar: '20', makine_id: ids.makine });
    await db.insert(makineKuyrugu).values({ id: ids.kuyruk+'-2', uretim_emri_id: ids.emir+'-2',
      emir_operasyon_id: ids.emirOp+'-2', makine_id: ids.makine, sira: 2 });
  }
  it('624: pause then resume preserves the same job; starting another requires explicit confirmation', async () => {
    await secondJob();
    await repoUretimBaslat(await context(), null);
    const before = await context();
    await repoDuraklat({ ...before, durusNedeniId: ids.durusNedeni, neden: 'Bir saat ara' }, null);
    await expect(repoUretimBaslat(await context(ids.kuyruk+'-2'), null)).rejects.toThrow('siradaki_is_degisti');
    await repoDevamEt({ ...await context(), fireMiktar: 0, birimTipi: 'adet' }, null);
    const rows = await db.select().from(makineKuyrugu).where(eq(makineKuyrugu.makine_id, ids.makine));
    expect(rows.find(r => r.id === ids.kuyruk)?.durum).toBe('calisiyor');
    expect(rows.find(r => r.id !== ids.kuyruk)?.durum).toBe('bekliyor');
    await expect(repoDuraklat({ ...before, durusNedeniId: ids.durusNedeni, neden: 'Stale pause' }, null)).rejects.toThrow('is_degisti_yenileyin');
  });
  it('624: concurrent starts and duplicate taps yield exactly one running job', async () => {
    await secondJob(); const one = await context(); const two = await context(ids.kuyruk+'-2');
    const results = await Promise.allSettled([
      repoUretimBaslat(one, null), repoUretimBaslat({ ...two, isDegisimiOnayi: true }, null), repoUretimBaslat(one, null),
    ]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect((await db.select().from(makineKuyrugu).where(and(eq(makineKuyrugu.makine_id, ids.makine), eq(makineKuyrugu.durum,'calisiyor'))))).toHaveLength(1);
  });
  it('624: mismatched order identity and stale screen have no side effects', async () => {
    const ctx = await context();
    await expect(repoUretimBaslat({ ...ctx, uretimEmriId: 'wrong-order' }, null)).rejects.toThrow('is_degisti_yenileyin');
    await repoUretimBaslat(ctx, null);
    await expect(repoUretimBaslat(ctx, null)).rejects.toThrow('is_degisti_yenileyin');
    expect((await context()).beklenenSurum).toBe(ctx.beklenenSurum+1);
  });
  it('624: zero and short completion roll back journal, stock, queue and parent together', async () => {
    await repoUretimBaslat(await context(), null);
    const ctx = await context(); const stocks = await getStocks();
    for (const quantity of [0, 10]) await expect(repoUretimBitir({ ...ctx,
      uretilenMiktar: quantity, fireMiktar: 0, birimTipi: 'adet' }, null)).rejects.toThrow('eksik_uretim');
    expect(await getStocks()).toEqual(stocks);
    expect((await context()).beklenenSurum).toBe(ctx.beklenenSurum);
    const [op] = await db.select().from(uretimEmriOperasyonlari).where(eq(uretimEmriOperasyonlari.id,ids.emirOp));
    expect(op.durum).toBe('calisiyor'); expect(Number(op.uretilen_miktar)).toBe(0);
    expect(await db.select().from(operatorGunlukKayitlari).where(eq(operatorGunlukKayitlari.uretim_emri_id,ids.emir))).toHaveLength(0);
  });
  it('624: undo a mistaken start then resume the paused original job', async () => {
    await secondJob(); await repoUretimBaslat(await context(),null);
    await repoDuraklat({...await context(), durusNedeniId:ids.durusNedeni,neden:'Ara verildi'},null);
    await repoUretimBaslat({...await context(ids.kuyruk+'-2'),isDegisimiOnayi:true},null);
    await repoGeriAl({...await context(ids.kuyruk+'-2'),neden:'Yanlış işe bastım'},null);
    await repoDevamEt({...await context(),fireMiktar:0,birimTipi:'adet'},null);
    const [wrong] = await db.select().from(makineKuyrugu).where(eq(makineKuyrugu.id,ids.kuyruk+'-2'));
    expect(wrong.durum).toBe('bekliyor'); expect(wrong.gercek_baslangic).toBeNull();
  });
  it('624: reopening a real completion preserves actual quantities and stock', async () => {
    await repoUretimBaslat(await context(),null);
    await repoUretimBitir({...await context(),uretilenMiktar:20,fireMiktar:0,birimTipi:'adet'},null);
    const stocks = await getStocks();
    const result = await repoGeriAl({...await context(),neden:'Tamamlama erken seçildi'},null);
    expect(result.durum).toBe('duraklatildi');expect(await getStocks()).toEqual(stocks);
    const [op] = await db.select().from(uretimEmriOperasyonlari).where(eq(uretimEmriOperasyonlari.id,ids.emirOp));
    expect(Number(op.uretilen_miktar)).toBe(20);expect(op.gercek_bitis).toBeNull();
  });
  it('624: old zero completion reverses only its own assembly with an immutable audit trail', async () => {
    const time = new Date('2026-11-13T11:17:13Z');
    await db.update(makineKuyrugu).set({durum:'tamamlandi',gercek_baslangic:time,gercek_bitis:time}).where(eq(makineKuyrugu.id,ids.kuyruk));
    await db.update(uretimEmriOperasyonlari).set({durum:'tamamlandi',gercek_bitis:time}).where(eq(uretimEmriOperasyonlari.id,ids.emirOp));
    await db.update(uretimEmirleri).set({durum:'tamamlandi'}).where(eq(uretimEmirleri.id,ids.emir));
    await db.insert(operatorGunlukKayitlari).values({id:'test-624-zero',uretim_emri_id:ids.emir,emir_operasyon_id:ids.emirOp,makine_id:ids.makine,gunluk_durum:'tamamlandi',ek_uretim_miktari:'0',fire_miktari:'0',net_miktar:'0',birim_tipi:'adet',kayit_tarihi:time});
    await db.update(urunler).set({stok:'174'}).where(eq(urunler.id,ids.urun));
    await db.update(urunler).set({stok:'-74'}).where(eq(urunler.id,ids.hammadde));
    await db.insert(hareketler).values([
      {id:'test-624-input',urun_id:ids.urun,hareket_tipi:'giris',referans_tipi:'montaj',referans_id:ids.emir,miktar:'174',created_at:time},
      {id:'test-624-output',urun_id:ids.hammadde,hareket_tipi:'cikis',referans_tipi:'montaj',referans_id:ids.emir,miktar:'174',created_at:time},
    ]);
    const ctx = await context();
    const result = await repoGeriAl({...ctx,neden:'Sıfır üretimle yanlış tamamlama'},null);
    expect(result.durum).toBe('bekliyor'); expect(result.tersHareketSayisi).toBe(2);
    expect(await getStocks()).toEqual({[ids.urun]:0,[ids.hammadde]:100});
    await expect(repoGeriAl({...ctx,neden:'Çift tıklama geri al'},null)).rejects.toThrow('is_degisti_yenileyin');
    expect((await db.select().from(hareketler).where(eq(hareketler.referans_id,ids.emir)))).toHaveLength(4);
  });

  afterEach(async () => {
    await cleanup();
  });

  afterAll(async () => {
  });

  it("işe başlar, duruş girer, üretim adedi işler ve işi bitirir", async () => {
    const started = await repoUretimBaslat({ makineKuyrukId: ids.kuyruk }, null);
    expect(started.durum).toBe("calisiyor");
    expect(started.gercekBaslangic).not.toBeNull();

    let kuyruk = await repoListMakineKuyrugu({ makineId: ids.makine, limit: 20, offset: 0 });
    expect(kuyruk.items[0]?.durum).toBe("calisiyor");
    expect(kuyruk.items[0]?.oncekiUretimToplam).toBe(0);

    const [vardiya] = await db
      .select()
      .from(vardiyaKayitlari)
      .where(eq(vardiyaKayitlari.makine_id, ids.makine))
      .limit(1);
    expect(vardiya?.bitis).toBeNull();

    await repoDuraklat({
      makineKuyrukId: ids.kuyruk,
      durusNedeniId: ids.durusNedeni,
      neden: "Planlı bakım kontrolü",
      anlikUretimMiktari: 2,
    }, null);

    const [openDurus] = await db
      .select()
      .from(durusKayitlari)
      .where(eq(durusKayitlari.makine_kuyruk_id, ids.kuyruk))
      .limit(1);
    expect(openDurus?.bitis).toBeNull();
    expect(openDurus?.neden).toBe("Planlı bakım kontrolü");

    await repoDevamEt({
      makineKuyrukId: ids.kuyruk,
      uretilenMiktar: 4,
      fireMiktar: 1,
      birimTipi: "adet",
      notlar: "Duruş sonrası üretim",
    }, null);

    const [closedDurus] = await db
      .select({ bitis: durusKayitlari.bitis, sureDk: durusKayitlari.sure_dk })
      .from(durusKayitlari)
      .where(eq(durusKayitlari.makine_kuyruk_id, ids.kuyruk))
      .limit(1);
    expect(closedDurus?.bitis).not.toBeNull();
    expect(Number(closedDurus?.sureDk ?? 0)).toBeGreaterThanOrEqual(0);

    const gunluk = await repoGunlukUretimGir({
      makineId: ids.makine,
      uretilenMiktar: 5,
      fireMiktar: 1,
      birimTipi: "adet",
      notlar: "Vardiya içi günlük giriş",
    }, null);
    expect(gunluk.netMiktar).toBe(4);
    expect(gunluk.gunlukDurum).toBe("yarim_kaldi");

    kuyruk = await repoListMakineKuyrugu({ makineId: ids.makine, limit: 20, offset: 0 });
    expect(kuyruk.items[0]?.durum).toBe("calisiyor");
    expect(kuyruk.items[0]?.oncekiUretimToplam).toBe(9);
    expect(kuyruk.items[0]?.oncekiFireToplam).toBe(2);

    const finished = await repoUretimBitir({
      makineKuyrukId: ids.kuyruk,
      uretilenMiktar: 15,
      fireMiktar: 2,
      birimTipi: "adet",
      notlar: "Operatör gerçek DB bitiş",
    }, null);
    expect(finished.durum).toBe("tamamlandi");
    expect(finished.stokFarki).toBe(13);

    const [emir] = await db
      .select({ durum: uretimEmirleri.durum, uretilenMiktar: uretimEmirleri.uretilen_miktar })
      .from(uretimEmirleri)
      .where(eq(uretimEmirleri.id, ids.emir))
      .limit(1);
    expect(emir?.durum).toBe("tamamlandi");
    expect(Number(emir?.uretilenMiktar ?? 0)).toBe(20);

    const [op] = await db
      .select({
        durum: uretimEmriOperasyonlari.durum,
        uretilenMiktar: uretimEmriOperasyonlari.uretilen_miktar,
        fireMiktar: uretimEmriOperasyonlari.fire_miktar,
      })
      .from(uretimEmriOperasyonlari)
      .where(eq(uretimEmriOperasyonlari.id, ids.emirOp))
      .limit(1);
    expect(op?.durum).toBe("tamamlandi");
    expect(Number(op?.uretilenMiktar ?? 0)).toBe(20);
    expect(Number(op?.fireMiktar ?? 0)).toBe(4);

    expect(await getStocks()).toEqual({
      [ids.urun]: 20,
      [ids.hammadde]: 60,
    });

    const hareketTotals = await db
      .select({
        urunId: hareketler.urun_id,
        hareketTipi: hareketler.hareket_tipi,
        toplam: sql<string>`coalesce(sum(${hareketler.miktar}), 0)`,
      })
      .from(hareketler)
      .where(eq(hareketler.referans_id, ids.emir))
      .groupBy(hareketler.urun_id, hareketler.hareket_tipi);
    expect(hareketTotals.map((row) => ({
      urunId: row.urunId,
      hareketTipi: row.hareketTipi,
      toplam: Number(row.toplam),
    })).sort((a, b) => `${a.urunId}-${a.hareketTipi}`.localeCompare(`${b.urunId}-${b.hareketTipi}`))).toEqual([
      { urunId: ids.hammadde, hareketTipi: "cikis", toplam: 40 },
      { urunId: ids.urun, hareketTipi: "giris", toplam: 20 },
    ].sort((a, b) => `${a.urunId}-${a.hareketTipi}`.localeCompare(`${b.urunId}-${b.hareketTipi}`)));

    const [gunlukSummary] = await db
      .select({
        count: sql<number>`count(*)`,
        toplamNet: sql<string>`coalesce(sum(${operatorGunlukKayitlari.net_miktar}), 0)`,
        toplamFire: sql<string>`coalesce(sum(${operatorGunlukKayitlari.fire_miktari}), 0)`,
      })
      .from(operatorGunlukKayitlari)
      .where(
        and(
          eq(operatorGunlukKayitlari.uretim_emri_id, ids.emir),
          inArray(operatorGunlukKayitlari.gunluk_durum, ["devam_ediyor", "yarim_kaldi", "tamamlandi"]),
        ),
      );
    expect(Number(gunlukSummary?.count ?? 0)).toBe(3);
    expect(Number(gunlukSummary?.toplamNet ?? 0)).toBe(20);
    expect(Number(gunlukSummary?.toplamFire ?? 0)).toBe(4);
  });
});
