import { afterAll, expect, setSystemTime, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';

import { db, pool } from '@/db/client';
import { hareketler } from '@/modules/hareketler/schema';
import { makineler, makineKuyrugu } from '@/modules/makine_havuzu/schema';
import { receteKalemleri, receteler } from '@/modules/receteler/schema';
import { vardiyalar } from '@/modules/tanimlar/schema';
import { uretimEmirleri } from '@/modules/uretim_emirleri/schema';
import { urunler } from '@/modules/urunler/schema';
import { repoEkstruzyonBaslat, repoEkstruzyonDurum, repoEkstruzyonDurdur } from '../ekstruzyon-repository';
import { ekstruzyonUretimleri } from '../ekstruzyon-schema';
import { buildLegacyShiftWindows, dailyShiftOptions, repoGetAcikVardiyalar, repoGunlukUretimGir } from '../repository';
import { operatorGunlukKayitlari, vardiyaKayitlari } from '../schema';

const integration = process.env.RUN_DB_INTEGRATION === '1' ? test : test.skip;

test('19:26 TRT has both the current daytime shift and the previous night with separate keys', () => {
  const now = new Date('2026-12-07T16:26:00Z');
  const windows = buildLegacyShiftWindows(now, [
    { vardiyaTipi: 'gunduz', ad: 'Gündüz', baslangicSaati: '07:30', bitisSaati: '19:30' },
    { vardiyaTipi: 'gece', ad: 'Gece', baslangicSaati: '19:30', bitisSaati: '07:30' },
  ], 3);
  const day = dailyShiftOptions(windows, [], now);
  const [gunduz, gece] = day;
  expect(gunduz.baslangic.toISOString()).toBe('2026-12-07T04:30:00.000Z');
  expect(gunduz.planlananBitis?.toISOString()).toBe('2026-12-07T16:30:00.000Z');
  expect(gunduz.bitis).toBeNull();
  expect(gece.baslangic.toISOString()).toBe('2026-12-06T16:30:00.000Z');
  expect(gece.bitis?.toISOString()).toBe('2026-12-07T04:30:00.000Z');
  expect(dailyShiftOptions(windows, [{ ...gunduz, id: 'existing' }], now).slice(0, 2).map((shift) => shift.id))
    .toEqual(['existing', gece.id]);
});

integration('daily production stores the selected day shift and leaves the prior night distinct', async () => {
  const [machine, product, order, queue, day, night] = Array.from({ length: 6 }, () => randomUUID());
  const now = new Date('2026-12-07T16:26:00Z');
  try {
    await db.insert(makineler).values({ id: machine, kod: 'IT-FC239627', ad: 'Vardiya deneme makinesi' });
    await db.execute(sql`INSERT INTO makine_takvimleri (id, makine_id, gecerli_baslangic, haftalik) VALUES
      (${randomUUID()}, ${machine}, '2000-01-01', '{"legacy24":true}')`);
    await db.insert(vardiyalar).values([
      { id: day, ad: 'Gündüz Vardiyası', baslangic_saati: '07:30', bitis_saati: '19:30' },
      { id: night, ad: 'Gece Vardiyası', baslangic_saati: '19:30', bitis_saati: '07:30' },
    ]);
    const result = (await repoGetAcikVardiyalar(now)).find((item) => item.makineId === machine);
    const [dayShift, nightShift] = result!.gunlukVardiyalar;
    expect(dayShift.planliCalisma).toBe(true);
    expect(dayShift.id).toStartWith('virtual:gunduz:');
    expect(nightShift.id).toStartWith('virtual:gece:');

    await db.insert(urunler).values({ id: product, kod: 'IT-VARDIYA-URUN', ad: 'Vardiya test ürünü', birim: 'adet' });
    await db.insert(uretimEmirleri).values({
      id: order, emir_no: 'IT-VARDIYA-EMIR', urun_id: product, mamul_urun_id: product,
      planlanan_miktar: '100', durum: 'uretimde',
    });
    await db.insert(makineKuyrugu).values({
      id: queue, makine_id: machine, uretim_emri_id: order, durum: 'calisiyor',
      gercek_baslangic: new Date('2026-12-07T08:00:00Z'),
    });

    setSystemTime(now);
    await repoGunlukUretimGir({
      makineId: machine, vardiyaKayitId: dayShift.id, uretilenMiktar: 5, fireMiktar: 0, birimTipi: 'adet',
    }, null);
    const [record] = await db.select().from(operatorGunlukKayitlari).where(eq(operatorGunlukKayitlari.makine_id, machine));
    const [shift] = await db.select().from(vardiyaKayitlari).where(eq(vardiyaKayitlari.makine_id, machine));
    expect(record.vardiya_kayit_id).toBe(shift.id);
    expect(new Date(record.kayit_tarihi).toISOString()).toBe(now.toISOString());
    expect(new Date(shift.baslangic).toISOString()).toBe('2026-12-07T04:30:00.000Z');

    // Vardiya değişiminde gece kaydı giriş payı için açık kalır; yeni gündüz seçilince planlanan saatinde kapanır.
    const morning = new Date('2026-12-08T05:00:00Z');
    setSystemTime(morning);
    await db.update(vardiyaKayitlari).set({ bitis: new Date('2026-12-07T16:30:00Z') }).where(eq(vardiyaKayitlari.id, shift.id));
    const openNight = randomUUID();
    await db.insert(vardiyaKayitlari).values({
      id: openNight, makine_id: machine, vardiya_tipi: 'gece', baslangic: new Date('2026-12-07T16:30:00Z'),
    });
    const options = (await repoGetAcikVardiyalar(morning)).find((item) => item.makineId === machine)!.sonVardiyalar;
    expect(options).toHaveLength(5);
    expect(options.map((item) => item.devamEdiyor)).toEqual([true, false, false, false, false]);
    expect(options[1].id).toBe(openNight);
    await repoGunlukUretimGir({
      makineId: machine, vardiyaKayitId: options[0].id, uretilenMiktar: 7, fireMiktar: 0, birimTipi: 'adet',
    }, null);
    const [closed] = await db.select().from(vardiyaKayitlari).where(eq(vardiyaKayitlari.id, openNight));
    expect(new Date(closed.bitis!).toISOString()).toBe('2026-12-08T04:30:00.000Z');
  } finally {
    setSystemTime();
    await db.delete(operatorGunlukKayitlari).where(eq(operatorGunlukKayitlari.makine_id, machine));
    await db.delete(vardiyaKayitlari).where(eq(vardiyaKayitlari.makine_id, machine));
    await db.delete(hareketler).where(eq(hareketler.urun_id, product));
    await db.delete(makineKuyrugu).where(eq(makineKuyrugu.id, queue));
    await db.delete(uretimEmirleri).where(eq(uretimEmirleri.id, order));
    await db.delete(urunler).where(eq(urunler.id, product));
    await db.execute(sql`DELETE FROM makine_takvimleri WHERE makine_id=${machine}`);
    await db.delete(makineler).where(eq(makineler.id, machine));
    await db.delete(vardiyalar).where(inArray(vardiyalar.id, [day, night]));
  }
});

integration('extrusion combines two orders, prevents early or repeated stock entries, and stores the formula snapshot', async () => {
  const [line, beige, other, raw, mat, matRecipe, formula, first, second, run, missing] = Array.from({ length: 11 }, () => randomUUID());
  const request = { id: run, formulSayisi: 3, receteId: formula, formulKg: 120 };
  try {
    await db.insert(makineler).values({ id: line, kod: 'Ekstrüzyon', ad: 'Test hattı', operator_de_goster: 0 });
    await db.insert(urunler).values([
      { id: beige, kod: 'IT-BEJ', ad: 'Test Bej', urun_grubu: 'Granül', birim: 'kg', stok: '100', rezerve_stok: '20' },
      { id: other, kod: 'IT-DIGER', ad: 'Test Diğer', urun_grubu: 'Granül', birim: 'kg' },
      { id: raw, kod: 'IT-HAMMADDE', ad: 'Test Malzeme', birim: 'g' },
      { id: mat, kod: 'IT-PASPAS', ad: 'Test Paspas', urun_grubu: 'Paspas', birim: 'takim' },
    ]);
    await db.insert(receteler).values({ id: matRecipe, kod: 'IT-PASPAS-R', ad: 'Test Paspas Reçetesi', urun_id: mat, hedef_miktar: '2' });
    await db.insert(receteKalemleri).values({ id: randomUUID(), recete_id: matRecipe, urun_id: beige, miktar: '4' });
    await db.insert(uretimEmirleri).values([
      { id: first, emir_no: 'TEST-001', urun_id: mat, mamul_urun_id: mat, recete_id: matRecipe,
        planlanan_miktar: '200', uretilen_miktar: '50', durum: 'uretimde', baslangic_tarihi: '2026-12-07' },
      { id: second, emir_no: 'TEST-002', urun_id: mat, mamul_urun_id: mat,
        planlanan_miktar: '40', durum: 'planlandi', baslangic_tarihi: '2026-12-08' },
    ]);

    const summary = await repoEkstruzyonDurum();
    expect(summary.oneriler.map(({ id }) => id)).toEqual([beige, other]);
    expect(summary.oneriler[0]).toMatchObject({
      toplamIhtiyacKg: 380, kullanilabilirStokKg: 80, netAcikKg: 300, ilkAcik: { emirNo: 'TEST-001', acikKg: 220 },
      engel: 'aktif_recete_yok',
    });
    expect(summary.oneriler[0].ilkAcik?.tarih).toBe('2026-12-07');
    await db.update(urunler).set({ is_active: 0 }).where(eq(urunler.id, other));
    expect((await repoEkstruzyonDurum()).oneriler.at(-1)).toMatchObject({ id: other, engel: 'granul_pasif' });
    await expect(repoEkstruzyonBaslat({ id: missing, granulId: other }, null)).rejects.toThrow('granul_bulunamadi');
    await db.update(urunler).set({ is_active: 1 }).where(eq(urunler.id, other));
    await repoEkstruzyonBaslat({ id: run, granulId: beige }, null);
    await expect(repoEkstruzyonBaslat({ id: missing, granulId: other }, null)).rejects.toThrow('ekstruzyon_zaten_calisiyor');
    await expect(repoEkstruzyonDurdur(request, null)).rejects.toThrow('aktif_recete_yok');
    expect(await db.select().from(hareketler).where(eq(hareketler.referans_id, run))).toHaveLength(0);

    await db.insert(receteler).values({ id: formula, kod: 'IT-BEJ-R', ad: 'Test Bej Reçetesi', urun_id: beige });
    await db.insert(receteKalemleri).values({ id: randomUUID(), recete_id: formula, urun_id: raw, miktar: '120000' });
    expect((await repoEkstruzyonDurum()).oneriler[0].formulKg).toBe(120);
    await expect(repoEkstruzyonDurdur({ ...request, formulKg: 121 }, null)).rejects.toThrow('ekstruzyon_formulu_degisti');

    const [saved, retried] = await Promise.all([repoEkstruzyonDurdur(request, null), repoEkstruzyonDurdur(request, null)]);
    expect(saved).toMatchObject({ formulSayisi: 3, formulKg: 120, toplamKg: 360 });
    expect(retried.stokHareketId).toBe(saved.stokHareketId);
    const movements = await db.select().from(hareketler).where(eq(hareketler.referans_id, run));
    expect(movements).toHaveLength(1);
    expect(Number(movements[0].miktar)).toBe(360);
    expect((await repoEkstruzyonDurum()).oneriler.find((row) => row.id === beige)).toMatchObject({ kullanilabilirStokKg: 440, netAcikKg: 0 });
  } finally {
    await db.delete(hareketler).where(eq(hareketler.referans_id, run));
    await db.delete(ekstruzyonUretimleri).where(eq(ekstruzyonUretimleri.makine_id, line));
    await db.delete(uretimEmirleri).where(inArray(uretimEmirleri.id, [first, second]));
    await db.delete(receteKalemleri).where(inArray(receteKalemleri.recete_id, [matRecipe, formula]));
    await db.delete(receteler).where(inArray(receteler.id, [matRecipe, formula]));
    await db.delete(urunler).where(inArray(urunler.id, [beige, other, raw, mat]));
    await db.delete(makineler).where(eq(makineler.id, line));
  }
});

afterAll(async () => { if (process.env.RUN_DB_INTEGRATION === '1') await pool.end(); });
