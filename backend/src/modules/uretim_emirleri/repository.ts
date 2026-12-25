import { loadQueueEstimates, productionFinishEstimate } from '@/modules/_shared/kuyruk-tahmin';
import { randomUUID } from 'node:crypto';

import { and, asc, desc, eq, getTableColumns, inArray, like, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import type { MySql2Database } from 'drizzle-orm/mysql2';
import { alias } from 'drizzle-orm/mysql-core';

import { db } from '@/db/client';
import { makineler, makineKuyrugu } from '@/modules/makine_havuzu/schema';
import { recalcMakineKuyrukTarihleri } from '@/modules/_shared/planlama';
import { musteriler } from '@/modules/musteriler/schema';
import { operatorGunlukKayitlari } from '@/modules/operator/schema';
import { varsayilanMontaj } from './montaj-taraf';
import { emirAramaKosulu } from './search';
import { receteKalemleri, receteler } from '@/modules/receteler/schema';
import { satisSiparisleri, siparisKalemleri } from '@/modules/satis_siparisleri/schema';
import { refreshSiparisDurum, getSiparisIdsByUretimEmriId, getKalemIdsByUretimEmriId } from '@/modules/satis_siparisleri/repository';
import { transitionMultipleKalemDurum } from '@/modules/satis_siparisleri/kalem-durum.service';
import { urunler, urunOperasyonlari, hammaddeRezervasyonlari } from '@/modules/urunler/schema';

import {
  emirOperasyonRowToDto,
  uretimEmirleri,
  uretimEmriOperasyonlari,
  uretimEmriSiparisKalemleri,
  type EmirOperasyonDto,
  type UretimEmriAdayDto,
  type UretimEmriRow,
} from './schema';
import { productionPage } from './group-pagination';
import { readAssemblyQuantities } from './closure';
import { iptalRezervasyon, rezerveHammaddeler, type HammaddeUyari } from './hammadde_service';
import type { CreateBody, ListQuery, PatchBody } from './validation';

const mamulUrunler = alias(urunler, 'mamul_urunler');
const operasyonUrunler = alias(urunler, 'emir_operasyon_urunler');

type ListResult = {
  items: EnrichedUretimEmriRow[];
  total: number;
  page?: number;
  offset?: number;
  pageCount?: number;
};

export type OperasyonOzetRow = {
  operasyonAdi: string;
  operasyonUrunAd?: string | null;
  operasyonUrunKod?: string | null;
  makineAd: string | null;
  montaj: boolean;
  planlananMiktar: number;
  uretilenMiktar: number;
  durum: string;
  // Emir satirinin altinda acilan detay panelinde kullanilir (YN a2b9aa7a):
  // planlanan ve gerceklesen bitis ayri renkte gosterilir.
  planlananBitis: Date | string | null;
  tahminiBitis?: string | null;
  gercekBaslangic: Date | string | null;
  gercekBitis: Date | string | null;
};

type EnrichedUretimEmriRow = UretimEmriRow & {
  montajMiktarlari: { takim: number; parcaPerTakim: number } | null;
  siparisKalemIds: string[];
  siparisNo: string | null;
  siparisPlanlananMiktar: number | null;
  operasyonlar: OperasyonOzetRow[];
  siparisUrunKod: string | null;
  siparisUrunAd: string | null;
  siparisUrunGorsel: string | null;
  urunKod: string | null;
  urunAd: string | null;
  mamulKod: string | null;
  mamulAd: string | null;
  mamulAltGrup: string | null;
  mamulGorsel: string | null;
  receteAd: string | null;
  etkinTerminTarihi: Date | string | null;
  musteriAd: string | null;
  musteriDetay: string | null;
  musteriOzetTipi: 'manuel' | 'tekil' | 'toplam';
  planlanan_bitis_tarihi: Date | string | null;
  tahminiBitisTarihi: string | null;
  terminRiski: boolean;
  makineAtamaSayisi: number;
  makineAdlari: string | null;
  silinebilir: boolean;
  silmeNedeni: string | null;
  urunGorsel: string | null;
};

type EmirOperasyonPlanRow = {
  id?: string;
  uretimEmriId: string;
  makineId: string | null;
  makineAd: string | null;
  operasyonAdi: string;
  operasyonUrunAd?: string | null;
  operasyonUrunKod?: string | null;
  operasyonBirim?: string | null;
  montaj: boolean;
  sira: number;
  hazirlikSuresiDk: number;
  cevrimSuresiSn: number;
  planlananMiktar: number;
  planlananBaslangic: Date | string | null;
  planlananBitis: Date | string | null;
  gercekBaslangic: Date | string | null;
  gercekBitis: Date | string | null;
  uretilenMiktar: number;
  fireMiktar: number;
  durum: string;
};

type DeleteState = {
  silinebilir: boolean;
  silmeNedeni: string | null;
};

const DELETE_REASON = {
  operatorKaydi: 'Operator kaydi bulunan uretim emri silinemez.',
  uretimBasladi: 'Uretimi baslamis uretim emri silinemez.',
  makinePlani: 'Makine plani yapilmis uretim emri silinemez.',
  durumKilidi: 'Durumu aktif olan uretim emri silinemez.',
} as const;

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function maxDate(values: Array<Date | string | null | undefined>): Date | null {
  let latest: Date | null = null;
  for (const value of values) {
    const parsed = toDate(value);
    if (!parsed) continue;
    if (!latest || parsed.getTime() > latest.getTime()) latest = parsed;
  }
  return latest;
}

function minDate(values: Array<Date | string | null | undefined>): Date | null {
  let earliest: Date | null = null;
  for (const value of values) {
    const parsed = toDate(value);
    if (!parsed) continue;
    if (!earliest || parsed.getTime() < earliest.getTime()) earliest = parsed;
  }
  return earliest;
}

function estimatePlanlananBitis(row: UretimEmriRow, operasyonlar: EmirOperasyonPlanRow[]): Date | null {
  if (operasyonlar.length === 0) return toDate(row.bitis_tarihi);

  const explicitPlanlananBitis = maxDate(operasyonlar.map((operasyon) => operasyon.planlananBitis));
  if (explicitPlanlananBitis) return explicitPlanlananBitis;

  const baseStart =
    minDate(operasyonlar.map((operasyon) => operasyon.planlananBaslangic)) ??
    toDate(row.baslangic_tarihi) ??
    toDate(row.created_at);

  if (!baseStart) return null;

  const machineBuckets = new Map<string, number>();
  for (const operasyon of operasyonlar) {
    const dakika =
      Number(operasyon.hazirlikSuresiDk ?? 0) +
      ((Number(operasyon.cevrimSuresiSn ?? 0) * Number(operasyon.planlananMiktar ?? 0)) / 60);
    const key = operasyon.makineId ?? 'unassigned';
    machineBuckets.set(key, (machineBuckets.get(key) ?? 0) + dakika);
  }

  const totalMinutes = Math.max(...machineBuckets.values(), 0);
  return new Date(baseStart.getTime() + (totalMinutes * 60 * 1000));
}

function getDeleteState(row: UretimEmriRow, operasyonlar: EmirOperasyonPlanRow[], makineAtamaSayisi: number, operatorKayitSayisi: number): DeleteState {
  const hasStartedOperasyon = operasyonlar.some((operasyon) =>
    operasyon.gercekBaslangic ||
    operasyon.gercekBitis ||
    Number(operasyon.uretilenMiktar ?? 0) > 0 ||
    Number(operasyon.fireMiktar ?? 0) > 0 ||
    (operasyon.durum !== 'bekliyor' && operasyon.durum !== 'planlandi'),
  );
  const hasMakinePlani =
    makineAtamaSayisi > 0 ||
    operasyonlar.some((operasyon) => Boolean(operasyon.makineId || operasyon.planlananBaslangic || operasyon.planlananBitis));
  const hasDurumKilidi = row.durum === 'uretimde' || row.durum === 'tamamlandi';

  if (operatorKayitSayisi > 0) return { silinebilir: false, silmeNedeni: DELETE_REASON.operatorKaydi };
  if (hasStartedOperasyon) return { silinebilir: false, silmeNedeni: DELETE_REASON.uretimBasladi };
  if (hasMakinePlani) return { silinebilir: false, silmeNedeni: DELETE_REASON.makinePlani };
  if (hasDurumKilidi) return { silinebilir: false, silmeNedeni: DELETE_REASON.durumKilidi };
  return { silinebilir: true, silmeNedeni: null };
}

function buildWhere(query: ListQuery): SQL | undefined {
  const conditions: SQL[] = [];
  if (query.q) conditions.push(emirAramaKosulu(query.q));
  if (query.siparisId) {
    conditions.push(
      sql`${uretimEmirleri.id} IN (
        SELECT uesk.uretim_emri_id FROM uretim_emri_siparis_kalemleri uesk
        INNER JOIN siparis_kalemleri sk ON sk.id = uesk.siparis_kalem_id
        WHERE sk.siparis_id = ${query.siparisId}
      )`,
    );
  }
  if (query.urunId) conditions.push(eq(uretimEmirleri.urun_id, query.urunId));
  if (query.durum === 'atanmamis') {
    // Emir bazli degil, operasyon bazli kontrol: en az bir operasyonu makineye atanmamis olan emirler
    conditions.push(
      sql`${uretimEmirleri.id} IN (
        SELECT DISTINCT uretim_emri_id FROM uretim_emri_operasyonlari
        WHERE makine_id IS NULL AND durum = 'bekliyor'
      )`,
    );
  } else if (query.durum) {
    conditions.push(eq(uretimEmirleri.durum, query.durum));
  }
  if (!query.tamamlananlariGoster && !query.durum) {
    conditions.push(sql`${uretimEmirleri.durum} NOT IN ('tamamlandi', 'iptal')`);
    if (!query.siparisId) conditions.push(sql`(
      NOT EXISTS (SELECT 1 FROM uretim_emri_siparis_kalemleri j WHERE j.uretim_emri_id=${uretimEmirleri.id})
      OR EXISTS (SELECT 1 FROM uretim_emri_siparis_kalemleri j
        JOIN siparis_kalemleri sk ON sk.id=j.siparis_kalem_id
        JOIN satis_siparisleri s ON s.id=sk.siparis_id
        WHERE j.uretim_emri_id=${uretimEmirleri.id} AND s.is_active=1 AND s.durum NOT IN ('kapali','iptal'))
    )`);
  }
  if (typeof query.isActive === 'boolean') conditions.push(eq(uretimEmirleri.is_active, query.isActive ? 1 : 0));
  if (conditions.length === 0) return undefined;
  if (conditions.length === 1) return conditions[0];
  return and(...conditions);
}

function getOrderBy(query: ListQuery) {
  if (query.sort === 'emir_no') return query.order === 'asc' ? asc(uretimEmirleri.emir_no) : desc(uretimEmirleri.emir_no);
  if (query.sort === 'baslangic_tarihi') return query.order === 'asc' ? asc(uretimEmirleri.baslangic_tarihi) : desc(uretimEmirleri.baslangic_tarihi);
  if (query.sort === 'bitis_tarihi') return query.order === 'asc' ? asc(uretimEmirleri.bitis_tarihi) : desc(uretimEmirleri.bitis_tarihi);
  return query.order === 'asc' ? asc(uretimEmirleri.created_at) : desc(uretimEmirleri.created_at);
}

function mapCreateInput(data: CreateBody): typeof uretimEmirleri.$inferInsert {
  return {
    id: randomUUID(),
    emir_no: data.emirNo,
    parti_no: data.partiNo,
    urun_id: data.urunId,
    mamul_urun_id: data.mamulUrunId ?? data.urunId,
    taraf: data.taraf ?? null,
    recete_id: data.receteId,
    musteri_ozet: data.musteriOzet,
    musteri_detay: data.musteriDetay,
    planlanan_miktar: data.planlananMiktar.toFixed(4),
    uretilen_miktar: data.uretilenMiktar.toFixed(4),
    baslangic_tarihi: data.baslangicTarihi ? new Date(data.baslangicTarihi) : undefined,
    bitis_tarihi: data.bitisTarihi ? new Date(data.bitisTarihi) : undefined,
    termin_tarihi: data.terminTarihi ? new Date(data.terminTarihi) : undefined,
    durum: data.durum,
    is_active: typeof data.isActive === 'boolean' ? (data.isActive ? 1 : 0) : undefined,
  };
}

function mapPatchInput(data: PatchBody): Partial<typeof uretimEmirleri.$inferInsert> {
  const payload: Partial<typeof uretimEmirleri.$inferInsert> = {};
  if (data.emirNo !== undefined) payload.emir_no = data.emirNo;
  if (data.urunId !== undefined) payload.urun_id = data.urunId;
  if (data.receteId !== undefined) payload.recete_id = data.receteId;
  if (data.musteriOzet !== undefined) payload.musteri_ozet = data.musteriOzet;
  if (data.musteriDetay !== undefined) payload.musteri_detay = data.musteriDetay;
  if (data.uretilenMiktar !== undefined) payload.uretilen_miktar = data.uretilenMiktar.toFixed(4);
  if (data.baslangicTarihi !== undefined) payload.baslangic_tarihi = data.baslangicTarihi ? new Date(data.baslangicTarihi) : null;
  if (data.bitisTarihi !== undefined) payload.bitis_tarihi = data.bitisTarihi ? new Date(data.bitisTarihi) : null;
  if (data.terminTarihi !== undefined) payload.termin_tarihi = data.terminTarihi ? new Date(data.terminTarihi) : null;
  if (data.durum !== undefined) payload.durum = data.durum;
  if (data.isActive !== undefined) payload.is_active = data.isActive ? 1 : 0;
  return payload;
}

type TxOrDb = MySql2Database<any> | Parameters<Parameters<typeof db.transaction>[0]>[0];

async function syncJunctionRows(
  conn: TxOrDb,
  uretimEmriId: string,
  tahsisler: Array<{ siparisKalemId: string; miktar: number }>,
  expectedMamulUrunId: string,
): Promise<void> {
  const kalemIds = tahsisler.map((tahsis) => tahsis.siparisKalemId);
  // Once dogrula; yikici islemler ancak tum kalemler uyumluysa baslar.
  if (kalemIds.length > 0) {
    const kalemleri = await conn
      .select({ id: siparisKalemleri.id, urunId: siparisKalemleri.urun_id })
      .from(siparisKalemleri)
      .where(inArray(siparisKalemleri.id, kalemIds));

    const mismatch = kalemleri.length !== new Set(kalemIds).size || kalemleri.some((k) => k.urunId !== expectedMamulUrunId);
    if (mismatch) {
      throw Object.assign(new Error('urun_uyumsuzlugu'), {
        detail: 'Siparis kalemlerinin urunu ile uretim emrinin mamulu ayni olmali.',
      });
    }


    for (const tahsis of tahsisler) {
      const [limit] = await conn
        .select({
          siparisMiktari: siparisKalemleri.miktar,
          mevcutTahsis: sql<number>`COALESCE(SUM(CASE WHEN ${uretimEmirleri.durum} <> 'iptal' AND ${uretimEmriSiparisKalemleri.uretim_emri_id} <> ${uretimEmriId} THEN ${uretimEmriSiparisKalemleri.miktar} ELSE 0 END), 0)`,
        })
        .from(siparisKalemleri)
        .leftJoin(uretimEmriSiparisKalemleri, eq(uretimEmriSiparisKalemleri.siparis_kalem_id, siparisKalemleri.id))
        .leftJoin(uretimEmirleri, eq(uretimEmirleri.id, uretimEmriSiparisKalemleri.uretim_emri_id))
        .where(eq(siparisKalemleri.id, tahsis.siparisKalemId))
        .groupBy(siparisKalemleri.id, siparisKalemleri.miktar);
      if (!limit || Number(limit.mevcutTahsis) + tahsis.miktar > Number(limit.siparisMiktari) + 1e-9) {
        throw new Error('asiri_aktarim');
      }
    }
  }

  await conn.delete(uretimEmriSiparisKalemleri).where(eq(uretimEmriSiparisKalemleri.uretim_emri_id, uretimEmriId));
  if (kalemIds.length === 0) return;

  const rows = tahsisler.map((tahsis) => ({
    id: randomUUID(),
    uretim_emri_id: uretimEmriId,
    siparis_kalem_id: tahsis.siparisKalemId,
    miktar: tahsis.miktar.toFixed(4),
  }));
  await conn.insert(uretimEmriSiparisKalemleri).values(rows);
}

// Birden fazla aktif reçete varsa rastgele birini esas alma.
export async function readMontajKalemleri(conn: TxOrDb, mamulId: string) {
  const recipes = await conn.select({ id: receteler.id }).from(receteler)
    .where(and(eq(receteler.urun_id, mamulId), eq(receteler.is_active, 1))).limit(2);
  if (recipes.length !== 1) return [];
  const rows = await conn.select({
    urun_id: receteKalemleri.urun_id, miktar: receteKalemleri.miktar,
    kategori: urunler.kategori, kod: urunler.kod, ad: urunler.ad,
  }).from(receteKalemleri)
    .innerJoin(urunler, eq(urunler.id, receteKalemleri.urun_id))
    .where(and(eq(receteKalemleri.recete_id, recipes[0]!.id),
      inArray(urunler.kategori, ['operasyonel_ym', 'yarimamul'])));
  const operational = rows.filter(row => row.kategori === 'operasyonel_ym');
  return operational.length ? operational : rows;
}

/** Urun operasyonlarindan emir operasyonlarini otomatik olusturur */
async function autoPopulateOperasyonlar(emirId: string, urunId: string, planlananMiktar: string, mamulId: string): Promise<void> {
  const ops = await db
    .select()
    .from(urunOperasyonlari)
    .where(and(eq(urunOperasyonlari.urun_id, urunId), eq(urunOperasyonlari.is_active, 1)))
    .orderBy(asc(urunOperasyonlari.sira));

  if (ops.length === 0) return;

  const kalemler = await readMontajKalemleri(db, mamulId);
  const flags = varsayilanMontaj(kalemler, mamulId, urunId, ops);
  if (!flags && kalemler.length > 1) console.warn('montaj_tarafi_belirsiz');
  const values = ops.map((op) => ({
    id: randomUUID(),
    uretim_emri_id: emirId,
    urun_operasyon_id: op.id,
    sira: op.sira,
    operasyon_adi: op.operasyon_adi,
    // Urun kartindaki parca bagini emre snapshot'la (V20/R1)
    uretilen_urun_id: op.uretilen_urun_id,
    kalip_id: op.kalip_id,
    hazirlik_suresi_dk: op.hazirlik_suresi_dk,
    cevrim_suresi_sn: String(op.cevrim_suresi_sn),
    planlanan_miktar: planlananMiktar,
    montaj: flags?.get(op.id) ?? op.montaj,
    durum: 'bekliyor' as const,
  }));

  await db.insert(uretimEmriOperasyonlari).values(values);
}

/** Emir operasyonlarini listele */
export async function repoGetOperasyonlar(emirId: string): Promise<EmirOperasyonDto[]> {
  const rows = await db
    .select()
    .from(uretimEmriOperasyonlari)
    .where(eq(uretimEmriOperasyonlari.uretim_emri_id, emirId))
    .orderBy(asc(uretimEmriOperasyonlari.sira));

  return rows.map(emirOperasyonRowToDto);
}

async function enrichRows(rows: UretimEmriRow[]): Promise<EnrichedUretimEmriRow[]> {
  if (rows.length === 0) return [];

  const emirIds = rows.map((row) => row.id);

  const assemblyIds = rows.filter((row) => row.urun_id !== row.mamul_urun_id &&
    row.stok_hedef_urun_id !== row.mamul_urun_id).map((row) => row.id);
  const [assemblyRows, queueRows, operasyonRows, operatorRows, junctionRows, queueItems, estimates] = await Promise.all([
    readAssemblyQuantities(assemblyIds),
    db
      .select({
        uretimEmriId: makineKuyrugu.uretim_emri_id,
        planlananBitisTarihi: sql<Date | string | null>`max(case when ${makineKuyrugu.durum} in ('bekliyor', 'calisiyor', 'duraklatildi') then ${makineKuyrugu.planlanan_bitis} else null end)`,
        makineAtamaSayisi: sql<number>`sum(case when ${makineKuyrugu.durum} in ('bekliyor', 'calisiyor', 'duraklatildi') then 1 else 0 end)`,
        makineAdlari: sql<string | null>`group_concat(distinct case when ${makineKuyrugu.durum} in ('bekliyor', 'calisiyor', 'duraklatildi') then ${makineler.ad} else null end order by ${makineler.ad} separator ', ')`,
      })
      .from(makineKuyrugu)
      .leftJoin(makineler, eq(makineKuyrugu.makine_id, makineler.id))
      .where(inArray(makineKuyrugu.uretim_emri_id, emirIds))
      .groupBy(makineKuyrugu.uretim_emri_id),
    db
      .select({
        id: uretimEmriOperasyonlari.id,
        uretimEmriId: uretimEmriOperasyonlari.uretim_emri_id,
        makineId: uretimEmriOperasyonlari.makine_id,
        makineAd: makineler.ad,
        operasyonAdi: uretimEmriOperasyonlari.operasyon_adi,
        operasyonUrunAd: operasyonUrunler.ad,
        operasyonUrunKod: operasyonUrunler.kod,
        operasyonBirim: operasyonUrunler.birim,
        montaj: uretimEmriOperasyonlari.montaj,
        sira: uretimEmriOperasyonlari.sira,
        hazirlikSuresiDk: uretimEmriOperasyonlari.hazirlik_suresi_dk,
        cevrimSuresiSn: uretimEmriOperasyonlari.cevrim_suresi_sn,
        planlananMiktar: uretimEmriOperasyonlari.planlanan_miktar,
        planlananBaslangic: uretimEmriOperasyonlari.planlanan_baslangic,
        planlananBitis: uretimEmriOperasyonlari.planlanan_bitis,
        gercekBaslangic: uretimEmriOperasyonlari.gercek_baslangic,
        gercekBitis: uretimEmriOperasyonlari.gercek_bitis,
        uretilenMiktar: uretimEmriOperasyonlari.uretilen_miktar,
        fireMiktar: uretimEmriOperasyonlari.fire_miktar,
        durum: uretimEmriOperasyonlari.durum,
      })
      .from(uretimEmriOperasyonlari)
      .leftJoin(uretimEmirleri, eq(uretimEmirleri.id, uretimEmriOperasyonlari.uretim_emri_id))
      .leftJoin(operasyonUrunler, eq(operasyonUrunler.id, sql`COALESCE(${uretimEmriOperasyonlari.uretilen_urun_id}, ${uretimEmirleri.urun_id})`))
      .leftJoin(makineler, eq(uretimEmriOperasyonlari.makine_id, makineler.id))
      .where(inArray(uretimEmriOperasyonlari.uretim_emri_id, emirIds))
      .orderBy(asc(uretimEmriOperasyonlari.sira)),
    db
      .select({
        uretimEmriId: operatorGunlukKayitlari.uretim_emri_id,
        // Only count records with actual production — start logs (net_miktar=0) must not block deletion
        kayitSayisi: sql<number>`sum(case when ${operatorGunlukKayitlari.net_miktar} > 0 or ${operatorGunlukKayitlari.ek_uretim_miktari} > 0 then 1 else 0 end)`,
      })
      .from(operatorGunlukKayitlari)
      .where(inArray(operatorGunlukKayitlari.uretim_emri_id, emirIds))
      .groupBy(operatorGunlukKayitlari.uretim_emri_id),
    db
      .select({
        uretimEmriId: uretimEmriSiparisKalemleri.uretim_emri_id,
        siparisKalemIds: sql<string>`group_concat(distinct ${uretimEmriSiparisKalemleri.siparis_kalem_id})`,
        siparisNo: sql<string | null>`group_concat(distinct ${satisSiparisleri.siparis_no} order by ${satisSiparisleri.siparis_no} separator ', ')`,
        siparisPlanlananMiktar: sql<string>`sum(${uretimEmriSiparisKalemleri.miktar})`,
        siparisUrunKod: sql<string | null>`group_concat(distinct ${urunler.kod} order by ${urunler.kod} separator ', ')`,
        siparisUrunAd: sql<string | null>`group_concat(distinct ${urunler.ad} order by ${urunler.ad} separator ', ')`,
        siparisUrunGorsel: sql<string | null>`max(${urunler.image_url})`,
        musteriAd: sql<string | null>`group_concat(distinct ${musteriler.ad} order by ${musteriler.ad} separator ', ')`,
        musteriDetay: sql<string | null>`group_concat(distinct concat(${musteriler.ad}, ': ', cast(${siparisKalemleri.miktar} as char)) order by ${satisSiparisleri.siparis_no} separator ' | ')`,
        musteriSayisi: sql<number>`count(distinct ${musteriler.id})`,
        terminTarihi: sql<Date | string | null>`min(${satisSiparisleri.termin_tarihi})`,
      })
      .from(uretimEmriSiparisKalemleri)
      .innerJoin(siparisKalemleri, eq(uretimEmriSiparisKalemleri.siparis_kalem_id, siparisKalemleri.id))
      .innerJoin(satisSiparisleri, eq(siparisKalemleri.siparis_id, satisSiparisleri.id))
      .innerJoin(musteriler, eq(satisSiparisleri.musteri_id, musteriler.id))
      .innerJoin(urunler, eq(siparisKalemleri.urun_id, urunler.id))
      .where(inArray(uretimEmriSiparisKalemleri.uretim_emri_id, emirIds))
      .groupBy(uretimEmriSiparisKalemleri.uretim_emri_id),
    db.select({id:makineKuyrugu.id,emirId:makineKuyrugu.uretim_emri_id,operasyonId:makineKuyrugu.emir_operasyon_id,durum:makineKuyrugu.durum})
      .from(makineKuyrugu).where(inArray(makineKuyrugu.uretim_emri_id,emirIds)),
    loadQueueEstimates(),
  ]);

  const queueMap = new Map(
    queueRows.map((row) => [
      row.uretimEmriId,
      { planlananBitisTarihi: row.planlananBitisTarihi, makineAtamaSayisi: Number(row.makineAtamaSayisi ?? 0), makineAdlari: row.makineAdlari ?? null },
    ]),
  );

  const operasyonMap = new Map<string, EmirOperasyonPlanRow[]>();
  for (const row of operasyonRows) {
    const key = row.uretimEmriId;
    const items = operasyonMap.get(key) ?? [];
    items.push({
      id: row.id,
      uretimEmriId: row.uretimEmriId,
      makineId: row.makineId ?? null,
      makineAd: row.makineAd ?? null,
      operasyonAdi: row.operasyonAdi,
      operasyonUrunAd: row.operasyonUrunAd,
      operasyonUrunKod: row.operasyonUrunKod,
      operasyonBirim: row.operasyonBirim,
      montaj: row.montaj === 1,
      sira: Number(row.sira ?? 0),
      hazirlikSuresiDk: Number(row.hazirlikSuresiDk ?? 0),
      cevrimSuresiSn: Number(row.cevrimSuresiSn ?? 0),
      planlananMiktar: Number(row.planlananMiktar ?? 0),
      planlananBaslangic: row.planlananBaslangic,
      planlananBitis: row.planlananBitis,
      gercekBaslangic: row.gercekBaslangic,
      gercekBitis: row.gercekBitis,
      uretilenMiktar: Number(row.uretilenMiktar ?? 0),
      fireMiktar: Number(row.fireMiktar ?? 0),
      durum: row.durum,
    });
    operasyonMap.set(key, items);
  }

  const assemblyById = new Map(assemblyRows.map((item) => [item.id, item]));
  const operatorMap = new Map(
    operatorRows.map((row) => [row.uretimEmriId, Number(row.kayitSayisi ?? 0)]),
  );

  const junctionMap = new Map(
    junctionRows.map((row) => [
      row.uretimEmriId,
      {
        siparisKalemIds: row.siparisKalemIds ? String(row.siparisKalemIds).split(',') : [],
        siparisNo: row.siparisNo,
        siparisPlanlananMiktar: Number(row.siparisPlanlananMiktar),
        siparisUrunKod: row.siparisUrunKod,
        siparisUrunAd: row.siparisUrunAd,
        siparisUrunGorsel: row.siparisUrunGorsel,
        musteriAd: row.musteriAd,
        musteriDetay: row.musteriDetay,
        musteriOzetTipi: (Number(row.musteriSayisi) > 1 ? 'toplam' : 'tekil') as 'tekil' | 'toplam',
        terminTarihi: row.terminTarihi,
      },
    ]),
  );

  return rows.map((row) => {
    const q = queueMap.get(row.id);
    const j = junctionMap.get(row.id);
    const operasyonlar = operasyonMap.get(row.id) ?? [];
    const planlananBitis =
      q?.planlananBitisTarihi ??
      estimatePlanlananBitis(row, operasyonlar) ??
      row.bitis_tarihi ??
      null;
    const pending = queueItems.filter(q=>q.emirId===row.id && ['bekliyor','calisiyor','duraklatildi'].includes(q.durum));
    const tahminiBitisTarihi = productionFinishEstimate(pending.map((item) => item.id), estimates);
    const etkinTermin = row.termin_tarihi ?? j?.terminTarihi ?? null;
    const terminRiski = Boolean(
      etkinTermin &&
      tahminiBitisTarihi &&
      new Date(tahminiBitisTarihi).getTime() > new Date(etkinTermin).getTime(),
    );
    const deleteState = getDeleteState(row, operasyonlar, q?.makineAtamaSayisi ?? 0, operatorMap.get(row.id) ?? 0);

    const assembly = assemblyById.get(row.id);
    const hasSiparis = (j?.siparisKalemIds.length ?? 0) > 0;

    return {
      ...row,
      montajMiktarlari: assembly && (assembly.parcaPerTakim > 0 || assembly.takim > 0 || row.durum === 'montaj_bekliyor')
        ? assembly
        : null,
      siparisKalemIds: j?.siparisKalemIds ?? [],
      siparisNo: j?.siparisNo ?? null,
      siparisPlanlananMiktar: j?.siparisPlanlananMiktar ?? null,
      operasyonlar: [...operasyonlar]
        .sort((a, b) => a.sira - b.sira)
        .map((op) => ({
          operasyonAdi: op.operasyonAdi,
          operasyonUrunAd: op.operasyonUrunAd,
          operasyonUrunKod: op.operasyonUrunKod,
          operasyonBirim: op.operasyonBirim,
          makineAd: op.makineAd ?? null,
          montaj: op.montaj,
          planlananMiktar: op.planlananMiktar,
          uretilenMiktar: op.uretilenMiktar,
          durum: op.durum,
          planlananBitis: op.planlananBitis ?? null,
          tahminiBitis: estimates.get(queueItems.find(q=>q.operasyonId===op.id && ['bekliyor','calisiyor','duraklatildi'].includes(q.durum))?.id ?? '')?.tahminiBitis ?? null,
          gercekBaslangic: op.gercekBaslangic ?? null,
          gercekBitis: op.gercekBitis ?? null,
        })),
      siparisUrunKod: j?.siparisUrunKod ?? null,
      siparisUrunAd: j?.siparisUrunAd ?? null,
      siparisUrunGorsel: j?.siparisUrunGorsel ?? null,
      urunKod: (row as EnrichedUretimEmriRow).urunKod ?? null,
      urunAd: (row as EnrichedUretimEmriRow).urunAd ?? null,
      mamulKod: (row as EnrichedUretimEmriRow).mamulKod ?? null,
      mamulAd: (row as EnrichedUretimEmriRow).mamulAd ?? null,
      mamulAltGrup: (row as EnrichedUretimEmriRow).mamulAltGrup ?? null,
      mamulGorsel: (row as EnrichedUretimEmriRow).mamulGorsel ?? null,
      receteAd: (row as EnrichedUretimEmriRow).receteAd ?? null,
      etkinTerminTarihi: etkinTermin,
      musteriAd: j?.musteriAd ?? row.musteri_ozet ?? null,
      musteriDetay: j?.musteriDetay ?? row.musteri_detay ?? null,
      planlanan_bitis_tarihi: planlananBitis,
      tahminiBitisTarihi,
      terminRiski,
      makineAtamaSayisi: q?.makineAtamaSayisi ?? 0,
      makineAdlari: q?.makineAdlari ?? null,
      silinebilir: deleteState.silinebilir,
      silmeNedeni: deleteState.silmeNedeni,
      musteriOzetTipi: hasSiparis ? j!.musteriOzetTipi : 'manuel',
      urunGorsel: (row as EnrichedUretimEmriRow).urunGorsel ?? null,
    } satisfies EnrichedUretimEmriRow;
  });
}

function listOrders(conn: Pick<typeof db, 'select'>) {
  return conn
    .select({
      ...getTableColumns(uretimEmirleri),
      urunKod: urunler.kod,
      urunAd: urunler.ad,
      urunGorsel: urunler.image_url,
      mamulKod: mamulUrunler.kod,
      mamulAd: mamulUrunler.ad,
      mamulAltGrup: mamulUrunler.alt_grup,
      mamulGorsel: mamulUrunler.image_url,
      receteAd: receteler.ad,
    })
    .from(uretimEmirleri)
    .leftJoin(urunler, eq(uretimEmirleri.urun_id, urunler.id))
    .leftJoin(mamulUrunler, eq(uretimEmirleri.mamul_urun_id, mamulUrunler.id))
    .leftJoin(receteler, eq(uretimEmirleri.recete_id, receteler.id));
}

export async function repoList(query: ListQuery): Promise<ListResult> {
  const where = buildWhere(query);
  const orderBy = getOrderBy(query);
  const groupPage = query.groupPage;
  if (groupPage !== undefined) {
    // Read only grouping keys across the filtered set. Fetch details and run
    // planning/stock enrichment solely for orders on the selected page.
    const { rows, ...pagination } = await db.transaction(async tx => {
      const keys = await tx.select({
        id: uretimEmirleri.id, partiNo: uretimEmirleri.parti_no,
        mamulUrunId: uretimEmirleri.mamul_urun_id, label: mamulUrunler.alt_grup,
      }).from(uretimEmirleri)
        .leftJoin(mamulUrunler, eq(uretimEmirleri.mamul_urun_id, mamulUrunler.id))
        .where(where)
        .orderBy(orderBy, asc(uretimEmirleri.id));
      const { ids, ...page } = productionPage(keys, query.limit, groupPage);
      const rows = ids.length ? await listOrders(tx)
        .where(inArray(uretimEmirleri.id, ids))
        .orderBy(orderBy, asc(uretimEmirleri.id)) : [];
      return { rows, ...page };
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
    return { items: await enrichRows(rows), ...pagination };
  }
  const [items, countResult] = await Promise.all([
    listOrders(db).where(where).orderBy(orderBy).limit(query.limit).offset(query.offset),
    db.select({ count: sql<number>`count(*)` }).from(uretimEmirleri).where(where),
  ]);
  return { items: await enrichRows(items), total: Number(countResult[0]?.count ?? 0) };
}

export async function repoGetById(id: string): Promise<EnrichedUretimEmriRow | null> {
  const rows = await db
    .select({
      ...getTableColumns(uretimEmirleri),
      urunKod: urunler.kod,
      urunAd: urunler.ad,
      urunGorsel: urunler.image_url,
      mamulKod: mamulUrunler.kod,
      mamulAd: mamulUrunler.ad,
      mamulAltGrup: mamulUrunler.alt_grup,
      mamulGorsel: mamulUrunler.image_url,
      receteAd: receteler.ad,
    })
    .from(uretimEmirleri)
    .leftJoin(urunler, eq(uretimEmirleri.urun_id, urunler.id))
    .leftJoin(mamulUrunler, eq(uretimEmirleri.mamul_urun_id, mamulUrunler.id))
    .leftJoin(receteler, eq(uretimEmirleri.recete_id, receteler.id))
    .where(eq(uretimEmirleri.id, id))
    .limit(1);
  const enriched = await enrichRows(rows as UretimEmriRow[]);
  return enriched[0] ?? null;
}

/** Detail data bypasses list paging and completed-order filtering. */
export async function repoGetMamulGroup(id: string): Promise<EnrichedUretimEmriRow[]> {
  const [target] = await db.select({ id: uretimEmirleri.id, partiNo: uretimEmirleri.parti_no, mamulUrunId: uretimEmirleri.mamul_urun_id })
    .from(uretimEmirleri).where(eq(uretimEmirleri.id, id)).limit(1);
  if (!target) return [];
  const groupCondition = target.partiNo
    ? and(eq(uretimEmirleri.parti_no, target.partiNo), eq(uretimEmirleri.mamul_urun_id, target.mamulUrunId))
    : eq(uretimEmirleri.id, id);
  const rows = await db.select({
    ...getTableColumns(uretimEmirleri),
    urunKod: urunler.kod,
    urunAd: urunler.ad,
    urunGorsel: urunler.image_url,
    mamulKod: mamulUrunler.kod,
    mamulAd: mamulUrunler.ad,
    mamulAltGrup: mamulUrunler.alt_grup,
    mamulGorsel: mamulUrunler.image_url,
    receteAd: receteler.ad,
  }).from(uretimEmirleri)
    .leftJoin(urunler, eq(uretimEmirleri.urun_id, urunler.id))
    .leftJoin(mamulUrunler, eq(uretimEmirleri.mamul_urun_id, mamulUrunler.id))
    .leftJoin(receteler, eq(uretimEmirleri.recete_id, receteler.id))
    .where(groupCondition)
    .orderBy(asc(uretimEmirleri.emir_no));
  return enrichRows(rows as UretimEmriRow[]);
}

export type CreateResult = {
  row: EnrichedUretimEmriRow;
  hammaddeUyarilari: HammaddeUyari[];
};

export async function repoCreate(data: CreateBody): Promise<CreateResult> {
  const partiNo = data.partiNo ?? await repoGetNextPartiNo();
  // receteId verilmemisse urunun aktif recetesini otomatik bul
  let effectiveReceteId = data.receteId;
  if (!effectiveReceteId) {
    const [aktifRecete] = await db
      .select({ id: receteler.id })
      .from(receteler)
      .where(and(eq(receteler.urun_id, data.urunId), eq(receteler.is_active, 1)))
      .limit(1);
    effectiveReceteId = aktifRecete?.id;
  }
  const payload = mapCreateInput({ ...data, partiNo, receteId: effectiveReceteId });
  await db.insert(uretimEmirleri).values(payload);
  const createTahsisleri = data.siparisTahsisleri ?? (data.siparisKalemIds ?? []).map((siparisKalemId) => ({
    siparisKalemId,
    miktar: data.planlananMiktar,
  }));
  if (createTahsisleri.length > 0) {
    await syncJunctionRows(db, payload.id, createTahsisleri, data.mamulUrunId ?? data.urunId);
    // Siparis kalemlerinin durumunu uretime_aktarildi yap
    await transitionMultipleKalemDurum(createTahsisleri.map((tahsis) => tahsis.siparisKalemId), 'uretime_aktarildi');
  }
  // Urun operasyonlarindan emir operasyonlarini otomatik olustur
  await autoPopulateOperasyonlar(payload.id, data.urunId, data.planlananMiktar.toFixed(4), payload.mamul_urun_id);
  // Hammadde rezervasyonu olustur (uyarilarla birlikte)
  const hammaddeUyarilari = await rezerveHammaddeler(payload.id, effectiveReceteId, data.planlananMiktar);
  // Auto-refresh linked sipariş durum (taslak/onaylandi → planlandi)
  const siparisIds = await getSiparisIdsByUretimEmriId(payload.id);
  for (const sid of siparisIds) await refreshSiparisDurum(sid);
  const row = await repoGetById(payload.id);
  if (!row) throw new Error('insert_failed');
  return { row, hammaddeUyarilari };
}

export async function repoUpdate(id: string, patch: PatchBody): Promise<EnrichedUretimEmriRow | null> {
  const found = await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(uretimEmirleri).where(eq(uretimEmirleri.id, id)).limit(1);
    if (!existing) return false;
    if (existing.durum === 'tamamlandi') {
      const err = new Error('uretim_emri_tamamlandi');
      (err as Error & { detail?: string }).detail = 'Tamamlanmış üretim emri düzenlenemez.';
      throw err;
    }

    const payload = mapPatchInput(patch);
    if (Object.keys(payload).length > 0) {
      await tx.update(uretimEmirleri).set(payload).where(eq(uretimEmirleri.id, id));
    }
    if (patch.siparisKalemIds !== undefined || patch.siparisTahsisleri !== undefined) {
      let tahsisler = patch.siparisTahsisleri;
      if (!tahsisler) {
        const mevcut = await tx
          .select({
            siparisKalemId: uretimEmriSiparisKalemleri.siparis_kalem_id,
            miktar: uretimEmriSiparisKalemleri.miktar,
          })
          .from(uretimEmriSiparisKalemleri)
          .where(eq(uretimEmriSiparisKalemleri.uretim_emri_id, id));
        const mevcutMap = new Map(mevcut.map((row) => [row.siparisKalemId, Number(row.miktar)]));
        tahsisler = (patch.siparisKalemIds ?? []).map((siparisKalemId) => ({
          siparisKalemId,
          miktar: mevcutMap.get(siparisKalemId) ?? 0,
        }));
      }
      await syncJunctionRows(tx, id, tahsisler, existing.mamul_urun_id);
    }
    return true;
  });

  if (!found) return null;

  return repoGetById(id);
}

export async function repoDelete(id: string): Promise<void> {
  const row = await repoGetById(id);
  if (!row) return;
  if (!row.silinebilir) {
    const error = new Error('uretim_emri_silinemez');
    (error as Error & { detail?: string }).detail = row.silmeNedeni ?? DELETE_REASON.uretimBasladi;
    throw error;
  }
  // Hammadde rezervasyonlarını geri al
  await iptalRezervasyon(id);
  // Siparis kalemlerinin durumunu beklemede'ye geri al (tersine guncelleme)
  const kalemIds = await getKalemIdsByUretimEmriId(id);
  await db.delete(uretimEmriSiparisKalemleri).where(eq(uretimEmriSiparisKalemleri.uretim_emri_id, id));
  await db.delete(uretimEmriOperasyonlari).where(eq(uretimEmriOperasyonlari.uretim_emri_id, id));
  await db.delete(uretimEmirleri).where(eq(uretimEmirleri.id, id));
  // Junction silindikten sonra kalemleri beklemede'ye dondur
  for (const kalemId of kalemIds) {
    await db
      .update(siparisKalemleri)
      .set({ uretim_durumu: 'beklemede' })
      .where(eq(siparisKalemleri.id, kalemId));
  }
}

export async function repoGetNextEmirNo(): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `UE-${year}-`;
  const rows = await db
    .select({ emir_no: uretimEmirleri.emir_no })
    .from(uretimEmirleri)
    .where(like(uretimEmirleri.emir_no, `${prefix}%`))
    .orderBy(desc(uretimEmirleri.emir_no))
    .limit(1);
  const last = rows[0]?.emir_no;
  if (!last) return `${prefix}0001`;
  const seq = Number.parseInt(last.replace(prefix, ''), 10);
  return `${prefix}${String(seq + 1).padStart(4, '0')}`;
}

export async function repoGetNextPartiNo(): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `UP-${year}-`;
  const rows = await db
    .select({ parti_no: uretimEmirleri.parti_no })
    .from(uretimEmirleri)
    .where(like(uretimEmirleri.parti_no, `${prefix}%`))
    .orderBy(desc(uretimEmirleri.parti_no))
    .limit(1);
  const last = rows[0]?.parti_no;
  if (!last) return `${prefix}0001`;
  const seq = Number.parseInt(last.replace(prefix, ''), 10);
  return `${prefix}${String(seq + 1).padStart(4, '0')}`;
}

export async function repoListAdaylar(): Promise<UretimEmriAdayDto[]> {
  // Individual siparis kalemleri NOT yet linked to any active uretim emri
  const rawRows = await db
    .select({
      siparisKalemId: siparisKalemleri.id,
      siparisNo: satisSiparisleri.siparis_no,
      urunId: siparisKalemleri.urun_id,
      urunKod: urunler.kod,
      urunAd: urunler.ad,
      receteId: sql<string | null>`(
        SELECT r.id
        FROM receteler r
        WHERE r.urun_id = ${siparisKalemleri.urun_id} AND r.is_active = 1
        ORDER BY r.updated_at DESC, r.created_at DESC
        LIMIT 1
      )`,
      musteriAd: musteriler.ad,
      miktar: siparisKalemleri.miktar,
      aktarilanMiktar: sql<string>`COALESCE((
        SELECT SUM(uesk2.miktar)
        FROM uretim_emri_siparis_kalemleri uesk2
        JOIN uretim_emirleri ue2 ON ue2.id = uesk2.uretim_emri_id
        WHERE uesk2.siparis_kalem_id = ${siparisKalemleri.id}
          AND ue2.durum <> 'iptal'
      ), 0)`,
      terminTarihi: satisSiparisleri.termin_tarihi,
    })
    .from(siparisKalemleri)
    .innerJoin(satisSiparisleri, eq(siparisKalemleri.siparis_id, satisSiparisleri.id))
    .innerJoin(musteriler, eq(satisSiparisleri.musteri_id, musteriler.id))
    .innerJoin(urunler, eq(siparisKalemleri.urun_id, urunler.id))
    .where(and(
      eq(satisSiparisleri.is_active, 1),
      eq(urunler.is_active, 1),
      sql`COALESCE((
        SELECT SUM(uesk3.miktar)
        FROM uretim_emri_siparis_kalemleri uesk3
        JOIN uretim_emirleri ue3 ON ue3.id = uesk3.uretim_emri_id
        WHERE uesk3.siparis_kalem_id = ${siparisKalemleri.id}
          AND ue3.durum <> 'iptal'
      ), 0) < ${siparisKalemleri.miktar}`,
    ))
    .orderBy(asc(satisSiparisleri.termin_tarihi), asc(urunler.ad), asc(musteriler.ad));

  return rawRows.map((row) => ({
    siparisKalemId: row.siparisKalemId,
    siparisNo: row.siparisNo,
    urunId: row.urunId,
    urunKod: row.urunKod ?? null,
    urunAd: row.urunAd ?? null,
    receteId: row.receteId ?? null,
    musteriAd: row.musteriAd,
    miktar: Number(row.miktar ?? 0),
    aktarilanMiktar: Number(row.aktarilanMiktar ?? 0),
    kalanMiktar: Math.max(0, Number(row.miktar ?? 0) - Number(row.aktarilanMiktar ?? 0)),
    terminTarihi: row.terminTarihi
      ? (row.terminTarihi instanceof Date
        ? row.terminTarihi.toISOString().slice(0, 10)
        : String(row.terminTarihi).slice(0, 10))
      : null,
  }));
}

export type UretimKarsilastirma = {
  planlananMiktar: number;
  toplamUretilen: number;
  toplamFire: number;
  netUretilen: number;
  fark: number;
};

export type HammaddeYeterlilikItemDto = {
  urunId: string;
  urunKod: string | null;
  urunAd: string | null;
  urunGorsel: string | null;
  gerekliMiktar: number;
  toplamStok: number;
  rezerveStok: number;
  rezerveKuyruk: number;
  kalanSerbest: number;
  eksikMiktar: number;
};

export type HammaddeYeterlilikDto = {
  yeterli: boolean;
  items: HammaddeYeterlilikItemDto[];
};

/**
 * İş emri kapanışında planlanan miktar ile vardiya kayıtlarından
 * toplanan gerçek üretim miktarını karşılaştırır.
 */
export async function repoGetUretimKarsilastirma(id: string): Promise<UretimKarsilastirma | null> {
  const row = await repoGetById(id);
  if (!row) return null;

  const planlananMiktar = Number(row.planlanan_miktar ?? 0);

  const [agg] = await db
    .select({
      toplamUretilen: sql<string>`COALESCE(SUM(${operatorGunlukKayitlari.ek_uretim_miktari}), 0)`,
      toplamFire: sql<string>`COALESCE(SUM(${operatorGunlukKayitlari.fire_miktari}), 0)`,
      netUretilen: sql<string>`COALESCE(SUM(${operatorGunlukKayitlari.net_miktar}), 0)`,
    })
    .from(operatorGunlukKayitlari)
    .where(eq(operatorGunlukKayitlari.uretim_emri_id, id));

  const toplamUretilen = Number(agg?.toplamUretilen ?? 0);
  const toplamFire = Number(agg?.toplamFire ?? 0);
  const netUretilen = Number(agg?.netUretilen ?? 0);

  return {
    planlananMiktar,
    toplamUretilen,
    toplamFire,
    netUretilen,
    fark: netUretilen - planlananMiktar,
  };
}

export async function repoGetHammaddeYeterlilik(id: string): Promise<HammaddeYeterlilikDto | null> {
  const target = await repoGetById(id);
  if (!target) return null;

  // 1. Get our requirements
  const myRez = await db
    .select({
      urunId: hammaddeRezervasyonlari.urun_id,
      miktar: hammaddeRezervasyonlari.miktar,
    })
    .from(hammaddeRezervasyonlari)
    .innerJoin(urunler, eq(hammaddeRezervasyonlari.urun_id, urunler.id))
    .where(
      and(
        eq(hammaddeRezervasyonlari.uretim_emri_id, id),
        eq(hammaddeRezervasyonlari.durum, 'rezerve'),
        sql`${urunler.kategori} != 'operasyonel_ym'`,
        eq(urunler.stok_takip_aktif, 1),
      ),
    );

  if (myRez.length === 0) return { yeterli: true, items: [] };

  const uniqueUrunIds = Array.from(new Set(myRez.map((r) => r.urunId)));

  // 2. Get all active reservations for these materials (except ours)
  const others = await db
    .select({
      uretimEmriId: hammaddeRezervasyonlari.uretim_emri_id,
      urunId: hammaddeRezervasyonlari.urun_id,
      miktar: hammaddeRezervasyonlari.miktar,
      planBitis: sql<string | null>`(
        SELECT MAX(planlanan_bitis) FROM makine_kuyrugu
        WHERE uretim_emri_id = ${hammaddeRezervasyonlari.uretim_emri_id}
      )`,
      altBitis: uretimEmirleri.bitis_tarihi,
      createdAt: uretimEmirleri.created_at,
    })
    .from(hammaddeRezervasyonlari)
    .innerJoin(uretimEmirleri, eq(hammaddeRezervasyonlari.uretim_emri_id, uretimEmirleri.id))
    .where(
      and(
        inArray(hammaddeRezervasyonlari.urun_id, uniqueUrunIds),
        eq(hammaddeRezervasyonlari.durum, 'rezerve'),
        sql`${hammaddeRezervasyonlari.uretim_emri_id} != ${id}`,
        eq(uretimEmirleri.is_active, 1),
        sql`${uretimEmirleri.durum} NOT IN ('tamamlandi', 'iptal')`,
      ),
    );

  // 3. Get actual stocks
  const stocks = await db
    .select({
      id: urunler.id,
      kod: urunler.kod,
      ad: urunler.ad,
      gorsel: urunler.image_url,
      stok: urunler.stok,
      rezerveStok: urunler.rezerve_stok,
      stokTakipAktif: urunler.stok_takip_aktif,
    })
    .from(urunler)
    .where(inArray(urunler.id, uniqueUrunIds));

  const stockMap = new Map(stocks.map((s) => [s.id, s]));

  // 4. Determine target priority date
  const [targetPlanResult] = await db
    .select({ val: sql<string | null>`MAX(planlanan_bitis)` })
    .from(makineKuyrugu)
    .where(eq(makineKuyrugu.uretim_emri_id, id));
  
  const targetPlanDate = targetPlanResult?.val ?? target.bitis_tarihi ?? target.created_at;

  const resultItems: HammaddeYeterlilikItemDto[] = [];
  let overallYeterli = true;

  for (const urunId of uniqueUrunIds) {
    const sInfo = stockMap.get(urunId);
    const myNeeded = myRez.filter((r) => r.urunId === urunId).reduce((sum, r) => sum + Number(r.miktar), 0);
    const stokTakipAktif = sInfo?.stokTakipAktif !== 0;
    
    // Sum "others" that end BEFORE us
    const higherPriorityRezMiktar = others
      .filter((o) => o.urunId === urunId)
      .filter((o) => {
        const oPlan = o.planBitis ?? o.altBitis ?? o.createdAt;
        if (!oPlan) return true; 
        if (!targetPlanDate) return false;
        return new Date(oPlan).getTime() <= new Date(targetPlanDate).getTime();
      })
      .reduce((sum, o) => sum + Number(o.miktar), 0);

    const totalStok = Number(sInfo?.stok ?? 0);
    const toplamRezerve = Number(sInfo?.rezerveStok ?? 0);
    const kalanSerbest = stokTakipAktif ? Math.max(0, totalStok - higherPriorityRezMiktar) : myNeeded;
    const eksik = stokTakipAktif ? Math.max(0, myNeeded - kalanSerbest) : 0;

    if (eksik > 0) overallYeterli = false;

    resultItems.push({
      urunId,
      urunKod: sInfo?.kod ?? null,
      urunAd: sInfo?.ad ?? null,
      urunGorsel: sInfo?.gorsel ?? null,
      gerekliMiktar: myNeeded,
      toplamStok: totalStok,
      rezerveStok: toplamRezerve,
      rezerveKuyruk: higherPriorityRezMiktar,
      kalanSerbest,
      eksikMiktar: eksik,
    });
  }

  return {
    yeterli: overallYeterli,
    items: resultItems,
  };
}
