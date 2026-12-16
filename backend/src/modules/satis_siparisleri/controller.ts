import type { FastifyReply, RouteHandler } from 'fastify';

import { computeSevkDurumu, computeUretimDurumu, siparisKalemRowToDto, siparisRowToDto } from './schema';
import {
  repoCreate,
  repoDelete,
  repoGetById,
  repoGetKaynakTeklif,
  repoGetKalemSevkMiktarlari,
  repoGetKalemUretilenMiktarlari,
  repoGetNextSiparisNo,
  repoGetSiparisOzetleri,
  repoList,
  repoListIslemler,
  repoUpdate,
} from './repository';
import { createSchema, islemlerQuerySchema, listQuerySchema, patchSchema, uretimeAktarSchema } from './validation';
import { repoCreate as ueRepoCreate, repoGetNextEmirNo, repoGetNextPartiNo } from '@/modules/uretim_emirleri/repository';
import { createUretimEmirleriFromSiparisKalemi, SiparisUretimEmirHatasi } from '@/modules/uretim_emirleri/service';
import { uretimEmirleri, uretimEmriSiparisKalemleri } from '@/modules/uretim_emirleri/schema';
import { db } from '@/db/client';
import { repoGetTerminRiskiDetay } from './termin-riski';
import { siparisKalemleri } from './schema';
import { urunler } from '@/modules/urunler/schema';
import { musteriler } from '@/modules/musteriler/schema';
import { satisSiparisleri } from './schema';
import { and, eq, inArray, sql } from 'drizzle-orm';

function sendInternalError(reply: FastifyReply) {
  return reply.code(500).send({ error: { message: 'sunucu_hatasi' } });
}

type DatabaseError = { code?: string; sqlMessage?: string; cause?: DatabaseError };

function getDatabaseError(error: unknown): DatabaseError {
  const outer = typeof error === 'object' && error !== null ? error as DatabaseError : {};
  return { code: outer.code ?? outer.cause?.code, sqlMessage: outer.sqlMessage ?? outer.cause?.sqlMessage };
}

export const listSatisSiparisleri: RouteHandler = async (req, reply) => {
  try {
    const parsed = listQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return reply.code(400).send({ error: { message: 'gecersiz_sorgu_parametreleri', issues: parsed.error.flatten() } });
    }
    const { items, total } = await repoList(parsed.data);
    const ozetler = await repoGetSiparisOzetleri(items.map((item) => item.id));
    const now = Date.now();
    reply.header('x-total-count', String(total));
    return reply.send(items.map((item) => {
      const ozet = ozetler.get(item.id) ?? {
        kalemSayisi: 0,
        toplamMiktar: 0,
        toplamFiyat: 0,
        aktarilanMiktar: 0,
        kalanMiktar: 0,
        uretimPlanlananMiktar: 0,
        uretimTamamlananMiktar: 0,
        sevkEdilenMiktar: 0,
        kilitli: false,
      };
      const siparis = siparisRowToDto(item);
      // Preserve the former list card's three-day window and its date-only UTC anchor.
      const terminRiskli = Boolean(siparis.terminTarihi &&
        !['tamamlandi', 'kapali', 'iptal'].includes(siparis.durum) &&
        Date.parse(siparis.terminTarihi) - now <= 3 * 86_400_000);
      return {
        ...siparis,
        terminRiskli,
        ...ozet,
        uretimDurumu: computeUretimDurumu(ozet),
        sevkDurumu: computeSevkDurumu(ozet),
      };
    }));
  } catch (error) {
    req.log.error({ error }, 'list_satis_siparisleri_failed');
    return sendInternalError(reply);
  }
};

export const getTerminRiskiDetay: RouteHandler = async (req, reply) => {
  try {
    const { id } = req.params as { id: string };
    const detail = await repoGetTerminRiskiDetay(id);
    if (!detail) return reply.code(404).send({ error: { message: 'satis_siparisi_bulunamadi' } });
    return reply.send(detail);
  } catch (error) {
    req.log.error({ error }, 'get_termin_riski_detay_failed');
    return sendInternalError(reply);
  }
};

export const getSatisSiparisi: RouteHandler = async (req, reply) => {
  try {
    const { id } = req.params as { id: string };
    const detail = await repoGetById(id);
    if (!detail) return reply.code(404).send({ error: { message: 'satis_siparisi_bulunamadi' } });
    const dto = siparisRowToDto(detail.siparis);
    const kaynakTeklif = await repoGetKaynakTeklif(id);
    const ozet = (await repoGetSiparisOzetleri([id])).get(id) ?? {
      kalemSayisi: 0, toplamMiktar: 0, aktarilanMiktar: 0, kalanMiktar: 0,
      uretimPlanlananMiktar: 0, uretimTamamlananMiktar: 0, sevkEdilenMiktar: 0, kilitli: false,
    };
    Object.assign(dto, ozet, {
      uretimDurumu: computeUretimDurumu(ozet),
      sevkDurumu: computeSevkDurumu(ozet),
      kaynakTeklif,
    });
    const [kalemSevkMap, kalemUretilenMap] = await Promise.all([
      repoGetKalemSevkMiktarlari(id),
      repoGetKalemUretilenMiktarlari(id),
    ]);
    dto.items = detail.items.map((item) => ({
      ...siparisKalemRowToDto(item),
      sevkEdilenMiktar: kalemSevkMap.get(item.id) ?? 0,
      uretilenMiktar: kalemUretilenMap.get(item.id) ?? 0,
    }));
    return reply.send(dto);
  } catch (error) {
    req.log.error({ error }, 'get_satis_siparisi_failed');
    return sendInternalError(reply);
  }
};

export const getNextSiparisNo: RouteHandler = async (req, reply) => {
  try {
    const nextNo = await repoGetNextSiparisNo();
    return reply.send({ siparisNo: nextNo });
  } catch (error) {
    req.log.error({ error }, 'get_next_siparis_no_failed');
    return sendInternalError(reply);
  }
};

export const createSatisSiparisi: RouteHandler = async (req, reply) => {
  try {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: { message: 'gecersiz_istek_govdesi', issues: parsed.error.flatten() } });
    }
    const detail = await repoCreate(parsed.data);
    const dto = siparisRowToDto(detail.siparis);
    const ozet = (await repoGetSiparisOzetleri([dto.id])).get(dto.id) ?? {
      kalemSayisi: 0, toplamMiktar: 0, aktarilanMiktar: 0, kalanMiktar: 0,
      uretimPlanlananMiktar: 0, uretimTamamlananMiktar: 0, sevkEdilenMiktar: 0, kilitli: false,
    };
    Object.assign(dto, ozet, {
      uretimDurumu: computeUretimDurumu(ozet),
      sevkDurumu: computeSevkDurumu(ozet),
    });
    dto.items = detail.items.map((item) => ({ ...siparisKalemRowToDto(item), sevkEdilenMiktar: 0 }));
    return reply.code(201).send(dto);
  } catch (error: unknown) {
    const dbError = getDatabaseError(error);
    if (error instanceof Error && error.message === 'siparise_uygun_musteri_gerekli') {
      return reply.code(422).send({ error: { message: 'Sipariş için Müşteri türündeki bir firma seçin.', field: 'musteriId' } });
    }
    req.log.error({ error, dbCode: dbError.code, sqlMessage: dbError.sqlMessage }, 'create_satis_siparisi_failed');
    if (dbError.code === 'ER_DUP_ENTRY') {
      const nextSiparisNo = await repoGetNextSiparisNo();
      return reply.code(409).send({ error: { message: 'siparis_no_zaten_var', nextSiparisNo } });
    }
    if (dbError.code === 'ER_WARN_DATA_OUT_OF_RANGE') return reply.code(400).send({ error: { message: 'Girilen miktar veya fiyat çok büyük.' } });
    return sendInternalError(reply);
  }
};

export const updateSatisSiparisi: RouteHandler = async (req, reply) => {
  try {
    const { id } = req.params as { id: string };
    const parsed = patchSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: { message: 'gecersiz_istek_govdesi', issues: parsed.error.flatten() } });
    }
    const detail = await repoUpdate(id, parsed.data);
    if (!detail) return reply.code(404).send({ error: { message: 'satis_siparisi_bulunamadi' } });
    const dto = siparisRowToDto(detail.siparis);
    const ozet = (await repoGetSiparisOzetleri([dto.id])).get(dto.id) ?? {
      kalemSayisi: 0, toplamMiktar: 0, aktarilanMiktar: 0, kalanMiktar: 0,
      uretimPlanlananMiktar: 0, uretimTamamlananMiktar: 0, sevkEdilenMiktar: 0, kilitli: false,
    };
    Object.assign(dto, ozet, {
      uretimDurumu: computeUretimDurumu(ozet),
      sevkDurumu: computeSevkDurumu(ozet),
    });
    const kalemSevkMap = await repoGetKalemSevkMiktarlari(dto.id);
    dto.items = detail.items.map((item) => ({
      ...siparisKalemRowToDto(item),
      sevkEdilenMiktar: kalemSevkMap.get(item.id) ?? 0,
    }));
    return reply.send(dto);
  } catch (error: unknown) {
    const dbError = getDatabaseError(error);
    if (error instanceof Error && error.message === 'siparise_uygun_musteri_gerekli') {
      return reply.code(422).send({ error: { message: 'Sipariş için Müşteri türündeki bir firma seçin.', field: 'musteriId' } });
    }
    req.log.error({ error, dbCode: dbError.code, sqlMessage: dbError.sqlMessage }, 'update_satis_siparisi_failed');
    const err = error as { code?: string; message?: string; detail?: string };
    if (dbError.code === 'ER_DUP_ENTRY') return reply.code(409).send({ error: { message: 'siparis_no_zaten_var' } });
    if (dbError.code === 'ER_WARN_DATA_OUT_OF_RANGE') return reply.code(400).send({ error: { message: 'Girilen miktar veya fiyat çok büyük.' } });
    if (err.message === 'siparis_kilitli') {
      return reply.code(409).send({
        error: { message: 'siparis_kilitli', detail: err.detail ?? 'Sipariş mevcut işlem durumu nedeniyle güncellenemedi.' },
      });
    }
    return sendInternalError(reply);
  }
};

export const deleteSatisSiparisi: RouteHandler = async (req, reply) => {
  try {
    const { id } = req.params as { id: string };
    await repoDelete(id);
    return reply.code(204).send();
  } catch (error) {
    req.log.error({ error }, 'delete_satis_siparisi_failed');
    const err = error as { message?: string };
    if (err.message === 'siparis_kilitli') return reply.code(409).send({ error: { message: 'siparis_kilitli' } });
    return sendInternalError(reply);
  }
};

export const listSiparisIslemleri: RouteHandler = async (req, reply) => {
  try {
    const parsed = islemlerQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return reply.code(400).send({ error: { message: 'gecersiz_sorgu_parametreleri', issues: parsed.error.flatten() } });
    }
    const { items, total } = await repoListIslemler(parsed.data);
    reply.header('x-total-count', String(total));
    return reply.send(items);
  } catch (error) {
    req.log.error({ error }, 'list_siparis_islemleri_failed');
    return sendInternalError(reply);
  }
};

/** POST /satis-siparisleri/islemler/uretime-aktar */
export const uretimeAktar: RouteHandler = async (req, reply) => {
  try {
    const parsed = uretimeAktarSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: { message: 'gecersiz_body', issues: parsed.error.flatten() } });
    }
    const kalemMiktarMap = new Map((parsed.data.kalemler ?? []).map((item) => [item.kalemId, item.miktar]));
    const kalemIds = parsed.data.kalemler?.map((item) => item.kalemId) ?? parsed.data.kalemIds ?? [];
    const partiNo = await repoGetNextPartiNo();

    // Kalemleri al — urun, musteri bilgileriyle
    const kalemRows = kalemIds.length > 0
      ? await db
        .select({
          id: siparisKalemleri.id,
          urunId: siparisKalemleri.urun_id,
          miktar: siparisKalemleri.miktar,
          uretimDurumu: siparisKalemleri.uretim_durumu,
          siparisId: siparisKalemleri.siparis_id,
          musteriAd: musteriler.ad,
        })
        .from(siparisKalemleri)
        .innerJoin(satisSiparisleri, eq(siparisKalemleri.siparis_id, satisSiparisleri.id))
        .innerJoin(musteriler, eq(satisSiparisleri.musteri_id, musteriler.id))
        .where(inArray(siparisKalemleri.id, kalemIds))
      : [];

    const activeLinks = kalemIds.length > 0
      ? await db
        .select({
          kalemId: uretimEmriSiparisKalemleri.siparis_kalem_id,
          aktarilanMiktar: sql<string>`coalesce(sum(${uretimEmriSiparisKalemleri.miktar}), 0)`,
        })
        .from(uretimEmriSiparisKalemleri)
        .innerJoin(uretimEmirleri, eq(uretimEmriSiparisKalemleri.uretim_emri_id, uretimEmirleri.id))
        .where(
          and(
            inArray(uretimEmriSiparisKalemleri.siparis_kalem_id, kalemIds),
            eq(uretimEmirleri.is_active, 1),
            sql`${uretimEmirleri.durum} != 'iptal'`,
          ),
        )
        .groupBy(uretimEmriSiparisKalemleri.siparis_kalem_id)
      : [];
    const aktarilanMap = new Map(activeLinks.map((row) => [row.kalemId, Number(row.aktarilanMiktar ?? 0)]));

    const aktarilacaklar = kalemRows
      .map((k) => {
        const kalanMiktar = Math.max(0, Number(k.miktar) - (aktarilanMap.get(k.id) ?? 0));
        const aktarilacakMiktar = kalemMiktarMap.get(k.id) ?? kalanMiktar;
        if (aktarilacakMiktar > kalanMiktar + 1e-9) throw new Error('asiri_aktarim');
        return { ...k, aktarilacakMiktar, kalanMiktar };
      })
      .filter((k) => k.aktarilacakMiktar > 0 && k.kalanMiktar > 0);
    let atlananSayisi = kalemRows.length - aktarilacaklar.length;

    if (aktarilacaklar.length === 0 && (parsed.data.manuelEmirler?.length ?? 0) === 0) {
      return reply.code(409).send({
        error: { message: 'kalem_zaten_uretimde', detail: 'Seçili kalemlerin tamamı zaten üretime aktarılmış.' },
      });
    }

    const olusturulanEmirler: string[] = [];

    // Yeni mimari: her sipariş kalemi için asıl ürün reçetesinden yarı mamul emirleri türet.
    // Hata (reçete yok / yarımamul yok) durumunda fallback: eski asıl ürün emri açılır.
    // Not: birlestir=true yeni mimaride uygulanmıyor — her kalem için yarı mamuller ayrı emirler açar.
    for (const k of aktarilacaklar) {
      try {
        const results = await createUretimEmirleriFromSiparisKalemi(k.id, { miktarOverride: k.aktarilacakMiktar, partiNo });
        for (const r of results) olusturulanEmirler.push(r.row.emir_no);
      } catch (err) {
        if (!(err instanceof SiparisUretimEmirHatasi)) throw err;
        // Kalem zaten aktarıldı veya geçersiz geçiş — fallback oluşturma, sadece atla
        const alreadyDone =
          err.code === 'siparis_kalemi_zaten_uretime_aktarildi' ||
          err.code.startsWith('gecersiz_gecis:');
        if (alreadyDone) {
          req.log.info({ error: err.code, kalemId: k.id }, 'kalem_zaten_aktarildi_atlandi');
          atlananSayisi += 1;
          continue;
        }
        req.log.warn(
          { error: err.code, detay: err.detay, kalemId: k.id },
          'yari_mamul_emri_acilamadi_fallback_asil_urun',
        );
        // Fallback: asıl ürün için tek emir aç (reçete yok veya yarı mamul bağlı değil)
        const emirNo = await repoGetNextEmirNo();
        const result = await ueRepoCreate({
          emirNo,
          partiNo,
          urunId: k.urunId,
          planlananMiktar: k.aktarilacakMiktar,
          uretilenMiktar: 0,
          durum: 'atanmamis',
          siparisKalemIds: [k.id],
          siparisTahsisleri: [{ siparisKalemId: k.id, miktar: k.aktarilacakMiktar }],
          musteriOzet: k.musteriAd,
        });
        olusturulanEmirler.push(result.row.emir_no);
      }
    }

    for (const manuel of parsed.data.manuelEmirler ?? []) {
      const emirNo = await repoGetNextEmirNo();
      const result = await ueRepoCreate({
        emirNo,
        partiNo,
        urunId: manuel.urunId,
        planlananMiktar: manuel.miktar,
        uretilenMiktar: 0,
        durum: 'atanmamis',
        musteriOzet: manuel.musteriOzet ?? 'Manuel üretim',
      });
      olusturulanEmirler.push(result.row.emir_no);
    }

    const atlamaUyarisi = atlananSayisi > 0
      ? ` (${atlananSayisi} kalem zaten üretime aktarılmıştı, atlandı)`
      : '';

    return reply.code(201).send({
      message: `${olusturulanEmirler.length} üretim emri oluşturuldu.${atlamaUyarisi}`,
      emirler: olusturulanEmirler,
      partiNo,
      atlananSayisi,
    });
  } catch (error) {
    req.log.error({ error }, 'uretime_aktar_failed');
    if ((error as Error).message === 'asiri_aktarim') {
      return reply.code(400).send({ error: { message: 'asiri_aktarim' } });
    }
    return sendInternalError(reply);
  }
};
