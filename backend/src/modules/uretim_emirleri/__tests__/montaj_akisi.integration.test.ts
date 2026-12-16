import { syncRecordedAssembly } from '../journal-assembly';
import {repoGunlukUretimGir, repoUretimBaslat, repoUretimBitir, repoUpdateGunlukUretimKaydi,repoDuraklat,repoDevamEt,repoGeriAl} from '@/modules/operator/repository';
import {durusKayitlari} from '@/modules/operator/schema';
import {vardiyalar,durusNedenleri} from '@/modules/tanimlar/schema';
/**
 * Integration testi — Risk 4 (montaj akışı):
 *
 * Çift taraflı üretimde montaj operasyonu tamamlandığında:
 *   1. Asıl ürün stoğu, sipariş kalemi miktarı kadar artar.
 *   2. Operasyonel YM (sağ + sol) stokları reçete kalemi miktarları kadar düşer.
 *   3. `hareketler` tablosuna 1 asıl ürün giriş + N OYM çıkış kaydı yazılır.
 *   4. Üretim emri durumu `tamamlandi` olur.
 *
 * Yetersiz stok senaryosu:
 *   1. tryMontaj false döner, eksik YM listesi dolar.
 *   2. Emir durumu `montaj_bekliyor` olur.
 *   3. Stoklar değişmez.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it } from "bun:test";
import { and, eq, inArray, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";

import { db, pool } from "@/db/client";
import { hareketler } from "@/modules/hareketler/schema";
import { makineler, makineKuyrugu } from "@/modules/makine_havuzu/schema";
import { musteriler } from "@/modules/musteriler/schema";
import { operatorGunlukKayitlari, vardiyaKayitlari } from "@/modules/operator/schema";
import { receteKalemleri, receteler } from "@/modules/receteler/schema";
import {
  satisSiparisleri,
  siparisKalemleri,
} from "@/modules/satis_siparisleri/schema";
import { urunler } from "@/modules/urunler/schema";
import { getVardiyaAnalizi } from "@/modules/vardiya_analizi/service";

import { uretimEmirleri, uretimEmriOperasyonlari, uretimEmriSiparisKalemleri } from "../schema";
import { repoGetKalemUretilenMiktarlari, reconcileKalemUretimDurum } from '@/modules/satis_siparisleri/repository';
import { tryMontajForUretimEmri } from "../service";

const runIntegration = process.env.RUN_DB_INTEGRATION === "1";
const describeIntegration = runIntegration ? describe : describe.skip;

const ids = {
  musteri: "it-mt-mus-0001-00000000000001",
  siparis: "it-mt-sip-0001-00000000000001",
  siparisKalem: "it-mt-kal-0001-00000000000001",
  asil: "it-mt-asil-001-00000000000001",
  oymSag: "it-mt-oym-sag-00000000000001",
  oymSol: "it-mt-oym-sol-00000000000001",
  hammaddeAmbalaj: "it-mt-hm-ambalaj-000000000001",
  yarimamulAmbalaj: "it-mt-ym-ambalaj-000000000001",
  receteAsil: "it-mt-rec-asil-00000000000001",
  kalemSag: "it-mt-rk-sag-000000000000001",
  kalemSol: "it-mt-rk-sol-000000000000001",
  kalemAmbalaj: "it-mt-rk-ambalaj-0000000001",
  kalemYarimamulAmbalaj: "it-mt-rk-ym-ambalaj-0001",
  uretimSag: "it-mt-ue-sag-000000000000001",
  uretimSol: "it-mt-ue-sol-000000000000001",
  makine: "it-mt-makine-000000000000001",
  vardiya: "it-mt-vardiya-0000000000001",
  opBaski: "it-mt-op-baski-0000000000001",
  opMontaj: "it-mt-op-montaj-000000000001",
  kayitBaski: "it-mt-kayit-baski-00000000001",
  kayitMontaj: "it-mt-kayit-montaj-000000001",
} as const;

async function cleanup() {
  await db.delete(durusKayitlari).where(eq(durusKayitlari.makine_id,ids.makine));
  await db.delete(makineKuyrugu).where(eq(makineKuyrugu.makine_id,ids.makine));
  await db.delete(operatorGunlukKayitlari).where(inArray(operatorGunlukKayitlari.uretim_emri_id,[ids.uretimSag,ids.uretimSol]));
  await db.delete(vardiyaKayitlari).where(eq(vardiyaKayitlari.makine_id,ids.makine));
  await db.execute(sql`DELETE FROM makine_takvimleri WHERE makine_id=${ids.makine}`);
  await db.delete(vardiyalar).where(eq(vardiyalar.id,ids.vardiya));
  await db.delete(durusNedenleri).where(eq(durusNedenleri.id,ids.vardiya));
  await db.delete(operatorGunlukKayitlari).where(
    inArray(operatorGunlukKayitlari.id, [ids.kayitBaski, ids.kayitMontaj]),
  );
  await db.delete(vardiyaKayitlari).where(eq(vardiyaKayitlari.id, ids.vardiya));
  await db.delete(hareketler).where(inArray(hareketler.referans_id, [ids.uretimSag, ids.uretimSol]));
  await db.delete(uretimEmriOperasyonlari).where(
    inArray(uretimEmriOperasyonlari.id, [ids.opBaski, ids.opMontaj]),
  );
  await db.delete(uretimEmriSiparisKalemleri).where(
    inArray(uretimEmriSiparisKalemleri.uretim_emri_id, [ids.uretimSag, ids.uretimSol]),
  );
  await db.delete(uretimEmirleri).where(inArray(uretimEmirleri.id, [ids.uretimSag, ids.uretimSol]));
  await db.delete(siparisKalemleri).where(eq(siparisKalemleri.id, ids.siparisKalem));
  await db.delete(satisSiparisleri).where(eq(satisSiparisleri.id, ids.siparis));
  await db.delete(receteKalemleri).where(eq(receteKalemleri.recete_id, ids.receteAsil));
  await db.delete(receteler).where(eq(receteler.id, ids.receteAsil));
  await db.delete(urunler).where(inArray(urunler.id, [ids.asil, ids.oymSag, ids.oymSol, ids.hammaddeAmbalaj, ids.yarimamulAmbalaj]));
  await db.delete(musteriler).where(eq(musteriler.id, ids.musteri));
  await db.delete(makineler).where(eq(makineler.id, ids.makine));
}

async function seedWithStocks(opts: {
  sagStok: string;
  solStok: string;
  sagStokTakipAktif?: 0 | 1;
  solStokTakipAktif?: 0 | 1;
  ambalaj?: {
    stok: string;
    stokTakipAktif: 0 | 1;
  };
  yarimamulAmbalaj?: {
    stok: string;
    stokTakipAktif: 0 | 1;
  };
}) {
  await db.insert(musteriler).values({
    id: ids.musteri,
    tur: "musteri",
    kod: "IT-MT-MUS",
    ad: "IT Montaj Musteri",
    iskonto: "0.00",
  });

  await db.insert(urunler).values([
    {
      id: ids.asil,
      kategori: "urun",
      tedarik_tipi: "uretim",
      kod: "IT-MT-ASIL",
      ad: "IT Montaj Ana Urun",
      birim: "adet",
      stok: "0.0000", // başlangıç 0
      kritik_stok: "0.0000",
      kdv_orani: "20.00",
      operasyon_tipi: "cift_tarafli",
    },
    {
      id: ids.oymSag,
      kategori: "operasyonel_ym",
      tedarik_tipi: "uretim",
      kod: "IT-MT-OYM-SAG",
      ad: "IT Montaj OYM Sag",
      birim: "adet",
      stok: opts.sagStok,
      kritik_stok: "0.0000",
      stok_takip_aktif: opts.sagStokTakipAktif ?? 1,
      kdv_orani: "20.00",
    },
    {
      id: ids.oymSol,
      kategori: "operasyonel_ym",
      tedarik_tipi: "uretim",
      kod: "IT-MT-OYM-SOL",
      ad: "IT Montaj OYM Sol",
      birim: "adet",
      stok: opts.solStok,
      kritik_stok: "0.0000",
      stok_takip_aktif: opts.solStokTakipAktif ?? 1,
      kdv_orani: "20.00",
    },
    ...(opts.ambalaj ? [{
      id: ids.hammaddeAmbalaj,
      kategori: "hammadde",
      tedarik_tipi: "satinalma",
      kod: "IT-MT-HM-AMB",
      ad: "IT Montaj Ambalaj",
      birim: "adet",
      stok: opts.ambalaj.stok,
      kritik_stok: "0.0000",
      stok_takip_aktif: opts.ambalaj.stokTakipAktif,
      kdv_orani: "20.00",
    }] : []),
    ...(opts.yarimamulAmbalaj ? [{
      id: ids.yarimamulAmbalaj,
      kategori: "yarimamul",
      tedarik_tipi: "satinalma",
      kod: "IT-MT-YM-AMB",
      ad: "IT Montaj Yarımamul Ambalaj",
      birim: "adet",
      stok: opts.yarimamulAmbalaj.stok,
      kritik_stok: "0.0000",
      stok_takip_aktif: opts.yarimamulAmbalaj.stokTakipAktif,
      kdv_orani: "20.00",
    }] : []),
  ]);

  await db.insert(receteler).values({
    id: ids.receteAsil,
    kod: "IT-MT-REC-ASIL",
    ad: "IT Montaj Recete",
    urun_id: ids.asil,
    hedef_miktar: "1.0000",
    is_active: 1,
  });

  await db.insert(receteKalemleri).values([
    { id: ids.kalemSag, recete_id: ids.receteAsil, urun_id: ids.oymSag, miktar: "1.0000", fire_orani: "0.00", sira: 1 },
    { id: ids.kalemSol, recete_id: ids.receteAsil, urun_id: ids.oymSol, miktar: "2.0000", fire_orani: "0.00", sira: 2 },
    ...(opts.ambalaj ? [
      { id: ids.kalemAmbalaj, recete_id: ids.receteAsil, urun_id: ids.hammaddeAmbalaj, miktar: "3.0000", fire_orani: "0.00", sira: 3 },
    ] : []),
    ...(opts.yarimamulAmbalaj ? [
      { id: ids.kalemYarimamulAmbalaj, recete_id: ids.receteAsil, urun_id: ids.yarimamulAmbalaj, miktar: "0.5000", fire_orani: "0.00", sira: 4 },
    ] : []),
  ]);

  await db.insert(satisSiparisleri).values({
    id: ids.siparis,
    siparis_no: "IT-MT-001",
    musteri_id: ids.musteri,
    siparis_tarihi: new Date("2026-04-30"),
    termin_tarihi: new Date("2026-05-05"),
    durum: "onaylandi",
  });

  await db.insert(siparisKalemleri).values({
    id: ids.siparisKalem,
    siparis_id: ids.siparis,
    urun_id: ids.asil,
    miktar: "10.0000",
    birim_fiyat: "100.00",
    sira: 1,
  });

  // İki üretim emri (sol = montaj tarafı, montaj fonksiyonu sol emri için çağrılır)
  await db.insert(uretimEmirleri).values([
    {
      id: ids.uretimSag,
      emir_no: "UE-IT-MT-SAG",
      urun_id: ids.oymSag,
      mamul_urun_id: ids.asil,
      taraf: "sag",
      planlanan_miktar: "10.0000",
      uretilen_miktar: "10.0000",
      durum: "tamamlandi",
    },
    {
      id: ids.uretimSol,
      emir_no: "UE-IT-MT-SOL",
      urun_id: ids.oymSol,
      mamul_urun_id: ids.asil,
      taraf: "sol",
      planlanan_miktar: "20.0000",
      uretilen_miktar: "20.0000",
      durum: "yapiliyor", // montaj bekliyor / yapiliyor durumunda
    },
  ]);

  await db.insert(uretimEmriSiparisKalemleri).values([
    { id: randomUUID(), uretim_emri_id: ids.uretimSag, siparis_kalem_id: ids.siparisKalem, miktar: "10.0000" },
    { id: randomUUID(), uretim_emri_id: ids.uretimSol, siparis_kalem_id: ids.siparisKalem, miktar: "0.0000" },
  ]);
}

async function getStokAndDurum() {
  const [asil] = await db.select({ stok: urunler.stok }).from(urunler).where(eq(urunler.id, ids.asil)).limit(1);
  const [sag] = await db.select({ stok: urunler.stok }).from(urunler).where(eq(urunler.id, ids.oymSag)).limit(1);
  const [sol] = await db.select({ stok: urunler.stok }).from(urunler).where(eq(urunler.id, ids.oymSol)).limit(1);
  const [emirSol] = await db.select({ durum: uretimEmirleri.durum }).from(uretimEmirleri).where(eq(uretimEmirleri.id, ids.uretimSol)).limit(1);
  return {
    asilStok: Number(asil?.stok ?? 0),
    sagStok: Number(sag?.stok ?? 0),
    solStok: Number(sol?.stok ?? 0),
    emirDurum: emirSol?.durum ?? null,
  };
}

async function seedRecorded() {
 if(process.env.DB_PORT!=='33079'||!process.env.DB_NAME?.endsWith('_test'))throw Error('Requires isolated DB');
 await seedWithStocks({sagStok:'30',solStok:'40',yarimamulAmbalaj:{stok:'0',stokTakipAktif:0}});
 await db.insert(makineler).values({id:ids.makine,kod:'TEST-RECORDED',ad:'Recorded assembly'});
 await db.insert(vardiyalar).values({id:ids.vardiya,ad:'Recorded all day',baslangic_saati:'00:00',bitis_saati:'00:00'});
 await db.insert(durusNedenleri).values({id:ids.vardiya,kod:'TEST-RECORDED',ad:'Pause'});
 await db.execute(sql`INSERT INTO makine_takvimleri (id,makine_id,gecerli_baslangic,haftalik) VALUES (${ids.makine},${ids.makine},'2000-01-01',JSON_OBJECT('days',JSON_ARRAY(JSON_ARRAY(${ids.vardiya}),JSON_ARRAY(${ids.vardiya}),JSON_ARRAY(${ids.vardiya}),JSON_ARRAY(${ids.vardiya}),JSON_ARRAY(${ids.vardiya}),JSON_ARRAY(${ids.vardiya}),JSON_ARRAY(${ids.vardiya}))))`);
 await db.insert(uretimEmriOperasyonlari).values({id:ids.opMontaj,uretim_emri_id:ids.uretimSol,sira:1,operasyon_adi:'Recorded assembly',makine_id:ids.makine,planlanan_miktar:'10',uretilen_miktar:'0',montaj:1,durum:'bekliyor'});
 await db.insert(makineKuyrugu).values({id:ids.makine,makine_id:ids.makine,uretim_emri_id:ids.uretimSol,emir_operasyon_id:ids.opMontaj,sira:1});
 await db.update(uretimEmirleri).set({uretilen_miktar:'0',durum:'planlandi'}).where(eq(uretimEmirleri.id,ids.uretimSol));
 await db.update(siparisKalemleri).set({uretim_durumu:'makineye_atandi'}).where(eq(siparisKalemleri.id,ids.siparisKalem));
 await repoUretimBaslat({makineKuyrukId:ids.makine},null);
}
describeIntegration("tryMontajForUretimEmri — montaj akışı", () => {
  it('3B32: daily production immediately posts finished goods and recipe components; zero-increment finish and retry do not duplicate',async()=>{
    await seedRecorded();
    await repoGunlukUretimGir({makineId:ids.makine,uretilenMiktar:6,fireMiktar:0,birimTipi:'takim'},null);
    expect((await getStokAndDurum()).asilStok).toBe(6);
    const moveCount=(await db.select().from(hareketler)).length;await repoGunlukUretimGir({makineId:ids.makine,uretilenMiktar:6,fireMiktar:0,birimTipi:'takim'},null);expect((await db.select().from(hareketler)).length).toBe(moveCount);
    const entry=await repoGunlukUretimGir({makineId:ids.makine,uretilenMiktar:4,fireMiktar:0,birimTipi:'takim'},null);
    const before=await getStokAndDurum();expect(before.asilStok).toBe(10);expect(before.sagStok).toBe(20);expect(before.solStok).toBe(30);
    await repoUretimBitir({makineKuyrukId:ids.makine,uretilenMiktar:0,fireMiktar:0,birimTipi:'takim'},null);
    expect((await getStokAndDurum()).asilStok).toBe(10);
    const count=(await db.select().from(hareketler)).length;
    await Promise.all([syncRecordedAssembly(ids.uretimSol),syncRecordedAssembly(ids.uretimSol)]);
    expect((await db.select().from(hareketler)).length).toBe(count);
    await repoUpdateGunlukUretimKaydi(entry.id,{ekUretimMiktari:2,netMiktar:2},null);
    const after=await getStokAndDurum();expect(after.asilStok).toBe(8);expect(after.sagStok).toBe(22);expect(after.solStok).toBe(32);
    expect((await repoGetKalemUretilenMiktarlari(ids.siparis)).get(ids.siparisKalem)).toBe(8);
    const corrected=(await db.select().from(hareketler)).length;
    await repoUpdateGunlukUretimKaydi(entry.id,{ekUretimMiktari:2,netMiktar:2},null);expect((await db.select().from(hareketler)).length).toBe(corrected);
  });
  it('3B32: correction rolls back journal, operation and all stocks if finished stock has already shipped',async()=>{
    await seedRecorded();const entry=await repoGunlukUretimGir({makineId:ids.makine,uretilenMiktar:10,fireMiktar:0,birimTipi:'takim'},null);
    await db.update(urunler).set({stok:'1'}).where(eq(urunler.id,ids.asil));
    const before=await getStokAndDurum();const count=(await db.select().from(hareketler)).length;
    await expect(repoUpdateGunlukUretimKaydi(entry.id,{netMiktar:0,ekUretimMiktari:0},null)).rejects.toThrow('montaj_geri_alma_mamul_stogu_yetersiz');
    expect(await getStokAndDurum()).toEqual(before);expect((await db.select().from(hareketler)).length).toBe(count);
    expect(Number((await db.select().from(operatorGunlukKayitlari).where(eq(operatorGunlukKayitlari.id,entry.id)))[0].net_miktar)).toBe(10);
  });
  it('3B32: pause/resume and reopening a real completion preserve assembly; zero wrong start remains reversible',async()=>{
    await seedRecorded();await repoGunlukUretimGir({makineId:ids.makine,uretilenMiktar:10,fireMiktar:0,birimTipi:'takim'},null);
    const before=await getStokAndDurum();await repoDuraklat({makineKuyrukId:ids.makine,durusNedeniId:ids.vardiya,neden:'Test pause'},null);await repoDevamEt({makineKuyrukId:ids.makine,fireMiktar:0,birimTipi:'takim'},null);
    expect((await getStokAndDurum()).asilStok).toBe(before.asilStok);
    await repoUretimBitir({makineKuyrukId:ids.makine,uretilenMiktar:0,fireMiktar:0,birimTipi:'takim'},null);
    await repoGeriAl({makineKuyrukId:ids.makine,neden:'Reopen actual completion'},null);
    expect((await getStokAndDurum()).asilStok).toBe(10);
  });

  afterAll(async () => {
  });

  beforeEach(async () => {
    await cleanup();
  });

  afterEach(async () => {
    await cleanup();
  });

  it("624: compensated assembly is removed from order production totals", async () => {
    await seedWithStocks({ sagStok: "10.0000", solStok: "20.0000" });
    await tryMontajForUretimEmri(ids.uretimSol);
    expect((await repoGetKalemUretilenMiktarlari(ids.siparis)).get(ids.siparisKalem)).toBe(10);
    await db.insert(hareketler).values({ id:randomUUID(),urun_id:ids.asil,hareket_tipi:'cikis',referans_tipi:'operator_geri_al',referans_id:ids.uretimSol,miktar:'10' });
    expect((await repoGetKalemUretilenMiktarlari(ids.siparis)).get(ids.siparisKalem)).toBe(0);
    expect(await reconcileKalemUretimDurum(ids.siparisKalem)).not.toBe('uretim_tamamlandi');
  });

  it("624: montaj caller transaction rollback restores stock, movements and order", async () => {
    await seedWithStocks({ sagStok: "10.0000", solStok: "20.0000" });
    const before = await getStokAndDurum();
    await expect(db.transaction(async tx => {
      const result = await tryMontajForUretimEmri(ids.uretimSol, null, tx);
      expect(result?.uretilenMiktar).toBe(10);
      throw new Error('rollback-624');
    })).rejects.toThrow('rollback-624');
    expect(await getStokAndDurum()).toEqual(before);
    expect(await db.select().from(hareketler).where(eq(hareketler.referans_id, ids.uretimSol))).toHaveLength(0);
  });

  it("yeterli stokla montaj: asıl ürün stoğu artar, OYM stokları düşer, hareketler yazılır, emir tamamlanır", async () => {
    // Setup: sağ stoğu 10, sol stoğu 20 (her ikisi de yeterli)
    await seedWithStocks({ sagStok: "10.0000", solStok: "20.0000" });

    const sonuc = await tryMontajForUretimEmri(ids.uretimSol);
    expect(sonuc).not.toBeNull();
    expect(sonuc!.basarili).toBe(true);
    expect(sonuc!.uretilenMiktar).toBe(10);
    expect(sonuc!.urunId).toBe(ids.asil);

    const after = await getStokAndDurum();
    expect(after.asilStok).toBe(10); // 0 + 10
    expect(after.sagStok).toBe(0); // 10 - (1 * 10)
    expect(after.solStok).toBe(0); // 20 - (2 * 10)
    expect(after.emirDurum).toBe("tamamlandi");

    const hareketRows = await db
      .select({
        urun_id: hareketler.urun_id,
        hareket_tipi: hareketler.hareket_tipi,
        referans_tipi: hareketler.referans_tipi,
        miktar: hareketler.miktar,
      })
      .from(hareketler)
      .where(eq(hareketler.referans_id, ids.uretimSol));

    // 1 asıl ürün giriş + 1 sağ OYM çıkış + 1 sol OYM çıkış = 3 kayıt
    expect(hareketRows).toHaveLength(3);

    const girisHareket = hareketRows.find((h) => h.hareket_tipi === "giris");
    expect(girisHareket).toBeDefined();
    expect(girisHareket!.urun_id).toBe(ids.asil);
    expect(girisHareket!.referans_tipi).toBe("montaj");
    expect(Number(girisHareket!.miktar)).toBe(10);

    const cikisHareketler = hareketRows.filter((h) => h.hareket_tipi === "cikis");
    expect(cikisHareketler).toHaveLength(2);
    const sagCikis = cikisHareketler.find((h) => h.urun_id === ids.oymSag);
    const solCikis = cikisHareketler.find((h) => h.urun_id === ids.oymSol);
    expect(Number(sagCikis!.miktar)).toBe(10);
    expect(Number(solCikis!.miktar)).toBe(20);
  });

  it("kısmi stok (achievable): eldeki taraflarla yapılabilecek tam takım kadar montajlar", async () => {
    // Sağ 5 (per_unit 1 → 5 takım), sol 20 (per_unit 2 → 10 takım). Sipariş 10.
    // Achievable = min(10, 5, 10) = 5 → 5 takım montajlanır, kalan stok düşer.
    await seedWithStocks({ sagStok: "5.0000", solStok: "20.0000" });

    const sonuc = await tryMontajForUretimEmri(ids.uretimSol);
    expect(sonuc).not.toBeNull();
    expect(sonuc!.basarili).toBe(true);
    expect(sonuc!.uretilenMiktar).toBe(5);
    expect(sonuc!.urunId).toBe(ids.asil);

    const after = await getStokAndDurum();
    expect(after.asilStok).toBe(5); // 0 + 5
    expect(after.sagStok).toBe(0); // 5 - (1 * 5)
    expect(after.solStok).toBe(10); // 20 - (2 * 5)
    // Bu testte operasyon seed edilmedi → bekleyen operasyon yok → tüm üretim bitti sayılır → tamamlandi
    expect(after.emirDurum).toBe("tamamlandi");

    const hareketRows = await db
      .select({ urun_id: hareketler.urun_id, hareket_tipi: hareketler.hareket_tipi, miktar: hareketler.miktar })
      .from(hareketler)
      .where(eq(hareketler.referans_id, ids.uretimSol));
    expect(hareketRows).toHaveLength(3);
    const giris = hareketRows.find((h) => h.hareket_tipi === "giris");
    expect(giris!.urun_id).toBe(ids.asil);
    expect(Number(giris!.miktar)).toBe(5);
    const sagCikis = hareketRows.find((h) => h.hareket_tipi === "cikis" && h.urun_id === ids.oymSag);
    const solCikis = hareketRows.find((h) => h.hareket_tipi === "cikis" && h.urun_id === ids.oymSol);
    expect(Number(sagCikis!.miktar)).toBe(5);
    expect(Number(solCikis!.miktar)).toBe(10);
  });

  it("hiç tam takım yapılamıyor (sağ=0): tryMontaj false, emir 'montaj_bekliyor', stoklar dokunulmaz", async () => {
    // Sağ stok 0 (takip aktif) → montajMiktar 0 → montaj yapılmaz.
    await seedWithStocks({ sagStok: "0.0000", solStok: "20.0000" });

    const sonuc = await tryMontajForUretimEmri(ids.uretimSol);
    expect(sonuc).not.toBeNull();
    expect(sonuc!.basarili).toBe(false);
    if (!sonuc!.basarili) {
      expect(sonuc!.eksikYariMamuller.length).toBeGreaterThan(0);
      const eksikSag = sonuc!.eksikYariMamuller.find((e) => e.urunId === ids.oymSag);
      expect(eksikSag).toBeDefined();
      expect(eksikSag!.gerekli).toBe(10);
      expect(eksikSag!.mevcut).toBe(0);
    }

    const after = await getStokAndDurum();
    // Stoklar değişmemiş olmalı
    expect(after.asilStok).toBe(0);
    expect(after.sagStok).toBe(0);
    expect(after.solStok).toBe(20);
    expect(after.emirDurum).toBe("montaj_bekliyor");

    // hareketler tablosuna kayıt yazılmamış olmalı
    const hareketRows = await db
      .select({ id: hareketler.id })
      .from(hareketler)
      .where(eq(hareketler.referans_id, ids.uretimSol));
    expect(hareketRows).toHaveLength(0);
  });

  it("stok takibi kapalı OYM ve hammadde yeterlilikten muaftır ama montaj hareketi oluşturur", async () => {
    await seedWithStocks({
      sagStok: "0.0000",
      solStok: "20.0000",
      sagStokTakipAktif: 0,
      ambalaj: {
        stok: "0.0000",
        stokTakipAktif: 0,
      },
    });

    const sonuc = await tryMontajForUretimEmri(ids.uretimSol);
    expect(sonuc).not.toBeNull();
    expect(sonuc!.basarili).toBe(true);
    expect(sonuc!.uretilenMiktar).toBe(10);

    const stokRows = await db
      .select({ id: urunler.id, stok: urunler.stok })
      .from(urunler)
      .where(inArray(urunler.id, [ids.asil, ids.oymSag, ids.oymSol, ids.hammaddeAmbalaj]));
    const stokById = new Map(stokRows.map((row) => [row.id, Number(row.stok)]));
    expect(stokById.get(ids.asil)).toBe(10);
    expect(stokById.get(ids.oymSag)).toBe(0);
    expect(stokById.get(ids.oymSol)).toBe(0);
    expect(stokById.get(ids.hammaddeAmbalaj)).toBe(0);

    const hareketRows = await db
      .select({
        urun_id: hareketler.urun_id,
        hareket_tipi: hareketler.hareket_tipi,
        miktar: hareketler.miktar,
      })
      .from(hareketler)
      .where(eq(hareketler.referans_id, ids.uretimSol));

    expect(hareketRows.map((row) => ({
      urunId: row.urun_id,
      hareketTipi: row.hareket_tipi,
      miktar: Number(row.miktar),
    })).sort((a, b) => a.urunId.localeCompare(b.urunId))).toEqual([
      { urunId: ids.asil, hareketTipi: "giris", miktar: 10 },
      { urunId: ids.hammaddeAmbalaj, hareketTipi: "cikis", miktar: 30 },
      { urunId: ids.oymSag, hareketTipi: "cikis", miktar: 10 },
      { urunId: ids.oymSol, hareketTipi: "cikis", miktar: 20 },
    ].sort((a, b) => a.urunId.localeCompare(b.urunId)));
  });

  it("ambalaj yarimamulu montajda TUKETILIR ama montaj miktarini KISITLAMAZ (yetersizse eksiye düşer)", async () => {
    // Ambalaj stok=4, per_unit=0.5 → 10 takım için 5 gerekir (yetersiz). Ancak ambalaj
    // gate DEĞİL: montaj taraflarla sınırlı = min(10, sağ 10, sol 10) = 10. Ambalaj 5
    // tüketilir ve -1'e düşer. (Gerçek sistemde ambalaj kalemleri çoğunlukla negatif
    // stokta; gate'e alınsa montaj tümüyle bloke olurdu — YN-V13 review.)
    await seedWithStocks({
      sagStok: "10.0000",
      solStok: "20.0000",
      yarimamulAmbalaj: {
        stok: "4.0000",
        stokTakipAktif: 1,
      },
    });

    const sonuc = await tryMontajForUretimEmri(ids.uretimSol);
    expect(sonuc).not.toBeNull();
    expect(sonuc!.basarili).toBe(true);
    expect(sonuc!.uretilenMiktar).toBe(10);

    const stokRows = await db
      .select({ id: urunler.id, stok: urunler.stok })
      .from(urunler)
      .where(inArray(urunler.id, [ids.asil, ids.oymSag, ids.oymSol, ids.yarimamulAmbalaj]));
    const stokById = new Map(stokRows.map((row) => [row.id, Number(row.stok)]));
    expect(stokById.get(ids.asil)).toBe(10); // 0 + 10
    expect(stokById.get(ids.oymSag)).toBe(0); // 10 - (1 * 10)
    expect(stokById.get(ids.oymSol)).toBe(0); // 20 - (2 * 10)
    expect(stokById.get(ids.yarimamulAmbalaj)).toBe(-1); // 4 - (0.5 * 10) — tüketildi, eksiye düştü

    const hareketRows = await db
      .select({ urun_id: hareketler.urun_id, hareket_tipi: hareketler.hareket_tipi, miktar: hareketler.miktar })
      .from(hareketler)
      .where(eq(hareketler.referans_id, ids.uretimSol));

    const ambalajCikis = hareketRows.find((row) => row.hareket_tipi === "cikis" && row.urun_id === ids.yarimamulAmbalaj);
    expect(ambalajCikis).toBeDefined();
    expect(Number(ambalajCikis!.miktar)).toBe(5); // 0.5 * 10
  });

  it("vardiya analizinde montaj net toplama dahildir ama operasyon kırılımına/OEE'ye karışmaz", async () => {
    await seedWithStocks({ sagStok: "10.0000", solStok: "20.0000" });
    await tryMontajForUretimEmri(ids.uretimSol);

    const [girisHareket] = await db
      .select({ referans_tipi: hareketler.referans_tipi, urun_id: hareketler.urun_id })
      .from(hareketler)
      .where(and(eq(hareketler.referans_id, ids.uretimSol), eq(hareketler.hareket_tipi, "giris")))
      .limit(1);

    expect(girisHareket?.referans_tipi).toBe("montaj");
    expect(girisHareket?.urun_id).toBe(ids.asil);

    await db.insert(makineler).values({
      id: ids.makine,
      kod: "IT-MT-MAK",
      ad: "IT Montaj Analiz Makinesi",
      durum: "aktif",
      is_active: 1,
    });

    await db.insert(uretimEmriOperasyonlari).values([
      {
        id: ids.opBaski,
        uretim_emri_id: ids.uretimSol,
        sira: 1,
        operasyon_adi: "Baski",
        makine_id: ids.makine,
        planlanan_miktar: "20.0000",
        montaj: 0,
        durum: "tamamlandi",
      },
      {
        id: ids.opMontaj,
        uretim_emri_id: ids.uretimSol,
        sira: 2,
        operasyon_adi: "Montaj",
        makine_id: ids.makine,
        planlanan_miktar: "20.0000",
        montaj: 1,
        durum: "tamamlandi",
      },
    ]);

    await db.insert(vardiyaKayitlari).values({
      id: ids.vardiya,
      makine_id: ids.makine,
      vardiya_tipi: "gunduz",
      baslangic: new Date("2026-04-30T07:30:00"),
      bitis: new Date("2026-04-30T19:30:00"),
    });

    await db.insert(operatorGunlukKayitlari).values([
      {
        id: ids.kayitBaski,
        uretim_emri_id: ids.uretimSol,
        makine_id: ids.makine,
        emir_operasyon_id: ids.opBaski,
        vardiya_kayit_id: ids.vardiya,
        gunluk_durum: "tamamlandi",
        ek_uretim_miktari: "8.0000",
        fire_miktari: "1.0000",
        net_miktar: "7.0000",
        kayit_tarihi: new Date("2026-04-30T10:00:00"),
      },
      {
        id: ids.kayitMontaj,
        uretim_emri_id: ids.uretimSol,
        makine_id: ids.makine,
        emir_operasyon_id: ids.opMontaj,
        vardiya_kayit_id: ids.vardiya,
        gunluk_durum: "tamamlandi",
        ek_uretim_miktari: "99.0000",
        fire_miktari: "0.0000",
        net_miktar: "99.0000",
        kayit_tarihi: new Date("2026-04-30T11:00:00"),
      },
    ]);

    const analiz = await getVardiyaAnalizi({ tarih: "2026-04-30", makineId: ids.makine });

    // V14: montaj net üretime DAHİL (7 baskı + 99 montaj = 106), ancak
    // verimlilik/OEE ve operasyon kırılımı montajı ayrı tutar.
    expect(analiz.ozet.toplamUretim).toBe(106);
    expect(analiz.vardiyalar).toHaveLength(1);
    expect(analiz.vardiyalar[0].uretim.toplamMiktar).toBe(106);
    expect(analiz.vardiyalar[0].uretim.fireToplam).toBe(1);
    expect(analiz.makineler[0].toplamUretim).toBe(106);
    // Montaj net toplama dahil olsa da operasyon kırılımına (baskı OEE) karışmaz.
    expect(analiz.vardiyalar[0].uretim.operasyonKirilimi).toEqual([
      expect.objectContaining({ operasyonId: ids.opBaski, operasyonAdi: "Baski", miktar: 7 }),
    ]);
    expect(analiz.vardiyalar[0].uretim.operasyonKirilimi).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ operasyonId: ids.opMontaj })]),
    );
  });
});
