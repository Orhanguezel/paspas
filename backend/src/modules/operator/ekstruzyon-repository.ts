import { randomUUID } from 'node:crypto';

import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';

import { db } from '@/db/client';
import type { TxOrDb } from '@/modules/_shared/planlama';
import { hareketler } from '@/modules/hareketler/schema';
import { makineler } from '@/modules/makine_havuzu/schema';
import { receteKalemleri, receteler } from '@/modules/receteler/schema';
import { uretimEmirleri, uretimEmriOperasyonlari } from '@/modules/uretim_emirleri/schema';
import { GRANUL_GRUBU, urunBirimDonusumleri, urunler } from '@/modules/urunler/schema';
import { emirGranulKg, granulIhtiyacOzeti, kgCarpani, kgYuvarla, type GranulIhtiyaci } from './ekstruzyon-hesap';
import { ekstruzyonUretimleri, type EkstruzyonUretimRow } from './ekstruzyon-schema';
import { loadGranuleRecipes } from './material-consumption';

const hatFiltresi = and(eq(makineler.kod, 'Ekstrüzyon'), eq(makineler.is_active, 1), eq(makineler.durum, 'aktif'));
const granulFiltresi = and(eq(urunler.urun_grubu, GRANUL_GRUBU), eq(urunler.is_active, 1));
const maxStokMiktari = 99_999_999.9999;

export class EkstruzyonHatasi extends Error {}

type Recete = typeof receteler.$inferSelect;
type Kalem = Awaited<ReturnType<typeof receteKalemleriniAl>>[number];

function kayitDto(row: EkstruzyonUretimRow) {
  return {
    id: row.id,
    granulId: row.granul_id,
    baslangic: row.baslangic,
    bitis: row.bitis,
    receteId: row.recete_id,
    formulSayisi: row.formul_sayisi,
    formulKg: row.formul_kg === null ? null : Number(row.formul_kg),
    toplamKg: row.toplam_kg === null ? null : Number(row.toplam_kg),
    stokHareketId: row.stok_hareket_id,
  };
}

async function receteKalemleriniAl(conn: TxOrDb, receteIds: string[], lock = false) {
  if (!receteIds.length) return [];
  const query = conn.select({
    receteId: receteKalemleri.recete_id,
    urunId: receteKalemleri.urun_id,
    miktar: receteKalemleri.miktar,
    birim: urunler.birim,
    kgDonusum: urunBirimDonusumleri.carpan,
  }).from(receteKalemleri)
    .leftJoin(urunler, eq(urunler.id, receteKalemleri.urun_id))
    .leftJoin(urunBirimDonusumleri, and(
      eq(urunBirimDonusumleri.urun_id, urunler.id),
      eq(urunBirimDonusumleri.hedef_birim, 'kg'),
    ))
    .where(inArray(receteKalemleri.recete_id, receteIds));
  return lock ? query.for('update') : query;
}

function formuluHesapla(recipes: Recete[], parts: Kalem[]) {
  if (recipes.length !== 1) {
    return { receteId: null, formulKg: null, engel: recipes.length ? 'birden_fazla_recete' : 'aktif_recete_yok' };
  }
  const [recete] = recipes;
  const miktarlar = parts.map((part) => {
    const factor = kgCarpani(part.birim, Number(part.kgDonusum));
    return part.birim && factor && Number(part.miktar) > 0 ? Number(part.miktar) * factor : NaN;
  });
  const kg = kgYuvarla(miktarlar.reduce((total, miktar) => total + miktar, 0));
  return Number.isFinite(kg) && kg > 0 && kg <= maxStokMiktari
    ? { receteId: recete.id, formulKg: kg, engel: null }
    : { receteId: recete.id, formulKg: null, engel: 'recete_kg_hesabi_yok' };
}

async function acikPaspasEmirleriniAl(conn: TxOrDb) {
  const mamul = alias(urunler, 'ekstruzyon_mamul');
  return conn.select({
    id: uretimEmirleri.id,
    emirNo: uretimEmirleri.emir_no,
    urunId: uretimEmirleri.urun_id,
    mamulUrunId: uretimEmirleri.mamul_urun_id,
    stokHedefUrunId: uretimEmirleri.stok_hedef_urun_id,
    receteId: uretimEmirleri.recete_id,
    planlanan: uretimEmirleri.planlanan_miktar,
    uretilen: uretimEmirleri.uretilen_miktar,
    ihtiyacZamani: sql<string | null>`DATE_FORMAT(COALESCE(
      DATE_ADD((SELECT MIN(q.planlanan_baslangic) FROM makine_kuyrugu q
        WHERE q.uretim_emri_id = ${uretimEmirleri.id} AND q.durum IN ('bekliyor','calisiyor','duraklatildi')), INTERVAL 3 HOUR),
      ${uretimEmirleri.baslangic_tarihi}, ${uretimEmirleri.termin_tarihi}
    ), '%Y-%m-%dT%H:%i:%s')`,
  }).from(uretimEmirleri).innerJoin(mamul, eq(mamul.id, uretimEmirleri.mamul_urun_id))
    .where(and(eq(mamul.urun_grubu, 'Paspas'), eq(uretimEmirleri.is_active, 1),
      inArray(uretimEmirleri.durum, ['atanmamis', 'planlandi', 'uretimde', 'montaj_bekliyor']),
      gt(uretimEmirleri.planlanan_miktar, uretimEmirleri.uretilen_miktar)));
}

export async function repoEkstruzyonDurum() {
  return db.transaction(async (tx) => {
    const [[hat], granuller, emirler] = await Promise.all([
      tx.select({ id: makineler.id, ad: makineler.ad }).from(makineler).where(hatFiltresi).limit(1),
      tx.select().from(urunler).where(eq(urunler.urun_grubu, GRANUL_GRUBU)).orderBy(asc(urunler.kod)),
      acikPaspasEmirleriniAl(tx),
    ]);
    const parcalar = emirler.length ? await tx.select({
      emirId: uretimEmriOperasyonlari.uretim_emri_id, ad: uretimEmriOperasyonlari.operasyon_adi,
      urunId: uretimEmriOperasyonlari.uretilen_urun_id, durum: uretimEmriOperasyonlari.durum,
      planlanan: uretimEmriOperasyonlari.planlanan_miktar, uretilen: uretimEmriOperasyonlari.uretilen_miktar,
    }).from(uretimEmriOperasyonlari).where(and(isNotNull(uretimEmriOperasyonlari.uretilen_urun_id),
      inArray(uretimEmriOperasyonlari.uretim_emri_id, emirler.map(({ id }) => id))))
      .orderBy(asc(uretimEmriOperasyonlari.sira)) : [];
    const recipes = granuller.length
      ? await tx.select().from(receteler).where(and(eq(receteler.is_active, 1),
        inArray(receteler.urun_id, granuller.map(({ id }) => id)))) : [];
    const mamulReceteleri = await loadGranuleRecipes(tx, emirler.map(({ mamulUrunId }) => mamulUrunId),
      emirler.flatMap(({ receteId }) => receteId ?? []));
    const parcaReceteleri = await loadGranuleRecipes(tx, [...emirler.map(({ urunId }) => urunId),
      ...parcalar.map(({ urunId }) => urunId!), ...mamulReceteleri.flatMap(({ parcalar: parts }) => parts.map(({ urunId }) => urunId))]);
    const emirReceteleri = [...new Map([...mamulReceteleri, ...parcaReceteleri].map((recipe) => [recipe.id, recipe])).values()];
    const [parts, [aktif], gecmis, birimler] = await Promise.all([
      receteKalemleriniAl(tx, recipes.map(({ id }) => id)),
      hat ? tx.select().from(ekstruzyonUretimleri).where(and(
        eq(ekstruzyonUretimleri.makine_id, hat.id), isNull(ekstruzyonUretimleri.bitis))).limit(1) : [],
      hat ? tx.select().from(ekstruzyonUretimleri).where(and(
        eq(ekstruzyonUretimleri.makine_id, hat.id), isNotNull(ekstruzyonUretimleri.bitis)))
        .orderBy(desc(ekstruzyonUretimleri.bitis)).limit(10) : [],
      granuller.length ? tx.select().from(urunBirimDonusumleri).where(and(eq(urunBirimDonusumleri.hedef_birim, 'kg'),
        inArray(urunBirimDonusumleri.urun_id, granuller.map(({ id }) => id)))) : [],
    ]);

    const granulKg = (granul: (typeof granuller)[number]) =>
      kgCarpani(granul.birim, Number(birimler.find(({ urun_id }) => urun_id === granul.id)?.carpan));
    const granulKartlari = new Map(granuller.map((row) => [row.id, { aktif: row.is_active === 1, kgCarpani: granulKg(row) }]));
    const ihtiyaclar = new Map<string, GranulIhtiyaci[]>();
    const hesaplanamayan: { emirNo: string; neden: string }[] = [];
    for (const emir of emirler) {
      const sonuc = emirGranulKg(
        { ...emir, kalan: Number(emir.planlanan) - Number(emir.uretilen) },
        parcalar.filter((parca) => parca.emirId === emir.id).map((parca) => ({
          urunId: parca.urunId!, ad: parca.ad,
          kalan: ['tamamlandi', 'iptal'].includes(parca.durum) ? 0 : Number(parca.planlanan) - Number(parca.uretilen),
        })), emirReceteleri, granulKartlari);
      if (sonuc.nedenler.length) hesaplanamayan.push({ emirNo: emir.emirNo, neden: sonuc.nedenler.join(' · ') });
      for (const [id, kg] of sonuc.kg) {
        const entries = ihtiyaclar.get(id) ?? [];
        entries.push({ emirNo: emir.emirNo, tarih: emir.ihtiyacZamani?.slice(0, 10) ?? null, siraZamani: emir.ihtiyacZamani, kg });
        ihtiyaclar.set(id, entries);
      }
    }

    const oneriler = granuller.map((granul) => {
      const recipesForGranul = recipes.filter((recipe) => recipe.urun_id === granul.id);
      const formula = formuluHesapla(recipesForGranul, parts.filter((part) => part.receteId === recipesForGranul[0]?.id));
      const kg = granulKg(granul);
      const stock = kg ? kgYuvarla(Math.max(0, Number(granul.stok) - Number(granul.rezerve_stok)) * kg) : 0;
      return {
        id: granul.id, kod: granul.kod, ad: granul.ad,
        ...granulIhtiyacOzeti(ihtiyaclar.get(granul.id) ?? [], stock),
        ...formula,
        engel: !granul.is_active ? 'granul_pasif' : formula.engel ?? (!kg ? 'granul_kg_donusumu_yok' : !granul.stok_takip_aktif ? 'stok_takibi_kapali' : null),
      };
    }).sort((a, b) => Number(a.engel === 'granul_pasif') - Number(b.engel === 'granul_pasif')
      || Number(Boolean(b.ilkAcik)) - Number(Boolean(a.ilkAcik))
      || (a.ilkAcik?.siraZamani ?? '9999-12-31').localeCompare(b.ilkAcik?.siraZamani ?? '9999-12-31')
      || b.netAcikKg - a.netAcikKg || a.kod.localeCompare(b.kod));

    return {
      hat: hat ?? null, oneriler,
      aktif: aktif ? kayitDto(aktif) : null,
      sonKayitlar: gecmis.map(kayitDto),
      plan: { acikEmirSayisi: emirler.length, hesaplanamayan },
    };
  });
}

async function kilitliHat(tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) {
  const [hat] = await tx.select({ id: makineler.id }).from(makineler).where(hatFiltresi).limit(1).for('update');
  if (!hat) throw new EkstruzyonHatasi('ekstruzyon_hatti_yok');
  return hat;
}

export async function repoEkstruzyonBaslat(input: { id: string; granulId: string }, userId: string | null) {
  return db.transaction(async (tx) => {
    const { id: makineId } = await kilitliHat(tx);
    const [existing] = await tx.select().from(ekstruzyonUretimleri).where(eq(ekstruzyonUretimleri.id, input.id)).limit(1);
    if (existing) {
      if (existing.makine_id !== makineId || existing.granul_id !== input.granulId) throw new EkstruzyonHatasi('ekstruzyon_kaydi_degisti');
      return kayitDto(existing);
    }
    const [aktif] = await tx.select({ id: ekstruzyonUretimleri.id }).from(ekstruzyonUretimleri).where(and(
      eq(ekstruzyonUretimleri.makine_id, makineId), isNull(ekstruzyonUretimleri.bitis))).limit(1);
    if (aktif) throw new EkstruzyonHatasi('ekstruzyon_zaten_calisiyor');
    const [granul] = await tx.select({ id: urunler.id }).from(urunler).where(and(eq(urunler.id, input.granulId), granulFiltresi)).limit(1);
    if (!granul) throw new EkstruzyonHatasi('granul_bulunamadi');
    const row: EkstruzyonUretimRow = {
      id: input.id, makine_id: makineId, granul_id: granul.id, baslatan_user_id: userId, bitiren_user_id: null,
      baslangic: new Date(), bitis: null, recete_id: null, formul_sayisi: null, formul_kg: null, toplam_kg: null, stok_hareket_id: null,
    };
    await tx.insert(ekstruzyonUretimleri).values(row);
    return kayitDto(row);
  });
}

export async function repoEkstruzyonDurdur(
  input: { id: string; formulSayisi: number; receteId: string; formulKg: number },
  userId: string | null,
) {
  return db.transaction(async (tx) => {
    const { id: makineId } = await kilitliHat(tx);
    const [row] = await tx.select().from(ekstruzyonUretimleri).where(and(
      eq(ekstruzyonUretimleri.id, input.id), eq(ekstruzyonUretimleri.makine_id, makineId))).limit(1).for('update');
    if (!row) throw new EkstruzyonHatasi('ekstruzyon_kaydi_degisti');
    if (row.bitis) {
      if (row.formul_sayisi !== input.formulSayisi || row.recete_id !== input.receteId || Number(row.formul_kg) !== input.formulKg) {
        throw new EkstruzyonHatasi('ekstruzyon_kaydi_degisti');
      }
      return kayitDto(row);
    }

    const [granul] = await tx.select().from(urunler).where(and(eq(urunler.id, row.granul_id), granulFiltresi)).limit(1).for('update');
    if (!granul) throw new EkstruzyonHatasi('granul_bulunamadi');
    const recipes = await tx.select().from(receteler).where(and(eq(receteler.urun_id, granul.id), eq(receteler.is_active, 1))).for('update');
    const formula = formuluHesapla(recipes, await receteKalemleriniAl(tx, recipes.map(({ id }) => id), true));
    if (!formula.receteId || !formula.formulKg) throw new EkstruzyonHatasi(formula.engel ?? 'recete_kg_hesabi_yok');
    if (formula.receteId !== input.receteId || formula.formulKg !== input.formulKg) throw new EkstruzyonHatasi('ekstruzyon_formulu_degisti');
    if (!granul.stok_takip_aktif) throw new EkstruzyonHatasi('stok_takibi_kapali');

    const [conversion] = await tx.select({ factor: urunBirimDonusumleri.carpan }).from(urunBirimDonusumleri).where(and(
      eq(urunBirimDonusumleri.urun_id, granul.id), eq(urunBirimDonusumleri.hedef_birim, 'kg'))).limit(1);
    const kg = kgCarpani(granul.birim, Number(conversion?.factor));
    if (!kg) throw new EkstruzyonHatasi('granul_kg_donusumu_yok');
    const total = kgYuvarla(formula.formulKg * input.formulSayisi);
    const stokMiktari = kgYuvarla(total / kg);
    if (total > maxStokMiktari || stokMiktari <= 0 || Number(granul.stok) + stokMiktari > maxStokMiktari) {
      throw new EkstruzyonHatasi('ekstruzyon_miktari_gecersiz');
    }

    const hareketId = randomUUID();
    const update = {
      bitis: new Date(), bitiren_user_id: userId, recete_id: formula.receteId, formul_sayisi: input.formulSayisi,
      formul_kg: formula.formulKg.toFixed(4), toplam_kg: total.toFixed(4), stok_hareket_id: hareketId,
    };
    await tx.update(urunler).set({ stok: sql`${urunler.stok} + ${stokMiktari.toFixed(4)}` }).where(eq(urunler.id, granul.id));
    await tx.insert(hareketler).values({
      id: hareketId, urun_id: granul.id, hareket_tipi: 'giris', referans_tipi: 'ekstruzyon', referans_id: row.id,
      miktar: stokMiktari.toFixed(4), created_by_user_id: userId,
      aciklama: `Ekstrüzyon üretimi: ${input.formulSayisi} formül × ${formula.formulKg} kg = ${total} kg`,
    });
    await tx.update(ekstruzyonUretimleri).set(update).where(eq(ekstruzyonUretimleri.id, row.id));
    return kayitDto({ ...row, ...update });
  });
}
