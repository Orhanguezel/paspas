import type { FastifyReply, RouteHandler } from 'fastify';

import { closeWaitingProduction } from './closure';
import { rowToDto } from './schema';
import { repoCreate, repoDelete, repoGetById, repoGetMamulGroup, repoGetHammaddeYeterlilik, repoGetNextEmirNo, repoGetOperasyonlar, repoGetUretimKarsilastirma, repoList, repoListAdaylar, repoUpdate } from './repository';
import { checkHammaddeYeterlilik } from './hammadde_service';
import { createUretimEmirleriFromSiparisKalemi, SiparisUretimEmirHatasi, updateMamulEmri, getKalanOperasyonelYarimamuller, sifirlaOperasyonelYarimamuller } from './service';
import { createSchema, listQuerySchema, patchSchema } from './validation';
import { z } from 'zod';
import { getSiparisIdsByUretimEmriId, refreshSiparisDurum } from '@/modules/satis_siparisleri/repository';
import { lockMontajGroup, repoKuyrukCikar } from '@/modules/makine_havuzu/repository';
import { db } from '@/db/client';
import { and, eq, sql } from 'drizzle-orm';
import { makineKuyrugu } from '@/modules/makine_havuzu/schema';
import { operatorGunlukKayitlari } from '@/modules/operator/schema';
import { uretimEmriOperasyonlari, uretimEmirleri } from './schema';

function sendInternalError(reply: FastifyReply) {
  return reply.code(500).send({ error: { message: 'sunucu_hatasi' } });
}

export const listUretimEmirleri: RouteHandler = async (req, reply) => {
  try {
    const parsed = listQuerySchema.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: { message: 'gecersiz_sorgu_parametreleri', issues: parsed.error.flatten() } });
    const { items, total, ...pagination } = await repoList(parsed.data);
    reply.header('x-total-count', String(total));
    const orders = items.map(rowToDto);
    return reply.send(parsed.data.groupPage === undefined ? orders : { items: orders, total, ...pagination });
  } catch (error) {
    req.log.error({ error }, 'list_uretim_emirleri_failed');
    return sendInternalError(reply);
  }
};

export const listUretimEmriAdaylari: RouteHandler = async (req, reply) => {
  try {
    const items = await repoListAdaylar();
    return reply.send(items);
  } catch (error) {
    req.log.error({ error }, 'list_uretim_emri_adaylari_failed');
    return sendInternalError(reply);
  }
};

export const getNextEmirNo: RouteHandler = async (req, reply) => {
  try {
    const nextNo = await repoGetNextEmirNo();
    return reply.send({ emirNo: nextNo });
  } catch (error) {
    req.log.error({ error }, 'get_next_emir_no_failed');
    return sendInternalError(reply);
  }
};

export const getUretimEmri: RouteHandler = async (req, reply) => {
  try {
    const { id } = req.params as { id: string };
    const row = await repoGetById(id);
    if (!row) return reply.code(404).send({ error: { message: 'uretim_emri_bulunamadi' } });
    return reply.send(rowToDto(row));
  } catch (error) {
    req.log.error({ error }, 'get_uretim_emri_failed');
    return sendInternalError(reply);
  }
};

export const getUretimEmriMamulGroup: RouteHandler = async (req, reply) => {
  try {
    const { id } = req.params as { id: string };
    const rows = await repoGetMamulGroup(id);
    if (!rows.length) return reply.code(404).send({ error: { message: 'uretim_emri_bulunamadi' } });
    return reply.send(rows.map(rowToDto));
  } catch (error) {
    req.log.error({ error }, 'get_uretim_emri_mamul_group_failed');
    return sendInternalError(reply);
  }
};

export const createUretimEmri: RouteHandler = async (req, reply) => {
  try {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      req.log.warn?.({ body: req.body, issues: parsed.error.flatten() }, 'create_uretim_emri_validation_failed');
      return reply.code(400).send({ error: { message: 'gecersiz_istek_govdesi', issues: parsed.error.flatten() } });
    }
    const { row, hammaddeUyarilari } = await repoCreate(parsed.data);
    const dto = rowToDto(row);
    return reply.code(201).send({ ...dto, hammaddeUyarilari });
  } catch (error: unknown) {
    req.log.error({ error }, 'create_uretim_emri_failed');
    const err = error as { code?: string; message?: string; detail?: string };
    if (err.code === 'ER_DUP_ENTRY') return reply.code(409).send({ error: { message: 'emir_no_zaten_var' } });
    if (err.message === 'urun_uyumsuzlugu') return reply.code(400).send({ error: { message: err.message, detail: err.detail } });
    if (err.message === 'asiri_aktarim') return reply.code(400).send({ error: { message: err.message } });
    return sendInternalError(reply);
  }
};

const siparistenOlusturSchema = z.object({
  siparisKalemId: z.string().trim().min(1).max(36),
  baslangicTarihi: z.string().date().optional(),
  bitisTarihi: z.string().date().optional(),
  terminTarihi: z.string().date().optional(),
});

/** POST /admin/uretim-emirleri/siparis-kaleminden — asıl ürün sipariş kaleminden yarı mamul emirleri türetir */
export const createUretimEmirleriFromSiparis: RouteHandler = async (req, reply) => {
  try {
    const parsed = siparistenOlusturSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: { message: 'gecersiz_istek_govdesi', issues: parsed.error.flatten() } });
    }
    const results = await createUretimEmirleriFromSiparisKalemi(parsed.data.siparisKalemId, {
      baslangicTarihi: parsed.data.baslangicTarihi,
      bitisTarihi: parsed.data.bitisTarihi,
      terminTarihi: parsed.data.terminTarihi,
    });
    return reply.code(201).send({
      emirler: results.map((r) => ({ ...rowToDto(r.row), hammaddeUyarilari: r.hammaddeUyarilari })),
    });
  } catch (error: unknown) {
    if (error instanceof SiparisUretimEmirHatasi) {
      return reply.code(400).send({ error: { message: error.code, detay: error.detay } });
    }
    const err = error as { code?: string; message?: string };
    if (err.message === 'asiri_aktarim') {
      return reply.code(400).send({ error: { message: err.message } });
    }
    if (err.code === 'ER_DUP_ENTRY') {
      return reply.code(409).send({ error: { message: 'emir_no_zaten_var' } });
    }
    req.log.error({ error }, 'create_uretim_emirleri_from_siparis_failed');
    return sendInternalError(reply);
  }
};

export const updateUretimEmri: RouteHandler = async (req, reply) => {
  try {
    const { id } = req.params as { id: string };
    const parsed = patchSchema.safeParse(req.body);
    if (!parsed.success) {
      req.log.warn?.({ body: req.body, issues: parsed.error.flatten() }, 'update_uretim_emri_validation_failed');
      return reply.code(400).send({ error: { message: 'gecersiz_istek_govdesi', issues: parsed.error.flatten() } });
    }
    const row = await repoUpdate(id, parsed.data);
    if (!row) return reply.code(404).send({ error: { message: 'uretim_emri_bulunamadi' } });
    return reply.send(rowToDto(row));
  } catch (error: unknown) {
    req.log.error({ error }, 'update_uretim_emri_failed');
    const err = error as { code?: string; message?: string; detail?: string };
    if (err.code === 'ER_DUP_ENTRY') return reply.code(409).send({ error: { message: 'emir_no_zaten_var' } });
    if (err.message === 'urun_uyumsuzlugu') return reply.code(400).send({ error: { message: err.message, detail: err.detail } });
    if (err.message === 'asiri_aktarim') return reply.code(400).send({ error: { message: err.message } });
    if (err.message === 'uretim_emri_tamamlandi') return reply.code(409).send({ error: { message: err.message, detail: err.detail } });
    return sendInternalError(reply);
  }
};

const mamulMiktarPatchSchema = z.object({
  partiNo: z.string().trim().min(1).max(32),
  mamulUrunId: z.string().trim().min(8).max(36),
  planlananMiktar: z.coerce.number().positive(),
  siparisTahsisleri: z.array(z.object({
    siparisKalemId: z.string().trim().min(8).max(36),
    miktar: z.coerce.number().min(0),
  })).optional(),
  // Düzelt ekranından eklenen, siparişe bağlı olmayan üretim satırları.
  // Mevcut partiye ayrı emir olarak eklenir; yeni parti açılmaz.
  manuelEmirler: z.array(z.object({
    urunId: z.string().min(1),
    miktar: z.coerce.number().positive(),
    musteriOzet: z.string().trim().max(255).optional(),
  })).optional(),
});

export const updateMamulUretimEmri: RouteHandler = async (req, reply) => {
  try {
    const parsed = mamulMiktarPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: { message: 'gecersiz_istek_govdesi', issues: parsed.error.flatten() } });
    }
    const sonuc = await updateMamulEmri(parsed.data.partiNo, parsed.data.mamulUrunId, {
      planlananMiktar: parsed.data.planlananMiktar,
      siparisTahsisleri: parsed.data.siparisTahsisleri,
    });

    // Manuel satırlar mevcut parti altında ayrı emir olarak açılır. Üretime aktarma
    // akışıyla (satis_siparisleri/controller.ts) bilerek aynı desen: repoCreate kendi
    // içinde operasyon/rezervasyon üretiyor ve transaction almıyor, o yüzden mamul
    // güncellemesi commit olduktan sonra çalıştırılır.
    const manuelEmirNolar: string[] = [];
    for (const manuel of parsed.data.manuelEmirler ?? []) {
      const emirNo = await repoGetNextEmirNo();
      const { row } = await repoCreate({
        emirNo,
        partiNo: parsed.data.partiNo,
        urunId: manuel.urunId,
        planlananMiktar: manuel.miktar,
        uretilenMiktar: 0,
        durum: 'atanmamis',
        musteriOzet: manuel.musteriOzet ?? 'Manuel üretim',
      });
      manuelEmirNolar.push(row.emir_no);
    }

    return reply.send({ ...sonuc, manuelEmirNolar });
  } catch (error: unknown) {
    req.log.error({ error }, 'update_mamul_uretim_emri_failed');
    const message = (error as Error).message;
    if (message === 'mamul_emri_bulunamadi') return reply.code(404).send({ error: { message } });
    if (message === 'uretim_emri_tamamlandi') return reply.code(409).send({ error: { message } });
    if (message === 'urun_uyumsuzlugu' || message === 'asiri_aktarim') return reply.code(400).send({ error: { message } });
    return sendInternalError(reply);
  }
};

/** GET /admin/uretim-emirleri/:id/operasyonlar */
export const listEmirOperasyonlari: RouteHandler = async (req, reply) => {
  try {
    const { id } = req.params as { id: string };
    const items = await repoGetOperasyonlar(id);
    return reply.send(items);
  } catch (error) {
    req.log.error({ error }, 'list_emir_operasyonlari_failed');
    return sendInternalError(reply);
  }
};

const operasyonPlanPatchSchema = z.object({
  operasyonlar: z.array(z.object({
    id: z.string().trim().min(1).max(36),
    makineId: z.string().trim().max(36).nullable().optional(),
    montaj: z.boolean().optional(),
  })).min(1),
});

/** PATCH /admin/uretim-emirleri/:id/operasyon-planlari — makine/montaj toplu güncelle */
export const updateOperasyonPlanlari: RouteHandler = async (req, reply) => {
  try {
    const { id } = req.params as { id: string };
    const parsed = operasyonPlanPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: { message: 'gecersiz_istek_govdesi', issues: parsed.error.flatten() } });
    }

    const emir = await repoGetById(id);
    if (!emir) return reply.code(404).send({ error: { message: 'uretim_emri_bulunamadi' } });

    const updates = parsed.data.operasyonlar;
    const target = updates.find(op => op.montaj);
    const valid = await db.transaction(async tx => {
      const o = uretimEmriOperasyonlari;
      const e = uretimEmirleri;
      const other = target ? await lockMontajGroup(tx, target.id) : null;
      if (updates.filter(op => op.montaj).length > 1 || new Set(updates.map(op => op.id)).size !== updates.length) return false;
      const changes = [...updates];
      if (other && !updates.some(op => op.id === other.id) && other.montaj) changes.push({id:other.id,montaj:false});
      for (const op of changes) {
        const [row] = await tx.select({ emir:o.uretim_emri_id, durum:o.durum, started:o.gercek_baslangic,
          makine:o.makine_id, aktif:e.is_active, emirDurum:e.durum })
          .from(o).innerJoin(e,eq(o.uretim_emri_id,e.id)).where(eq(o.id,op.id)).for('update');
        if (!row?.aktif || row.started || row.durum !== 'bekliyor' ||
          ['tamamlandi','iptal','montaj_bekliyor'].includes(row.emirDurum)) return false;
        if (row.emir !== id && !(other?.id === op.id && op.montaj === false && op.makineId === undefined)) return false;
        if (op === target && row.emir !== id) return false;
        if (op.montaj && op.makineId === undefined && row.makine) op.makineId = row.makine;
      }
      for (const op of changes) {
        const patch: Partial<typeof uretimEmriOperasyonlari.$inferInsert> = {};
        if (op.makineId !== undefined) patch.makine_id = op.makineId || null;
        if (op.montaj !== undefined) {
          patch.montaj = op.montaj ? 1 : 0;
          patch.montaj_makine_id = op.montaj ? op.makineId || null : null;
        }
        if (Object.keys(patch).length) await tx.update(o).set(patch).where(eq(o.id,op.id));
      }
      return true;
    });
    if (!valid) return reply.code(409).send({error:{message:'Operasyonlar aynı güncel mamul ve partiye ait olmalıdır.'}});

    const items = await repoGetOperasyonlar(id);
    return reply.send({ items });
  } catch (error) {
    req.log.error({ error }, 'update_operasyon_planlari_failed');
    return sendInternalError(reply);
  }
};

/** GET /admin/uretim-emirleri/:id/hammadde-kontrol */
export const checkHammadde: RouteHandler = async (req, reply) => {
  try {
    const { id } = req.params as { id: string };
    const uyarilar = await checkHammaddeYeterlilik(id);
    return reply.send({ yeterli: uyarilar.length === 0, uyarilar });
  } catch (error) {
    req.log.error({ error }, 'check_hammadde_failed');
    return sendInternalError(reply);
  }
};

/** GET /admin/uretim-emirleri/:id/uretim-karsilastirma */
export const getUretimKarsilastirma: RouteHandler = async (req, reply) => {
  try {
    const { id } = req.params as { id: string };
    const result = await repoGetUretimKarsilastirma(id);
    if (!result) return reply.code(404).send({ error: { message: 'uretim_emri_bulunamadi' } });
    return reply.send(result);
  } catch (error) {
    req.log.error({ error }, 'get_uretim_karsilastirma_failed');
    return sendInternalError(reply);
  }
};

/** GET /admin/uretim-emirleri/:id/hammadde-yeterlilik */
export const getHammaddeYeterlilik: RouteHandler = async (req, reply) => {
  try {
    const { id } = req.params as { id: string };
    const result = await repoGetHammaddeYeterlilik(id);
    if (!result) return reply.code(404).send({ error: { message: 'uretim_emri_bulunamadi' } });
    return reply.send(result);
  } catch (error) {
    req.log.error({ error }, 'get_hammadde_yeterlilik_failed');
    return sendInternalError(reply);
  }
};

export const deleteUretimEmri: RouteHandler = async (req, reply) => {
  try {
    const { id } = req.params as { id: string };
    // Collect linked sipariş IDs before deletion (junction table will be cleared)
    const siparisIds = await getSiparisIdsByUretimEmriId(id);
    await repoDelete(id);
    // Refresh linked sipariş durums (unlocks if no more UE linked)
    for (const sid of siparisIds) {
      await refreshSiparisDurum(sid);
    }
    return reply.code(204).send();
  } catch (error: unknown) {
    req.log.error({ error }, 'delete_uretim_emri_failed');
    const err = error as { message?: string; detail?: string };
    if (err.message === 'uretim_emri_silinemez') {
      return reply.code(409).send({ error: { message: err.message, detail: err.detail ?? null } });
    }
    return sendInternalError(reply);
  }
};

/** POST /uretim-emirleri/:id/atama-geri-al — Tum makine atamalarini geri al */
export const atamaGeriAl: RouteHandler = async (req, reply) => {
  try {
    const { id } = req.params as { id: string };
    const emir = await repoGetById(id);
    if (!emir) return reply.code(404).send({ error: { message: 'uretim_emri_bulunamadi' } });

    // Sadece planlandi veya makineye_atandi durumunda izin ver (uretim baslamamisken)
    if (!['planlandi', 'makineye_atandi', 'atanmamis'].includes(emir.durum)) {
      return reply.code(409).send({
        error: { message: 'atama_geri_alinamaz', detail: 'Üretim başlamış emirlerin ataması geri alınamaz.' },
      });
    }

    // Kuyruk kayitlarini bul ve cikar
    const kuyrukRows = await db
      .select({ id: makineKuyrugu.id, durum: makineKuyrugu.durum })
      .from(makineKuyrugu)
      .where(eq(makineKuyrugu.uretim_emri_id, id));

    // Calisiyor veya duraklatildi durumundaki kuyruk kaydi varsa reddet
    const aktif = kuyrukRows.find((k) => k.durum === 'calisiyor' || k.durum === 'duraklatildi');
    if (aktif) {
      return reply.code(409).send({
        error: { message: 'aktif_uretim_var', detail: 'Üretim devam ediyor, önce durdurulmalı.' },
      });
    }

    for (const kq of kuyrukRows) {
      await repoKuyrukCikar(kq.id);
    }

    // Ghost start log'larini temizle: net_miktar=0 olan operator kayitlari (gercek uretim yok)
    await db
      .delete(operatorGunlukKayitlari)
      .where(
        and(
          eq(operatorGunlukKayitlari.uretim_emri_id, id),
          sql`${operatorGunlukKayitlari.net_miktar} = 0`,
          sql`${operatorGunlukKayitlari.ek_uretim_miktari} = 0`,
        ),
      );

    // Emir operasyonlarini sifirla: gercek_baslangic kalirsa delete guard "baslamis" sayar
    await db
      .update(uretimEmriOperasyonlari)
      .set({ durum: 'bekliyor', gercek_baslangic: null, gercek_bitis: null, makine_id: null, montaj_makine_id: null })
      .where(
        and(
          eq(uretimEmriOperasyonlari.uretim_emri_id, id),
          sql`${uretimEmriOperasyonlari.uretilen_miktar} = 0`,
          sql`${uretimEmriOperasyonlari.fire_miktar} = 0`,
        ),
      );

    // Gercek uretim yoksa emir durumunu sifirla: 'uretimde' kalirsa delete guard bloklar
    await db
      .update(uretimEmirleri)
      .set({ durum: 'atanmamis', baslangic_tarihi: null })
      .where(
        and(
          eq(uretimEmirleri.id, id),
          sql`${uretimEmirleri.durum} = 'uretimde'`,
          // Sadece gercek uretim yoksa sifirla
          sql`NOT EXISTS (
            SELECT 1 FROM operator_gunluk_kayitlari ogk
            WHERE ogk.uretim_emri_id = ${uretimEmirleri.id}
              AND (ogk.net_miktar > 0 OR ogk.ek_uretim_miktari > 0)
          )`,
        ),
      );

    // Siparis durumlarini yenile
    const siparisIds = await getSiparisIdsByUretimEmriId(id);
    for (const sid of siparisIds) await refreshSiparisDurum(sid);

    return reply.send({ message: 'Atama geri alındı.', kuyruktanCikarilan: kuyrukRows.length });
  } catch (error) {
    req.log.error({ error }, 'atama_geri_al_failed');
    return sendInternalError(reply);
  }
};

// V20/R5 — kalan operasyonel yarımamuller
const sifirlaSchema = z.object({
  urunIds: z.array(z.string().trim().min(8).max(36)).min(1),
});

/** GET /admin/uretim-emirleri/:id/kalan-yarimamuller */
export const getKalanYarimamuller: RouteHandler = async (req, reply) => {
  try {
    const { id } = req.params as { id: string };
    const items = await getKalanOperasyonelYarimamuller(id);
    return reply.send({ items });
  } catch (error: unknown) {
    req.log.error({ error }, 'get_kalan_yarimamuller_failed');
    return sendInternalError(reply);
  }
};

/** POST /admin/uretim-emirleri/:id/kalan-yarimamuller/sifirla */
export const sifirlaKalanYarimamuller: RouteHandler = async (req, reply) => {
  try {
    const { id } = req.params as { id: string };
    const parsed = sifirlaSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: { message: 'gecersiz_istek_govdesi', issues: parsed.error.flatten() } });
    }
    const userId = (req.user as { id?: string } | undefined)?.id ?? null;
    const sonuc = await sifirlaOperasyonelYarimamuller(id, parsed.data.urunIds, userId);
    return reply.send(sonuc);
  } catch (error: unknown) {
    req.log.error({ error }, 'sifirla_kalan_yarimamuller_failed');
    return sendInternalError(reply);
  }
};

const closeBody = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('dogrula') }),
  z.object({ mode: z.literal('kalan_iptal'), reason: z.string().trim().min(1).max(1000) }),
]);

export const closeUretimEmri: RouteHandler = async (req, reply) => {
  const params = z.object({ id: z.string().uuid() }).safeParse(req.params);
  const body = closeBody.safeParse(req.body);
  if (!params.success || !body.success) {
    return reply.code(400).send({ error: { message: 'Geçerli bir kapatma işlemi ve iptal için gerekçe girin.' } });
  }
  const user = req.user as { sub?: string; id?: string } | undefined;
  const actorId = user?.sub ?? user?.id;
  if (!actorId) return reply.code(401).send();
  try {
    const { mode } = body.data;
    const result = await closeWaitingProduction(params.data.id, mode, mode === 'kalan_iptal' ? body.data.reason : undefined, actorId);
    return result.status === 200
      ? reply.send({ message: result.message })
      : reply.code(result.status).send({ error: { message: result.message } });
  } catch (error) {
    req.log.error({ error }, 'close_uretim_emri_failed');
    return sendInternalError(reply);
  }
};
