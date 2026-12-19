import { sideAssemblyContext } from '@/modules/_shared/mamul';
import { activeMachineQueue, pendingInsertionIndex, queueVersion } from '@/modules/is_yukler/kuyruk-onizleme';
import { resequenceMakine } from '@/modules/is_yukler/repository';
import { loadQueueEstimates } from '@/modules/_shared/kuyruk-tahmin';
import { randomUUID } from 'node:crypto';

import { and, asc, desc, eq, inArray, isNull, like, ne, or, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';

import { db } from '@/db/client';
import { assertKalipMakineUyumlu } from '@/modules/_shared/kalip-makine';
import { kalipUyumluMakineler, kaliplar, tatiller } from '@/modules/tanimlar/schema';
import { karsiOperasyon } from '@/modules/uretim_emirleri/montaj-taraf';
import { readMontajKalemleri } from '@/modules/uretim_emirleri/repository';
import { uretimEmirleri, uretimEmriOperasyonlari } from '@/modules/uretim_emirleri/schema';
import { urunler } from '@/modules/urunler/schema';
import { recalcMakineKuyrukTarihleri, isMakineWorkingDay } from '@/modules/_shared/planlama';

import { durusKayitlari } from '@/modules/operator/schema';
import { getKalemIdsByUretimEmriId } from '@/modules/satis_siparisleri/repository';
import { transitionMultipleKalemDurum } from '@/modules/satis_siparisleri/kalem-durum.service';
import { siparisKalemleri } from '@/modules/satis_siparisleri/schema';

import { makineler, makineKuyrugu, type MakineRow } from './schema';
import type { AtaBody, CreateBody, KuyrukSiralaBody, ListQuery, PatchBody } from './validation';

const mamulUrunler = alias(urunler, 'mamul_urunler');

type ListResult = {
  items: MakineRow[];
  total: number;
};

function buildWhere(query: ListQuery): SQL | undefined {
  const conditions: SQL[] = [];
  if (query.q) conditions.push(or(like(makineler.ad, `%${query.q}%`), like(makineler.kod, `%${query.q}%`)) as SQL);
  if (query.durum) conditions.push(eq(makineler.durum, query.durum));
  if (typeof query.isActive === 'boolean') conditions.push(eq(makineler.is_active, query.isActive ? 1 : 0));
  if (conditions.length === 0) return undefined;
  if (conditions.length === 1) return conditions[0];
  return and(...conditions);
}

function getOrderBy(query: ListQuery) {
  if (query.sort === 'ad') return query.order === 'asc' ? asc(makineler.ad) : desc(makineler.ad);
  if (query.sort === 'kod') return query.order === 'asc' ? asc(makineler.kod) : desc(makineler.kod);
  if (query.sort === 'created_at') return query.order === 'asc' ? asc(makineler.created_at) : desc(makineler.created_at);
  return asc(makineler.gosterim_sira);
}

function mapCreateInput(data: CreateBody): typeof makineler.$inferInsert {
  return {
    id: randomUUID(),
    kod: data.kod,
    ad: data.ad,
    tonaj: typeof data.tonaj === 'number' ? data.tonaj.toFixed(2) : undefined,
    saatlik_kapasite: typeof data.saatlikKapasite === 'number' ? data.saatlikKapasite.toFixed(2) : undefined,
    calisir_24_saat: typeof data.calisir24Saat === 'boolean' ? (data.calisir24Saat ? 1 : 0) : undefined,
    ozel_takvim_aktif: typeof data.ozelTakvimAktif === 'boolean' ? (data.ozelTakvimAktif ? 1 : 0) : undefined,
    ozel_takvim_baslangic: data.ozelTakvimBaslangic,
    ozel_takvim_bitis: data.ozelTakvimBitis,
    operator_de_goster: typeof data.operatorDeGoster === 'boolean' ? (data.operatorDeGoster ? 1 : 0) : undefined,
    is_yuklerinde_goster: typeof data.isYuklerindeGoster === 'boolean' ? (data.isYuklerindeGoster ? 1 : 0) : undefined,
    durum: data.durum,
    is_active: typeof data.isActive === 'boolean' ? (data.isActive ? 1 : 0) : undefined,
  };
}

function mapPatchInput(data: PatchBody): Partial<typeof makineler.$inferInsert> {
  const payload: Partial<typeof makineler.$inferInsert> = {};
  if (data.kod !== undefined) payload.kod = data.kod;
  if (data.ad !== undefined) payload.ad = data.ad;
  if (data.tonaj !== undefined) payload.tonaj = data.tonaj.toFixed(2);
  if (data.saatlikKapasite !== undefined) payload.saatlik_kapasite = data.saatlikKapasite.toFixed(2);
  if (data.calisir24Saat !== undefined) payload.calisir_24_saat = data.calisir24Saat ? 1 : 0;
  if (data.ozelTakvimAktif !== undefined) payload.ozel_takvim_aktif = data.ozelTakvimAktif ? 1 : 0;
  if (data.ozelTakvimBaslangic !== undefined) payload.ozel_takvim_baslangic = data.ozelTakvimBaslangic;
  if (data.ozelTakvimBitis !== undefined) payload.ozel_takvim_bitis = data.ozelTakvimBitis;
  if (data.operatorDeGoster !== undefined) payload.operator_de_goster = data.operatorDeGoster ? 1 : 0;
  if (data.isYuklerindeGoster !== undefined) payload.is_yuklerinde_goster = data.isYuklerindeGoster ? 1 : 0;
  if (data.durum !== undefined) payload.durum = data.durum;
  if (data.isActive !== undefined) payload.is_active = data.isActive ? 1 : 0;
  return payload;
}

export async function repoListKaliplarByMakineIds(makineIds: string[]) {
  if (!makineIds.length) return {};
  const rows = await db
    .select({
      makineId: kalipUyumluMakineler.makine_id,
      kalipId: kaliplar.id,
      kalipKod: kaliplar.kod,
      kalipAd: kaliplar.ad,
    })
    .from(kalipUyumluMakineler)
    .innerJoin(kaliplar, eq(kalipUyumluMakineler.kalip_id, kaliplar.id))
    .where(inArray(kalipUyumluMakineler.makine_id, makineIds));

  return rows.reduce<Record<string, Array<{ id: string; kod: string; ad: string }>>>((acc, row) => {
    const item = { id: row.kalipId, kod: row.kalipKod, ad: row.kalipAd };
    acc[row.makineId] = [...(acc[row.makineId] ?? []), item];
    return acc;
  }, {});
}

export async function repoList(query: ListQuery): Promise<ListResult> {
  const where = buildWhere(query);
  const orderBy = getOrderBy(query);
  const [items, countResult] = await Promise.all([
    db.select().from(makineler).where(where).orderBy(orderBy).limit(query.limit).offset(query.offset),
    db.select({ count: sql<number>`count(*)` }).from(makineler).where(where),
  ]);
  return { items, total: Number(countResult[0]?.count ?? 0) };
}

export async function repoGetById(id: string): Promise<MakineRow | null> {
  const rows = await db.select().from(makineler).where(eq(makineler.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function repoCreate(data: CreateBody): Promise<MakineRow> {
  const payload = mapCreateInput(data);
  await db.transaction(async (tx) => {
    await tx.insert(makineler).values(payload);
    if (data.kalipIds?.length) {
      await tx.insert(kalipUyumluMakineler).values(
        data.kalipIds.map((kalipId) => ({
          id: randomUUID(),
          makine_id: payload.id,
          kalip_id: kalipId,
        })),
      );
    }
  });
  const row = await repoGetById(payload.id);
  if (!row) throw new Error('insert_failed');
  return row;
}

export async function repoUpdate(id: string, patch: PatchBody): Promise<MakineRow | null> {
  const payload = mapPatchInput(patch);
  await db.transaction(async (tx) => {
    const [before]=await tx.select().from(makineler).where(eq(makineler.id,id)).for("update");
    if (Object.keys(payload).length > 0) {
      await tx.update(makineler).set(payload).where(eq(makineler.id, id));
    }
    if (patch.kalipIds !== undefined) {
      await tx.delete(kalipUyumluMakineler).where(eq(kalipUyumluMakineler.makine_id, id));
      if (patch.kalipIds.length) {
        await tx.insert(kalipUyumluMakineler).values(
          patch.kalipIds.map((kalipId) => ({
            id: randomUUID(),
            makine_id: id,
            kalip_id: kalipId,
          })),
        );
      }
    }
    if (patch.calisir24Saat !== undefined || patch.ozelTakvimAktif !== undefined ||
        patch.ozelTakvimBaslangic !== undefined || patch.ozelTakvimBitis !== undefined) {
      const [after]=await tx.select().from(makineler).where(eq(makineler.id,id));
      if(before&&after&&["calisir_24_saat","ozel_takvim_aktif","ozel_takvim_baslangic","ozel_takvim_bitis"].some(k=>(before as any)[k] !== (after as any)[k])){
        const clock=new Date(Date.now()+180*60000).toISOString().slice(0,23).replace('T',' ');
        const legacy={legacy24:after.ozel_takvim_aktif===0&&after.calisir_24_saat===1,legacyStart:after.ozel_takvim_aktif?after.ozel_takvim_baslangic:null,legacyEnd:after.ozel_takvim_aktif?after.ozel_takvim_bitis:null};
        await tx.execute(sql`insert into makine_takvimleri(id,makine_id,gecerli_baslangic,haftalik,kaynak) values (${randomUUID()},${id},${clock},${JSON.stringify(legacy)},'eski_ayar')`);
      }
      await recalcMakineKuyrukTarihleri(id, tx);
    }
  });
  return repoGetById(id);
}

export async function repoDelete(id: string): Promise<void> {
  // Bağımlılık koruması: kuyruk satırı veya üretim operasyonu bağlıyken silme reddedilir.
  // Cascade silme veri kaybına yol açıyordu (yetim üretim emirleri, NULL kalıp/makine).
  const [kuyrukCount] = await db
    .select({ count: sql<number>`count(*)` })
    .from(makineKuyrugu)
    .where(eq(makineKuyrugu.makine_id, id));
  if (Number(kuyrukCount?.count ?? 0) > 0) {
    const err = new Error('makine_bagimliligi_var');
    (err as any).detail = 'Bu makine üretim kuyruğunda kullanılıyor. Önce kuyruktan çıkarın.';
    throw err;
  }
  const [opCount] = await db
    .select({ count: sql<number>`count(*)` })
    .from(uretimEmriOperasyonlari)
    .where(eq(uretimEmriOperasyonlari.makine_id, id));
  if (Number(opCount?.count ?? 0) > 0) {
    const err = new Error('makine_bagimliligi_var');
    (err as any).detail = 'Bu makineye atanmış üretim emri operasyonu var. Önce operasyonun makinesini değiştirin.';
    throw err;
  }
  await db.transaction(async (tx) => {
    await tx.delete(kalipUyumluMakineler).where(eq(kalipUyumluMakineler.makine_id, id));
    await tx.delete(makineler).where(eq(makineler.id, id));
  });
}

// =====================================================
// Kuyruk Yonetimi
// =====================================================

export type AtanmamisOperasyonDto = {
  id: string;
  uretimEmriId: string;
  emirNo: string;
  urunKod: string;
  urunAd: string;
  mamulKod: string;
  mamulAd: string;
  taraf: string | null;
  operasyonBirim: string | null;
  assemblyContext?: ReturnType<typeof sideAssemblyContext>;
  urunStok: number;
  operasyonAdi: string;
  sira: number;
  kalipId: string | null;
  hazirlikSuresiDk: number;
  cevrimSuresiSn: number;
  planlananMiktar: number;
  montaj: boolean;
  terminTarihi: string | null;
};

/** Makineye atanmamis emir operasyonlari */
export async function repoListAtanmamis(): Promise<AtanmamisOperasyonDto[]> {
  const rows = await db
    .select({
      id: uretimEmriOperasyonlari.id,
      uretimEmriId: uretimEmriOperasyonlari.uretim_emri_id,
      emirNo: uretimEmirleri.emir_no,
      urunKod: urunler.kod,
      urunAd: urunler.ad,
      mamulKod: mamulUrunler.kod,
      mamulAd: mamulUrunler.ad,
      taraf: uretimEmirleri.taraf,
      operasyonBirim: sql<string | null>`coalesce((select p.birim from urunler p where p.id=${uretimEmriOperasyonlari.uretilen_urun_id}), ${urunler.birim})`,
      partiNo: uretimEmirleri.parti_no,
      mamulUrunId: uretimEmirleri.mamul_urun_id,
      urunStok: urunler.stok,
      operasyonAdi: uretimEmriOperasyonlari.operasyon_adi,
      sira: uretimEmriOperasyonlari.sira,
      kalipId: uretimEmriOperasyonlari.kalip_id,
      hazirlikSuresiDk: uretimEmriOperasyonlari.hazirlik_suresi_dk,
      cevrimSuresiSn: uretimEmriOperasyonlari.cevrim_suresi_sn,
      planlananMiktar: uretimEmriOperasyonlari.planlanan_miktar,
      montaj: uretimEmriOperasyonlari.montaj,
      terminTarihi: uretimEmirleri.termin_tarihi,
    })
    .from(uretimEmriOperasyonlari)
    .innerJoin(uretimEmirleri, eq(uretimEmriOperasyonlari.uretim_emri_id, uretimEmirleri.id))
    .innerJoin(urunler, eq(uretimEmirleri.urun_id, urunler.id))
    .innerJoin(mamulUrunler, eq(uretimEmirleri.mamul_urun_id, mamulUrunler.id))
    .where(
      and(
        isNull(uretimEmriOperasyonlari.makine_id),
        eq(uretimEmriOperasyonlari.durum, 'bekliyor'),
        eq(uretimEmirleri.is_active, 1),
        sql`${uretimEmirleri.durum} NOT IN ('tamamlandi', 'iptal', 'montaj_bekliyor')`,
      ),
    )
    .orderBy(asc(uretimEmirleri.termin_tarihi), asc(uretimEmriOperasyonlari.sira));

  return rows.map((r) => ({
    id: r.id,
    uretimEmriId: r.uretimEmriId,
    emirNo: r.emirNo,
    urunKod: r.urunKod,
    urunAd: r.urunAd,
    mamulKod: r.mamulKod,
    mamulAd: r.mamulAd,
    taraf: r.taraf ?? null,
    operasyonBirim: r.operasyonBirim,
    assemblyContext: sideAssemblyContext({ ...r, id: r.uretimEmriId }),
    urunStok: Number(r.urunStok ?? 0),
    operasyonAdi: r.operasyonAdi,
    sira: r.sira,
    kalipId: r.kalipId ?? null,
    hazirlikSuresiDk: r.hazirlikSuresiDk,
    cevrimSuresiSn: Number(r.cevrimSuresiSn),
    planlananMiktar: Number(r.planlananMiktar),
    montaj: r.montaj === 1,
    terminTarihi: r.terminTarihi ? String(r.terminTarihi).slice(0, 10) : null,
  }));
}

export type KuyrukItemDto = {
  id: string;
  makineId: string;
  uretimEmriId: string;
  emirOperasyonId: string | null;
  emirNo: string;
  urunKod: string;
  urunAd: string;
  mamulKod: string;
  mamulAd: string;
  taraf: string | null;
  urunStok: number;
  operasyonAdi: string;
  sira: number;
  planlananSureDk: number;
  hazirlikSuresiDk: number;
  cevrimSuresiSn: number;
  planlananMiktar: number;
  uretilenMiktar: number;
  fireMiktar: number;
  montaj: boolean;
  terminTarihi: string | null;
  musteriOzet: string | null;
  planlananBaslangic: string | null;
  planlananBitis: string | null;
  gercekBaslangic: string | null;
  gercekBitis: string | null;
  durum: string;
};

export type KuyrukGrubuDto = {
  makineId: string;
  makineKod: string;
  makineAd: string;
  kuyruk: KuyrukItemDto[];
};

/** Her makine icin atanmis kuyruk listesi */
export async function repoListKuyruklar(): Promise<KuyrukGrubuDto[]> {
  const rows = await db
    .select({
      id: makineKuyrugu.id,
      makineId: makineKuyrugu.makine_id,
      uretimEmriId: makineKuyrugu.uretim_emri_id,
      emirOperasyonId: makineKuyrugu.emir_operasyon_id,
      sira: makineKuyrugu.sira,
      planlananSureDk: makineKuyrugu.planlanan_sure_dk,
      hazirlikSuresiDk: makineKuyrugu.hazirlik_suresi_dk,
      planlananBaslangic: makineKuyrugu.planlanan_baslangic,
      planlananBitis: makineKuyrugu.planlanan_bitis,
      gercekBaslangic: makineKuyrugu.gercek_baslangic,
      gercekBitis: makineKuyrugu.gercek_bitis,
      durum: makineKuyrugu.durum,
      emirNo: uretimEmirleri.emir_no,
      terminTarihi: uretimEmirleri.termin_tarihi,
      musteriOzet: uretimEmirleri.musteri_ozet,
      urunKod: urunler.kod,
      urunAd: urunler.ad,
      mamulKod: mamulUrunler.kod,
      mamulAd: mamulUrunler.ad,
      taraf: uretimEmirleri.taraf,
      urunStok: urunler.stok,
      operasyonAdi: uretimEmriOperasyonlari.operasyon_adi,
      planlananMiktar: uretimEmriOperasyonlari.planlanan_miktar,
      uretilenMiktar: uretimEmriOperasyonlari.uretilen_miktar,
      fireMiktar: uretimEmriOperasyonlari.fire_miktar,
      cevrimSuresiSn: uretimEmriOperasyonlari.cevrim_suresi_sn,
      montaj: uretimEmriOperasyonlari.montaj,
    })
    .from(makineKuyrugu)
    // makineler JOIN'i ZORUNLU: ORDER BY makineler.gosterim_sira/kod bu tabloya
    // bağlı (YN-V13). Join olmadan "Unknown column 'makineler.gosterim_sira'" hatası
    // tüm kuyruk sorgusunu çökertiyordu → Makineden Çıkar + Montaj Planlama boş kalıyordu.
    .innerJoin(makineler, eq(makineKuyrugu.makine_id, makineler.id))
    .innerJoin(uretimEmirleri, eq(makineKuyrugu.uretim_emri_id, uretimEmirleri.id))
    .innerJoin(urunler, eq(uretimEmirleri.urun_id, urunler.id))
    .innerJoin(mamulUrunler, eq(uretimEmirleri.mamul_urun_id, mamulUrunler.id))
    .leftJoin(uretimEmriOperasyonlari, eq(makineKuyrugu.emir_operasyon_id, uretimEmriOperasyonlari.id))
    .where(inArray(makineKuyrugu.durum, ['bekliyor', 'calisiyor', 'duraklatildi']))
    .orderBy(asc(makineler.gosterim_sira), asc(makineler.kod), asc(makineKuyrugu.sira));

  // Makine bilgileri
  const makineIds = [...new Set(rows.map((r) => r.makineId))];
  if (makineIds.length === 0) return [];

  const makineRows = await db
    .select({ id: makineler.id, kod: makineler.kod, ad: makineler.ad })
    .from(makineler)
    .where(inArray(makineler.id, makineIds))
    .orderBy(asc(makineler.gosterim_sira), asc(makineler.kod));
  const makineMap = new Map(makineRows.map((m) => [m.id, m]));

  const estimates = await loadQueueEstimates();
  // Grupla
  const grouped = new Map<string, KuyrukItemDto[]>();
  for (const r of rows) {
    const items = grouped.get(r.makineId) ?? [];
    const toDateStr = (v: Date | string | null | undefined): string | null => {
      if (!v) return null;
      if (v instanceof Date) return v.toISOString();
      return String(v);
    };
    items.push({
      ...estimates.get(r.id),
      id: r.id,
      makineId: r.makineId,
      uretimEmriId: r.uretimEmriId,
      emirOperasyonId: r.emirOperasyonId ?? null,
      emirNo: r.emirNo,
      urunKod: r.urunKod,
      urunAd: r.urunAd,
      mamulKod: r.mamulKod,
      mamulAd: r.mamulAd,
      taraf: r.taraf ?? null,
      urunStok: Number(r.urunStok ?? 0),
      operasyonAdi: r.operasyonAdi ?? '',
      sira: r.sira,
      planlananSureDk: r.planlananSureDk,
      hazirlikSuresiDk: r.hazirlikSuresiDk,
      cevrimSuresiSn: Number(r.cevrimSuresiSn ?? 0),
      planlananMiktar: Number(r.planlananMiktar ?? 0),
      uretilenMiktar: Number(r.uretilenMiktar ?? 0),
      fireMiktar: Number(r.fireMiktar ?? 0),
      montaj: (r.montaj ?? 0) === 1,
      terminTarihi: r.terminTarihi ? String(r.terminTarihi).slice(0, 10) : null,
      musteriOzet: r.musteriOzet ?? null,
      planlananBaslangic: toDateStr(r.planlananBaslangic),
      planlananBitis: toDateStr(r.planlananBitis),
      gercekBaslangic: toDateStr(r.gercekBaslangic),
      gercekBitis: toDateStr(r.gercekBitis),
      durum: r.durum,
    });
    grouped.set(r.makineId, items);
  }

  return Array.from(grouped.entries()).map(([makineId, kuyruk]) => {
    const m = makineMap.get(makineId);
    return {
      makineId,
      makineKod: m?.kod ?? '',
      makineAd: m?.ad ?? '',
      kuyruk,
    };
  });
}

// isMakineWorkingDay, skipToNextWorkingDay, recalcMakineKuyrukTarihleri
// artik _shared/planlama.ts'den import ediliyor

type QueueTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Hedef operasyonu tek başına kilitlemeden önce iki yönde de aynı grubu kilitle.
// İlk okuma yalnız kapsamı bulur. Kararı kilitli satırlardan ver.
export async function lockMontajGroup(tx: QueueTransaction, id: string) {
  const e = uretimEmirleri;
  const o = uretimEmriOperasyonlari;
  const [scope] = await tx.select({ parti: e.parti_no, mamul: e.mamul_urun_id, emir: e.id, urun: e.urun_id })
    .from(o).innerJoin(e, eq(e.id, o.uretim_emri_id)).where(eq(o.id, id)).limit(1);
  if (!scope?.parti?.trim() || !scope.mamul) return null;
  const items = await readMontajKalemleri(tx, scope.mamul);
  if (items.length !== 2) return null;
  const orders = await tx.select({ id: e.id, parti_no: e.parti_no, mamul_urun_id: e.mamul_urun_id, urun_id: e.urun_id })
    .from(e).where(and(eq(e.parti_no, scope.parti), eq(e.mamul_urun_id, scope.mamul),
      scope.urun === scope.mamul ? eq(e.id, scope.emir) : inArray(e.urun_id, items.map(item => item.urun_id)),
      eq(e.is_active, 1), sql`${e.durum} NOT IN ('tamamlandi', 'iptal', 'montaj_bekliyor')`))
    .orderBy(asc(e.id)).for('update');
  if (!orders.some(order => order.id === scope.emir)) return null;
  const ops = await tx.select({ id: o.id, uretim_emri_id: o.uretim_emri_id, uretilen_urun_id: o.uretilen_urun_id,
    durum: o.durum, gercek_baslangic: o.gercek_baslangic, montaj: o.montaj })
    .from(o).where(inArray(o.uretim_emri_id, orders.map(order => order.id)))
    .orderBy(asc(o.id)).for('update');
  const rows = orders.flatMap(order => ops.filter(op => op.uretim_emri_id === order.id)
    .map(op => ({ ...order, ...op })));
  const otherId = karsiOperasyon(items, rows, id);
  const other = ops.find(op => op.id === otherId);
  if (!other) {
    console.warn('montaj_tarafi_belirsiz');
    return null;
  }
  if (other.montaj && (other.durum !== 'bekliyor' || other.gercek_baslangic)) {
    throw Error('operasyon_atamaya_uygun_degil');
  }
  return other;
}

export async function assignOperationInTransaction(tx: QueueTransaction, data: AtaBody): Promise<string> {
  const { emirOperasyonId, makineId, montajMakineId, montaj: montajSecim, planlananBaslangic } = data;
  const [machine] = await tx.select().from(makineler).where(eq(makineler.id, makineId)).for('update');
  if (!machine || !machine.is_active || machine.durum !== 'aktif') throw Error('makine_bulunamadi');

  const karsi = montajSecim ? await lockMontajGroup(tx, emirOperasyonId) : null;
  // Emir operasyonunu bul
  const [opRow] = await tx
    .select()
    .from(uretimEmriOperasyonlari)
    .where(eq(uretimEmriOperasyonlari.id, emirOperasyonId))
    .for('update').limit(1);
  if (!opRow) throw new Error('emir_operasyonu_bulunamadi');

  const [emir] = await tx.select().from(uretimEmirleri)
    .where(eq(uretimEmirleri.id, opRow.uretim_emri_id)).for('update');
  if (opRow.makine_id || opRow.durum !== 'bekliyor' || opRow.gercek_baslangic || !emir ||
      !emir.is_active || ['tamamlandi', 'iptal', 'montaj_bekliyor'].includes(emir.durum)) {
    throw Error('operasyon_atamaya_uygun_degil');
  }
  await assertKalipMakineUyumlu(tx, opRow.kalip_id, makineId);
  const currentQueue = data.version || data.position !== undefined ? await activeMachineQueue(tx, [makineId]) : null;
  if (currentQueue && data.version && queueVersion(currentQueue) !== data.version) throw Error('kuyruk_onizleme_degisti');

  // Cevrim suresinden planlanan sure hesapla (dk)
  const cevrimSn = Number(opRow.cevrim_suresi_sn ?? 45);
  const miktar = Number(opRow.planlanan_miktar ?? 0);
  const planlananSureDk = Math.ceil((cevrimSn * miktar) / 60);

  // Ayni emrin baska operasyonu bu makinede var mi? (cift tarafli urun)
  // Varsa hemen arkasina yerlestir, yoksa kuyrugun sonuna ekle
  const [kardesKuyruk] = await tx
    .select({ sira: makineKuyrugu.sira })
    .from(makineKuyrugu)
    .where(
      and(
        eq(makineKuyrugu.makine_id, makineId),
        eq(makineKuyrugu.uretim_emri_id, opRow.uretim_emri_id),
      ),
    )
    .orderBy(desc(makineKuyrugu.sira))
    .limit(1);

  let insertSira: number;
  if (kardesKuyruk && !currentQueue) {
    // Kardes operasyonun hemen arkasina yerlestir
    insertSira = kardesKuyruk.sira + 1;
  } else {
    // Kuyrugun sonuna ekle
    const [maxRow] = await tx
      .select({ maxSira: sql<number>`COALESCE(MAX(${makineKuyrugu.sira}), 0)` })
      .from(makineKuyrugu)
      .where(eq(makineKuyrugu.makine_id, makineId));
    insertSira = (maxRow?.maxSira ?? 0) + 1;
  }

  // 0. Kardes varsa sonraki siralari kaydir
  if (kardesKuyruk && !currentQueue) {
    await tx.execute(
      sql`UPDATE ${makineKuyrugu}
          SET ${makineKuyrugu.sira} = ${makineKuyrugu.sira} + 1
          WHERE ${makineKuyrugu.makine_id} = ${makineId}
            AND ${makineKuyrugu.sira} >= ${insertSira}
          ORDER BY ${makineKuyrugu.sira} DESC`,
    );
  }

  // 1. Emir operasyonunda makine_id + montaj guncelle
  const updatePayload: Partial<typeof uretimEmriOperasyonlari.$inferInsert> = {
    makine_id: makineId,
  };
  if (montajSecim !== undefined) {
    const pairedOrder = emir.parti_no && (emir.taraf === 'sag' || emir.taraf === 'sol');
    if (pairedOrder && Number(montajSecim) !== opRow.montaj) {
      throw Error('montaj_cifti_taslak_gerekli');
    }
    if (karsi?.montaj && !pairedOrder) {
      await tx
        .update(uretimEmriOperasyonlari)
        .set({ montaj: 0, montaj_makine_id: null })
        .where(
          and(
            eq(uretimEmriOperasyonlari.uretim_emri_id, karsi.uretim_emri_id),
            eq(uretimEmriOperasyonlari.id, karsi.id),
          ),
        );
    }
    updatePayload.montaj = montajSecim ? 1 : 0;
    updatePayload.montaj_makine_id = montajSecim ? (montajMakineId ?? makineId) : null;
  }
  await tx
    .update(uretimEmriOperasyonlari)
    .set(updatePayload)
    .where(eq(uretimEmriOperasyonlari.id, emirOperasyonId));

  // 2. Makine kuyruguna ekle
  const queueId = randomUUID();
  await tx.insert(makineKuyrugu).values({
    id: queueId,
    makine_id: makineId,
    uretim_emri_id: opRow.uretim_emri_id,
    emir_operasyon_id: emirOperasyonId,
    sira: insertSira,
    planlanan_sure_dk: planlananSureDk,
    hazirlik_suresi_dk: opRow.hazirlik_suresi_dk,
    planlanan_baslangic: planlananBaslangic ? new Date(planlananBaslangic) : null,
    is_locked: planlananBaslangic ? 1 : 0,
    durum: 'bekliyor',
  });
  if (currentQueue) {
    const ordered = currentQueue.sort((a, b) => Number(a.state === 'bekliyor') - Number(b.state === 'bekliyor') || a.position - b.position);
    const ids = ordered.map((row) => row.id);
    ids.splice(pendingInsertionIndex(ordered, data.position ?? ids.length + 1), 0, queueId);
    await resequenceMakine(tx, makineId, ids);
  }

  // 3. Auto-derive: atanmamis → planlandi
  const [emirRow] = await tx
    .select({ durum: uretimEmirleri.durum })
    .from(uretimEmirleri)
    .where(eq(uretimEmirleri.id, opRow.uretim_emri_id))
    .limit(1);
  if (emirRow?.durum === 'atanmamis') {
    await tx
      .update(uretimEmirleri)
      .set({ durum: 'planlandi' })
      .where(eq(uretimEmirleri.id, opRow.uretim_emri_id));
    const kalemIds = await getKalemIdsByUretimEmriId(opRow.uretim_emri_id, tx);
    await transitionMultipleKalemDurum(kalemIds, 'makineye_atandi', tx);
  }
  return queueId;
}

// Validate the final state after both the assignment and any paired draft edits.
// A move alone must never silently repair or perpetuate duplicate assembly flags.
export async function validateAssignedPairs(tx: QueueTransaction, operationIds: string[]) {
  if (!operationIds.length) return;
  const assigned = await tx.select({ batch: uretimEmirleri.parti_no, product: uretimEmirleri.mamul_urun_id })
    .from(uretimEmriOperasyonlari)
    .innerJoin(uretimEmirleri, eq(uretimEmirleri.id, uretimEmriOperasyonlari.uretim_emri_id))
    .where(and(inArray(uretimEmriOperasyonlari.id, operationIds), inArray(uretimEmirleri.taraf, ['sag', 'sol'])));
  const pairs = assigned.filter(item => item.batch);
  if (!pairs.length) return;
  const operations = await tx.select({
    batch: uretimEmirleri.parti_no, product: uretimEmirleri.mamul_urun_id, side: uretimEmirleri.taraf,
    assembly: uretimEmriOperasyonlari.montaj,
  }).from(uretimEmirleri)
    .innerJoin(uretimEmriOperasyonlari, eq(uretimEmriOperasyonlari.uretim_emri_id, uretimEmirleri.id))
    .where(and(eq(uretimEmirleri.is_active, 1), ne(uretimEmirleri.durum, 'iptal'),
      inArray(uretimEmirleri.taraf, ['sag', 'sol']),
      or(...pairs.map(pair => and(eq(uretimEmirleri.parti_no, pair.batch!), eq(uretimEmirleri.mamul_urun_id, pair.product))))))
    .orderBy(asc(uretimEmriOperasyonlari.id)).for('update');
  for (const pair of pairs) {
    const group = operations.filter(row => row.batch === pair.batch && row.product === pair.product);
    if (new Set(group.map(row => row.side)).size === 2 && group.filter(row => row.assembly).length !== 1) {
      throw Error('montaj_cifti_taslak_gerekli');
    }
  }
}

/** Operasyonu makineye ata */
export async function repoAtaOperasyon(data: AtaBody): Promise<void> {
  await db.transaction(async tx => {
    await assignOperationInTransaction(tx, data);
    await validateAssignedPairs(tx, [data.emirOperasyonId]);
  });
  await recalcMakineKuyrukTarihleri(data.makineId);
}

export async function removeQueueInTransaction(tx: QueueTransaction, kuyruguId: string, version?: string) {
  // Once kuyruk kaydini bul
  const [row] = await tx
    .select()
    .from(makineKuyrugu)
    .where(eq(makineKuyrugu.id, kuyruguId))
    .limit(1);
  if (!row) throw new Error('kuyruk_kaydi_bulunamadi');

  const affectedMakineId = row.makine_id;

  const affectedEmriId = row.uretim_emri_id;

  await tx.select({ id: makineler.id }).from(makineler).where(eq(makineler.id, affectedMakineId)).for('update');
  const [locked] = await tx.select().from(makineKuyrugu).where(eq(makineKuyrugu.id, kuyruguId)).for('update');
  if (!locked || locked.makine_id !== affectedMakineId || locked.sira !== row.sira ||
      locked.durum !== 'bekliyor' || locked.gercek_baslangic) {
    throw Error('baslamis_is_kuyruktan_cikarilamaz');
  }
  if (version && queueVersion(await activeMachineQueue(tx, [affectedMakineId])) !== version) {
    throw Error('kuyruk_onizleme_degisti');
  }
  // Emir operasyonunda makine_id, montaj makinesi ve plan tarihlerini temizle
  if (row.emir_operasyon_id) {
    await tx
      .update(uretimEmriOperasyonlari)
      .set({ makine_id: null, planlanan_baslangic: null, planlanan_bitis: null })
      .where(eq(uretimEmriOperasyonlari.id, row.emir_operasyon_id));
  }
  // Kuyruk kaydini sil
  await tx.delete(makineKuyrugu).where(eq(makineKuyrugu.id, kuyruguId));
  // UNIQUE (makine_id, sira) nedeniyle satırlar artan sırada taşınmalı:
  // her satır, bir önceki satırın boşalttığı sıraya iner.
  await tx.execute(sql`
    UPDATE ${makineKuyrugu}
    SET ${makineKuyrugu.sira} = ${makineKuyrugu.sira} - 1
    WHERE ${makineKuyrugu.makine_id} = ${affectedMakineId}
      AND ${makineKuyrugu.sira} > ${row.sira}
    ORDER BY ${makineKuyrugu.sira} ASC
  `);

  // Auto-derive: planlandi → atanmamis (if no remaining kuyruk entries)
  if (affectedEmriId) {
    const [remaining] = await tx
      .select({ count: sql<number>`count(*)` })
      .from(makineKuyrugu)
      .where(eq(makineKuyrugu.uretim_emri_id, affectedEmriId));
    if (Number(remaining?.count ?? 0) === 0) {
      const [emirRow] = await tx
        .select({ durum: uretimEmirleri.durum })
        .from(uretimEmirleri)
        .where(eq(uretimEmirleri.id, affectedEmriId))
        .limit(1);
      if (emirRow?.durum === 'planlandi') {
        await tx
          .update(uretimEmirleri)
          .set({ durum: 'atanmamis' })
          .where(eq(uretimEmirleri.id, affectedEmriId));
      }
    }
  }

  // Stok geri alma kaldırıldı — stok düşümü makine atamasında yapılmıyor
  if (affectedEmriId) {
    const [check] = await tx
      .select({ count: sql<number>`count(*)` })
      .from(makineKuyrugu)
      .where(eq(makineKuyrugu.uretim_emri_id, affectedEmriId));
    if (Number(check?.count ?? 0) === 0) {
      // Tüm kuyruk girişleri silindiyse, makineye_atandi + uretiliyor + duraklatildi
      // durumundaki tüm kalemleri uretime_aktarildi'ye geri al.
      // (Makine ataması kalmadığında "uretiliyor" takılı kalmasını önler.)
      const allKalemIds = await getKalemIdsByUretimEmriId(affectedEmriId, tx);
      if (allKalemIds.length > 0) {
        const geriAlinacaklar = await tx
          .select({ id: siparisKalemleri.id })
          .from(siparisKalemleri)
          .where(and(
            inArray(siparisKalemleri.id, allKalemIds),
            inArray(siparisKalemleri.uretim_durumu, ['makineye_atandi', 'uretiliyor', 'duraklatildi']),
          ));
        for (const kalem of geriAlinacaklar) {
          await tx
            .update(siparisKalemleri)
            .set({ uretim_durumu: 'uretime_aktarildi' })
            .where(eq(siparisKalemleri.id, kalem.id));
        }
      }
    }
  }

  return affectedMakineId;
}

/** Kuyruktan cikar */
export async function repoKuyrukCikar(kuyruguId: string, version?: string): Promise<void> {
  const machineId = await db.transaction((tx) => removeQueueInTransaction(tx, kuyruguId, version));
  await recalcMakineKuyrukTarihleri(machineId);
}

/** Kuyruk siralarini guncelle */
export async function repoKuyrukSirala(data: KuyrukSiralaBody): Promise<void> {
  const kuyrukIds = data.siralar.map((item) => item.kuyruguId);
  const mevcutRows = await db
    .select({ id: makineKuyrugu.id })
    .from(makineKuyrugu)
    .where(and(inArray(makineKuyrugu.id, kuyrukIds), eq(makineKuyrugu.makine_id, data.makineId)));

  if (mevcutRows.length !== new Set(kuyrukIds).size) {
    throw new Error('kuyruk_makine_uyumsuz');
  }

  // Unique constraint (makine_id, sira) oldugu icin once tum siralari yuksek offset'e tasi
  const offset = 10_000;
  for (const item of data.siralar) {
    await db
      .update(makineKuyrugu)
      .set({ sira: item.sira + offset })
      .where(and(eq(makineKuyrugu.id, item.kuyruguId), eq(makineKuyrugu.makine_id, data.makineId)));
  }
  // Sonra gercek siralara guncelle
  for (const item of data.siralar) {
    await db
      .update(makineKuyrugu)
      .set({ sira: item.sira })
      .where(and(eq(makineKuyrugu.id, item.kuyruguId), eq(makineKuyrugu.makine_id, data.makineId)));
  }

  // Tarihleri yeniden hesapla
  await recalcMakineKuyrukTarihleri(data.makineId);
}

// =====================================================
// Kapasite Hesaplama
// =====================================================

export type KapasiteHesabiDto = {
  makineId: string;
  makineKod: string;
  makineAd: string;
  calisir24Saat: boolean;
  saatlikKapasite: number | null;
  gunlukCalismaSaati: number;
  toplamCalismaGunu: number;
  toplamCalismaSaati: number;
  toplamDurusSaati: number;
  netCalismaSaati: number;
  baslangicTarihi: string;
  bitisTarihi: string;
  gunler: Array<{
    tarih: string;
    gunAdi: string;
    calisiyor: boolean;
    tatilMi: boolean;
    haftaSonuMu: boolean;
    durusSaati: number;
  }>;
};

const GUN_ADLARI = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

/**
 * Bir makine için belirli tarih aralığında dinamik kapasite hesapla.
 * - Tatil günlerini hariç tutar.
 * - Hafta sonu çalışma planlarını dikkate alır.
 * - 24 saat çalışan makineler için günde 24 saat, diğerleri için 8 saat hesaplar.
 */
export async function repoCalculateCapacity(
  makineId: string,
  startDate: Date,
  endDate: Date,
): Promise<KapasiteHesabiDto | null> {
  const makine = await repoGetById(makineId);
  if (!makine) return null;

  const {loadCalendars,loadCalendarClosures,calendarEngine} = await import('../_shared/makine-takvim');
  const {loadWeekendPlans}=await import('../_shared/planlama');
  const [calendars,weekends,closures]=await Promise.all([loadCalendars(),loadWeekendPlans(),loadCalendarClosures(makineId)]);
  const engine=calendarEngine(makineId,calendars,weekends,closures);
  let totalHours=0;
  const gunler: KapasiteHesabiDto['gunler'] = [];

  // Duruş kayıtlarını tarih aralığı için toplu çek
  const startStr = startDate.toISOString().slice(0, 10);
  const endStr = endDate.toISOString().slice(0, 10);
  const durusRows = await db
    .select({
      baslangic: durusKayitlari.baslangic,
      bitis: durusKayitlari.bitis,
    })
    .from(durusKayitlari)
    .where(
      and(
        eq(durusKayitlari.makine_id, makineId),
        sql`${durusKayitlari.baslangic} <= ${endStr + ' 23:59:59'}`,
        sql`(${durusKayitlari.bitis} IS NULL OR ${durusKayitlari.bitis} >= ${startStr + ' 00:00:00'})`,
      ),
    );

  // Her gün için duruş saatlerini hesapla
  function calcDurusHoursForDate(dateStr: string): number {
    const dayStart = new Date(`${dateStr}T00:00:00`);
    const dayEnd = new Date(`${dateStr}T23:59:59`);
    let totalMinutes = 0;

    for (const row of durusRows) {
      const dStart = new Date(row.baslangic);
      const dEnd = row.bitis ? new Date(row.bitis) : new Date(); // devam eden duruş → şu an
      const overlapStart = dStart > dayStart ? dStart : dayStart;
      const overlapEnd = dEnd < dayEnd ? dEnd : dayEnd;
      if (overlapStart < overlapEnd) {
        totalMinutes += (overlapEnd.getTime() - overlapStart.getTime()) / (1000 * 60);
      }
    }

    return Math.round((totalMinutes / 60) * 100) / 100; // 2 ondalık saat
  }

  let totalWorkingDays = 0;
  let totalDurusHours = 0;
  let current = new Date(startDate);

  while (current <= endDate) {
    const dayOfWeek = current.getDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const dateStr = current.toISOString().slice(0, 10);

    const windows=engine.intervals(current);
    const dayHours=windows.reduce((sum,w)=>sum+(+w.end-+w.start)/3600000,0);
    totalHours+=dayHours;
    const calisiyor=dayHours>0;
    const isTatil=closures.some(c=>c.start<new Date(+current+86400000)&&c.end>current);
    const durusSaati = calisiyor ? calcDurusHoursForDate(dateStr) : 0;
    totalDurusHours += durusSaati;

    gunler.push({
      tarih: dateStr,
      gunAdi: GUN_ADLARI[dayOfWeek],
      calisiyor,
      tatilMi: isTatil,
      haftaSonuMu: isWeekend,
      durusSaati,
    });

    if (calisiyor) {
      totalWorkingDays++;
    }

    // Sonraki güne geç
    current = new Date(current.getTime() + 24 * 60 * 60 * 1000);
  }

  const toplamCalismaSaati = Math.round(totalHours*100)/100;
  const gunlukSaat=totalWorkingDays?Math.round(totalHours/totalWorkingDays*100)/100:0;
  const toplamDurusSaati = Math.round(totalDurusHours * 100) / 100;

  return {
    makineId: makine.id,
    makineKod: makine.kod,
    makineAd: makine.ad,
    calisir24Saat: makine.calisir_24_saat === 1,
    saatlikKapasite: makine.saatlik_kapasite ? Number(makine.saatlik_kapasite) : null,
    gunlukCalismaSaati: gunlukSaat,
    toplamCalismaGunu: totalWorkingDays,
    toplamCalismaSaati: toplamCalismaSaati,
    toplamDurusSaati,
    netCalismaSaati: Math.round((toplamCalismaSaati - toplamDurusSaati) * 100) / 100,
    baslangicTarihi: startStr,
    bitisTarihi: endStr,
    gunler,
  };
}
