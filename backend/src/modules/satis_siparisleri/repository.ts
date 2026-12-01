import { randomUUID } from 'node:crypto';

import { and, asc, desc, eq, getTableColumns, inArray, notInArray, like, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';

import { db } from '@/db/client';

import { satisSiparisleri, siparisKalemleri, type EnrichedSatisSiparisRow, type EnrichedSiparisKalemRow } from './schema';
import { musteriler } from '@/modules/musteriler/schema';
import { urunler } from '@/modules/urunler/schema';
import { sevkiyatKalemleri } from '@/modules/operator/schema';
import { uretimEmirleri, uretimEmriSiparisKalemleri } from '@/modules/uretim_emirleri/schema';
import { hareketler } from '@/modules/hareketler/schema';
import { teklifler, teklifRevizyonlari } from '@/modules/teklifler/schema';
import { transitionMultipleKalemDurum, canEditSiparis, canDeleteSiparis, canCloseSiparis } from './kalem-durum.service';
import type { CreateBody, IslemlerQuery, ListQuery, PatchBody } from './validation';

type ListResult = {
  items: EnrichedSatisSiparisRow[];
  total: number;
};

type DetailResult = {
  siparis: EnrichedSatisSiparisRow;
  items: EnrichedSiparisKalemRow[];
};

export type SiparisOzet = {
  kalemSayisi: number;
  toplamMiktar: number;
  toplamFiyat: number;
  aktarilanMiktar: number;
  kalanMiktar: number;
  uretimPlanlananMiktar: number;
  uretimTamamlananMiktar: number;
  sevkEdilenMiktar: number;
  kilitli: boolean;
};

function buildWhere(query: ListQuery): SQL | undefined {
  const conditions: SQL[] = [];
  if (query.q) conditions.push(like(satisSiparisleri.siparis_no, `%${query.q}%`));
  if (query.musteriId) conditions.push(eq(satisSiparisleri.musteri_id, query.musteriId));
  if (query.durum) conditions.push(eq(satisSiparisleri.durum, query.durum));
  if (typeof query.isActive === 'boolean') conditions.push(eq(satisSiparisleri.is_active, query.isActive ? 1 : 0));
  if (!query.tamamlananlariGoster) {
    conditions.push(notInArray(satisSiparisleri.durum, ['tamamlandi', 'iptal', 'kapali']));
  }
  if (conditions.length === 0) return undefined;
  if (conditions.length === 1) return conditions[0];
  return and(...conditions);
}

function getOrderBy(query: ListQuery) {
  if (query.sort === 'siparis_tarihi') return query.order === 'asc' ? asc(satisSiparisleri.siparis_tarihi) : desc(satisSiparisleri.siparis_tarihi);
  if (query.sort === 'siparis_no') return query.order === 'asc' ? asc(satisSiparisleri.siparis_no) : desc(satisSiparisleri.siparis_no);
  return query.order === 'asc' ? asc(satisSiparisleri.created_at) : desc(satisSiparisleri.created_at);
}

function mapSiparisInsert(data: CreateBody): typeof satisSiparisleri.$inferInsert {
  return {
    id: randomUUID(),
    siparis_no: data.siparisNo,
    musteri_id: data.musteriId,
    siparis_tarihi: new Date(data.siparisTarihi),
    termin_tarihi: data.terminTarihi ? new Date(data.terminTarihi) : undefined,
    durum: data.durum,
    aciklama: data.aciklama,
    ekstra_indirim_orani: data.ekstraIndirimOrani.toFixed(2),
    is_active: typeof data.isActive === 'boolean' ? (data.isActive ? 1 : 0) : undefined,
  };
}

function mapSiparisPatch(data: PatchBody): Partial<typeof satisSiparisleri.$inferInsert> {
  const payload: Partial<typeof satisSiparisleri.$inferInsert> = {};
  if (data.siparisNo !== undefined) payload.siparis_no = data.siparisNo;
  if (data.musteriId !== undefined) payload.musteri_id = data.musteriId;
  if (data.siparisTarihi !== undefined) payload.siparis_tarihi = new Date(data.siparisTarihi);
  if (data.terminTarihi !== undefined) payload.termin_tarihi = new Date(data.terminTarihi);
  if (data.durum !== undefined) payload.durum = data.durum;
  if (data.aciklama !== undefined) payload.aciklama = data.aciklama;
  if (data.ekstraIndirimOrani !== undefined) payload.ekstra_indirim_orani = data.ekstraIndirimOrani.toFixed(2);
  if (data.isActive !== undefined) payload.is_active = data.isActive ? 1 : 0;
  return payload;
}

function mapKalemInsert(siparisId: string, items: CreateBody['items'] | PatchBody['items']) {
  if (!items || items.length === 0) return [];
  return items.map((item) => ({
    id: randomUUID(),
    siparis_id: siparisId,
    urun_id: item.urunId,
    miktar: item.miktar.toFixed(4),
    birim_fiyat: item.birimFiyat.toFixed(2),
    sira: item.sira,
  }));
}

export async function repoGetSiparisOzetleri(siparisIds: string[]): Promise<Map<string, SiparisOzet>> {
  const empty = new Map<string, SiparisOzet>();
  if (siparisIds.length === 0) return empty;

  const [kalemRows, uretimeAktarimRows, sevkiyatRows] = await Promise.all([
    db
      .select({
        siparisId: siparisKalemleri.siparis_id,
        kalemSayisi: sql<number>`count(*)`,
        toplamMiktar: sql<string>`coalesce(sum(${siparisKalemleri.miktar}), 0)`,
        // Brut toplam (indirimsiz, KDV hariç)
        brutFiyat: sql<string>`coalesce(sum(${siparisKalemleri.miktar} * ${siparisKalemleri.birim_fiyat}), 0)`,
        // KDV tutarı (indirimsiz; kdv_orani default 20 kullanılır)
        brutKdvFiyat: sql<string>`coalesce(sum(${siparisKalemleri.miktar} * ${siparisKalemleri.birim_fiyat} * coalesce(${urunler.kdv_orani}, 20) / 100), 0)`,
      })
      .from(siparisKalemleri)
      .leftJoin(urunler, eq(urunler.id, siparisKalemleri.urun_id))
      .where(inArray(siparisKalemleri.siparis_id, siparisIds))
      .groupBy(siparisKalemleri.siparis_id),
    db
      .select({
        siparisId: siparisKalemleri.siparis_id,
        aktarilanMiktar: sql<string>`coalesce(sum(${uretimEmriSiparisKalemleri.miktar}), 0)`,
      })
      .from(uretimEmriSiparisKalemleri)
      .innerJoin(siparisKalemleri, eq(uretimEmriSiparisKalemleri.siparis_kalem_id, siparisKalemleri.id))
      .innerJoin(uretimEmirleri, eq(uretimEmriSiparisKalemleri.uretim_emri_id, uretimEmirleri.id))
      .where(
        and(
          inArray(siparisKalemleri.siparis_id, siparisIds),
          eq(uretimEmirleri.is_active, 1),
          sql`${uretimEmirleri.durum} != 'iptal'`,
        ),
      )
      .groupBy(siparisKalemleri.siparis_id),

    db
      .select({
        siparisId: siparisKalemleri.siparis_id,
        sevkEdilenMiktar: sql<string>`coalesce(sum(${sevkiyatKalemleri.miktar}), 0)`,
      })
      .from(sevkiyatKalemleri)
      .innerJoin(siparisKalemleri, eq(sevkiyatKalemleri.siparis_kalem_id, siparisKalemleri.id))
      .where(inArray(siparisKalemleri.siparis_id, siparisIds))
      .groupBy(siparisKalemleri.siparis_id),
  ]);

  for (const siparisId of siparisIds) {
    empty.set(siparisId, {
        kalemSayisi: 0,
        toplamMiktar: 0,
        toplamFiyat: 0,
        aktarilanMiktar: 0,
        kalanMiktar: 0,
        uretimPlanlananMiktar: 0,
        uretimTamamlananMiktar: 0,
        sevkEdilenMiktar: 0,
        kilitli: false,
      });
  }

  // Siparis ana verilerini ve musteri iskontosunu cek
  const siparisler = await db
    .select({
      id: satisSiparisleri.id,
      ekstraIndirimOrani: satisSiparisleri.ekstra_indirim_orani,
      musteriIskonto: musteriler.iskonto,
    })
    .from(satisSiparisleri)
    .leftJoin(musteriler, eq(musteriler.id, satisSiparisleri.musteri_id))
    .where(inArray(satisSiparisleri.id, siparisIds));

  const siparisMap = new Map(siparisler.map(s => [s.id, s]));

  for (const row of kalemRows) {
    const s = siparisMap.get(row.siparisId);
    const mIskonto = Number(s?.musteriIskonto ?? 0) / 100;
    const eIskonto = Number(s?.ekstraIndirimOrani ?? 0) / 100;
    const brut = Number(row.brutFiyat ?? 0);
    const brutKdv = Number((row as any).brutKdvFiyat ?? 0);
    // Sıralı indirim: (Brut + KDV) * (1 - m) * (1 - e) — KDV dahil genel toplam
    const genelToplam = (brut + brutKdv) * (1 - mIskonto) * (1 - eIskonto);

    empty.set(row.siparisId, {
      ...(empty.get(row.siparisId) ?? {
        kalemSayisi: 0,
        toplamMiktar: 0,
        toplamFiyat: 0,
        aktarilanMiktar: 0,
        kalanMiktar: 0,
        uretimPlanlananMiktar: 0,
        uretimTamamlananMiktar: 0,
        sevkEdilenMiktar: 0,
        kilitli: false,
      }),
      kalemSayisi: Number(row.kalemSayisi ?? 0),
      toplamMiktar: Number(row.toplamMiktar ?? 0),
      kalanMiktar: Math.max(0, Number(row.toplamMiktar ?? 0) - (empty.get(row.siparisId)?.aktarilanMiktar ?? 0)),
      toplamFiyat: genelToplam,
    });
  }

  const kalemler = await db
    .select({
      siparisId: siparisKalemleri.siparis_id,
      uretimDurumu: siparisKalemleri.uretim_durumu,
    })
    .from(siparisKalemleri)
    .where(inArray(siparisKalemleri.siparis_id, siparisIds));

  const kalemMap = new Map<string, any[]>();
  for (const k of kalemler) {
    const list = kalemMap.get(k.siparisId) ?? [];
    list.push(k.uretimDurumu);
    kalemMap.set(k.siparisId, list);
  }

  for (const row of uretimeAktarimRows) {
    const current = empty.get(row.siparisId);
    if (!current) continue;
    const items = kalemMap.get(row.siparisId) ?? [];
    empty.set(row.siparisId, {
      ...current,
      aktarilanMiktar: Number(row.aktarilanMiktar ?? 0),
      kalanMiktar: Math.max(0, current.toplamMiktar - Number(row.aktarilanMiktar ?? 0)),
      // Rev4: Kalem bazli kilitleme. canEditSiparis uretim_durumu'nu kontrol eder.
      kilitli: !canEditSiparis(items as any),
    });
  }

  for (const row of sevkiyatRows) {
    const current = empty.get(row.siparisId);
    if (!current) continue;
    empty.set(row.siparisId, {
      ...current,
      sevkEdilenMiktar: Number(row.sevkEdilenMiktar ?? 0),
    });
  }

  const uretimRows = await db
    .select({
      siparisId: siparisKalemleri.siparis_id,
      uretimEmriId: uretimEmriSiparisKalemleri.uretim_emri_id,
      planlananMiktar: sql<string>`max(${uretimEmirleri.planlanan_miktar})`,
      uretilenMiktar: sql<string>`max(${uretimEmirleri.uretilen_miktar})`,
    })
    .from(uretimEmriSiparisKalemleri)
    .innerJoin(siparisKalemleri, eq(uretimEmriSiparisKalemleri.siparis_kalem_id, siparisKalemleri.id))
    .innerJoin(uretimEmirleri, eq(uretimEmriSiparisKalemleri.uretim_emri_id, uretimEmirleri.id))
    .where(inArray(siparisKalemleri.siparis_id, siparisIds))
    .groupBy(siparisKalemleri.siparis_id, uretimEmriSiparisKalemleri.uretim_emri_id);

  for (const row of uretimRows) {
    const current = empty.get(row.siparisId);
    if (!current) continue;
    empty.set(row.siparisId, {
      ...current,
      uretimPlanlananMiktar: current.uretimPlanlananMiktar + Number(row.planlananMiktar ?? 0),
      uretimTamamlananMiktar: current.uretimTamamlananMiktar + Number(row.uretilenMiktar ?? 0),
    });
  }

  return empty;
}

export async function repoGetKalemSevkMiktarlari(siparisId: string): Promise<Map<string, number>> {
  const rows = await db
    .select({
      siparisKalemId: sevkiyatKalemleri.siparis_kalem_id,
      miktar: sql<string>`coalesce(sum(${sevkiyatKalemleri.miktar}), 0)`,
    })
    .from(sevkiyatKalemleri)
    .where(eq(sevkiyatKalemleri.siparis_id, siparisId))
    .groupBy(sevkiyatKalemleri.siparis_kalem_id);

  const result = new Map<string, number>();
  for (const row of rows) {
    if (row.siparisKalemId) result.set(row.siparisKalemId, Number(row.miktar ?? 0));
  }
  return result;
}

/**
 * Sipariş kalemleri için gerçek üretilen miktarları hesaplar.
 *
 * Çift taraflı üretimde aynı sipariş kalemine 2 ayrı üretim emri (sağ + sol Operasyonel YM)
 * bağlanır. `uretim_emirleri.uretilen_miktar` sağ ve sol için ayrı ayrı tutulur, SUM
 * çift sayımına yol açar (sağ 50 + sol 50 = 100, gerçekte 50 ana ürün üretildi).
 *
 * Doğru kaynak: `hareketler` tablosundaki **asıl ürünün giriş hareketleri** —
 *   - Tek taraflıda: `referans_tipi='uretim'` ile asıl ürün stoğu artar
 *   - Çift taraflıda: `referans_tipi='montaj'` ile asıl ürün stoğu sadece bir kez artar
 *
 * `urun_id = sk.urun_id` filtresi Operasyonel YM (sağ/sol) hareketlerini dışarıda bırakır.
 */
export async function repoGetKalemUretilenMiktarlari(siparisId: string): Promise<Map<string, number>> {
  const rows = await db
    .select({
      siparisKalemId: siparisKalemleri.id,
      miktar: sql<string>`coalesce(sum(case when ${hareketler.hareket_tipi} = 'cikis' then -${hareketler.miktar} else ${hareketler.miktar} end), 0)`,
    })
    .from(siparisKalemleri)
    .leftJoin(uretimEmriSiparisKalemleri, eq(uretimEmriSiparisKalemleri.siparis_kalem_id, siparisKalemleri.id))
    .leftJoin(
      hareketler,
      and(
        eq(hareketler.referans_id, uretimEmriSiparisKalemleri.uretim_emri_id),
        eq(hareketler.urun_id, siparisKalemleri.urun_id),
        sql`((${hareketler.hareket_tipi} = 'giris' AND ${hareketler.referans_tipi} = 'uretim') OR ${hareketler.referans_tipi} IN ('montaj','operator_geri_al'))`,
      ),
    )
    .where(eq(siparisKalemleri.siparis_id, siparisId))
    .groupBy(siparisKalemleri.id);

  const result = new Map<string, number>();
  for (const row of rows) {
    if (row.siparisKalemId) result.set(row.siparisKalemId, Number(row.miktar ?? 0));
  }
  return result;
}

export async function repoList(query: ListQuery): Promise<ListResult> {
  const where = buildWhere(query);
  const orderBy = getOrderBy(query);
  const [items, countResult] = await Promise.all([
    db
      .select({
        ...getTableColumns(satisSiparisleri),
        musteri_ad: musteriler.ad,
      })
      .from(satisSiparisleri)
      .leftJoin(musteriler, eq(musteriler.id, satisSiparisleri.musteri_id))
      .where(where)
      .orderBy(orderBy)
      .limit(query.limit)
      .offset(query.offset),
    db.select({ count: sql<number>`count(*)` }).from(satisSiparisleri).where(where),
  ]);
  return { items, total: Number(countResult[0]?.count ?? 0) };
}

export async function repoGetById(id: string): Promise<DetailResult | null> {
  const siparisRows = await db
    .select({
      ...getTableColumns(satisSiparisleri),
      musteri_ad: musteriler.ad,
      musteri_iskonto: musteriler.iskonto,
    })
    .from(satisSiparisleri)
    .leftJoin(musteriler, eq(musteriler.id, satisSiparisleri.musteri_id))
    .where(eq(satisSiparisleri.id, id))
    .limit(1);
  const siparis = siparisRows[0];
  if (!siparis) return null;
  const items = await db
    .select({
      ...getTableColumns(siparisKalemleri),
      urun_ad: urunler.ad,
      urun_kod: urunler.kod,
      kdv_orani: urunler.kdv_orani,
      aktarilan_miktar: sql<string>`(
        SELECT COALESCE(SUM(uesk.miktar), 0)
        FROM uretim_emri_siparis_kalemleri uesk
        JOIN uretim_emirleri ue ON ue.id = uesk.uretim_emri_id
        WHERE uesk.siparis_kalem_id = ${siparisKalemleri.id}
          AND ue.durum <> 'iptal'
      )`,
    })
    .from(siparisKalemleri)
    .leftJoin(urunler, eq(urunler.id, siparisKalemleri.urun_id))
    .where(eq(siparisKalemleri.siparis_id, id))
    .orderBy(asc(siparisKalemleri.sira));
  return { siparis, items };
}

export async function repoGetKaynakTeklif(siparisId: string): Promise<{ id: string; teklifNo: string; revizyonNo: number } | null> {
  const rows = await db.select({
    id: teklifler.id,
    teklifNo: teklifler.teklif_no,
    revizyonNo: sql<number>`COALESCE(MAX(${teklifRevizyonlari.revizyon_no}), 0)`,
  }).from(teklifler)
    .leftJoin(teklifRevizyonlari, eq(teklifRevizyonlari.teklif_id, teklifler.id))
    .where(eq(teklifler.donusen_siparis_id, siparisId))
    .groupBy(teklifler.id, teklifler.teklif_no)
    .limit(1);
  return rows[0] ? { ...rows[0], revizyonNo: Number(rows[0].revizyonNo) } : null;
}

async function assertOrderCustomer(tx: Pick<typeof db, 'select'>, id: string) {
  const [customer] = await tx.select({ type: musteriler.tur, status: musteriler.musteri_durumu })
    .from(musteriler).where(eq(musteriler.id, id)).limit(1).for('update');
  if (!customer || customer.type !== 'musteri' || customer.status === 'aday') {
    throw new Error('siparise_uygun_musteri_gerekli');
  }
}

export async function repoCreate(data: CreateBody): Promise<DetailResult> {
  const siparisPayload = mapSiparisInsert(data);
  const siparisId = siparisPayload.id;
  await db.transaction(async (tx) => {
    await assertOrderCustomer(tx, data.musteriId);
    await tx.insert(satisSiparisleri).values(siparisPayload);
    await tx.insert(siparisKalemleri).values(mapKalemInsert(siparisId, data.items));
  });
  const detail = await repoGetById(siparisId);
  if (!detail) throw new Error('insert_failed');
  return detail;
}

export async function repoUpdate(id: string, patch: PatchBody): Promise<DetailResult | null> {
  const current = await repoGetById(id);
  if (!current) return null;
  // Tamamlanmış sipariş hiçbir şekilde düzenlenemez
  if (current.siparis.durum === 'tamamlandi') {
    throw new Error('siparis_kilitli');
  }
  const currentItems = current.items.map((i) => i.uretim_durumu as any);

  if (patch.items !== undefined && !canEditSiparis(currentItems)) {
    const err = new Error('siparis_kilitli');
    (err as any).detail = 'Üretime başlanmış sipariş kalemleri değiştirilemez.';
    throw err;
  }

  // Üretime aktarılmış kalem varken siparişin durumu 'iptal' yapılamaz.
  // İptal etmek için önce üretim emirleri silinmeli (kalemler beklemede'ye dönmeli).
  if (patch.durum === 'iptal' && !canEditSiparis(currentItems)) {
    const err = new Error('siparis_kilitli');
    (err as any).detail = 'Üretime aktarılmış siparişin durumu iptal yapılamaz; önce üretim emirleri kaldırılmalı.';
    throw err;
  }

  if (patch.durum === 'kapali' && current.siparis.durum !== 'kapali') {
    const err = new Error('siparis_kilitli');
    (err as any).detail = 'Siparişi gerekçeli kapatma önizlemesinden kapatın.';
    throw err;
  }

  await db.transaction(async (tx) => {
    if (patch.musteriId) {
      const [latest] = await tx.select({ customerId: satisSiparisleri.musteri_id }).from(satisSiparisleri)
        .where(eq(satisSiparisleri.id, id)).limit(1).for('update');
      if (latest && patch.musteriId !== latest.customerId) await assertOrderCustomer(tx, patch.musteriId);
    }
    const siparisPatch = mapSiparisPatch(patch);
    if (Object.keys(siparisPatch).length > 0) {
      await tx.update(satisSiparisleri).set(siparisPatch).where(eq(satisSiparisleri.id, id));
    }
    if (patch.items) {
      await tx.delete(siparisKalemleri).where(eq(siparisKalemleri.siparis_id, id));
      await tx.insert(siparisKalemleri).values(mapKalemInsert(id, patch.items));
    }
  });

  return repoGetById(id);
}

export async function repoGetNextSiparisNo(): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `SS-${year}-`;
  const rows = await db
    .select({ siparis_no: satisSiparisleri.siparis_no })
    .from(satisSiparisleri)
    .where(like(satisSiparisleri.siparis_no, `${prefix}%`))
    .orderBy(desc(satisSiparisleri.siparis_no))
    .limit(1);
  const last = rows[0]?.siparis_no;
  if (!last) return `${prefix}0001`;
  const seq = Number.parseInt(last.replace(prefix, ''), 10);
  return `${prefix}${String(seq + 1).padStart(4, '0')}`;
}

// ── Auto sipariş durum refresh ────────────────────────────
// Determines the correct sipariş durum from linked üretim emirleri & sevkiyat data.
// Called after: üretim emri create, operator başlat, operator bitir.
export async function refreshSiparisDurum(siparisId: string): Promise<void> {
  const [siparis] = await db
    .select({ durum: satisSiparisleri.durum })
    .from(satisSiparisleri)
    .where(eq(satisSiparisleri.id, siparisId))
    .limit(1);
  if (!siparis || siparis.durum === 'kapali' || siparis.durum === 'iptal') return;

  const ozet = await repoGetSiparisOzetleri([siparisId]);
  const o = ozet.get(siparisId);
  if (!o) return;

  // Count linked üretim emirleri by state
  const uretimCounts = await db
    .select({
      durum: uretimEmirleri.durum,
      count: sql<number>`count(distinct ${uretimEmirleri.id})`,
    })
    .from(uretimEmriSiparisKalemleri)
    .innerJoin(siparisKalemleri, eq(uretimEmriSiparisKalemleri.siparis_kalem_id, siparisKalemleri.id))
    .innerJoin(uretimEmirleri, eq(uretimEmriSiparisKalemleri.uretim_emri_id, uretimEmirleri.id))
    .where(eq(siparisKalemleri.siparis_id, siparisId))
    .groupBy(uretimEmirleri.durum);

  const activeUretimCount = uretimCounts
    .filter((row) => !['tamamlandi', 'iptal'].includes(row.durum))
    .reduce((sum, row) => sum + Number(row.count), 0);

  // Priority: sevk tamamlandi > kismen sevk > üretimde > üretim bitti (sevk bekliyor) > planlandi > onaylandi
  let yeniDurum: string | null = null;
  if (o.toplamMiktar > 0 && o.sevkEdilenMiktar >= o.toplamMiktar) {
    yeniDurum = 'kapali';
  } else if (o.sevkEdilenMiktar > 0) {
    yeniDurum = 'kismen_sevk';
  } else if (activeUretimCount > 0) {
    yeniDurum = 'uretimde';
  } else if (o.aktarilanMiktar > 0) {
    yeniDurum = 'planlandi';
  } else {
    // Hiç üretim emri bağlı değil (silindi veya hiç oluşturulmadı) → onaylandi'ya geri dön
    yeniDurum = 'onaylandi';
  }

  if (yeniDurum && yeniDurum !== siparis.durum) {
    await db
      .update(satisSiparisleri)
      .set({ durum: yeniDurum })
      .where(eq(satisSiparisleri.id, siparisId));
  }
}

// Returns distinct sipariş IDs linked to a given üretim emri via junction table
export async function getSiparisIdsByUretimEmriId(uretimEmriId: string): Promise<string[]> {
  const rows = await db
    .select({ siparisId: siparisKalemleri.siparis_id })
    .from(uretimEmriSiparisKalemleri)
    .innerJoin(siparisKalemleri, eq(uretimEmriSiparisKalemleri.siparis_kalem_id, siparisKalemleri.id))
    .where(eq(uretimEmriSiparisKalemleri.uretim_emri_id, uretimEmriId));
  return [...new Set(rows.map((r) => r.siparisId))];
}

/** Keep the order line tied to finished goods and every linked part, not to a single UE finish. */
export async function reconcileKalemUretimDurum(kalemId: string): Promise<string | null> {
  const [kalem] = await db.select({ urunId: siparisKalemleri.urun_id, miktar: siparisKalemleri.miktar })
    .from(siparisKalemleri).where(eq(siparisKalemleri.id, kalemId)).limit(1);
  if (!kalem) return null;
  const linked = await db.select({
    id: uretimEmirleri.id,
    durum: uretimEmirleri.durum,
    taraf: uretimEmirleri.taraf,
    uretilenMiktar: uretimEmirleri.uretilen_miktar,
  }).from(uretimEmriSiparisKalemleri)
    .innerJoin(uretimEmirleri, eq(uretimEmriSiparisKalemleri.uretim_emri_id, uretimEmirleri.id))
    .where(and(eq(uretimEmriSiparisKalemleri.siparis_kalem_id, kalemId), sql`${uretimEmirleri.durum} <> 'iptal'`));
  const emirIds = [...new Set(linked.map((row) => row.id))];
  if (!emirIds.length) {
    await db.update(siparisKalemleri).set({ uretim_durumu: 'beklemede' }).where(eq(siparisKalemleri.id, kalemId));
    return 'beklemede';
  }
  const [movement] = await db.select({ miktar: sql<string>`COALESCE(SUM(CASE WHEN ${hareketler.hareket_tipi} = 'cikis' THEN -${hareketler.miktar} ELSE ${hareketler.miktar} END), 0)` })
    .from(hareketler)
    .where(and(inArray(hareketler.referans_id, emirIds), eq(hareketler.urun_id, kalem.urunId), sql`((${hareketler.hareket_tipi} = 'giris' AND ${hareketler.referans_tipi} = 'uretim') OR ${hareketler.referans_tipi} IN ('montaj','operator_geri_al'))`));
  const target = Number(kalem.miktar);
  const sides = new Map<string, number>();
  for (const row of linked) {
    if (row.taraf === 'sag' || row.taraf === 'sol') sides.set(row.taraf, (sides.get(row.taraf) ?? 0) + Number(row.uretilenMiktar));
  }
  const partsEnough = sides.size === 0 || (sides.has('sag') && sides.has('sol') &&
    (sides.get('sag') ?? 0) >= target && (sides.get('sol') ?? 0) >= target);
  const complete = linked.every((row) => row.durum === 'tamamlandi') &&
    partsEnough && Number(movement?.miktar ?? 0) >= target;
  const next = complete ? 'uretim_tamamlandi'
    : linked.some((row) => row.durum === 'uretimde' || Number(row.uretilenMiktar) > 0) ? 'uretiliyor'
    : linked.some((row) => row.durum === 'planlandi' || row.durum === 'montaj_bekliyor') ? 'makineye_atandi'
    : 'uretime_aktarildi';
  await db.update(siparisKalemleri).set({ uretim_durumu: next }).where(eq(siparisKalemleri.id, kalemId));
  return next;
}

// Returns distinct sipariş kalem IDs linked to a given üretim emri via junction table
export async function getKalemIdsByUretimEmriId(uretimEmriId: string, conn: typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0] = db): Promise<string[]> {
  const rows = await conn
    .select({ kalemId: uretimEmriSiparisKalemleri.siparis_kalem_id })
    .from(uretimEmriSiparisKalemleri)
    .where(eq(uretimEmriSiparisKalemleri.uretim_emri_id, uretimEmriId));
  return rows.map((r) => r.kalemId);
}

// ============================================================
// Siparis Islemleri — kalem bazli flat liste
// ============================================================

export interface SiparisIslemSatiri {
  kalemId: string;
  siparisId: string;
  siparisNo: string;
  musteriId: string;
  musteriAd: string;
  urunId: string;
  urunAd: string;
  urunKod: string;
  urunAltGrup: string | null;
  urunStok: number;
  urunBirim: string;
  miktar: number;
  aktarilanMiktar: number;
  kalanMiktar: number;
  uretilenMiktar: number;
  uretimKalanMiktar: number;
  birimFiyat: number;
  uretimDurumu: string;
  sevkEdilenMiktar: number;
  sevkKalanMiktar: number;
  uretimEmriId: string | null;
  planlananBitis: string | null;
  gercekBitis: string | null;
  terminTarihi: string | null;
}

export async function repoListIslemler(q: IslemlerQuery): Promise<{ items: SiparisIslemSatiri[]; total: number }> {
  // Sevk edilen miktar hem DTO'da hem de "tamamlananları gizle" kuralında aynı
  // kaynaktan hesaplanır. Böylece ekran ve filtre birbirinden sapmaz.
  const sevkSubquery = sql<string>`COALESCE((
    SELECT SUM(sk2.miktar) FROM sevkiyat_kalemleri sk2
    WHERE sk2.siparis_kalem_id = ${siparisKalemleri.id}
  ), 0)`;

  const conditions: SQL[] = [
    eq(satisSiparisleri.is_active, 1),
  ];

  if (q.q) {
    conditions.push(
      sql`(${urunler.ad} LIKE ${'%' + q.q + '%'} OR ${satisSiparisleri.siparis_no} LIKE ${'%' + q.q + '%'} OR ${musteriler.ad} LIKE ${'%' + q.q + '%'})`,
    );
  }
  if (q.musteriId) conditions.push(eq(satisSiparisleri.musteri_id, q.musteriId));
  if (q.urunId) conditions.push(eq(siparisKalemleri.urun_id, q.urunId));
  if (q.uretimDurumu) conditions.push(eq(siparisKalemleri.uretim_durumu, q.uretimDurumu));

  if (q.gizleTamamlanan) {
    conditions.push(
      notInArray(satisSiparisleri.durum, ['kapali', 'iptal', 'tamamlandi']),
    );
    // Bir kalem yalnız üretim VE sevk birlikte tamamlandığında listeden düşer.
    conditions.push(
      sql`NOT (
        ${siparisKalemleri.uretim_durumu} = 'uretim_tamamlandi'
        AND ${sevkSubquery} >= ${siparisKalemleri.miktar}
      )`,
    );
  }

  // Üretilen miktarı asıl ürünün giriş hareketleri üzerinden topla.
  // `uretim_emirleri.uretilen_miktar` çift taraflı (sağ+sol Operasyonel YM) emirlerde
  // aynı sipariş kalemine bağlı 2 satır olduğundan SUM çift sayar.
  // hareketler.urun_id = sk.urun_id filtresi sadece asıl ürünün giriş kayıtlarını alır.
  const uretilenSubquery = sql<string>`COALESCE((
    SELECT SUM(CASE WHEN h.hareket_tipi = 'cikis' THEN -h.miktar ELSE h.miktar END)
    FROM uretim_emri_siparis_kalemleri uesk_u
    INNER JOIN hareketler h
      ON h.referans_id = uesk_u.uretim_emri_id
      AND h.urun_id = ${siparisKalemleri.urun_id}
      AND ((h.hareket_tipi = 'giris' AND h.referans_tipi = 'uretim') OR h.referans_tipi IN ('montaj','operator_geri_al'))
    WHERE uesk_u.siparis_kalem_id = ${siparisKalemleri.id}
  ), 0)`;

  const aktarilanSubquery = sql<string>`COALESCE((
    SELECT SUM(uesk_a.miktar)
    FROM uretim_emri_siparis_kalemleri uesk_a
    INNER JOIN uretim_emirleri ue_a ON ue_a.id = uesk_a.uretim_emri_id
    WHERE uesk_a.siparis_kalem_id = ${siparisKalemleri.id}
      AND ue_a.durum <> 'iptal'
  ), 0)`;

  // UE id subquery
  const ueIdSubquery = sql<string>`(
    SELECT uesk.uretim_emri_id FROM uretim_emri_siparis_kalemleri uesk
    WHERE uesk.siparis_kalem_id = ${siparisKalemleri.id}
    LIMIT 1
  )`;

  // Planlanan bitis subquery (montaj operasyonunun veya tek operasyonun planlanan_bitis'i)
  const planlananBitisSubquery = sql<string>`(
    SELECT MAX(eop.planlanan_bitis) FROM uretim_emri_operasyonlari eop
    INNER JOIN uretim_emri_siparis_kalemleri uesk2 ON uesk2.uretim_emri_id = eop.uretim_emri_id
    WHERE uesk2.siparis_kalem_id = ${siparisKalemleri.id}
  )`;

  // Tamamlanan üretimde planlanan tarih yerine operasyonların gerçek bitişi gösterilir.
  const gercekBitisSubquery = sql<string>`(
    SELECT MAX(eop3.gercek_bitis) FROM uretim_emri_operasyonlari eop3
    INNER JOIN uretim_emri_siparis_kalemleri uesk3 ON uesk3.uretim_emri_id = eop3.uretim_emri_id
    WHERE uesk3.siparis_kalem_id = ${siparisKalemleri.id}
  )`;

  const where = and(...conditions);

  const baseQuery = db
    .select({
      kalemId: siparisKalemleri.id,
      siparisId: siparisKalemleri.siparis_id,
      siparisNo: satisSiparisleri.siparis_no,
      musteriId: satisSiparisleri.musteri_id,
      musteriAd: musteriler.ad,
      urunId: siparisKalemleri.urun_id,
      urunAd: urunler.ad,
      urunKod: urunler.kod,
      urunAltGrup: urunler.alt_grup,
      urunStok: urunler.stok,
      urunBirim: urunler.birim,
      miktar: siparisKalemleri.miktar,
      aktarilanMiktar: aktarilanSubquery,
      uretilenMiktar: uretilenSubquery,
      birimFiyat: siparisKalemleri.birim_fiyat,
      uretimDurumu: siparisKalemleri.uretim_durumu,
      sevkEdilenMiktar: sevkSubquery,
      uretimEmriId: ueIdSubquery,
      planlananBitis: planlananBitisSubquery,
      gercekBitis: gercekBitisSubquery,
      terminTarihi: satisSiparisleri.termin_tarihi,
    })
    .from(siparisKalemleri)
    .innerJoin(satisSiparisleri, eq(siparisKalemleri.siparis_id, satisSiparisleri.id))
    .innerJoin(musteriler, eq(satisSiparisleri.musteri_id, musteriler.id))
    .innerJoin(urunler, eq(siparisKalemleri.urun_id, urunler.id))
    .where(where);

  const [rows, countResult] = await Promise.all([
    baseQuery
      .orderBy(q.order === 'asc' ? asc(satisSiparisleri.created_at) : desc(satisSiparisleri.created_at))
      .limit(q.limit)
      .offset(q.offset),
    db
      .select({ count: sql<number>`count(*)` })
      .from(siparisKalemleri)
      .innerJoin(satisSiparisleri, eq(siparisKalemleri.siparis_id, satisSiparisleri.id))
      .innerJoin(musteriler, eq(satisSiparisleri.musteri_id, musteriler.id))
      .innerJoin(urunler, eq(siparisKalemleri.urun_id, urunler.id))
      .where(where),
  ]);

  return {
    items: rows.map((r) => {
      const miktar = Number(r.miktar);
      const aktarilanMiktar = Number(r.aktarilanMiktar ?? 0);
      const uretilenMiktar = Number(r.uretilenMiktar ?? 0);
      const sevkEdilenMiktar = Number(r.sevkEdilenMiktar ?? 0);
      return {
      kalemId: r.kalemId,
      siparisId: r.siparisId,
      siparisNo: r.siparisNo,
      musteriId: r.musteriId,
      musteriAd: r.musteriAd ?? '',
      urunId: r.urunId,
      urunAd: r.urunAd ?? '',
      urunKod: r.urunKod ?? '',
      urunAltGrup: r.urunAltGrup ?? null,
      urunStok: Number(r.urunStok ?? 0),
      urunBirim: r.urunBirim ?? '',
      miktar,
      aktarilanMiktar,
      kalanMiktar: Math.max(miktar - aktarilanMiktar, 0),
      uretilenMiktar,
      uretimKalanMiktar: Math.max(miktar - uretilenMiktar, 0),
      birimFiyat: Number(r.birimFiyat),
      uretimDurumu: r.uretimDurumu,
      sevkEdilenMiktar,
      sevkKalanMiktar: Math.max(miktar - sevkEdilenMiktar, 0),
      uretimEmriId: r.uretimEmriId ?? null,
      planlananBitis: r.planlananBitis
        ? String(r.planlananBitis).replace(' ', 'T') + 'Z'
        : null,
      gercekBitis: r.uretimDurumu === 'uretim_tamamlandi' && uretilenMiktar >= miktar && r.gercekBitis
        ? String(r.gercekBitis).replace(' ', 'T') + 'Z'
        : null,
      terminTarihi: r.terminTarihi ? String(r.terminTarihi).slice(0, 10) : null,
    };
    }),
    total: Number(countResult[0]?.count ?? 0),
  };
}

export async function repoDelete(id: string): Promise<void> {
  const current = await repoGetById(id);
  if (!current) return;

  const currentItems = current.items.map((i) => i.uretim_durumu as any);
  if (!canDeleteSiparis(currentItems)) {
    const err = new Error('siparis_kilitli');
    (err as any).detail = 'Üretim veya sevkiyat süreci başlamış siparişler silinemez.';
    throw err;
  }
  await db.transaction(async (tx) => {
    await tx.delete(siparisKalemleri).where(eq(siparisKalemleri.siparis_id, id));
    await tx.delete(satisSiparisleri).where(eq(satisSiparisleri.id, id));
  });
}
