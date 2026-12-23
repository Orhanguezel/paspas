import { calendarEngine, loadCalendarClosures, loadCalendars } from '@/modules/_shared/makine-takvim';
import {machineModelShifts,nextModelTransition} from '@/modules/_shared/model-shifts';
import { syncRecordedAssembly } from '@/modules/uretim_emirleri/journal-assembly';
import { adminAuditLogs } from '@/modules/admin_audit/schema';
import type { GeriAlBody, InternalAction, QueueContext } from './validation';
import type { MiktarHesabi } from '@/modules/_shared/uretim-miktar-hesabi';
import { loadQueueEstimates } from '@/modules/_shared/kuyruk-tahmin';
import { randomUUID } from 'node:crypto';

import { and, asc, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';

import { db } from '@/db/client';
import { makineler, makineKuyrugu } from '@/modules/makine_havuzu/schema';
import { uretimEmirleri, uretimEmriOperasyonlari } from '@/modules/uretim_emirleri/schema';
import { GRANUL_GRUBU, urunler } from '@/modules/urunler/schema';
import { hareketler } from '@/modules/hareketler/schema';
import { musteriler } from '@/modules/musteriler/schema';
import { satisSiparisleri, siparisKalemleri } from '@/modules/satis_siparisleri/schema';
import { refreshSiparisDurum, getSiparisIdsByUretimEmriId, getKalemIdsByUretimEmriId, reconcileKalemUretimDurum } from '@/modules/satis_siparisleri/repository';
import { transitionMultipleKalemDurum } from '@/modules/satis_siparisleri/kalem-durum.service';
import { receteler, receteKalemleri } from '@/modules/receteler/schema';
import { tryMontajForUretimEmri, tryPendingMontajlarAfterStokArtis } from '@/modules/uretim_emirleri/service';
import { iptalRezervasyon } from '@/modules/uretim_emirleri/hammadde_service';
import { repoCreate as malKabulRepoCreate } from '@/modules/mal_kabul/repository';
import { createAdminNotification } from '@/modules/notifications/controller';
import { isMakineWorkingDay, isMakineWorkingAt, loadWeekendPlans, recalcMakineKuyrukTarihleri } from '@/modules/_shared/planlama';
import { hammaddeRezervasyonlari } from '@/modules/urunler/schema';
import { vardiyalar } from '@/modules/tanimlar/schema';
import {
  createPlannedClosureError,
  repoGetActiveForMachine,
} from '@/modules/makine_kapali_araliklar/repository';

import { consumePressedPartGranule, orderDropsGranuleAtPress, writeMaterialConsumption } from './material-consumption';
import {
  durusKayitlari,
  operatorGunlukKayitlari,
  sevkiyatKalemleri,
  sevkiyatlar,
  vardiyaKayitlari,
  durusRowToDto,
  rowToGunlukGirisDto,
  sevkiyatRowToDto,
  sevkiyatKalemRowToDto,
  vardiyaRowToDto,
  type DurusKayitDto,
  type MalKabulDto,
  type OperatorGunlukGirisDto,
  type SevkiyatDto,
  type SevkiyatKalemDto,
  type VardiyaKayitDto,
} from './schema';
import type {
  DevamEtBody,
  DuraklatBody,
  ListGunlukGirislerQuery,
  ListMakineKuyruguQuery,
  MalKabulBody,
  SevkiyatBody,
  UretimBaslatBody,
  UretimBitirBody,
  VardiyaBasiBody,
  GunlukUretimBody,
  GunlukUretimPatchBody,
  GunlukVardiyaDuzeltmeBody,
  VardiyaSonuBody,
  KalipDegisimBaslatBody,
  KalipDegisimBitirBody,
} from './validation';

const VARDIYA_SAATLERI = {
  gunduz: { baslangic: '07:30', bitis: '19:30' },
  gece: { baslangic: '19:30', bitis: '07:30' },
} as const;
const NIGHT_SHIFT_ENTRY_GRACE_MS = 2 * 60 * 60 * 1000;

type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type VardiyaTipi = keyof typeof VARDIYA_SAATLERI | `m${string}`;
type VardiyaTanimi = {
  vardiyaTipi: VardiyaTipi;
  ad: string;
  baslangicSaati: string;
  bitisSaati: string;
};
type VardiyaPenceresi = {
  tanimVardiyaId?:string;
  vardiyaTipi: VardiyaTipi;
  ad: string;
  baslangic: Date;
  bitis: Date;
};
type MakineKuyrukBildirimOzeti = {
  emirNo: string | null;
  makineKod: string | null;
  makineAd: string | null;
  urunKod: string | null;
  urunAd: string | null;
  operasyonAdi: string | null;
};

function parseClockToMinutes(clock: string): number {
  const [hour, minute] = clock.split(':').map(Number);
  return (hour * 60) + minute;
}

function normalizeShiftName(value: string): string {
  return value
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');
}

function inferVardiyaTipi(ad: string, baslangicSaati: string, bitisSaati: string): VardiyaTipi {
  const normalizedName = normalizeShiftName(ad);
  if (normalizedName.includes('gece')) return 'gece';
  if (normalizedName.includes('gunduz')) return 'gunduz';

  const baslangic = parseClockToMinutes(baslangicSaati);
  const bitis = parseClockToMinutes(bitisSaati);
  if (baslangic > bitis) return 'gece';
  return baslangic >= (12 * 60) ? 'gece' : 'gunduz';
}

// Legacy shift definitions use the original UTC-backed clock, as do the stored
// legacy shift rows. Model-based shifts instead come from the factory calendar.
function legacyShiftOnDay(day: Date, tanim: VardiyaTanimi): VardiyaPenceresi {
  const midnight = new Date(day).setUTCHours(0, 0, 0, 0);
  const start = parseClockToMinutes(tanim.baslangicSaati);
  const end = parseClockToMinutes(tanim.bitisSaati);
  return {
    vardiyaTipi: tanim.vardiyaTipi,
    ad: tanim.ad,
    baslangic: new Date(midnight + start * 60_000),
    bitis: new Date(midnight + (end + (end <= start ? 1440 : 0)) * 60_000),
  };
}

export function buildLegacyShiftWindows(
  now: Date,
  definitions: VardiyaTanimi[],
  days: number,
): VardiyaPenceresi[] {
  return Array.from({ length: days }, (_, daysAgo) => {
    const day = new Date(now);
    day.setUTCDate(day.getUTCDate() - daysAgo);
    return definitions.map((definition) => legacyShiftOnDay(day, definition));
  }).flat().filter((shift) => shift.baslangic <= now)
    .sort((a, b) => +b.baslangic - +a.baslangic);
}

export function buildShiftWindow(now: Date, tanim: VardiyaTanimi): VardiyaPenceresi {
  const today = legacyShiftOnDay(now, tanim);
  const overnight = parseClockToMinutes(tanim.baslangicSaati) >= parseClockToMinutes(tanim.bitisSaati);
  return overnight && now < today.baslangic ? buildShiftWindowFromStart(now, tanim) : today;
}

export function buildShiftWindowFromStart(start: Date, tanim: VardiyaTanimi): VardiyaPenceresi {
  const today = legacyShiftOnDay(start, tanim);
  if (start >= today.baslangic) return today;
  const previous = new Date(start);
  previous.setUTCDate(previous.getUTCDate() - 1);
  return legacyShiftOnDay(previous, tanim);
}

function isNowWithinShiftWindow(now: Date, pencere: VardiyaPenceresi): boolean {
  return now >= pencere.baslangic && now < pencere.bitis;
}

function isInPostNightShiftEntryGrace(now: Date, pencere: VardiyaPenceresi): boolean {
  return (
    pencere.vardiyaTipi === 'gece' &&
    now >= pencere.bitis &&
    now.getTime() - pencere.bitis.getTime() <= NIGHT_SHIFT_ENTRY_GRACE_MS
  );
}

async function listActiveVardiyaTanimlari(): Promise<VardiyaTanimi[]> {
  const rows = await db
    .select({
      ad: vardiyalar.ad,
      baslangicSaati: vardiyalar.baslangic_saati,
      bitisSaati: vardiyalar.bitis_saati,
    })
    .from(vardiyalar)
    .where(eq(vardiyalar.is_active, 1))
    .orderBy(asc(vardiyalar.baslangic_saati), asc(vardiyalar.ad));

  if (rows.length === 0) {
    return (Object.entries(VARDIYA_SAATLERI) as [VardiyaTipi, { baslangic: string; bitis: string }][]).map(([vardiyaTipi, saatler]) => ({
      vardiyaTipi,
      ad: vardiyaTipi,
      baslangicSaati: saatler.baslangic,
      bitisSaati: saatler.bitis,
    }));
  }

  return rows.map((row) => ({
    vardiyaTipi: inferVardiyaTipi(row.ad, row.baslangicSaati, row.bitisSaati),
    ad: row.ad,
    baslangicSaati: row.baslangicSaati,
    bitisSaati: row.bitisSaati,
  }));
}

async function getCurrentShiftWindow(now: Date, machineId?:string, conn:import('@/modules/_shared/planlama').TxOrDb=db): Promise<VardiyaPenceresi | null> {
  if(machineId){const model=await machineModelShifts(machineId,now,conn);if(model.modelled)return model.windows.find(w=>w.baslangic<=now&&w.bitis>now)??null;}
  const tanimlar = await listActiveVardiyaTanimlari();
  const current = tanimlar
    .map((tanim) => buildShiftWindow(now, tanim))
    .map((pencere) => ({
      pencere,
      grace: isInPostNightShiftEntryGrace(now, pencere),
      active: isNowWithinShiftWindow(now, pencere),
    }))
    .filter((item) => item.active || item.grace)
    .sort((a, b) => {
      if (a.grace !== b.grace) return a.grace ? -1 : 1;
      return b.pencere.baslangic.getTime() - a.pencere.baslangic.getTime();
    });

  return current[0]?.pencere ?? null;
}

async function closeExpiredOpenShiftForMachine(
  tx: DbTransaction,
  makineId: string,
  now: Date,
) {
  const [openShift] = await tx
    .select()
    .from(vardiyaKayitlari)
    .where(
      and(
        eq(vardiyaKayitlari.makine_id, makineId),
        sql`${vardiyaKayitlari.bitis} IS NULL`,
      ),
    )
    .orderBy(desc(vardiyaKayitlari.baslangic))
    .limit(1);

  if (!openShift) return null;
  const transition=await nextModelTransition(makineId,new Date(openShift.baslangic),now,tx);
  if(openShift.planlanan_bitis||transition){const end=new Date(Math.min(openShift.planlanan_bitis?+new Date(openShift.planlanan_bitis):Infinity,transition?+transition:Infinity));
   if(now<end)return openShift;await tx.update(vardiyaKayitlari).set({bitis:end}).where(eq(vardiyaKayitlari.id,openShift.id));return null;}

  const tanimlar = await listActiveVardiyaTanimlari();
  const matchingTanim = tanimlar.find((tanim) => tanim.vardiyaTipi === openShift.vardiya_tipi) ?? tanimlar[0];
  if (!matchingTanim) return openShift;

  const pencere = buildShiftWindowFromStart(new Date(openShift.baslangic), matchingTanim);
  if (now < pencere.bitis || isInPostNightShiftEntryGrace(now, pencere)) return openShift;

  await tx
    .update(vardiyaKayitlari)
    .set({ bitis: pencere.bitis })
    .where(eq(vardiyaKayitlari.id, openShift.id));

  return null;
}

/**
 * Tüm makinelerdeki süresi dolmuş açık vardiyaları kapatır (proaktif scheduler için).
 *
 * Lazy-close pattern (`closeExpiredOpenShiftForMachine`) sadece bir sonraki üretim
 * girişinde tetikleniyordu. Bu fonksiyon scheduler tarafından periyodik çağrılır
 * ve hiç üretim girişi olmasa bile vardiya bitiş saatinde kapatma yapar.
 *
 * @returns kapatılan vardiya sayısı
 */
export async function closeAllExpiredOpenShifts(now: Date = new Date()): Promise<number> {
  const openShifts = await db
    .select()
    .from(vardiyaKayitlari)
    .where(sql`${vardiyaKayitlari.bitis} IS NULL`);

  if (openShifts.length === 0) return 0;

  const tanimlar = await listActiveVardiyaTanimlari();
  if (tanimlar.length === 0) return 0;

  let closedCount = 0;
  for (const openShift of openShifts) {
    if(openShift.planlanan_bitis||openShift.vardiya_tipi.startsWith('m')){await db.transaction(tx=>closeExpiredOpenShiftForMachine(tx,openShift.makine_id,now));continue;}
    const matchingTanim =
      tanimlar.find((t) => t.vardiyaTipi === openShift.vardiya_tipi) ?? tanimlar[0];
    if (!matchingTanim) continue;

    const pencere = buildShiftWindowFromStart(new Date(openShift.baslangic), matchingTanim);
    if (now < pencere.bitis || isInPostNightShiftEntryGrace(now, pencere)) continue; // henüz dolmamış

    await db
      .update(vardiyaKayitlari)
      .set({ bitis: pencere.bitis })
      .where(eq(vardiyaKayitlari.id, openShift.id));
    closedCount += 1;
  }

  return closedCount;
}

async function findMostRecentClosedShiftForMachine(
  tx: DbTransaction,
  makineId: string,
  now: Date,
) {
  const [closedShift] = await tx
    .select()
    .from(vardiyaKayitlari)
    .where(
      and(
        eq(vardiyaKayitlari.makine_id, makineId),
        sql`${vardiyaKayitlari.bitis} IS NOT NULL`,
        lte(vardiyaKayitlari.bitis, now),
      ),
    )
    .orderBy(desc(vardiyaKayitlari.bitis))
    .limit(1);

  return closedShift ?? null;
}

export function isRecentShiftClose(shiftEnd: Date, now: Date): boolean {
  return now.getTime() - shiftEnd.getTime() <= 18 * 60 * 60 * 1000;
}

async function findShiftByIdForMachine(
  tx: DbTransaction,
  vardiyaKayitId: string,
  makineId: string,
) {
  const [shift] = await tx
    .select()
    .from(vardiyaKayitlari)
    .where(
      and(
        eq(vardiyaKayitlari.id, vardiyaKayitId),
        eq(vardiyaKayitlari.makine_id, makineId),
      ),
    )
    .limit(1);

  return shift ?? null;
}

async function resolveVardiyaKayitIdForProduction(
  tx: DbTransaction,
  {
    makineId,
    kayitTarihi,
    vardiyaKayitId,
  }: {
    makineId: string;
    kayitTarihi: Date;
    vardiyaKayitId?: string | null;
  },
): Promise<string | null> {
  if (vardiyaKayitId) {
    const targetShift = await findShiftByIdForMachine(tx, vardiyaKayitId, makineId);
    if (!targetShift) throw new Error('vardiya_kaydi_bulunamadi');
    return targetShift.id;
  }

  const [openShift] = await tx
    .select({ id: vardiyaKayitlari.id })
    .from(vardiyaKayitlari)
    .where(
      and(
        eq(vardiyaKayitlari.makine_id, makineId),
        sql`${vardiyaKayitlari.bitis} IS NULL`,
      ),
    )
    .orderBy(desc(vardiyaKayitlari.baslangic))
    .limit(1);
  if (openShift) return openShift.id;

  const [coveringShift] = await tx
    .select({ id: vardiyaKayitlari.id })
    .from(vardiyaKayitlari)
    .where(
      and(
        eq(vardiyaKayitlari.makine_id, makineId),
        lte(vardiyaKayitlari.baslangic, kayitTarihi),
        sql`COALESCE(${vardiyaKayitlari.bitis}, '2099-01-01 00:00:00') > ${kayitTarihi}`,
      ),
    )
    .orderBy(desc(vardiyaKayitlari.baslangic))
    .limit(1);

  return coveringShift?.id ?? null;
}

async function ensureAutomaticShiftForMachine(
  tx: DbTransaction,
  {
    makineId,
    operatorUserId,
    now,
    preferredVardiyaTipi,
    notlar,
    strictNoExisting,
    bypassWorkingDay,
  }: {
    makineId: string;
    operatorUserId: string | null;
    now: Date;
    preferredVardiyaTipi?: VardiyaTipi;
    notlar?: string | null;
    strictNoExisting?: boolean;
    /**
     * Operatör bir üretim/vardiya girişi sırasında "içinde bulunulan vardiya"yı
     * elle seçtiğinde (virtual vardiya seçeneği) çalışma-günü kısıtı uygulanmaz:
     * kullanıcı bilinçli olarak veri girmek istiyordur. Yalnız otomatik/örtük
     * çağrılarda (GET, başlat) çalışma-günü kısıtı geçerlidir.
     */
    bypassWorkingDay?: boolean;
  },
) {
  const openShift = await closeExpiredOpenShiftForMachine(tx, makineId, now);

  if (openShift) {
    if (strictNoExisting) throw new Error('acik_vardiya_zaten_var');
    return openShift;
  }

  let vardiyaPenceresi = await getCurrentShiftWindow(now,makineId,tx);
  if (!vardiyaPenceresi) throw new Error('vardiya_tanimi_bulunamadi');
  if ((vardiyaPenceresi.tanimVardiyaId || preferredVardiyaTipi?.startsWith('m')) && preferredVardiyaTipi && vardiyaPenceresi.vardiyaTipi!==preferredVardiyaTipi) throw new Error('vardiya_saati_gecersiz');
  if (preferredVardiyaTipi && vardiyaPenceresi.vardiyaTipi !== preferredVardiyaTipi) {
    const tanimlar = await listActiveVardiyaTanimlari();
    const preferredTanim = tanimlar.find((tanim) => tanim.vardiyaTipi === preferredVardiyaTipi);
    if (!preferredTanim) throw new Error('vardiya_saati_gecersiz');
    vardiyaPenceresi = buildShiftWindow(now, preferredTanim);
  }

  if (!bypassWorkingDay && !await isMakineWorkingAt(makineId, now, tx)) {
    throw new Error('makine_bugun_calismiyor');
  }

  const id = randomUUID();
  await tx.insert(vardiyaKayitlari).values({
    id,
    makine_id: makineId,
    operator_user_id: operatorUserId,
    vardiya_tipi: vardiyaPenceresi.vardiyaTipi,
    tanim_vardiya_id:vardiyaPenceresi.tanimVardiyaId??null,
    vardiya_adi:vardiyaPenceresi.tanimVardiyaId?vardiyaPenceresi.ad:null,
    planlanan_bitis:vardiyaPenceresi.tanimVardiyaId?vardiyaPenceresi.bitis:null,
    baslangic: vardiyaPenceresi.baslangic,
    notlar: notlar ?? null,
  });

  const [createdShift] = await tx.select().from(vardiyaKayitlari).where(eq(vardiyaKayitlari.id, id)).limit(1);
  return createdShift;
}

// ============================================================
// Virtual (henüz kaydı olmayan) "içinde bulunulan vardiya" seçeneği
// ------------------------------------------------------------
// Operatör ekranındaki vardiya seçicide üç seçenek olmalı: içinde bulunulan
// (aktif) vardiya + geçmiş iki vardiya. Aktif vardiyanın `vardiya_kayitlari`
// kaydı, ilk üretim girişi olana dek OLUŞMAYABİLİR (ör. Pazartesi sabahı henüz
// hiçbir makinede üretim başlamamışken). Bu durumda aktif vardiya listede hiç
// görünmüyordu. Çözüm: kayıt yokken sanal (virtual) bir seçenek üretip başa
// (default) koyuyoruz; kullanıcı bu seçenekle veri girdiğinde gerçek vardiya
// kaydı submit anında materyalize ediliyor. GET tarafında DB'ye yazma yok.
// ============================================================
const VIRTUAL_SHIFT_PREFIX = 'virtual:';

function buildVirtualShiftId(pencere: VardiyaPenceresi): string {
  return `${VIRTUAL_SHIFT_PREFIX}${pencere.vardiyaTipi}:${pencere.baslangic.getTime()}`;
}

function parseVirtualShiftId(id: string | null | undefined): { vardiyaTipi: VardiyaTipi; baslangic: Date } | null {
  if (!id || !id.startsWith(VIRTUAL_SHIFT_PREFIX)) return null;
  const parts = id.slice(VIRTUAL_SHIFT_PREFIX.length).split(':');
  if (parts.length !== 2 || !/^\d{13}$/.test(parts[1] ?? '')) return null;
  const vardiyaTipi = parts[0];
  if (vardiyaTipi !== 'gunduz' && vardiyaTipi !== 'gece' && !/^m[0-9a-f]{12}$/.test(vardiyaTipi)) return null;
  const baslangic = new Date(Number(parts[1]));
  if (Number.isNaN(baslangic.getTime())) return null;
  return { vardiyaTipi:vardiyaTipi as VardiyaTipi, baslangic };
}

/**
 * Submit sırasında gelen `vardiyaKayitId` sanal ise, o vardiyanın gerçek kaydını
 * (yoksa oluşturarak) döndürür ve gerçek id'yi verir. Sanal değilse olduğu gibi
 * geri döner. Manuel seçim olduğu için çalışma-günü kısıtı uygulanmaz.
 */
async function materializeVirtualShift(
  tx: DbTransaction,
  makineId: string,
  vardiyaKayitId: string | null | undefined,
  now: Date,
  operatorUserId: string | null,
): Promise<string | null> {
  const virtual = parseVirtualShiftId(vardiyaKayitId);
  if (!virtual) return vardiyaKayitId ?? null;
  if(virtual.vardiyaTipi.startsWith('m')){
   const model=await machineModelShifts(makineId,new Date(+virtual.baslangic+1),tx);
   const window=model.windows.find(w=>w.vardiyaTipi===virtual.vardiyaTipi&&+w.baslangic===+virtual.baslangic);
   if(!window||+virtual.baslangic>+now||+now-+virtual.baslangic>7*86400000)throw new Error('vardiya_tarihi_gecersiz');
   const [existing]=await tx.select().from(vardiyaKayitlari).where(and(eq(vardiyaKayitlari.makine_id,makineId),eq(vardiyaKayitlari.vardiya_tipi,window.vardiyaTipi),eq(vardiyaKayitlari.baslangic,window.baslangic))).limit(1);
   if(existing)return existing.id;const id=randomUUID();await tx.insert(vardiyaKayitlari).values({id,makine_id:makineId,operator_user_id:operatorUserId,vardiya_tipi:window.vardiyaTipi,tanim_vardiya_id:window.tanimVardiyaId,vardiya_adi:window.ad,planlanan_bitis:window.bitis,baslangic:window.baslangic,bitis:window.bitis<=now?window.bitis:null});return id;
  }

  const tanimlar = await listActiveVardiyaTanimlari();
  const tanim = tanimlar.find((item) => item.vardiyaTipi === virtual.vardiyaTipi);
  if (!tanim) throw new Error('vardiya_tanimi_bulunamadi');
  const pencere = buildShiftWindowFromStart(virtual.baslangic, tanim);
  if (pencere.baslangic.getTime() !== virtual.baslangic.getTime()
    || virtual.baslangic.getTime() > now.getTime()
    || now.getTime() - virtual.baslangic.getTime() > 7 * 24 * 60 * 60 * 1000) {
    throw new Error('vardiya_tarihi_gecersiz');
  }

  const [existing] = await tx.select({ id: vardiyaKayitlari.id })
    .from(vardiyaKayitlari)
    .where(and(
      eq(vardiyaKayitlari.makine_id, makineId),
      eq(vardiyaKayitlari.vardiya_tipi, virtual.vardiyaTipi),
      eq(vardiyaKayitlari.baslangic, virtual.baslangic),
    ))
    .limit(1);
  if (existing) return existing.id;

  if (pencere.bitis > now) {
    const open = await closeExpiredOpenShiftForMachine(tx, makineId, now);
    if (open) throw new Error('vardiya_saati_gecersiz');
  }
  const id = randomUUID();
  await tx.insert(vardiyaKayitlari).values({
    id,
    makine_id: makineId,
    operator_user_id: operatorUserId,
    vardiya_tipi: virtual.vardiyaTipi,
    planlanan_bitis: pencere.bitis,
    baslangic: pencere.baslangic,
    bitis: pencere.bitis <= now ? pencere.bitis : null,
  });
  return id;
}

/**
 * Consumes raw materials based on the job's recipe and the produced quantity.
 * Triggered only for assembly (Montaj) or single-stage jobs (OP-1c).
 */
async function consumeRecipeMaterials(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  uretimEmriId: string,
  netMiktar: number,
  operatorUserId: string | null = null,
  opts: { skipOperasyonelYm?: boolean } = {},
): Promise<void> {
  if (Math.abs(netMiktar) < 0.0001) return;

  const [emir] = await tx
    .select({ recete_id: uretimEmirleri.recete_id })
    .from(uretimEmirleri)
    .where(eq(uretimEmirleri.id, uretimEmriId))
    .limit(1);

  if (!emir?.recete_id) return;

  const [recHeader] = await tx
    .select({ hedef_miktar: receteler.hedef_miktar })
    .from(receteler)
    .where(eq(receteler.id, emir.recete_id))
    .limit(1);

  if (!recHeader) return;
  const targetQty = Number(recHeader.hedef_miktar ?? 1);
  if (targetQty <= 0) return;

  const lines = await tx
    .select({
      urun_id: receteKalemleri.urun_id,
      miktar: receteKalemleri.miktar,
      kategori: urunler.kategori,
      urunGrubu: urunler.urun_grubu,
      stokTakipAktif: urunler.stok_takip_aktif,
    })
    .from(receteKalemleri)
    .innerJoin(urunler, eq(receteKalemleri.urun_id, urunler.id))
    .where(eq(receteKalemleri.recete_id, emir.recete_id));
  const granuleAtPress = await orderDropsGranuleAtPress(tx, uretimEmriId);

  // Çok-operasyonlu (tek emir mamul) modelinde reçetedeki operasyonel_ym Sağ/Sol
  // kalemleri, emrin OPERASYONLARININ kendisidir; ayrı stok olarak tüketilmemeli
  // (aksi halde stok eksiye çekilir / çift sayım). Yalnız gerçek malzeme tüketilir.
  const consumed = lines
    .filter((line) => !(opts.skipOperasyonelYm && line.kategori === 'operasyonel_ym'))
    .filter((line) => !(granuleAtPress && line.urunGrubu === GRANUL_GRUBU))
    .map((line) => ({ urunId: line.urun_id, perUnit: Number(line.miktar) / targetQty, stokTakipAktif: line.stokTakipAktif }));
  await writeMaterialConsumption(tx, consumed, netMiktar, {
    uretimEmriId,
    operatorUserId,
    aciklama: `Üretim hammadde sarfı (Emir: ${uretimEmriId})`,
    duzeltmeAciklama: `Üretim hammadde sarfı düzeltme (Emir: ${uretimEmriId})`,
  });
}

function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + (minutes * 60_000));
}

type SevkiyatKalemInsert = {
  musteriId: string;
  siparisId: string | null;
  siparisKalemId: string | null;
  urunId: string;
  miktar: number;
  birim: string;
};

async function autoAllocateShipmentOrderLines(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  line: SevkiyatBody['kalemler'][number],
): Promise<SevkiyatKalemInsert[]> {
  const candidates = await tx
    .select({
      siparisId: satisSiparisleri.id,
      siparisKalemId: siparisKalemleri.id,
      miktar: siparisKalemleri.miktar,
      siparisTarihi: satisSiparisleri.siparis_tarihi,
      sira: siparisKalemleri.sira,
    })
    .from(siparisKalemleri)
    .innerJoin(satisSiparisleri, eq(siparisKalemleri.siparis_id, satisSiparisleri.id))
    .where(
      and(
        eq(satisSiparisleri.musteri_id, line.musteriId),
        eq(siparisKalemleri.urun_id, line.urunId),
        inArray(satisSiparisleri.durum, ['taslak', 'planlandi', 'onaylandi', 'uretimde', 'kismen_sevk']),
        eq(satisSiparisleri.is_active, 1),
      ),
    )
    .orderBy(asc(satisSiparisleri.siparis_tarihi), asc(siparisKalemleri.sira));

  if (candidates.length === 0) {
    return [{
      musteriId: line.musteriId,
      siparisId: line.siparisId ?? null,
      siparisKalemId: line.siparisKalemId ?? null,
      urunId: line.urunId,
      miktar: line.miktar,
      birim: line.birim,
    }];
  }

  const candidateKalemIds = candidates.map((candidate) => candidate.siparisKalemId);
  const shippedRows = candidateKalemIds.length
    ? await tx
        .select({
          siparisKalemId: sevkiyatKalemleri.siparis_kalem_id,
          toplam: sql<string>`coalesce(sum(${sevkiyatKalemleri.miktar}), 0)`,
        })
        .from(sevkiyatKalemleri)
        .where(inArray(sevkiyatKalemleri.siparis_kalem_id, candidateKalemIds))
        .groupBy(sevkiyatKalemleri.siparis_kalem_id)
    : [];

  const shippedMap = new Map(shippedRows.map((row) => [row.siparisKalemId ?? '', Number(row.toplam ?? 0)]));
  const allocations: SevkiyatKalemInsert[] = [];
  let remaining = line.miktar;

  for (const candidate of candidates) {
    if (remaining <= 0) break;
    const shipped = shippedMap.get(candidate.siparisKalemId) ?? 0;
    const orderRemaining = Math.max(Number(candidate.miktar ?? 0) - shipped, 0);
    if (orderRemaining <= 0) continue;

    const allocated = Math.min(orderRemaining, remaining);
    allocations.push({
      musteriId: line.musteriId,
      siparisId: candidate.siparisId,
      siparisKalemId: candidate.siparisKalemId,
      urunId: line.urunId,
      miktar: allocated,
      birim: line.birim,
    });
    remaining -= allocated;
  }

  if (remaining > 0 || allocations.length === 0) {
    allocations.push({
      musteriId: line.musteriId,
      siparisId: line.siparisId ?? null,
      siparisKalemId: line.siparisKalemId ?? null,
      urunId: line.urunId,
      miktar: remaining > 0 ? remaining : line.miktar,
      birim: line.birim,
    });
  }

  return allocations;
}

async function refreshShipmentOrderStatuses(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  orderIds: string[],
): Promise<void> {
  const uniqueOrderIds = Array.from(new Set(orderIds.filter(Boolean)));
  if (uniqueOrderIds.length === 0) return;

  for (const orderId of uniqueOrderIds) {
    const orderLines = await tx
      .select({
        id: siparisKalemleri.id,
        miktar: siparisKalemleri.miktar,
      })
      .from(siparisKalemleri)
      .where(eq(siparisKalemleri.siparis_id, orderId));

    if (orderLines.length === 0) continue;

    const shippedRows = await tx
      .select({
        siparisKalemId: sevkiyatKalemleri.siparis_kalem_id,
        toplam: sql<string>`coalesce(sum(${sevkiyatKalemleri.miktar}), 0)`,
      })
      .from(sevkiyatKalemleri)
      .where(eq(sevkiyatKalemleri.siparis_id, orderId))
      .groupBy(sevkiyatKalemleri.siparis_kalem_id);

    const shippedMap = new Map(shippedRows.map((row) => [row.siparisKalemId ?? '', Number(row.toplam ?? 0)]));
    const allShipped = orderLines.every((line) => (shippedMap.get(line.id) ?? 0) >= Number(line.miktar ?? 0));
    const anyShipped = orderLines.some((line) => (shippedMap.get(line.id) ?? 0) > 0);

    if (!allShipped && !anyShipped) continue;

    await tx
      .update(satisSiparisleri)
      .set({ durum: allShipped ? 'kapali' : 'kismen_sevk' })
      .where(
        and(
          eq(satisSiparisleri.id, orderId),
          sql`${satisSiparisleri.durum} NOT IN ('kapali', 'iptal')`,
        ),
      );
  }
}

// ============================================================
// Makine Kuyrugu DTO (join sonucu)
// ============================================================

export type MakineKuyruguDetayDto = {
  miktarHesabi?:MiktarHesabi;
  tahminiKalanBaslangic?:string|null;
  tahminiBaslangic?:string|null;
  tahminiBitis?:string|null;
  id: string;
  islemSurumu: number;
  makineId: string;
  makineKod: string;
  makineAd: string;
  uretimEmriId: string;
  emirNo: string;
  emirOperasyonId: string | null;
  operasyonAdi: string | null;
  operasyonSira: number | null;
  urunId: string;
  urunKod: string;
  urunAd: string;
  asilUrunKod: string | null;
  asilUrunAd: string | null;
  asilUrunId: string | null;
  planlananMiktar: number;
  planlananTakimMiktar: number | null;
  uretilenMiktar: number;
  fireMiktar: number;
  montaj: boolean;
  sira: number;
  planlananSureDk: number;
  hazirlikSuresiDk: number;
  cevrimSuresiSn: number;
  planlananBaslangic: string | null;
  planlananBitis: string | null;
  gercekBaslangic: string | null;
  gercekBitis: string | null;
  durum: string;
  oncekiUretimToplam: number;
  oncekiFireToplam: number;
  eksikMalzemeler: { urunKod: string; urunAd: string; eksikMiktar: number }[];
  makinePlanliKapali: boolean;
  makineKapaliAciklama: string | null;
  makineKapaliBitisTarih: string | null;
  acikVardiya: { id: string; vardiyaTipi: string; baslangic: string } | null;
};

const toStr = (v: Date | string | null | undefined): string | null => {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString();
  return String(v);
};

async function runNonBlockingStep(label: string, step: () => Promise<void>): Promise<void> {
  try {
    await step();
  } catch (error) {
    console.error(`[operator] ${label} failed`, error);
  }
}

async function applyGunlukUretimStockDelta(
  kayitId: string,
  netDelta: number,
  fireDelta: number,
  operatorUserId: string | null,
  transaction?: DbTransaction,
): Promise<void> {
  if (Math.abs(netDelta) < 0.0001 && Math.abs(fireDelta) < 0.0001) return;

  const work = async (tx: DbTransaction) => {
    const [kayit] = await tx
      .select({
        uretimEmriId: operatorGunlukKayitlari.uretim_emri_id,
        emirOperasyonId: operatorGunlukKayitlari.emir_operasyon_id,
      })
      .from(operatorGunlukKayitlari)
      .where(eq(operatorGunlukKayitlari.id, kayitId))
      .limit(1);
    if (!kayit) return;

    const kqRow = {
      emir_operasyon_id: kayit.emirOperasyonId ?? null,
      uretim_emri_id: kayit.uretimEmriId,
    };
    const hasStockImpact = await hasIncrementalStockImpact(tx, kqRow);

    if (kayit.emirOperasyonId) {
      await tx
        .update(uretimEmriOperasyonlari)
        .set({
          uretilen_miktar: sql`${uretimEmriOperasyonlari.uretilen_miktar} + ${netDelta.toFixed(4)}`,
          fire_miktar: sql`${uretimEmriOperasyonlari.fire_miktar} + ${fireDelta.toFixed(4)}`,
        })
        .where(eq(uretimEmriOperasyonlari.id, kayit.emirOperasyonId));
    }

    if (hasStockImpact) {
      await tx
        .update(uretimEmirleri)
        .set({
          uretilen_miktar: sql`${uretimEmirleri.uretilen_miktar} + ${netDelta.toFixed(4)}`,
        })
        .where(eq(uretimEmirleri.id, kayit.uretimEmriId));
    }

    await consumePressedPartGranule(tx, {
      uretimEmriId: kayit.uretimEmriId, emirOperasyonId: kayit.emirOperasyonId ?? null, netMiktar: netDelta, operatorUserId,
    });

    if (Math.abs(netDelta) < 0.0001 || !hasStockImpact) return;

    const [emirRow] = await tx
      .select({
        urunId: sql<string>`COALESCE(${uretimEmirleri.stok_hedef_urun_id}, ${uretimEmirleri.urun_id})`,
        stokTakipAktif: urunler.stok_takip_aktif,
      })
      .from(uretimEmirleri)
      .innerJoin(urunler, sql`${urunler.id} = COALESCE(${uretimEmirleri.stok_hedef_urun_id}, ${uretimEmirleri.urun_id})`)
      .where(eq(uretimEmirleri.id, kayit.uretimEmriId))
      .limit(1);
    if (!emirRow) return;

    if (emirRow.stokTakipAktif === 1) {
      await tx
        .update(urunler)
        .set({ stok: sql`${urunler.stok} + ${netDelta.toFixed(4)}` })
        .where(eq(urunler.id, emirRow.urunId));
    }

    await tx.insert(hareketler).values({
      id: randomUUID(),
      urun_id: emirRow.urunId,
      hareket_tipi: netDelta > 0 ? 'giris' : 'cikis',
      referans_tipi: 'uretim',
      referans_id: kayit.uretimEmriId,
      miktar: Math.abs(netDelta).toFixed(4),
      aciklama: `Günlük üretim kaydı düzenleme farkı (${kayitId})`,
      created_by_user_id: operatorUserId,
    });

    await consumeRecipeMaterials(tx, kayit.uretimEmriId, netDelta, operatorUserId);
    await syncRecordedAssembly(kayit.uretimEmriId, operatorUserId, tx);
  };
  if (transaction) await work(transaction); else await db.transaction(work);
}

async function applyUretimStockDelta(
  tx: DbTransaction,
  uretimEmriId: string,
  stokDelta: number,
  operatorUserId: string | null,
  aciklama: string,
  opts: { skipOperasyonelYm?: boolean } = {},
): Promise<void> {
  if (Math.abs(stokDelta) < 0.0001) return;

  const [emirRow] = await tx
    .select({
      urun_id: sql<string>`COALESCE(${uretimEmirleri.stok_hedef_urun_id}, ${uretimEmirleri.urun_id})`,
      stokTakipAktif: urunler.stok_takip_aktif,
    })
    .from(uretimEmirleri)
    .innerJoin(urunler, sql`${urunler.id} = COALESCE(${uretimEmirleri.stok_hedef_urun_id}, ${uretimEmirleri.urun_id})`)
    .where(eq(uretimEmirleri.id, uretimEmriId))
    .limit(1);

  if (!emirRow?.urun_id) return;

  if (emirRow.stokTakipAktif === 1) {
    await tx
      .update(urunler)
      .set({ stok: sql`${urunler.stok} + ${stokDelta.toFixed(4)}` })
      .where(eq(urunler.id, emirRow.urun_id));
  }

  await tx.insert(hareketler).values({
    id: randomUUID(),
    urun_id: emirRow.urun_id,
    hareket_tipi: stokDelta > 0 ? 'giris' : 'cikis',
    referans_tipi: 'uretim',
    referans_id: uretimEmriId,
    miktar: Math.abs(stokDelta).toFixed(4),
    aciklama,
    created_by_user_id: operatorUserId ?? null,
  });

  await consumeRecipeMaterials(tx, uretimEmriId, stokDelta, operatorUserId, opts);
}

/**
 * V20/R1 — Inline modelde bir operasyonun ürettiği operasyonel_ym parçasını stoğa yazar.
 *
 * `uretilen_urun_id` NULL ise hiçbir şey yapmaz: bağ tanımlanmamış bir üründe sessizce
 * tahmin yürütmek yerine stok hiç oynatılmaz (negatif stok üretmesi imkânsız olsun diye).
 */
async function applyParcaStockDelta(
  tx: DbTransaction,
  uretilenUrunId: string | null,
  stokDelta: number,
  uretimEmriId: string,
  operatorUserId: string | null,
  aciklama: string,
): Promise<void> {
  if (!uretilenUrunId || Math.abs(stokDelta) < 0.0001) return;

  const [parca] = await tx
    .select({ id: urunler.id, stokTakipAktif: urunler.stok_takip_aktif })
    .from(urunler)
    .where(eq(urunler.id, uretilenUrunId))
    .limit(1);

  if (!parca?.id) return;

  if (parca.stokTakipAktif === 1) {
    await tx
      .update(urunler)
      .set({ stok: sql`${urunler.stok} + ${stokDelta.toFixed(4)}` })
      .where(eq(urunler.id, parca.id));
  }

  await tx.insert(hareketler).values({
    id: randomUUID(),
    urun_id: parca.id,
    hareket_tipi: stokDelta > 0 ? 'giris' : 'cikis',
    referans_tipi: 'uretim',
    referans_id: uretimEmriId,
    miktar: Math.abs(stokDelta).toFixed(4),
    aciklama,
    created_by_user_id: operatorUserId ?? null,
  });
}

/**
 * V20/R1 — Inline modelde montaj tüketimi.
 *
 * Kullanıcının tarifi: montaj=1 işaretli operasyon, baskı ile *eşzamanlı* elde montaj
 * yapıldığını ifade eder. Bu operasyondan çıkan her adet, reçetedeki operasyonel_ym
 * parçalarından birer adet tüketir.
 *
 * Miktar `min(istenen, en kısıtlı parça stoğu)` ile sınırlanır — parça stoğu negatife
 * düşemez. Eksik kalırsa çağıran tarafta uyarı loglanır.
 */
async function consumeInlineMontajParcalari(
  tx: DbTransaction,
  uretimEmriId: string,
  montajMiktar: number,
  operatorUserId: string | null,
): Promise<{ tuketilen: number; eksik: boolean }> {
  if (montajMiktar < 0.0001) return { tuketilen: 0, eksik: false };

  const [emirRow] = await tx
    .select({ receteId: uretimEmirleri.recete_id })
    .from(uretimEmirleri)
    .where(eq(uretimEmirleri.id, uretimEmriId))
    .limit(1);

  if (!emirRow?.receteId) return { tuketilen: 0, eksik: false };

  const parcalar = await tx
    .select({
      urunId: urunler.id,
      stok: urunler.stok,
      stokTakipAktif: urunler.stok_takip_aktif,
      birimMiktar: receteKalemleri.miktar,
    })
    .from(receteKalemleri)
    .innerJoin(urunler, eq(receteKalemleri.urun_id, urunler.id))
    .where(and(eq(receteKalemleri.recete_id, emirRow.receteId), eq(urunler.kategori, 'operasyonel_ym')));

  if (parcalar.length === 0) return { tuketilen: 0, eksik: false };

  // Stok takibi açık olan parçalar montaj adedini sınırlar.
  let uygulanabilir = montajMiktar;
  for (const parca of parcalar) {
    if (parca.stokTakipAktif !== 1) continue;
    const birim = Number(parca.birimMiktar ?? 1) || 1;
    const mevcut = Number(parca.stok ?? 0);
    uygulanabilir = Math.min(uygulanabilir, mevcut / birim);
  }
  uygulanabilir = Math.max(0, uygulanabilir);
  if (uygulanabilir < 0.0001) return { tuketilen: 0, eksik: true };

  for (const parca of parcalar) {
    const dusulecek = uygulanabilir * (Number(parca.birimMiktar ?? 1) || 1);
    if (dusulecek < 0.0001) continue;

    if (parca.stokTakipAktif === 1) {
      await tx
        .update(urunler)
        .set({ stok: sql`${urunler.stok} - ${dusulecek.toFixed(4)}` })
        .where(eq(urunler.id, parca.urunId));
    }

    await tx.insert(hareketler).values({
      id: randomUUID(),
      urun_id: parca.urunId,
      hareket_tipi: 'cikis',
      referans_tipi: 'montaj',
      referans_id: uretimEmriId,
      miktar: dusulecek.toFixed(4),
      aciklama: 'Inline montaj — parça tüketimi',
      created_by_user_id: operatorUserId ?? null,
    });
  }

  return { tuketilen: uygulanabilir, eksik: uygulanabilir < montajMiktar - 0.0001 };
}

// ============================================================
// 1) Makine Kuyrugu Listeleme
// ============================================================

export async function repoListMakineKuyrugu(
  query: ListMakineKuyruguQuery,
): Promise<{ items: MakineKuyruguDetayDto[]; total: number }> {
  const conditions = [eq(makineler.operator_de_goster, 1)];
  if (query.makineId) conditions.push(eq(makineKuyrugu.makine_id, query.makineId));
  if (query.durum) conditions.push(eq(makineKuyrugu.durum, query.durum));

  const where = conditions.length ? and(...conditions) : undefined;

  const [rows, countResult] = await Promise.all([
    db
      .select({
        kq: makineKuyrugu,
        m_kod: makineler.kod,
        m_ad: makineler.ad,
        ue_emir_no: uretimEmirleri.emir_no,
        ue_urun_id: uretimEmirleri.urun_id,
        asil_urun_id: sql<string | null>`case when ${urunler.kategori} in ('operasyonel_ym','yarimamul') then coalesce(
          (select sk3.urun_id
           from uretim_emri_siparis_kalemleri uesk
           inner join siparis_kalemleri sk3 on sk3.id = uesk.siparis_kalem_id
           where uesk.uretim_emri_id = ${uretimEmirleri.id}
           limit 1),
          ${uretimEmirleri.stok_hedef_urun_id},
          case when ${uretimEmirleri.stok_devam_miktari} is not null then ${uretimEmirleri.mamul_urun_id} end,
          (select r2.urun_id
           from recete_kalemleri rk
           inner join receteler r2 on r2.id = rk.recete_id and r2.is_active = 1
           inner join urunler u2 on u2.id = r2.urun_id and u2.kategori = 'urun'
           where rk.urun_id = ${uretimEmirleri.urun_id}
           limit 1)
        ) else null end`,
        planlanan_takim_miktar: sql<string | null>`case when ${uretimEmirleri.stok_hedef_urun_id} is not null then NULLIF(COALESCE((
          select sum(uesk.miktar)
          from uretim_emri_siparis_kalemleri uesk
          inner join siparis_kalemleri sk on sk.id = uesk.siparis_kalem_id
          where uesk.uretim_emri_id = ${uretimEmirleri.id}
            and sk.urun_id = ${uretimEmirleri.stok_hedef_urun_id}
        ),0)+COALESCE(${uretimEmirleri.stok_devam_miktari},0),0) else null end`,
        u_kod: sql<string>`COALESCE((SELECT p.kod FROM urunler p WHERE p.id=${uretimEmriOperasyonlari.uretilen_urun_id}), ${urunler.kod})`,
        u_ad: sql<string>`COALESCE((SELECT p.ad FROM urunler p WHERE p.id=${uretimEmriOperasyonlari.uretilen_urun_id}), ${urunler.ad})`,
        // Asıl ürün türetme: aynı YM birden çok mamul reçetesinde geçebildiği için
        // önce emrin SİPARİŞ bağlantısındaki ürün (kesin), yoksa reçete fallback'i.
        // Yalnız YM emirleri için dolar; mamul emirlerinde NULL kalır.
        asil_urun_kod: sql<string | null>`case when ${urunler.kategori} in ('operasyonel_ym','yarimamul') then coalesce(
          (select u3.kod
           from uretim_emri_siparis_kalemleri uesk
           inner join siparis_kalemleri sk3 on sk3.id = uesk.siparis_kalem_id
           inner join urunler u3 on u3.id = sk3.urun_id
          where uesk.uretim_emri_id = ${uretimEmirleri.id}
           limit 1),
          (select u4.kod from urunler u4 where u4.id = ${uretimEmirleri.stok_hedef_urun_id} limit 1),
          (select u2.kod
           from recete_kalemleri rk
           inner join receteler r2 on r2.id = rk.recete_id and r2.is_active = 1
           inner join urunler u2 on u2.id = r2.urun_id and u2.kategori = 'urun'
           where rk.urun_id = ${uretimEmirleri.urun_id}
           limit 1)
        ) else null end`,
        asil_urun_ad: sql<string | null>`case when ${urunler.kategori} in ('operasyonel_ym','yarimamul') then coalesce(
          (select u3.ad
           from uretim_emri_siparis_kalemleri uesk
           inner join siparis_kalemleri sk3 on sk3.id = uesk.siparis_kalem_id
           inner join urunler u3 on u3.id = sk3.urun_id
           where uesk.uretim_emri_id = ${uretimEmirleri.id}
           limit 1),
          (select u4.ad from urunler u4 where u4.id = ${uretimEmirleri.stok_hedef_urun_id} limit 1),
          (select u2.ad
           from recete_kalemleri rk
           inner join receteler r2 on r2.id = rk.recete_id and r2.is_active = 1
           inner join urunler u2 on u2.id = r2.urun_id and u2.kategori = 'urun'
           where rk.urun_id = ${uretimEmirleri.urun_id}
           limit 1)
        ) else null end`,
        op_operasyon_adi: uretimEmriOperasyonlari.operasyon_adi,
        op_sira: uretimEmriOperasyonlari.sira,
        op_planlanan_miktar: uretimEmriOperasyonlari.planlanan_miktar,
        op_uretilen_miktar: uretimEmriOperasyonlari.uretilen_miktar,
        op_fire_miktar: uretimEmriOperasyonlari.fire_miktar,
        op_montaj: uretimEmriOperasyonlari.montaj,
        op_cevrim_suresi_sn: uretimEmriOperasyonlari.cevrim_suresi_sn,
        kapali_aciklama: sql<string | null>`(
          select mka.aciklama
          from makine_kapali_araliklar mka
          where mka.iptal_at IS NULL AND mka.makine_id = ${makineler.id}
            and curdate() between mka.baslangic_tarih and mka.bitis_tarih
          order by mka.bitis_tarih desc
          limit 1
        )`,
        kapali_bitis_tarih: sql<string | null>`(
          select mka.bitis_tarih
          from makine_kapali_araliklar mka
          where mka.iptal_at IS NULL AND mka.makine_id = ${makineler.id}
            and curdate() between mka.baslangic_tarih and mka.bitis_tarih
          order by mka.bitis_tarih desc
          limit 1
        )`,
        acik_vardiya_id: sql<string | null>`(
          select vk.id
          from vardiya_kayitlari vk
          where vk.makine_id = ${makineler.id}
            and vk.bitis is null
          order by vk.baslangic desc
          limit 1
        )`,
        acik_vardiya_tipi: sql<string | null>`(
          select vk.vardiya_tipi
          from vardiya_kayitlari vk
          where vk.makine_id = ${makineler.id}
            and vk.bitis is null
          order by vk.baslangic desc
          limit 1
        )`,
        acik_vardiya_baslangic: sql<Date | null>`(
          select vk.baslangic
          from vardiya_kayitlari vk
          where vk.makine_id = ${makineler.id}
            and vk.bitis is null
          order by vk.baslangic desc
          limit 1
        )`,
      })
      .from(makineKuyrugu)
      .leftJoin(makineler, eq(makineKuyrugu.makine_id, makineler.id))
      .leftJoin(uretimEmirleri, eq(makineKuyrugu.uretim_emri_id, uretimEmirleri.id))
      .leftJoin(urunler, eq(uretimEmirleri.urun_id, urunler.id))
      .leftJoin(uretimEmriOperasyonlari, eq(makineKuyrugu.emir_operasyon_id, uretimEmriOperasyonlari.id))
      .where(where)
      .orderBy(asc(makineler.gosterim_sira), asc(makineler.kod), asc(makineKuyrugu.sira))
      .limit(query.limit)
      .offset(query.offset),
    db
      .select({ count: sql<number>`count(*)` })
      .from(makineKuyrugu)
      .leftJoin(makineler, eq(makineKuyrugu.makine_id, makineler.id))
      .where(where),
  ]);

  // Batch query accumulated measurements for every queue item so modals can show
  // previous production/fire totals without a separate request.
  const activeOpIds = rows
    .map((r) => r.kq.emir_operasyon_id ?? r.kq.uretim_emri_id)
    .filter(Boolean) as string[];

  const measurementMap = new Map<string, { uretim: number; fire: number }>();

  if (activeOpIds.length > 0) {
    // Query by emir_operasyon_id where available, else by uretim_emri_id
    const opRows = rows;
    const withOpId = opRows.filter((r) => r.kq.emir_operasyon_id);
    const withoutOpId = opRows.filter((r) => !r.kq.emir_operasyon_id);

    if (withOpId.length > 0) {
      const opIds = withOpId.map((r) => r.kq.emir_operasyon_id!);
      const totals = await db
        .select({
          key: operatorGunlukKayitlari.emir_operasyon_id,
          uretim: sql<string>`COALESCE(SUM(${operatorGunlukKayitlari.ek_uretim_miktari}), 0)`,
          fire: sql<string>`COALESCE(SUM(${operatorGunlukKayitlari.fire_miktari}), 0)`,
        })
        .from(operatorGunlukKayitlari)
        .where(inArray(operatorGunlukKayitlari.emir_operasyon_id, opIds))
        .groupBy(operatorGunlukKayitlari.emir_operasyon_id);

      for (const t of totals) {
        if (t.key) measurementMap.set(t.key, { uretim: Number(t.uretim), fire: Number(t.fire) });
      }
    }

    if (withoutOpId.length > 0) {
      const emirIds = withoutOpId.map((r) => r.kq.uretim_emri_id);
      const totals = await db
        .select({
          key: operatorGunlukKayitlari.uretim_emri_id,
          uretim: sql<string>`COALESCE(SUM(${operatorGunlukKayitlari.ek_uretim_miktari}), 0)`,
          fire: sql<string>`COALESCE(SUM(${operatorGunlukKayitlari.fire_miktari}), 0)`,
        })
        .from(operatorGunlukKayitlari)
        .where(inArray(operatorGunlukKayitlari.uretim_emri_id, emirIds))
        .groupBy(operatorGunlukKayitlari.uretim_emri_id);

      for (const t of totals) {
        if (t.key) measurementMap.set(t.key, { uretim: Number(t.uretim), fire: Number(t.fire) });
      }
    }
  }

  // Toplu hammadde eksiklik kontrolu
  const emirIds = [...new Set(rows.map((r) => r.kq.uretim_emri_id))];
  const eksikMap = new Map<string, { urunKod: string; urunAd: string; eksikMiktar: number }[]>();

  if (emirIds.length > 0) {
    const rezervasyonlar = await db
      .select({
        emirId: hammaddeRezervasyonlari.uretim_emri_id,
        urunId: hammaddeRezervasyonlari.urun_id,
        miktar: hammaddeRezervasyonlari.miktar,
        urunKod: urunler.kod,
        urunAd: urunler.ad,
        stok: urunler.stok,
      })
      .from(hammaddeRezervasyonlari)
      .innerJoin(urunler, eq(urunler.id, hammaddeRezervasyonlari.urun_id))
      .where(
        and(
          inArray(hammaddeRezervasyonlari.uretim_emri_id, emirIds),
          eq(hammaddeRezervasyonlari.durum, 'rezerve'),
        ),
      );

    for (const rez of rezervasyonlar) {
      const gerekli = Number(rez.miktar);
      const stok = Number(rez.stok);
      if (stok < gerekli) {
        const list = eksikMap.get(rez.emirId) ?? [];
        list.push({
          urunKod: rez.urunKod ?? '',
          urunAd: rez.urunAd ?? '',
          eksikMiktar: Math.round(gerekli - stok),
        });
        eksikMap.set(rez.emirId, list);
      }
    }
  }

  const estimates = await loadQueueEstimates();
  const items: MakineKuyruguDetayDto[] = rows.map((r) => {
    const lookupKey = r.kq.emir_operasyon_id ?? r.kq.uretim_emri_id;
    const prev = measurementMap.get(lookupKey);
    return {
      ...estimates.get(r.kq.id),
      id: r.kq.id,
      islemSurumu: r.kq.islem_surumu,
      makineId: r.kq.makine_id,
      makineKod: r.m_kod ?? '',
      makineAd: r.m_ad ?? '',
      uretimEmriId: r.kq.uretim_emri_id,
      emirNo: r.ue_emir_no ?? '',
      emirOperasyonId: r.kq.emir_operasyon_id ?? null,
      operasyonAdi: r.op_operasyon_adi ?? null,
      operasyonSira: r.op_sira ?? null,
      urunId: r.ue_urun_id ?? '',
      urunKod: r.u_kod ?? '',
      urunAd: r.u_ad ?? '',
      asilUrunKod: r.asil_urun_kod ?? null,
      asilUrunAd: r.asil_urun_ad ?? null,
      asilUrunId: r.asil_urun_id ?? null,
      planlananMiktar: Number(r.op_planlanan_miktar ?? 0),
      planlananTakimMiktar: r.planlanan_takim_miktar == null ? null : Number(r.planlanan_takim_miktar),
      uretilenMiktar: Number(r.op_uretilen_miktar ?? 0),
      fireMiktar: Number(r.op_fire_miktar ?? 0),
      montaj: (r.op_montaj ?? 0) === 1,
      sira: r.kq.sira,
      planlananSureDk: r.kq.planlanan_sure_dk,
      hazirlikSuresiDk: r.kq.hazirlik_suresi_dk,
      cevrimSuresiSn: Number(r.op_cevrim_suresi_sn ?? 0),
      planlananBaslangic: toStr(r.kq.planlanan_baslangic),
      planlananBitis: toStr(r.kq.planlanan_bitis),
      gercekBaslangic: toStr(r.kq.gercek_baslangic),
      gercekBitis: toStr(r.kq.gercek_bitis),
      durum: r.kq.durum,
      oncekiUretimToplam: prev?.uretim ?? 0,
      oncekiFireToplam: prev?.fire ?? 0,
      eksikMalzemeler: eksikMap.get(r.kq.uretim_emri_id) ?? [],
      makinePlanliKapali: !!r.kapali_bitis_tarih,
      makineKapaliAciklama: r.kapali_aciklama ?? null,
      makineKapaliBitisTarih: r.kapali_bitis_tarih ? String(r.kapali_bitis_tarih).slice(0, 10) : null,
      acikVardiya: r.acik_vardiya_id
        ? {
          id: r.acik_vardiya_id,
          vardiyaTipi: r.acik_vardiya_tipi ?? 'gunduz',
          baslangic: toStr(r.acik_vardiya_baslangic) ?? '',
        }
        : null,
    };
  });

  return { items, total: Number(countResult[0]?.count ?? 0) };
}

// ============================================================
// 2) Uretim Baslat
// ============================================================


// Lock the machine before reading mutable job state. All operator transitions use
// this order, so different queue rows on the same machine cannot race.
async function lockQueueAction(tx: DbTransaction, body: { makineKuyrukId: string } & Partial<QueueContext>) {
  const [ref] = await tx.select({ makineId: makineKuyrugu.makine_id }).from(makineKuyrugu)
    .where(eq(makineKuyrugu.id, body.makineKuyrukId)).limit(1);
  if (!ref) throw new Error('kuyruk_kaydi_bulunamadi');
  await tx.select({ id: makineler.id }).from(makineler).where(eq(makineler.id, ref.makineId)).for('update');
  const [row] = await tx.select().from(makineKuyrugu)
    .where(eq(makineKuyrugu.id, body.makineKuyrukId)).for('update');
  if (!row || row.makine_id !== ref.makineId) throw new Error('is_degisti_yenileyin');
  if (body.beklenenSurum !== undefined && (body.beklenenSurum !== row.islem_surumu ||
      body.makineId !== row.makine_id || body.uretimEmriId !== row.uretim_emri_id ||
      body.emirOperasyonId !== row.emir_operasyon_id)) throw new Error('is_degisti_yenileyin');
  await tx.select({ id: uretimEmirleri.id }).from(uretimEmirleri)
    .where(eq(uretimEmirleri.id, row.uretim_emri_id)).for('update');
  return row;
}
const bumpQueueRevision = sql`${makineKuyrugu.islem_surumu} + 1`;

export async function repoUretimBaslat(
  body: InternalAction<UretimBaslatBody>,
  operatorUserId: string | null,
): Promise<MakineKuyruguDetayDto> {
  const now = new Date();

  await db.transaction(async (tx) => {
    const target = await lockQueueAction(tx, body);
    if (target.durum !== 'bekliyor') throw new Error('sadece_bekliyor_baslatilabilir');

    const activeClosure = await repoGetActiveForMachine(target.makine_id, now);
    if (activeClosure) throw createPlannedClosureError(activeClosure);

    const activeShift = await ensureAutomaticShiftForMachine(tx, {
      makineId: target.makine_id,
      operatorUserId,
      now,
    });

    const otherJobs = await tx.select().from(makineKuyrugu)
      .where(and(eq(makineKuyrugu.makine_id, target.makine_id),
        inArray(makineKuyrugu.durum, ['calisiyor', 'duraklatildi', 'bekliyor'])))
      .orderBy(asc(makineKuyrugu.sira)).for('update');
    if (otherJobs.some(j => j.durum === 'calisiyor')) throw new Error('makinede_aktif_is_var');
    if (!body.isDegisimiOnayi && (otherJobs.some(j => j.durum === 'duraklatildi') ||
        otherJobs.find(j => j.durum === 'bekliyor')?.id !== target.id)) {
      throw new Error('siradaki_is_degisti');
    }
    const [moldChange] = await tx.select({ id: durusKayitlari.id }).from(durusKayitlari)
      .where(and(eq(durusKayitlari.makine_id, target.makine_id),
        eq(durusKayitlari.durus_tipi, 'kalip_degisimi'), sql`${durusKayitlari.bitis} IS NULL`)).limit(1);
    if (moldChange) throw new Error('aktif_kalip_degisimi_var');

    // Update kuyruk -> calisiyor
    await tx
      .update(makineKuyrugu)
      .set({ durum: 'calisiyor', gercek_baslangic: now, islem_surumu: bumpQueueRevision })
      .where(eq(makineKuyrugu.id, body.makineKuyrukId));

    // Get associated emir_operasyon_id
    const [kqRow] = await tx
      .select({ emir_operasyon_id: makineKuyrugu.emir_operasyon_id, uretim_emri_id: makineKuyrugu.uretim_emri_id })
      .from(makineKuyrugu)
      .where(eq(makineKuyrugu.id, body.makineKuyrukId))
      .limit(1);

    if (kqRow?.emir_operasyon_id) {
      await tx
        .update(uretimEmriOperasyonlari)
        .set({ durum: 'calisiyor', gercek_baslangic: sql`COALESCE(${uretimEmriOperasyonlari.gercek_baslangic}, ${now})` })
        .where(eq(uretimEmriOperasyonlari.id, kqRow.emir_operasyon_id));
    }

    // Set parent emir to uretimde if not already
    if (kqRow?.uretim_emri_id) {
      await tx
        .update(uretimEmirleri)
        .set({ durum: 'uretimde', baslangic_tarihi: now })
        .where(
          and(
            eq(uretimEmirleri.id, kqRow.uretim_emri_id),
            eq(uretimEmirleri.durum, 'planlandi'),
          ),
        );
    }

    // Vardiya kaydi (opsiyonel log)
    if (operatorUserId) {
      await tx.insert(operatorGunlukKayitlari).values({
        id: randomUUID(),
        uretim_emri_id: kqRow?.uretim_emri_id ?? '',
        makine_id: target.makine_id,
        emir_operasyon_id: kqRow?.emir_operasyon_id ?? null,
        vardiya_kayit_id: activeShift.id,
        operator_user_id: operatorUserId,
        gunluk_durum: 'devam_ediyor',
        ek_uretim_miktari: '0.0000',
        fire_miktari: '0.0000',
        net_miktar: '0.0000',
        birim_tipi: 'adet',
        notlar: 'Uretim baslatildi',
        kayit_tarihi: now,
      });
    }
  });

  // Auto-refresh linked sipariş durum (onaylandi/planlandi → uretimde)
  const [kqRef] = await db
    .select({ uretim_emri_id: makineKuyrugu.uretim_emri_id })
    .from(makineKuyrugu)
    .where(eq(makineKuyrugu.id, body.makineKuyrukId))
    .limit(1);
  if (kqRef?.uretim_emri_id) {
    // Kalem durumunu uretiliyor yap
    const kalemIds = await getKalemIdsByUretimEmriId(kqRef.uretim_emri_id);
    await transitionMultipleKalemDurum(kalemIds, 'uretiliyor');
    const sids = await getSiparisIdsByUretimEmriId(kqRef.uretim_emri_id);
    for (const sid of sids) await refreshSiparisDurum(sid);
  }

  // Return fresh data
  const { items } = await repoListMakineKuyrugu({ limit: 500, offset: 0, makineId: undefined, durum: undefined });
  const found = items.find((i) => i.id === body.makineKuyrukId);
  if (!found) throw new Error('kuyruk_kaydi_bulunamadi');
  return found;
}

// ============================================================
// 3) Uretim Bitir + Plan Shifting
// ============================================================

export async function repoUretimBitir(
  body: InternalAction<UretimBitirBody>,
  operatorUserId: string | null,
): Promise<MakineKuyruguDetayDto & { stokFarki: number }> {
  const now = new Date();
  let stokFarki = 0;
  let tamamlananMakineId = '';
  let tamamlananUretimEmriId: string | null = null;
  let bildirimMiktari = { net: 0, fire: 0 };
  let tamamlananHasStockImpact = false;

  await db.transaction(async (tx) => {
    const kqRow = await lockQueueAction(tx, body);
    if (kqRow.durum !== 'calisiyor') throw new Error('sadece_calisan_is_bitirilebilir');
    if (body.fireMiktar > body.uretilenMiktar) throw new Error('fire_uretimden_buyuk');
    tamamlananMakineId = kqRow.makine_id;

    // Update kuyruk -> tamamlandi
    await tx
      .update(makineKuyrugu)
      .set({ durum: 'tamamlandi', gercek_bitis: now, islem_surumu: bumpQueueRevision })
      .where(eq(makineKuyrugu.id, body.makineKuyrukId));

    // Bitirme ekranındaki miktar, daha önce girilen günlük üretimin üzerine eklenecek son vardiya miktarıdır.
    const sonEkNet = body.uretilenMiktar - body.fireMiktar;

    // Sum previous incremental entries for the same operation/job.
    const opFilter = kqRow.emir_operasyon_id
      ? eq(operatorGunlukKayitlari.emir_operasyon_id, kqRow.emir_operasyon_id)
      : eq(operatorGunlukKayitlari.uretim_emri_id, kqRow.uretim_emri_id);

    const [prevTotals] = await tx
      .select({
        onceki_net: sql<string>`COALESCE(SUM(${operatorGunlukKayitlari.net_miktar}), 0)`,
        onceki_fire: sql<string>`COALESCE(SUM(${operatorGunlukKayitlari.fire_miktari}), 0)`,
      })
      .from(operatorGunlukKayitlari)
      .where(opFilter);

    const oncekiNet = Number(prevTotals?.onceki_net ?? 0);
    const oncekiFire = Number(prevTotals?.onceki_fire ?? 0);
    const toplamNet = oncekiNet + sonEkNet;
    const toplamFire = oncekiFire + body.fireMiktar;
    bildirimMiktari = { net: toplamNet, fire: toplamFire };
    const [opTarget] = kqRow.emir_operasyon_id
      ? await tx.select({ miktar: uretimEmriOperasyonlari.planlanan_miktar, montaj: uretimEmriOperasyonlari.montaj })
        .from(uretimEmriOperasyonlari).where(eq(uretimEmriOperasyonlari.id, kqRow.emir_operasyon_id))
      : [];
    const [emirTarget] = await tx.select({ miktar: uretimEmirleri.planlanan_miktar,
      takim: sql<string | null>`CASE WHEN ${uretimEmirleri.stok_hedef_urun_id} IS NOT NULL THEN NULLIF(COALESCE((SELECT SUM(uesk.miktar) FROM uretim_emri_siparis_kalemleri uesk
        JOIN siparis_kalemleri sk ON sk.id=uesk.siparis_kalem_id
        WHERE uesk.uretim_emri_id=${kqRow.uretim_emri_id} AND sk.urun_id=${uretimEmirleri.stok_hedef_urun_id}),0)+COALESCE(${uretimEmirleri.stok_devam_miktari},0),0) ELSE NULL END` })
      .from(uretimEmirleri).where(eq(uretimEmirleri.id, kqRow.uretim_emri_id));
    const target = opTarget?.montaj === 1 && emirTarget?.takim != null
      ? Number(emirTarget.takim) : Number(opTarget?.miktar ?? emirTarget?.miktar ?? 0);
    const expectedUnit = opTarget?.montaj === 1 ? 'takim' : 'adet';
    if (body.birimTipi !== expectedUnit) throw new Error('uretim_birimi_uyusmuyor');
    if (toplamNet <= 0 || toplamNet + 0.0001 < target) throw new Error('eksik_uretim_gunluk_giris_veya_duraklat');


    // Log final günlük kayıt as one more incremental entry.
    // Sanal "içinde bulunulan vardiya" seçildiyse gerçek kaydını oluştur/bul.
    const submittedVardiyaKayitId = await materializeVirtualShift(tx, kqRow.makine_id, body.vardiyaKayitId, now, operatorUserId);
    const vardiyaKayitId = await resolveVardiyaKayitIdForProduction(tx, {
      makineId: kqRow.makine_id,
      kayitTarihi: now,
      vardiyaKayitId: submittedVardiyaKayitId,
    });
    const selectedShift = vardiyaKayitId
      ? await findShiftByIdForMachine(tx, vardiyaKayitId, kqRow.makine_id)
      : null;
    const productionDate = selectedShift?.bitis ? new Date(selectedShift.bitis) : now;

    await tx.insert(operatorGunlukKayitlari).values({
      id: randomUUID(),
      uretim_emri_id: kqRow.uretim_emri_id,
      makine_id: kqRow.makine_id,
      emir_operasyon_id: kqRow.emir_operasyon_id ?? null,
      vardiya_kayit_id: vardiyaKayitId,
      operator_user_id: operatorUserId ?? null,
      gunluk_durum: 'tamamlandi',
      ek_uretim_miktari: body.uretilenMiktar.toFixed(4),
      fire_miktari: body.fireMiktar.toFixed(4),
      net_miktar: sonEkNet.toFixed(4),
      birim_tipi: body.birimTipi,
      notlar: body.notlar ?? null,
      kayit_tarihi: productionDate,
    });

    // Single-op and montaj operations affect stock immediately.
    // Multi-op, no-montaj "tek emir mamul" products affect finished stock once all ops are complete.
    let hasImmediateStockImpact = true;
    let isMultiOpWithoutMontaj = false;
    // V20/R1 — inline (çift taraflı) model: operasyonlar `uretilen_urun_id` ile bir
    // operasyonel_ym parçasına bağlıysa, her operasyon kendi parçasını üretir ve
    // montaj=1 olan operasyon aynı anda montajı da yapar (eşzamanlı akış).
    let isInlineModel = false;
    let currentOpUretilenUrunId: string | null = null;
    let currentOpIsMontajOp = false;
    if (kqRow.emir_operasyon_id && kqRow.uretim_emri_id) {
      const opRows = await tx
        .select({
          id: uretimEmriOperasyonlari.id,
          montaj: uretimEmriOperasyonlari.montaj,
          uretilenUrunId: uretimEmriOperasyonlari.uretilen_urun_id,
        })
        .from(uretimEmriOperasyonlari)
        .where(eq(uretimEmriOperasyonlari.uretim_emri_id, kqRow.uretim_emri_id));

      const isSingleOperation = opRows.length <= 1;
      const hasMontajOperation = opRows.some((op) => Number(op.montaj ?? 0) === 1);
      const currentOpIsMontaj = opRows.some((op) => op.id === kqRow.emir_operasyon_id && Number(op.montaj ?? 0) === 1);
      hasImmediateStockImpact = isSingleOperation || currentOpIsMontaj;
      isMultiOpWithoutMontaj = opRows.length > 1 && !hasMontajOperation;

      isInlineModel = opRows.some((op) => op.uretilenUrunId != null);
      currentOpIsMontajOp = currentOpIsMontaj;
      currentOpUretilenUrunId =
        opRows.find((op) => op.id === kqRow.emir_operasyon_id)?.uretilenUrunId ?? null;
    }

    if (kqRow.uretim_emri_id) {
      tamamlananUretimEmriId = kqRow.uretim_emri_id;
    }

    // Update emir operasyonu with final actual totals
    if (kqRow.emir_operasyon_id) {
      await tx
        .update(uretimEmriOperasyonlari)
        .set({
          uretilen_miktar: toplamNet.toFixed(4),
          fire_miktar: toplamFire.toFixed(4),
          durum: 'tamamlandi',
          gercek_bitis: now,
        })
        .where(eq(uretimEmriOperasyonlari.id, kqRow.emir_operasyon_id));
    }

    // Update parent emir
    // uretilen_miktar is only updated from the montaj (or single-sided) operation.
    // Non-montaj ops in a dual-sided product don't define the finished quantity.
    // bitis_tarihi and durum are always updated when all ops finish.
    if (kqRow.uretim_emri_id) {
      const pendingOps = await tx
        .select({ count: sql<number>`count(*)` })
        .from(uretimEmriOperasyonlari)
        .where(
          and(
            eq(uretimEmriOperasyonlari.uretim_emri_id, kqRow.uretim_emri_id),
            sql`${uretimEmriOperasyonlari.durum} != 'tamamlandi'`,
          ),
        );

      const remaining = Number(pendingOps[0]?.count ?? 0);

      const emirUpdate: Record<string, unknown> = {};
      if (hasImmediateStockImpact) {
        stokFarki = sonEkNet;
        tamamlananHasStockImpact = true;
        emirUpdate.uretilen_miktar = toplamNet.toFixed(4);
      } else if (isMultiOpWithoutMontaj && remaining <= 0) {
        const [emirTotals] = await tx
          .select({ oncekiUretilen: uretimEmirleri.uretilen_miktar })
          .from(uretimEmirleri)
          .where(eq(uretimEmirleri.id, kqRow.uretim_emri_id))
          .limit(1);
        const opTotals = await tx
          .select({ uretilen: uretimEmriOperasyonlari.uretilen_miktar })
          .from(uretimEmriOperasyonlari)
          .where(eq(uretimEmriOperasyonlari.uretim_emri_id, kqRow.uretim_emri_id));
        const tamamlananMamulMiktar = Math.min(...opTotals.map((op) => Number(op.uretilen ?? 0)));
        const oncekiMamulMiktar = Number(emirTotals?.oncekiUretilen ?? 0);
        stokFarki = tamamlananMamulMiktar - oncekiMamulMiktar;
        tamamlananHasStockImpact = Math.abs(stokFarki) >= 0.0001;
        emirUpdate.uretilen_miktar = tamamlananMamulMiktar.toFixed(4);
      }

      if (remaining <= 0) { emirUpdate.durum = 'tamamlandi'; emirUpdate.bitis_tarihi = now; }

      // V20/R1 — inline model: bu operasyonun ürettiği parça stoğa girer.
      // Sıra önemli: önce giriş, sonra montaj tüketimi. montaj=1 olan operasyon
      // kendi bastığı parçayı da tükettiği için net etkisi 0 olur (stok tutmaz).
      if (isInlineModel && Math.abs(sonEkNet) >= 0.0001) {
        await applyParcaStockDelta(
          tx,
          currentOpUretilenUrunId,
          sonEkNet,
          kqRow.uretim_emri_id,
          operatorUserId,
          'Üretim tamamlandı — parça girişi',
        );
      }

      await consumePressedPartGranule(tx, {
        uretimEmriId: kqRow.uretim_emri_id, emirOperasyonId: kqRow.emir_operasyon_id, netMiktar: sonEkNet, operatorUserId,
      });

      if (isInlineModel && currentOpIsMontajOp && sonEkNet >= 0.0001) {
        const montajSonuc = await consumeInlineMontajParcalari(
          tx,
          kqRow.uretim_emri_id,
          sonEkNet,
          operatorUserId,
        );
        if (montajSonuc.eksik) {
          console.warn(
            `[inline-montaj] Parça stoğu yetersiz — emir=${kqRow.uretim_emri_id} istenen=${sonEkNet} tüketilen=${montajSonuc.tuketilen}`,
          );
        }
      }

      if (Math.abs(stokFarki) >= 0.0001 && tamamlananHasStockImpact) {
        await applyUretimStockDelta(
          tx,
          kqRow.uretim_emri_id,
          stokFarki,
          operatorUserId,
          stokFarki > 0
            ? `Üretim tamamlandı — ek stok (fark: +${stokFarki.toFixed(0)})`
            : `Üretim tamamlandı — stok düzeltme (fark: ${stokFarki.toFixed(0)})`,
          // Çok-op mamul modelinde reçetedeki operasyonel_ym Sağ/Sol = operasyonların
          // kendisi; ayrı stok olarak tüketme (eksiye çekilmesin / çift sayım olmasın).
          // Inline modelde de atlanır: parça tüketimi montaj adımında yapıldı.
          { skipOperasyonelYm: isMultiOpWithoutMontaj || isInlineModel },
        );
      }

      if (Object.keys(emirUpdate).length > 0) {
        await tx
          .update(uretimEmirleri)
          .set(emirUpdate)
          .where(eq(uretimEmirleri.id, kqRow.uretim_emri_id));
      }
    }

    if (kqRow.emir_operasyon_id) {
      const [assembly] = await tx.select({ montaj: uretimEmriOperasyonlari.montaj, kategori: urunler.kategori })
        .from(uretimEmriOperasyonlari).innerJoin(uretimEmirleri, eq(uretimEmirleri.id, uretimEmriOperasyonlari.uretim_emri_id))
        .innerJoin(urunler, eq(urunler.id, uretimEmirleri.urun_id))
        .where(eq(uretimEmriOperasyonlari.id, kqRow.emir_operasyon_id));
      if (assembly?.montaj === 1 && ['operasyonel_ym', 'yarimamul'].includes(assembly.kategori)) {
        await tryMontajForUretimEmri(kqRow.uretim_emri_id, operatorUserId, tx);
      }
    }

  });

  // Recalc planned dates for all pending jobs on the machine using working hours, tatil, weekends
  if (tamamlananMakineId) {
    await runNonBlockingStep('recalc_makine_kuyruk_tarihleri', () => recalcMakineKuyrukTarihleri(tamamlananMakineId));
  }

  // NOT (YN-V12 07aced9d): Üretim bitince otomatik sevk emri oluşturma KALDIRILDI.
  // Admin kuralı: kullanıcı sevk emrini Sevk Bekleyenler'den kendisi oluşturur;
  // sistem otomatik sevk emri üretmez (üretilenden fazla otomatik sevk, stokları
  // eksiye düşürüyordu — KAPITONE örneği).

  // Auto-refresh linked sipariş durum after production complete
  await runNonBlockingStep('uretim_sonrasi_siparis_montaj_senkronizasyonu', async () => {
    const [kqRef2] = await db
      .select({
        uretim_emri_id: makineKuyrugu.uretim_emri_id,
        emir_operasyon_id: makineKuyrugu.emir_operasyon_id,
      })
      .from(makineKuyrugu)
      .where(eq(makineKuyrugu.id, body.makineKuyrukId))
      .limit(1);
    if (!kqRef2?.uretim_emri_id) return;

    // UE tamamlandi mi? (transaction sonrası taze oku)
    const [emirRow] = await db
      .select({ durum: uretimEmirleri.durum })
      .from(uretimEmirleri)
      .where(eq(uretimEmirleri.id, kqRef2.uretim_emri_id))
      .limit(1);
    const isEmirTamamlandi = emirRow?.durum === 'tamamlandi';

    // Emir tamamlandığında rezervasyonları kapat (yeterlilik hesabı temizlensin)
    if (isEmirTamamlandi) {
      await iptalRezervasyon(kqRef2.uretim_emri_id);
    }

    // Yeni mimari: emir operasyonel YM/legacy yarı mamul için ve operasyon montaj=true ise montaj denemesi.
    if (kqRef2.emir_operasyon_id && body.uretilenMiktar > body.fireMiktar) {
      const [opRow] = await db
        .select({ montaj: uretimEmriOperasyonlari.montaj, urunId: uretimEmirleri.urun_id })
        .from(uretimEmriOperasyonlari)
        .innerJoin(uretimEmirleri, eq(uretimEmirleri.id, uretimEmriOperasyonlari.uretim_emri_id))
        .where(eq(uretimEmriOperasyonlari.id, kqRef2.emir_operasyon_id))
        .limit(1);
      if (opRow?.urunId) {
        const [urunRow] = await db.select({ kategori: urunler.kategori }).from(urunler).where(eq(urunler.id, opRow.urunId)).limit(1);
        if (urunRow?.kategori === 'operasyonel_ym' || urunRow?.kategori === 'yarimamul') {
          if (opRow.montaj === 1) {
            // Montaj makinesinde üretim bitti: montaj denemesi
            // Own assembly was committed atomically with the completion above.
          } else {
            // Stok artan operasyonel YM için bekleyen montajları tara
            await tryPendingMontajlarAfterStokArtis(opRow.urunId, operatorUserId);
          }
        }
      }
    }

    // The finished product movement can be created by the assembly attempt above.
    // Re-evaluate every linked line only after it, using all related UE records.
    const kalemIds = await getKalemIdsByUretimEmriId(kqRef2.uretim_emri_id);
    for (const kalemId of kalemIds) await reconcileKalemUretimDurum(kalemId);
    const sids = await getSiparisIdsByUretimEmriId(kqRef2.uretim_emri_id);
    for (const sid of sids) await refreshSiparisDurum(sid);
  });

  await runNonBlockingStep('uretim_tamamlandi_bildirimi', async () => {
    const summary = await getMakineKuyrukBildirimOzeti(body.makineKuyrukId);
    if (summary) {
      const machineLabel = [summary.makineKod, summary.makineAd].filter(Boolean).join(' - ');
      const productLabel = [summary.urunKod, summary.urunAd].filter(Boolean).join(' - ');
      const operationLabel = summary.operasyonAdi ? ` / ${summary.operasyonAdi}` : '';

      await createAdminNotification({
        title: 'Uretim tamamlandi',
        message: `${machineLabel || 'Makine'} uzerinde ${summary.emirNo || 'uretim emri'} / ${productLabel || 'urun'}${operationLabel} tamamlandi. Toplam net uretim ${bildirimMiktari.net} ${body.birimTipi}, fire ${bildirimMiktari.fire}.`,
        type: 'system',
      });
    }
  });

  // Return fresh data
  const result = await repoListMakineKuyrugu({ limit: 500, offset: 0 });
  const found = result.items.find((i) => i.id === body.makineKuyrukId);
  if (!found) throw new Error('kuyruk_kaydi_bulunamadi');
  return { ...found, stokFarki };
}

async function findActiveMachineJob(
  tx: DbTransaction,
  makineId: string,
): Promise<{
  id: string;
  makine_id: string;
  emir_operasyon_id: string | null;
  uretim_emri_id: string;
  durum: string;
} | null> {
  const [job] = await tx
    .select({
      id: makineKuyrugu.id,
      makine_id: makineKuyrugu.makine_id,
      emir_operasyon_id: makineKuyrugu.emir_operasyon_id,
      uretim_emri_id: makineKuyrugu.uretim_emri_id,
      durum: makineKuyrugu.durum,
    })
    .from(makineKuyrugu)
    .where(
      and(
        eq(makineKuyrugu.makine_id, makineId),
        inArray(makineKuyrugu.durum, ['calisiyor', 'duraklatildi']),
      ),
    )
    .orderBy(
      sql`case when ${makineKuyrugu.durum} = 'calisiyor' then 0 else 1 end`,
      asc(makineKuyrugu.sira),
    )
    .limit(1);

  return job ?? null;
}

async function hasIncrementalStockImpact(
  tx: DbTransaction,
  kqRow: {
    emir_operasyon_id: string | null;
    uretim_emri_id: string;
  },
): Promise<boolean> {
  if (kqRow.emir_operasyon_id) {
    const [opCount] = await tx
      .select({ count: sql<number>`count(*)` })
      .from(uretimEmriOperasyonlari)
      .where(eq(uretimEmriOperasyonlari.uretim_emri_id, kqRow.uretim_emri_id));

    const isSingleSided = Number(opCount?.count ?? 0) <= 1;
    const [opRow] = await tx
      .select({ montaj: uretimEmriOperasyonlari.montaj })
      .from(uretimEmriOperasyonlari)
      .where(eq(uretimEmriOperasyonlari.id, kqRow.emir_operasyon_id))
      .limit(1);

    return isSingleSided || (Number(opRow?.montaj ?? 0) === 1);
  }

  return true;
}

/**
 * V20/R1 — Bir kuyruk satırının inline model bağlamını çıkarır.
 * `isInline`: emrin herhangi bir operasyonunda `uretilen_urun_id` tanımlı mı.
 */
async function getInlineOpContext(
  tx: DbTransaction,
  kqRow: { emir_operasyon_id: string | null; uretim_emri_id: string },
): Promise<{ isInline: boolean; uretilenUrunId: string | null; isMontajOp: boolean }> {
  const opRows = await tx
    .select({
      id: uretimEmriOperasyonlari.id,
      montaj: uretimEmriOperasyonlari.montaj,
      uretilenUrunId: uretimEmriOperasyonlari.uretilen_urun_id,
    })
    .from(uretimEmriOperasyonlari)
    .where(eq(uretimEmriOperasyonlari.uretim_emri_id, kqRow.uretim_emri_id));

  const isInline = opRows.some((op) => op.uretilenUrunId != null);
  const current = kqRow.emir_operasyon_id
    ? opRows.find((op) => op.id === kqRow.emir_operasyon_id)
    : undefined;

  return {
    isInline,
    uretilenUrunId: current?.uretilenUrunId ?? null,
    isMontajOp: Number(current?.montaj ?? 0) === 1,
  };
}

async function recordIncrementalProductionEntry(
  tx: DbTransaction,
  {
    kqRow,
    operatorUserId,
    uretilenMiktar,
    fireMiktar,
    birimTipi,
    notlar,
    gunlukDurum = 'devam_ediyor',
    kayitTarihi,
    vardiyaKayitId,
  }: {
    kqRow: {
      makine_id: string;
      emir_operasyon_id: string | null;
      uretim_emri_id: string;
    };
    operatorUserId: string | null;
    uretilenMiktar: number;
    fireMiktar: number;
    birimTipi: 'adet' | 'takim';
    notlar?: string | null;
    gunlukDurum?: 'devam_ediyor' | 'yarim_kaldi' | 'tamamlandi';
    kayitTarihi?: Date;
    vardiyaKayitId?: string | null;
  },
): Promise<OperatorGunlukGirisDto | null> {
  if (uretilenMiktar <= 0) return null;

  const netMiktar = uretilenMiktar - fireMiktar;
  const kayitId = randomUUID();
  const kayitZamani = kayitTarihi ?? new Date();
  const resolvedVardiyaKayitId = await resolveVardiyaKayitIdForProduction(tx, {
    makineId: kqRow.makine_id,
    kayitTarihi: kayitZamani,
    vardiyaKayitId,
  });

  await tx.insert(operatorGunlukKayitlari).values({
    id: kayitId,
    uretim_emri_id: kqRow.uretim_emri_id,
    makine_id: kqRow.makine_id,
    emir_operasyon_id: kqRow.emir_operasyon_id ?? null,
    vardiya_kayit_id: resolvedVardiyaKayitId,
    operator_user_id: operatorUserId ?? null,
    gunluk_durum: gunlukDurum,
    ek_uretim_miktari: uretilenMiktar.toFixed(4),
    fire_miktari: fireMiktar.toFixed(4),
    net_miktar: netMiktar.toFixed(4),
    birim_tipi: birimTipi,
    notlar: notlar ?? null,
    kayit_tarihi: kayitZamani,
  });

  if (kqRow.emir_operasyon_id) {
    await tx
      .update(uretimEmriOperasyonlari)
      .set({
        uretilen_miktar: sql`${uretimEmriOperasyonlari.uretilen_miktar} + ${netMiktar.toFixed(4)}`,
        fire_miktar: sql`${uretimEmriOperasyonlari.fire_miktar} + ${fireMiktar.toFixed(4)}`,
      })
      .where(eq(uretimEmriOperasyonlari.id, kqRow.emir_operasyon_id));
  }

  const hasStockImpact = await hasIncrementalStockImpact(tx, kqRow);
  if (hasStockImpact) {
    await tx
      .update(uretimEmirleri)
      .set({
        uretilen_miktar: sql`${uretimEmirleri.uretilen_miktar} + ${netMiktar.toFixed(4)}`,
      })
      .where(eq(uretimEmirleri.id, kqRow.uretim_emri_id));
  }

  // V20/R1 — inline model: ara girişlerde de parça stoğu gerçek zamanlı işlenir,
  // yoksa tampon stok ancak emir bitince görünürdü.
  const inlineCtx = await getInlineOpContext(tx, kqRow);
  if (inlineCtx.isInline && netMiktar > 0) {
    await applyParcaStockDelta(
      tx,
      inlineCtx.uretilenUrunId,
      netMiktar,
      kqRow.uretim_emri_id,
      operatorUserId,
      gunlukDurum === 'yarim_kaldi' ? 'Günlük üretim girişi — parça' : 'Artımlı üretim — parça',
    );

    if (inlineCtx.isMontajOp) {
      const montajSonuc = await consumeInlineMontajParcalari(
        tx,
        kqRow.uretim_emri_id,
        netMiktar,
        operatorUserId,
      );
      if (montajSonuc.eksik) {
        console.warn(
          `[inline-montaj] Parça stoğu yetersiz — emir=${kqRow.uretim_emri_id} istenen=${netMiktar} tüketilen=${montajSonuc.tuketilen}`,
        );
      }
    }
  }

  if (netMiktar > 0) {
    await consumePressedPartGranule(tx, {
      uretimEmriId: kqRow.uretim_emri_id, emirOperasyonId: kqRow.emir_operasyon_id, netMiktar, operatorUserId,
    });
  }

  if (netMiktar > 0 && hasStockImpact) {
    const [emirRow] = await tx
      .select({
        urun_id: sql<string>`COALESCE(${uretimEmirleri.stok_hedef_urun_id}, ${uretimEmirleri.urun_id})`,
        stokTakipAktif: urunler.stok_takip_aktif,
      })
      .from(uretimEmirleri)
      .innerJoin(urunler, sql`${urunler.id} = COALESCE(${uretimEmirleri.stok_hedef_urun_id}, ${uretimEmirleri.urun_id})`)
      .where(eq(uretimEmirleri.id, kqRow.uretim_emri_id))
      .limit(1);

    if (emirRow) {
      if (emirRow.stokTakipAktif === 1) {
        await tx
          .update(urunler)
          .set({ stok: sql`${urunler.stok} + ${netMiktar.toFixed(4)}` })
          .where(eq(urunler.id, emirRow.urun_id));
      }

      await tx.insert(hareketler).values({
        id: randomUUID(),
        urun_id: emirRow.urun_id,
        hareket_tipi: 'giris',
        referans_tipi: 'uretim',
        referans_id: kqRow.uretim_emri_id,
        miktar: netMiktar.toFixed(4),
        aciklama: gunlukDurum === 'yarim_kaldi'
          ? 'Günlük üretim girişi'
          : 'Artımlı üretim kaydı',
        created_by_user_id: operatorUserId ?? null,
      });

      // Inline modelde operasyonel_ym parçaları montaj adımında tüketildi;
      // reçeteden ikinci kez düşülmemeli (negatif stok kök nedeni — V20/R1).
      await consumeRecipeMaterials(tx, kqRow.uretim_emri_id, netMiktar, operatorUserId, {
        skipOperasyonelYm: inlineCtx.isInline,
      });
    }
  }

  const assembly = await syncRecordedAssembly(kqRow.uretim_emri_id, operatorUserId, tx);

  const [row] = await tx
    .select()
    .from(operatorGunlukKayitlari)
    .where(eq(operatorGunlukKayitlari.id, kayitId))
    .limit(1);

  return row ? {...rowToGunlukGirisDto(row),montajBekleyenMiktar:assembly?.bekleyenMiktar} : null;
}

async function getMakineKuyrukBildirimOzeti(
  makineKuyrukId: string,
): Promise<MakineKuyrukBildirimOzeti | null> {
  const [row] = await db
    .select({
      emirNo: uretimEmirleri.emir_no,
      makineKod: makineler.kod,
      makineAd: makineler.ad,
      urunKod: urunler.kod,
      urunAd: urunler.ad,
      operasyonAdi: uretimEmriOperasyonlari.operasyon_adi,
    })
    .from(makineKuyrugu)
    .leftJoin(makineler, eq(makineler.id, makineKuyrugu.makine_id))
    .leftJoin(uretimEmirleri, eq(uretimEmirleri.id, makineKuyrugu.uretim_emri_id))
    .leftJoin(urunler, eq(urunler.id, uretimEmirleri.urun_id))
    .leftJoin(
      uretimEmriOperasyonlari,
      eq(uretimEmriOperasyonlari.id, makineKuyrugu.emir_operasyon_id),
    )
    .where(eq(makineKuyrugu.id, makineKuyrukId))
    .limit(1);

  return row ?? null;
}

// ============================================================
// 4) Duraklat / Devam Et
// ============================================================

export async function repoDuraklat(
  body: InternalAction<DuraklatBody>,
  operatorUserId: string | null,
): Promise<{ success: boolean }> {
  const now = new Date();

  await db.transaction(async (tx) => {
    const locked = await lockQueueAction(tx, body);
    if (locked.durum !== 'calisiyor') throw new Error('sadece_calisan_is_duraklatilabilir');
    await tx
      .update(makineKuyrugu)
      .set({ durum: 'duraklatildi', islem_surumu: bumpQueueRevision })
      .where(eq(makineKuyrugu.id, body.makineKuyrukId));

    const [kqRow] = await tx
      .select({
        makine_id: makineKuyrugu.makine_id,
        emir_operasyon_id: makineKuyrugu.emir_operasyon_id,
        uretim_emri_id: makineKuyrugu.uretim_emri_id,
      })
      .from(makineKuyrugu)
      .where(eq(makineKuyrugu.id, body.makineKuyrukId))
      .limit(1);

    if (kqRow?.emir_operasyon_id) {
      await tx
        .update(uretimEmriOperasyonlari)
        .set({ durum: 'duraklatildi' })
        .where(eq(uretimEmriOperasyonlari.id, kqRow.emir_operasyon_id));
    }

    // Sanal "içinde bulunulan vardiya" seçildiyse gerçek kaydını oluştur/bul.
    const vardiyaKayitId = kqRow?.makine_id
      ? await materializeVirtualShift(tx, kqRow.makine_id, body.vardiyaKayitId, now, operatorUserId)
      : (body.vardiyaKayitId ?? null);

    await tx.insert(durusKayitlari).values({
      id: randomUUID(),
      makine_id: kqRow?.makine_id ?? '',
      makine_kuyruk_id: body.makineKuyrukId,
      vardiya_kayit_id: vardiyaKayitId,
      operator_user_id: operatorUserId ?? null,
      durus_nedeni_id: body.durusNedeniId,
      durus_tipi: 'durus',
      neden: body.neden,
      anlik_uretim_miktari: body.anlikUretimMiktari !== undefined ? body.anlikUretimMiktari.toFixed(4) : null,
      baslangic: now,
    });
  });

  // Kalem durumunu duraklatildi yap
  const [kqRefD] = await db
    .select({ uretim_emri_id: makineKuyrugu.uretim_emri_id })
    .from(makineKuyrugu)
    .where(eq(makineKuyrugu.id, body.makineKuyrukId))
    .limit(1);
  if (kqRefD?.uretim_emri_id) {
    const kalemIds = await getKalemIdsByUretimEmriId(kqRefD.uretim_emri_id);
    await transitionMultipleKalemDurum(kalemIds, 'duraklatildi');
  }

  return { success: true };
}

export async function repoDevamEt(
  body: InternalAction<DevamEtBody>,
  operatorUserId: string | null,
): Promise<{ success: boolean }> {
  const now = new Date();

  await db.transaction(async (tx) => {
    const locked = await lockQueueAction(tx, body);
    const resumeTarget = { makineId: locked.makine_id, durum: locked.durum };
    if (resumeTarget.durum !== 'duraklatildi') throw new Error('sadece_duraklatilan_is_devam_edebilir');
    const closure = await repoGetActiveForMachine(resumeTarget.makineId, now);
    if (closure) throw createPlannedClosureError(closure);
    const [mold] = await tx.select({ id: durusKayitlari.id }).from(durusKayitlari).where(and(
      eq(durusKayitlari.makine_id, resumeTarget.makineId), eq(durusKayitlari.durus_tipi, 'kalip_degisimi'),
      sql`${durusKayitlari.bitis} IS NULL`)).limit(1);
    if (mold) throw new Error('aktif_kalip_degisimi_var');


    const [runningJob] = await tx
      .select({ id: makineKuyrugu.id })
      .from(makineKuyrugu)
      .where(
        and(
          eq(makineKuyrugu.makine_id, resumeTarget.makineId),
          eq(makineKuyrugu.durum, 'calisiyor'),
        ),
      )
      .limit(1);
    if (runningJob) throw new Error('makinede_aktif_is_var');

    await tx
      .update(makineKuyrugu)
      .set({ durum: 'calisiyor', islem_surumu: bumpQueueRevision })
      .where(eq(makineKuyrugu.id, body.makineKuyrukId));

    const [kqRow] = await tx
      .select({
        makine_id: makineKuyrugu.makine_id,
        emir_operasyon_id: makineKuyrugu.emir_operasyon_id,
        uretim_emri_id: makineKuyrugu.uretim_emri_id,
      })
      .from(makineKuyrugu)
      .where(eq(makineKuyrugu.id, body.makineKuyrukId))
      .limit(1);

    if (kqRow?.emir_operasyon_id) {
      await tx
        .update(uretimEmriOperasyonlari)
        .set({ durum: 'calisiyor' })
        .where(eq(uretimEmriOperasyonlari.id, kqRow.emir_operasyon_id));
    }

    // Close open durus record
    await tx
      .update(durusKayitlari)
      .set({
        bitis: now,
        sure_dk: sql<number>`TIMESTAMPDIFF(MINUTE, ${durusKayitlari.baslangic}, ${now.toISOString().replace('T', ' ').slice(0, 19)})`,
      })
      .where(
        and(
          eq(durusKayitlari.makine_kuyruk_id, body.makineKuyrukId),
          sql`${durusKayitlari.bitis} IS NULL`,
        ),
      );

    // Log incremental production during downtime + update stock
    if (body.uretilenMiktar !== undefined && body.uretilenMiktar > 0 && kqRow) {
      // Sanal "içinde bulunulan vardiya" seçildiyse gerçek kaydını oluştur/bul.
      const vardiyaKayitId = await materializeVirtualShift(tx, kqRow.makine_id, body.vardiyaKayitId, now, operatorUserId);
      await recordIncrementalProductionEntry(tx, {
        kqRow,
        operatorUserId,
        uretilenMiktar: body.uretilenMiktar,
        fireMiktar: body.fireMiktar,
        birimTipi: body.birimTipi,
        notlar: body.notlar ?? 'Duruş sonu artımlı üretim kaydı',
        gunlukDurum: 'devam_ediyor',
        vardiyaKayitId,
      });
    }

    // Restore machine status if it was arizali
    if (kqRow?.makine_id) {
      await tx
        .update(makineler)
        .set({ durum: 'aktif' })
        .where(
          and(
            eq(makineler.id, kqRow.makine_id),
            eq(makineler.durum, 'arizali'),
          ),
        );
    }

    // Shift plans since downtime changes timeline
    // Current estimates are computed from quantities on every read; preserve the stored plan.
  });

  // Kalem durumunu uretiliyor'a geri al (duraklama bitti)
  const [kqRefR] = await db
    .select({ uretim_emri_id: makineKuyrugu.uretim_emri_id })
    .from(makineKuyrugu)
    .where(eq(makineKuyrugu.id, body.makineKuyrukId))
    .limit(1);
  if (kqRefR?.uretim_emri_id) {
    const kalemIds = await getKalemIdsByUretimEmriId(kqRefR.uretim_emri_id);
    await transitionMultipleKalemDurum(kalemIds, 'uretiliyor');
  }

  return { success: true };
}

// ============================================================
// 5) Vardiya Basi / Sonu
// ============================================================

// Reopen without deleting journal history. A zero-production accidental completion
// may only reverse its own same-instant assembly movements; all other stock
// adjustments require separate review rather than guessing what was produced.
export async function repoGeriAl(body: InternalAction<GeriAlBody>, operatorUserId: string | null) {
  const result = await db.transaction(async tx => {
    const row = await lockQueueAction(tx, body);
    if (!['calisiyor', 'duraklatildi', 'tamamlandi'].includes(row.durum)) throw new Error('geri_alinacak_is_yok');
    // Also serialize the order: operations on other machines can share it.
    const [emir] = await tx.select().from(uretimEmirleri)
      .where(eq(uretimEmirleri.id, row.uretim_emri_id)).for('update');
    const entries = await tx.select().from(operatorGunlukKayitlari).where(
      row.emir_operasyon_id ? eq(operatorGunlukKayitlari.emir_operasyon_id, row.emir_operasyon_id)
        : eq(operatorGunlukKayitlari.uretim_emri_id, row.uretim_emri_id)).for('update');
    const hasProduction = entries.some(e => Number(e.ek_uretim_miktari) !== 0 || Number(e.fire_miktari) !== 0);
    if (hasProduction && row.durum !== 'tamamlandi') throw new Error('uretim_var_duraklat_kullanin');
    const reversals: string[] = [];
    if (!hasProduction) {
      const orderEntries = await tx.select().from(operatorGunlukKayitlari)
        .where(eq(operatorGunlukKayitlari.uretim_emri_id, row.uretim_emri_id));
      const ops = await tx.select().from(uretimEmriOperasyonlari)
        .where(eq(uretimEmriOperasyonlari.uretim_emri_id, row.uretim_emri_id)).for('update');
      const moves = await tx.select().from(hareketler).where(eq(hareketler.referans_id, row.uretim_emri_id)).for('update');
      if (moves.length) {
        if (row.durum !== 'tamamlandi' || Number(emir.uretilen_miktar) !== 0 ||
            orderEntries.some(e => Number(e.ek_uretim_miktari) !== 0 || Number(e.fire_miktari) !== 0) ||
            ops.some(o => Number(o.uretilen_miktar) !== 0 || Number(o.fire_miktar) !== 0) ||
            moves.some(m => m.referans_tipi !== 'montaj' || String(m.created_at) !== String(row.gercek_bitis))) {
          throw new Error('stok_hareketleri_inceleme_gerektiriyor');
        }
        // Stable product lock order prevents cross-order stock deadlocks.
        const products = await tx.select().from(urunler).where(inArray(urunler.id,
          [...new Set(moves.map(m => m.urun_id))].sort())).orderBy(asc(urunler.id)).for('update');
        const deltas = new Map<string, number>();
        for (const m of moves) {
          if (!['giris', 'cikis'].includes(m.hareket_tipi)) throw new Error('stok_hareketleri_inceleme_gerektiriyor');
          deltas.set(m.urun_id, (deltas.get(m.urun_id) ?? 0) + Number(m.miktar) * (m.hareket_tipi === 'giris' ? -1 : 1));
        }
        for (const product of products) {
          const delta = deltas.get(product.id) ?? 0;
          // Legacy assembly always increments the finished product but only
          // decrements components with stock tracking enabled.
          if (product.stok_takip_aktif === 1) {
            if (delta < 0 && Number(product.stok) + delta < -0.0001) throw new Error('stok_geri_alma_yetersiz');
            await tx.update(urunler).set({ stok: sql`${urunler.stok} + ${delta.toFixed(4)}` }).where(eq(urunler.id, product.id));
          }
        }
        for (const m of moves) {
          const id = randomUUID(); reversals.push(id);
          await tx.insert(hareketler).values({ id, urun_id: m.urun_id,
            hareket_tipi: m.hareket_tipi === 'giris' ? 'cikis' : 'giris',
            referans_tipi: 'operator_geri_al', referans_id: row.uretim_emri_id,
            miktar: m.miktar, aciklama: `624A5A31 ters kayıt ${m.id}: ${body.neden}`.slice(0, 500),
            created_by_user_id: operatorUserId });
        }
      }
    }
    const durum = hasProduction ? 'duraklatildi' : 'bekliyor';
    await tx.update(makineKuyrugu).set({ durum, gercek_bitis: null,
      gercek_baslangic: hasProduction ? row.gercek_baslangic : null,
      islem_surumu: bumpQueueRevision }).where(eq(makineKuyrugu.id, row.id));
    if (row.emir_operasyon_id) await tx.update(uretimEmriOperasyonlari).set({ durum,
      gercek_bitis: null, gercek_baslangic: hasProduction ? row.gercek_baslangic : null })
      .where(eq(uretimEmriOperasyonlari.id, row.emir_operasyon_id));
    const [otherStarted] = await tx.select({ id: makineKuyrugu.id }).from(makineKuyrugu)
      .where(and(eq(makineKuyrugu.uretim_emri_id, row.uretim_emri_id),
        sql`${makineKuyrugu.id} <> ${row.id}`, sql`${makineKuyrugu.gercek_baslangic} IS NOT NULL`)).limit(1);
    await tx.update(uretimEmirleri).set({ durum: hasProduction || otherStarted ? 'uretimde' : 'planlandi',
      bitis_tarihi: null, ...(!hasProduction && !otherStarted ? { baslangic_tarihi: null } : {}) })
      .where(eq(uretimEmirleri.id, row.uretim_emri_id));
    // Keep the original zero journal entries; mark the completion as cancelled.
    for (const e of entries.filter(e => e.gunluk_durum === 'tamamlandi')) {
      await tx.update(operatorGunlukKayitlari).set({ gunluk_durum: hasProduction ? 'yarim_kaldi' : 'iptal_edildi',
        notlar: `${e.notlar ?? ''}\nGeri alındı: ${body.neden}`.slice(0, 1000) }).where(eq(operatorGunlukKayitlari.id, e.id));
    }
    await tx.update(durusKayitlari).set({ bitis: new Date() }).where(and(
      eq(durusKayitlari.makine_kuyruk_id, row.id), sql`${durusKayitlari.bitis} IS NULL`));
    await tx.insert(adminAuditLogs).values({ id: randomUUID(), actor_user_id: operatorUserId,
      action: 'operator.is_geri_al', resource: 'makine_kuyrugu', resource_id: row.id,
      method: 'POST', path: '/api/admin/operator/geri-al', status_code: 200,
      payload: { neden: body.neden, before: row, after: { durum, islemSurumu: row.islem_surumu + 1 }, reversals } });
    return { success: true, durum, tersHareketSayisi: reversals.length, uretimEmriId: row.uretim_emri_id };
  });
  const kalemIds = await getKalemIdsByUretimEmriId(result.uretimEmriId);
  for (const id of kalemIds) await reconcileKalemUretimDurum(id);
  for (const id of await getSiparisIdsByUretimEmriId(result.uretimEmriId)) await refreshSiparisDurum(id);
  return result;
}

export async function repoVardiyaBasi(
  body: VardiyaBasiBody,
  operatorUserId: string | null,
): Promise<VardiyaKayitDto> {
  const now = new Date();
  const row = await db.transaction(async (tx) => ensureAutomaticShiftForMachine(tx, {
    makineId: body.makineId,
    operatorUserId: operatorUserId ?? null,
    now,
    preferredVardiyaTipi: body.vardiyaTipi,
    notlar: body.notlar ?? null,
    strictNoExisting: true,
  }));
  return vardiyaRowToDto(row);
}

export async function repoVardiyaSonu(
  body: VardiyaSonuBody,
  operatorUserId: string | null,
): Promise<VardiyaKayitDto | null> {
  const now = new Date();

  // Find open vardiya for this machine
  const [openVardiya] = await db
    .select()
    .from(vardiyaKayitlari)
    .where(
      and(
        eq(vardiyaKayitlari.makine_id, body.makineId),
        sql`${vardiyaKayitlari.bitis} IS NULL`,
      ),
    )
    .orderBy(desc(vardiyaKayitlari.baslangic))
    .limit(1);

  if (!openVardiya) return null;

  await db
    .update(vardiyaKayitlari)
    .set({ bitis: now })
    .where(eq(vardiyaKayitlari.id, openVardiya.id));

  // Log incremental production at shift end + update stock
  if (body.uretilenMiktar !== undefined && body.uretilenMiktar > 0) {
    // Vardiya sonunda üretim, henüz kapatılan açık vardiyaya yazılır. Sanal id
    // gelirse (pratikte gelmez) yeni vardiya oluşturmak yerine kapatılana bağla.
    const vardiyaKayitId = parseVirtualShiftId(body.vardiyaKayitId) ? openVardiya.id : (body.vardiyaKayitId ?? null);
    await db.transaction(async (tx) => {
      const runningJob = await findActiveMachineJob(tx, body.makineId);
      if (!runningJob) return;

      await recordIncrementalProductionEntry(tx, {
        kqRow: runningJob,
        operatorUserId,
        uretilenMiktar: body.uretilenMiktar ?? 0,
        fireMiktar: body.fireMiktar,
        birimTipi: body.birimTipi,
        notlar: body.notlar ?? 'Vardiya sonu günlük üretim girişi',
        gunlukDurum: 'yarim_kaldi',
        vardiyaKayitId,
      });
    });
  }

  const [updated] = await db.select().from(vardiyaKayitlari).where(eq(vardiyaKayitlari.id, openVardiya.id)).limit(1);
  return vardiyaRowToDto(updated);
}

type ShiftTimes = { baslangic: Date; bitis: Date | null; planlananBitis?: Date | null };

async function shiftSchedule(makineId: string, conn: import('@/modules/_shared/planlama').TxOrDb = db) {
  const [calendars, weekends, closures] = await Promise.all([
    loadCalendars(conn), loadWeekendPlans(conn), loadCalendarClosures(makineId, conn),
  ]);
  const engine = calendarEngine(makineId, calendars, weekends, closures);
  const local = (value: Date) => new Date(+new Date(value) + (180 + new Date(value).getTimezoneOffset()) * 60000);
  return (shift: ShiftTimes) => {
    const start = local(shift.baslangic);
    const end = local(shift.planlananBitis ?? shift.bitis ?? new Date(+new Date(shift.baslangic) + 12 * 3600000));
    return [...engine.intervals(start), ...engine.intervals(end)].some((window) => window.start < end && window.end > start);
  };
}

export async function repoGunlukUretimGir(
  body: Omit<InternalAction<GunlukUretimBody>, 'makineId' | 'makineKuyrukId'> & { makineId: string; makineKuyrukId?: string },
  operatorUserId: string | null,
): Promise<OperatorGunlukGirisDto> {
  const now = new Date();

  const kayit = await db.transaction(async (tx) => {
    await tx.select({ id: makineler.id }).from(makineler).where(eq(makineler.id, body.makineId)).for('update');
    if (body.makineKuyrukId) {
      const target = await lockQueueAction(tx, { ...body, makineKuyrukId: body.makineKuyrukId });
      if (!['calisiyor', 'duraklatildi'].includes(target.durum)) throw new Error('is_degisti_yenileyin');
    }

    // Sanal "içinde bulunulan vardiya" seçildiyse gerçek kaydını oluştur/bul.
    const vardiyaKayitId = await materializeVirtualShift(tx, body.makineId, body.vardiyaKayitId, now, operatorUserId);

    const openShift = vardiyaKayitId
      ? null
      : await closeExpiredOpenShiftForMachine(tx, body.makineId, now);

    const activeJob = await findActiveMachineJob(tx, body.makineId);
    if (!activeJob) throw new Error('aktif_uretim_bulunamadi');
    if (body.makineKuyrukId && activeJob.id !== body.makineKuyrukId) throw new Error('is_degisti_yenileyin');

    const targetShift = vardiyaKayitId ? await findShiftByIdForMachine(tx, vardiyaKayitId, body.makineId) : null;
    if (vardiyaKayitId && !targetShift) throw new Error('vardiya_kaydi_bulunamadi');
    let notlar = body.notlar ?? 'Vardiya sonu günlük üretim girişi';
    if (targetShift) {
      if (+new Date(targetShift.baslangic) > +now) throw new Error('vardiya_tarihi_gecersiz');
      const working = await shiftSchedule(body.makineId, tx);
      if (!working({ baslangic: targetShift.baslangic, bitis: targetShift.bitis, planlananBitis: targetShift.planlanan_bitis })) {
        if (!body.takvimDisiGerekce) throw new Error('takvim_disi_gerekce_gerekli');
        notlar += `\nTakvim dışı çalışma: ${body.takvimDisiGerekce}`;
      }
    }

    const duplicateSince = new Date(now.getTime() - 30_000);
    const duplicateConditions = [
      eq(operatorGunlukKayitlari.makine_id, body.makineId),
      eq(operatorGunlukKayitlari.ek_uretim_miktari, body.uretilenMiktar.toFixed(4)),
      eq(operatorGunlukKayitlari.fire_miktari, body.fireMiktar.toFixed(4)),
      gte(operatorGunlukKayitlari.created_at, duplicateSince),
    ];
    if (vardiyaKayitId) duplicateConditions.push(eq(operatorGunlukKayitlari.vardiya_kayit_id, vardiyaKayitId));
    if (activeJob.emir_operasyon_id) {
      duplicateConditions.push(eq(operatorGunlukKayitlari.emir_operasyon_id, activeJob.emir_operasyon_id));
    } else {
      duplicateConditions.push(eq(operatorGunlukKayitlari.uretim_emri_id, activeJob.uretim_emri_id));
    }
    const [recentDuplicate] = await tx
      .select()
      .from(operatorGunlukKayitlari)
      .where(and(...duplicateConditions))
      .orderBy(desc(operatorGunlukKayitlari.created_at))
      .limit(1);
    if (recentDuplicate) return rowToGunlukGirisDto(recentDuplicate);
    await tx.update(makineKuyrugu).set({ islem_surumu: bumpQueueRevision }).where(eq(makineKuyrugu.id, activeJob.id));

    let kayitTarihi = now;
    if (targetShift) {
      const end = targetShift.bitis ?? targetShift.planlanan_bitis;
      // Use the last second of a past shift so a boundary entry stays in the selected shift.
      if (end && +new Date(end) <= +now) {
        kayitTarihi = new Date(Math.max(+new Date(targetShift.baslangic), +new Date(end) - 1000));
      }
    } else if (openShift) {
      kayitTarihi = now;
    } else {
      const recentClosedShift = await findMostRecentClosedShiftForMachine(tx, body.makineId, now);
      const recentClosedShiftEnd = recentClosedShift?.bitis ? new Date(recentClosedShift.bitis) : null;
      if (recentClosedShiftEnd && isRecentShiftClose(recentClosedShiftEnd, now)) {
        kayitTarihi = recentClosedShiftEnd;
      } else {
        await ensureAutomaticShiftForMachine(tx, {
          makineId: body.makineId,
          operatorUserId,
          now,
          preferredVardiyaTipi: body.vardiyaTipi,
        });
      }
    }

    return recordIncrementalProductionEntry(tx, {
      kqRow: activeJob,
      operatorUserId,
      uretilenMiktar: body.uretilenMiktar,
      fireMiktar: body.fireMiktar,
      birimTipi: body.birimTipi,
      notlar,
      gunlukDurum: 'yarim_kaldi',
      kayitTarihi,
      vardiyaKayitId,
    });
  });

  if (!kayit) throw new Error('gunluk_kayit_olusturulamadi');

  await runNonBlockingStep('gunluk_uretim_bildirimi', async () => {
    const [activeQueue] = await db
      .select({ id: makineKuyrugu.id })
      .from(makineKuyrugu)
      .where(
        and(
          eq(makineKuyrugu.makine_id, body.makineId),
          inArray(makineKuyrugu.durum, ['calisiyor', 'duraklatildi']),
        ),
      )
      .orderBy(
        sql`case when ${makineKuyrugu.durum} = 'calisiyor' then 0 else 1 end`,
        asc(makineKuyrugu.sira),
      )
      .limit(1);

    const summary = activeQueue
      ? await getMakineKuyrukBildirimOzeti(activeQueue.id)
      : null;
    if (summary) {
      const machineLabel = [summary.makineKod, summary.makineAd].filter(Boolean).join(' - ');
      const productLabel = [summary.urunKod, summary.urunAd].filter(Boolean).join(' - ');
      const operationLabel = summary.operasyonAdi ? ` / ${summary.operasyonAdi}` : '';

      await createAdminNotification({
        title: 'Gunluk uretim girisi alindi',
        message: `${machineLabel || 'Makine'} uzerinde ${productLabel || 'urun'}${operationLabel} icin ${body.uretilenMiktar} ${body.birimTipi} uretim ve ${body.fireMiktar} fire girildi.`,
        type: 'system',
      });
    }
  });

  return kayit;
}

export async function repoDuzeltGunlukVardiya(id: string, body: GunlukVardiyaDuzeltmeBody, actorId: string) {
  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(operatorGunlukKayitlari)
      .where(eq(operatorGunlukKayitlari.id, id)).for('update');
    if (!existing) return null;
    if (existing.gunluk_durum === 'iptal_edildi' || !existing.makine_id || Number(existing.net_miktar) !== body.beklenenNetMiktar) {
      throw new Error('gunluk_vardiya_kaydi_degisti');
    }
    const target = await findShiftByIdForMachine(tx, body.vardiyaKayitId, existing.makine_id);
    const end = target?.bitis ?? target?.planlanan_bitis;
    if (!target || !end || +new Date(end) > Date.now()) throw new Error('vardiya_kaydi_bulunamadi');
    if (existing.vardiya_kayit_id === target.id) return rowToGunlukGirisDto(existing);
    if (existing.vardiya_kayit_id !== body.beklenenVardiyaKayitId) throw new Error('gunluk_vardiya_kaydi_degisti');
    const before = existing.vardiya_kayit_id
      ? await findShiftByIdForMachine(tx, existing.vardiya_kayit_id, existing.makine_id) : null;
    const start = +new Date(target.baslangic);
    const at = +new Date(existing.kayit_tarihi);
    const kayitTarihi = at >= start && at < +new Date(end)
      ? existing.kayit_tarihi : new Date(Math.max(start, +new Date(end) - 1000));
    await tx.update(operatorGunlukKayitlari).set({ vardiya_kayit_id: target.id, kayit_tarihi: kayitTarihi })
      .where(eq(operatorGunlukKayitlari.id, id));
    await tx.insert(adminAuditLogs).values({
      id: randomUUID(), actor_user_id: actorId, action: 'operator.gunluk_vardiya_duzelt',
      resource: 'operator_gunluk_kayitlari', resource_id: id, method: 'SYSTEM',
      path: `/api/admin/operator/gunluk-giris/${id}/vardiya`, status_code: 200,
      payload: {
        neden: body.neden,
        before: { vardiyaKayitId: existing.vardiya_kayit_id, vardiyaAdi: before?.vardiya_adi ?? before?.vardiya_tipi, kayitTarihi: existing.kayit_tarihi },
        after: { vardiyaKayitId: target.id, vardiyaAdi: target.vardiya_adi ?? target.vardiya_tipi, kayitTarihi },
        miktarlar: { toplam: existing.ek_uretim_miktari, fire: existing.fire_miktari, net: existing.net_miktar },
      },
    });
    return rowToGunlukGirisDto({ ...existing, vardiya_kayit_id: target.id, kayit_tarihi: kayitTarihi });
  });
}

export async function repoUpdateGunlukUretimKaydi(
  kayitId: string,
  body: GunlukUretimPatchBody,
  operatorUserId: string | null,
): Promise<OperatorGunlukGirisDto | null> {
  let netDelta = 0;
  let fireDelta = 0;

  const updated = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(operatorGunlukKayitlari)
      .where(eq(operatorGunlukKayitlari.id, kayitId))
      .for('update');
    if (!existing) return null;
    if (existing.gunluk_durum === 'iptal_edildi') throw new Error('iptal_uretim_kaydi_degistirilemez');

    const prevEk = Number(existing.ek_uretim_miktari ?? 0);
    const prevFire = Number(existing.fire_miktari ?? 0);
    const prevNet = Number(existing.net_miktar ?? 0);
    const nextEk = body.ekUretimMiktari ?? prevEk;
    const nextFire = body.fireMiktari ?? prevFire;
    const nextNet = body.netMiktar ?? Math.max(0, nextEk - nextFire);
    const nextKayitTarihi = body.kayitTarihi ? new Date(body.kayitTarihi) : existing.kayit_tarihi;
    let nextVardiyaKayitId = existing.vardiya_kayit_id;
    if (body.kayitTarihi && existing.makine_id) {
      // Tarih başka vardiyaya taşındığında eski vardiya bağlantısını bırakma.
      const [matchingShift] = await tx.select({ id: vardiyaKayitlari.id })
        .from(vardiyaKayitlari)
        .where(and(
          eq(vardiyaKayitlari.makine_id, existing.makine_id),
          lte(vardiyaKayitlari.baslangic, nextKayitTarihi),
          sql`COALESCE(${vardiyaKayitlari.bitis}, ${vardiyaKayitlari.planlanan_bitis}, DATE_ADD(${vardiyaKayitlari.baslangic}, INTERVAL 12 HOUR)) > ${nextKayitTarihi}`,
        ))
        .orderBy(desc(vardiyaKayitlari.baslangic))
        .limit(1);
      nextVardiyaKayitId = matchingShift?.id ?? null;
    }

    netDelta = nextNet - prevNet;
    fireDelta = nextFire - prevFire;

    await tx
      .update(operatorGunlukKayitlari)
      .set({
        ek_uretim_miktari: nextEk.toFixed(4),
        fire_miktari: nextFire.toFixed(4),
        net_miktar: nextNet.toFixed(4),
        kayit_tarihi: nextKayitTarihi,
        vardiya_kayit_id: nextVardiyaKayitId,
        notlar: body.notlar === undefined ? existing.notlar : (body.notlar?.trim() || null),
      })
      .where(eq(operatorGunlukKayitlari.id, kayitId));

    await applyGunlukUretimStockDelta(kayitId, netDelta, fireDelta, operatorUserId, tx);

    const [row] = await tx
      .select()
      .from(operatorGunlukKayitlari)
      .where(eq(operatorGunlukKayitlari.id, kayitId))
      .limit(1);
    return row ? rowToGunlukGirisDto(row) : null;
  });

  if (!updated) return null;


  return updated;
}

// ============================================================
// 5b) Acik Vardiya Durumu — makine bazli
// ============================================================

export type AcikVardiyaDto = {
  makineId: string;
  makineKod: string;
  makineAd: string;
  acikVardiyaId: string | null;
  vardiyaTipi: string | null;
  vardiyaAdi?:string|null;
  baslangic: Date | null;
  sonVardiyalar: VardiyaSecenegi[];
  gunlukVardiyalar: VardiyaSecenegi[];
};

type VardiyaSecenegi = ShiftTimes & {
  id: string; vardiyaTipi: string; vardiyaAdi?: string | null; planliCalisma?: boolean; devamEdiyor?: boolean;
};

export function dailyShiftOptions(
  windows: VardiyaPenceresi[],
  stored: VardiyaSecenegi[],
  now: Date,
): VardiyaSecenegi[] {
  const key = (shift: VardiyaSecenegi) => `${shift.vardiyaTipi}:${+new Date(shift.baslangic)}`;
  const options = new Map<string, VardiyaSecenegi>();
  for (const shift of windows) {
    if (shift.baslangic > now) continue;
    const planned = {
      id: buildVirtualShiftId(shift),
      vardiyaTipi: shift.vardiyaTipi,
      vardiyaAdi: shift.ad,
      baslangic: shift.baslangic,
      bitis: shift.bitis <= now ? shift.bitis : null,
      planlananBitis: shift.bitis,
    };
    options.set(key(planned), planned);
  }
  for (const shift of stored) {
    if (+new Date(shift.baslangic) > +now) continue;
    const identity = key(shift);
    const planned = options.get(identity);
    options.set(identity, {
      ...shift,
      planlananBitis: shift.planlananBitis ?? planned?.planlananBitis,
    });
  }
  return [...options.values()]
    .map((shift) => {
      // Açık kalmış eski bir kayıt, planlanan bitişten sonra güncel sayılmaz.
      const end = shift.planlananBitis ?? shift.bitis;
      const devamEdiyor = end != null && +now < +new Date(end)
        && (shift.bitis == null || +now < +new Date(shift.bitis));
      return { ...shift, devamEdiyor };
    })
    .sort((a, b) => Number(b.devamEdiyor) - Number(a.devamEdiyor)
      || +new Date(b.baslangic) - +new Date(a.baslangic));
}

export async function repoGetAcikVardiyalar(now = new Date()): Promise<AcikVardiyaDto[]> {
  const targetMachines = await db
    .select({
      makineId: makineler.id,
    })
    .from(makineler)
    .where(
      and(
        eq(makineler.is_active, 1),
        eq(makineler.durum, 'aktif'),
        eq(makineler.operator_de_goster, 1),
        sql`EXISTS (
          SELECT 1 FROM makine_kuyrugu mk
          WHERE mk.makine_id = ${makineler.id}
            AND mk.durum IN ('bekliyor', 'calisiyor', 'duraklatildi')
        )`,
      ),
    )
    .orderBy(asc(makineler.kod));

  for (const machine of targetMachines) {
    try {
      await db.transaction(async (tx) => {
        await ensureAutomaticShiftForMachine(tx, {
          makineId: machine.makineId,
          operatorUserId: null,
          now,
        });
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message === 'makine_bugun_calismiyor' || message === 'vardiya_tanimi_bulunamadi') {
        continue;
      }
      throw error;
    }
  }

  // Görünür aktif makineleri, kuyrukları boş olsa da operatör ekranına getir.
  const rows = await db
    .select({
      makineId: makineler.id,
      makineKod: makineler.kod,
      makineAd: makineler.ad,
      acikVardiyaId: vardiyaKayitlari.id,
      vardiyaTipi: vardiyaKayitlari.vardiya_tipi,
      vardiyaAdi:vardiyaKayitlari.vardiya_adi,
      baslangic: vardiyaKayitlari.baslangic,
    })
    .from(makineler)
    .leftJoin(
      vardiyaKayitlari,
      and(
        eq(vardiyaKayitlari.makine_id, makineler.id),
        sql`${vardiyaKayitlari.bitis} IS NULL`,
      ),
    )
    .where(
      and(
        eq(makineler.is_active, 1),
        eq(makineler.durum, 'aktif'),
        eq(makineler.operator_de_goster, 1),
      ),
    )
    .orderBy(asc(makineler.kod));

  // A global LIMIT can fill entirely with one busy machine's shifts, leaving
  // another machine without its last two worked shifts.
  const recentPerMachine = await Promise.all(rows.map((machine) => db
    .select({
      id: vardiyaKayitlari.id,
      makineId: vardiyaKayitlari.makine_id,
      vardiyaTipi: vardiyaKayitlari.vardiya_tipi,
      vardiyaAdi:vardiyaKayitlari.vardiya_adi,
      baslangic: vardiyaKayitlari.baslangic,
      bitis: vardiyaKayitlari.bitis,
      planlananBitis: vardiyaKayitlari.planlanan_bitis,
    })
    .from(vardiyaKayitlari)
    .where(eq(vardiyaKayitlari.makine_id, machine.makineId))
    .orderBy(desc(vardiyaKayitlari.baslangic))
    .limit(12)));
  const recentRows = recentPerMachine.flat();
  const recentByMachine = new Map<string, VardiyaSecenegi[]>();
  for (const row of recentRows) {
    const list = recentByMachine.get(row.makineId) ?? [];
    list.push({
      id: row.id,
      vardiyaTipi: row.vardiyaTipi,
      vardiyaAdi:row.vardiyaAdi,
      baslangic: row.baslangic,
      bitis: row.bitis ?? null,
      planlananBitis: row.planlananBitis,
    });
    recentByMachine.set(row.makineId, list);
  }

  // İçinde bulunulan vardiya penceresi (tüm makineler için ortak — tanımlar global).
  const [currentWindow, legacyDefinitions] = await Promise.all([getCurrentShiftWindow(now), listActiveVardiyaTanimlari()]);
  const legacyWindows = buildLegacyShiftWindows(now, legacyDefinitions, 3);
  const optionWindow = currentWindow ?? legacyDefinitions
    .map((tanim) => buildShiftWindow(now, tanim))
    .filter((window) => window.baslangic <= now)
    .sort((a, b) => b.baslangic.getTime() - a.baslangic.getTime())[0] ?? null;

  return Promise.all(rows.map(async (r) => {
    const [model, working] = await Promise.all([machineModelShifts(r.makineId, now), shiftSchedule(r.makineId)]);
    const stored = recentByMachine.get(r.makineId) ?? [];
    const recent = stored.slice(0, 3);
    // Acik vardiya listede yoksa ekle.
    if (r.acikVardiyaId && r.vardiyaTipi && r.baslangic && !recent.some((v) => v.id === r.acikVardiyaId)) {
      const openShift = {
        id: r.acikVardiyaId,
        vardiyaAdi: r.vardiyaAdi,
        vardiyaTipi: r.vardiyaTipi,
        baslangic: r.baslangic,
        bitis: null,
      };
      recent.unshift(openShift);
      if (!stored.some((shift) => shift.id === openShift.id)) stored.push(openShift);
    }

    // An operator may need to enter production for a worked day before a shift
    // record exists. Offer the previous two calendar days as virtual shifts.
    if (optionWindow && !model.modelled) {
      const currentEntry = recent.find(
        (v) =>
          v.vardiyaTipi === optionWindow.vardiyaTipi &&
          new Date(v.baslangic).getTime() === optionWindow.baslangic.getTime(),
      );
      const active = currentEntry ?? {
          id: buildVirtualShiftId(optionWindow),
          vardiyaTipi: optionWindow.vardiyaTipi,
          baslangic: optionWindow.baslangic,
          bitis: null,
          planlananBitis: optionWindow.bitis,
      };
      const options = [active];
      const tanim = optionWindow;
      for (let daysAgo = 1; daysAgo <= 2; daysAgo += 1) {
        const date = new Date(tanim.baslangic);
        date.setDate(date.getDate() - daysAgo);
        const end = new Date(tanim.bitis);
        end.setDate(end.getDate() - daysAgo);
        const recorded = recent.find((v) => v.vardiyaTipi === tanim.vardiyaTipi
          && new Date(v.baslangic).getTime() === date.getTime());
        options.push(recorded ?? {
          id: buildVirtualShiftId({ ...tanim, baslangic: date }),
          vardiyaTipi: tanim.vardiyaTipi,
          baslangic: date,
          bitis: null,
          planlananBitis: end,
        });
      }
      recent.splice(0, recent.length, ...options);
    }
    if(model.modelled){const options=model.windows.filter(w=>w.baslangic<=now).slice(0,3).map(w=>{const saved=recent.find(r=>r.vardiyaTipi===w.vardiyaTipi&&+new Date(r.baslangic)===+w.baslangic);return saved??{id:buildVirtualShiftId(w),vardiyaTipi:w.vardiyaTipi,vardiyaAdi:w.ad,baslangic:w.baslangic,bitis:w.bitis<=now?w.bitis:null,planlananBitis:w.bitis};});const merged=[...options,...recent].filter((v,i,all)=>all.findIndex(x=>x.vardiyaTipi===v.vardiyaTipi&&+new Date(x.baslangic)===+new Date(v.baslangic))===i).sort((a,b)=>+new Date(b.baslangic)-+new Date(a.baslangic));recent.splice(0,recent.length,...merged);}
    const daily = dailyShiftOptions(model.modelled ? model.windows : legacyWindows, stored, now)
      .map((shift) => ({ ...shift, planliCalisma: working(shift) }));
    return {
      makineId: r.makineId,
      makineKod: r.makineKod,
      makineAd: r.makineAd,
      acikVardiyaId: r.acikVardiyaId ?? null,
      vardiyaTipi: r.vardiyaTipi ?? null,
      vardiyaAdi:r.vardiyaAdi??null,
      baslangic: r.baslangic ?? null,
      sonVardiyalar: recent.slice(0, 3),
      gunlukVardiyalar: daily,
    };
  }));
}

// ============================================================
// 6) Sevkiyat
// ============================================================

export async function repoSevkiyatOlustur(
  body: SevkiyatBody,
  operatorUserId: string | null,
): Promise<{ sevkiyat: SevkiyatDto; kalemler: SevkiyatKalemDto[] }> {
  const sevkiyatId = randomUUID();
  const now = new Date();
  const sevkNo = `SVK-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${randomUUID().slice(0, 6).toUpperCase()}`;

  await db.transaction(async (tx) => {
    const touchedOrderIds = new Set<string>();
    const musteriIds = Array.from(new Set(body.kalemler.map((kalem) => kalem.musteriId)));
    const musteriRows = musteriIds.length
      ? await tx
          .select({
            id: musteriler.id,
            ad: musteriler.ad,
            sevkiyatNotu: musteriler.sevkiyat_notu,
          })
          .from(musteriler)
          .where(inArray(musteriler.id, musteriIds))
      : [];

    const otomatikNotlar = musteriRows
      .filter((row) => row.sevkiyatNotu && row.sevkiyatNotu.trim().length > 0)
      .map((row) => `${row.ad}: ${row.sevkiyatNotu?.trim()}`);

    const birlesikNotlar = [body.notlar?.trim(), ...otomatikNotlar]
      .filter((note): note is string => !!note && note.length > 0)
      .join('\n');

    await tx.insert(sevkiyatlar).values({
      id: sevkiyatId,
      sevk_no: sevkNo,
      operator_user_id: operatorUserId ?? null,
      sevk_tarihi: now,
      notlar: birlesikNotlar || null,
    });

    for (const kalem of body.kalemler) {
      const allocations = await autoAllocateShipmentOrderLines(tx, kalem);
      const totalAllocated = allocations.reduce((sum, allocation) => sum + allocation.miktar, 0);

      for (const allocation of allocations) {
        await tx.insert(sevkiyatKalemleri).values({
          id: randomUUID(),
          sevkiyat_id: sevkiyatId,
          musteri_id: allocation.musteriId,
          siparis_id: allocation.siparisId,
          siparis_kalem_id: allocation.siparisKalemId,
          urun_id: allocation.urunId,
          miktar: allocation.miktar.toFixed(4),
          birim: allocation.birim,
        });

        if (allocation.siparisId) {
          touchedOrderIds.add(allocation.siparisId);
        }
      }

      await tx
        .update(urunler)
        .set({ stok: sql`${urunler.stok} - ${totalAllocated.toFixed(4)}` })
        .where(eq(urunler.id, kalem.urunId));

      await tx.insert(hareketler).values({
        id: randomUUID(),
        urun_id: kalem.urunId,
        hareket_tipi: 'cikis',
        referans_tipi: 'sevkiyat',
        referans_id: sevkiyatId,
        miktar: totalAllocated.toFixed(4),
        aciklama: `Sevkiyat: ${sevkNo}`,
        created_by_user_id: operatorUserId ?? null,
      });
    }

    await refreshShipmentOrderStatuses(tx, Array.from(touchedOrderIds));
  });

  // Return result
  const [sevkRow] = await db.select().from(sevkiyatlar).where(eq(sevkiyatlar.id, sevkiyatId)).limit(1);
  const kalemRows = await db.select().from(sevkiyatKalemleri).where(eq(sevkiyatKalemleri.sevkiyat_id, sevkiyatId));

  return {
    sevkiyat: sevkiyatRowToDto(sevkRow),
    kalemler: kalemRows.map(sevkiyatKalemRowToDto),
  };
}

// ============================================================
// 7) Mal Kabul
// ============================================================

export async function repoMalKabul(
  body: MalKabulBody,
  operatorUserId: string | null,
): Promise<MalKabulDto> {
  const result = await malKabulRepoCreate(
    {
      kaynakTipi: 'satin_alma',
      satinAlmaSiparisId: body.satinAlmaSiparisId,
      satinAlmaKalemId: body.satinAlmaKalemId,
      urunId: body.urunId,
      gelenMiktar: body.gelenMiktar,
      notlar: body.notlar,
      kaliteDurumu: 'kabul',
    },
    operatorUserId,
  );
  return {
    id: result.id,
    kaynakTipi: result.kaynakTipi,
    satinAlmaSiparisId: result.satinAlmaSiparisId,
    satinAlmaKalemId: result.satinAlmaKalemId,
    urunId: result.urunId,
    gelenMiktar: result.gelenMiktar,
    operatorUserId: result.operatorUserId,
    kabulTarihi: typeof result.kabulTarihi === 'string' ? result.kabulTarihi : (result.kabulTarihi as Date).toISOString(),
    notlar: result.notlar,
  };
}

// ============================================================
// 8) Gunluk Girisler + Durus Listesi
// ============================================================

export async function repoListGunlukGirisler(
  query: ListGunlukGirislerQuery,
): Promise<{ items: OperatorGunlukGirisDto[]; total: number }> {
  const conditions: SQL[] = [];
  if (query.dateFrom) {
    conditions.push(gte(operatorGunlukKayitlari.kayit_tarihi, new Date(`${query.dateFrom}T00:00:00`)));
  }
  if (query.dateTo) {
    conditions.push(lte(operatorGunlukKayitlari.kayit_tarihi, new Date(`${query.dateTo}T23:59:59`)));
  }
  const where = conditions.length ? and(...conditions) : undefined;

  const [rows, countResult] = await Promise.all([
    db
      .select()
      .from(operatorGunlukKayitlari)
      .where(where)
      .orderBy(desc(operatorGunlukKayitlari.kayit_tarihi), desc(operatorGunlukKayitlari.created_at))
      .limit(query.limit)
      .offset(query.offset),
    db.select({ count: sql<number>`count(*)` }).from(operatorGunlukKayitlari).where(where),
  ]);

  return {
    items: rows.map(rowToGunlukGirisDto),
    total: Number(countResult[0]?.count ?? 0),
  };
}

export async function repoListDuruslar(
  makineId?: string,
  limit = 50,
  offset = 0,
): Promise<{ items: DurusKayitDto[]; total: number }> {
  const where = makineId ? eq(durusKayitlari.makine_id, makineId) : undefined;

  const [rows, countResult] = await Promise.all([
    db
      .select()
      .from(durusKayitlari)
      .where(where)
      .orderBy(desc(durusKayitlari.baslangic))
      .limit(limit)
      .offset(offset),
    db.select({ count: sql<number>`count(*)` }).from(durusKayitlari).where(where),
  ]);

  return {
    items: rows.map(durusRowToDto),
    total: Number(countResult[0]?.count ?? 0),
  };
}

export async function repoListAktifKalipDegisimleri(): Promise<DurusKayitDto[]> {
  const rows = await db
    .select()
    .from(durusKayitlari)
    .where(and(eq(durusKayitlari.durus_tipi, 'kalip_degisimi'), sql`${durusKayitlari.bitis} IS NULL`))
    .orderBy(desc(durusKayitlari.baslangic));

  return rows.map(durusRowToDto);
}

export async function repoKalipDegisimBaslat(
  body: KalipDegisimBaslatBody,
  operatorUserId: string | null,
): Promise<DurusKayitDto> {
  const [aktifIs] = await db
    .select({ id: makineKuyrugu.id })
    .from(makineKuyrugu)
    .where(and(
      eq(makineKuyrugu.makine_id, body.makineId),
      inArray(makineKuyrugu.durum, ['calisiyor', 'duraklatildi']),
    ))
    .limit(1);
  if (aktifIs) throw new Error('makinede_aktif_is_var');

  const [aktifDegisim] = await db
    .select({ id: durusKayitlari.id })
    .from(durusKayitlari)
    .where(and(
      eq(durusKayitlari.makine_id, body.makineId),
      eq(durusKayitlari.durus_tipi, 'kalip_degisimi'),
      sql`${durusKayitlari.bitis} IS NULL`,
    ))
    .limit(1);
  if (aktifDegisim) throw new Error('aktif_kalip_degisimi_var');

  const id = randomUUID();
  await db.insert(durusKayitlari).values({
    id,
    makine_id: body.makineId,
    makine_kuyruk_id: body.makineKuyrukId ?? null,
    operator_user_id: operatorUserId,
    durus_tipi: 'kalip_degisimi',
    neden: body.notlar?.trim() ? `Kalıp değişimi - ${body.notlar.trim()}` : 'Kalıp değişimi',
    baslangic: new Date(),
  });

  const [row] = await db.select().from(durusKayitlari).where(eq(durusKayitlari.id, id)).limit(1);
  if (!row) throw new Error('insert_failed');
  return durusRowToDto(row);
}

export async function repoKalipDegisimBitir(
  body: KalipDegisimBitirBody,
  operatorUserId: string | null,
): Promise<DurusKayitDto> {
  const now = new Date();
  const [current] = await db
    .select()
    .from(durusKayitlari)
    .where(and(
      eq(durusKayitlari.id, body.durusKayitId),
      eq(durusKayitlari.durus_tipi, 'kalip_degisimi'),
      sql`${durusKayitlari.bitis} IS NULL`,
    ))
    .limit(1);
  if (!current) throw new Error('aktif_kalip_degisimi_bulunamadi');

  const neden = body.notlar?.trim()
    ? `${current.neden} - ${body.notlar.trim()}`
    : current.neden;

  await db
    .update(durusKayitlari)
    .set({
      operator_user_id: operatorUserId ?? current.operator_user_id,
      bitis: now,
      sure_dk: sql<number>`TIMESTAMPDIFF(MINUTE, ${durusKayitlari.baslangic}, ${now.toISOString().replace('T', ' ').slice(0, 19)})`,
      neden,
    })
    .where(eq(durusKayitlari.id, body.durusKayitId));

  const [row] = await db.select().from(durusKayitlari).where(eq(durusKayitlari.id, body.durusKayitId)).limit(1);
  if (!row) throw new Error('update_failed');
  return durusRowToDto(row);
}
