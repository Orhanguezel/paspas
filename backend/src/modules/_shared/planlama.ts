// ===================================================================
// FILE: src/modules/_shared/planlama.ts
// Merkezi makine kuyruk tarih hesaplama motoru.
// Tum moduller (makine_havuzu, is_yukler) bu fonksiyonu kullanir.
// ===================================================================

import { and, asc, eq, inArray, sql } from 'drizzle-orm';

import { db } from '@/db/client';
import type { MySql2Database } from 'drizzle-orm/mysql2';
import { makineKuyrugu, makineler } from '@/modules/makine_havuzu/schema';
import { uretimEmriOperasyonlari } from '@/modules/uretim_emirleri/schema';
import { tatiller, haftaSonuPlanlari } from '@/modules/tanimlar/schema';

export type TxOrDb = MySql2Database<any> | Parameters<Parameters<typeof db.transaction>[0]>[0];

// ── Sabitler ──────────────────────────────────────────────────────────

/** Varsayilan calisma saatleri (calisir_24_saat = 0 icin) */
const DEFAULT_WORK_START_HOUR = 8;
const DEFAULT_WORK_END_HOUR = 17;
/** Sonsuz donguyu engellemek icin maksimum gun atlama */
const MAX_SKIP_DAYS = 90;

// ── Yardimci tipler ──────────────────────────────────────────────────

export type MakineWorkConfig = {
  makineId: string;
  calisir24Saat: boolean;
  workStartHour: number;
  workEndHour: number;
  workStartMinute?: number;
  workEndMinute?: number;
  dailyWorkMinutes: number;
};

function startMinute(config: MakineWorkConfig): number {
  return config.workStartMinute ?? config.workStartHour * 60;
}

function endMinute(config: MakineWorkConfig): number {
  return config.workEndMinute ?? config.workEndHour * 60;
}

function atMinute(date: Date, minute: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), Math.floor(minute / 60), minute % 60, 0, 0);
}

export type HolidaySet = Set<string>; // 'YYYY-MM-DD' formatinda

export type WeekendPlanMap = Map<string, Set<string>>; // tarih -> calisan makine id'leri

export type Segment = { baslangic: Date; bitis: Date };

// ── On-bellek: tatil ve hafta sonu verilerini toplu cek ──────────────

async function loadHolidays(conn: TxOrDb = db): Promise<HolidaySet> {
  const rows = await conn
    .select({ tarih: tatiller.tarih })
    .from(tatiller);
  const set = new Set<string>();
  for (const row of rows) {
    if (row.tarih) {
      const d = row.tarih instanceof Date
        ? row.tarih.toISOString().slice(0, 10)
        : String(row.tarih).slice(0, 10);
      set.add(d);
    }
  }
  return set;
}

export async function loadWeekendPlans(conn: TxOrDb = db): Promise<WeekendPlanMap> {
  const rows = await conn
    .select({
      haftaBaslangic: haftaSonuPlanlari.hafta_baslangic,
      makineId: haftaSonuPlanlari.makine_id,
      cumartesiCalisir: haftaSonuPlanlari.cumartesi_calisir,
      pazarCalisir: haftaSonuPlanlari.pazar_calisir,
    })
    .from(haftaSonuPlanlari);

  const map = new Map<string, Set<string>>();

  for (const row of rows) {
    if (!row.haftaBaslangic) continue;

    const baseTarih = row.haftaBaslangic instanceof Date
      ? row.haftaBaslangic
      : new Date(String(row.haftaBaslangic).slice(0, 10) + 'T00:00:00');

    // hafta_baslangic semantik olarak Cumartesi olmalı, ama UI bazen Pazar ya da
    // başka bir gün gönderebilir. Cumartesi/Pazar slotlarını gönderilen güne göre
    // doğru hesapla.
    const dayOfWeek = baseTarih.getDay(); // 0=Pazar, 6=Cumartesi
    let cumartesiDate: Date;
    let pazarDate: Date;
    if (dayOfWeek === 0) {
      // Pazar verilmiş → Cumartesi = -1 gün
      pazarDate = new Date(baseTarih);
      cumartesiDate = new Date(baseTarih);
      cumartesiDate.setDate(cumartesiDate.getDate() - 1);
    } else {
      // Cumartesi (6) veya hafta içi → en yakın o haftanın Cumartesi'sine kay
      cumartesiDate = new Date(baseTarih);
      const offset = (6 - dayOfWeek + 7) % 7;
      cumartesiDate.setDate(cumartesiDate.getDate() + offset);
      pazarDate = new Date(cumartesiDate);
      pazarDate.setDate(pazarDate.getDate() + 1);
    }

    if (row.cumartesiCalisir === 1) {
      const cumartesiKey = toDateKey(cumartesiDate);
      if (!map.has(cumartesiKey)) map.set(cumartesiKey, new Set());
      map.get(cumartesiKey)!.add(row.makineId ?? '*');
    }

    if (row.pazarCalisir === 1) {
      const pazarKey = toDateKey(pazarDate);
      if (!map.has(pazarKey)) map.set(pazarKey, new Set());
      map.get(pazarKey)!.add(row.makineId ?? '*');
    }
  }

  return map;
}

export function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// ── Calisma gunu kontrolleri ─────────────────────────────────────────
// export for testing

export function isWorkingDay(
  date: Date,
  makineId: string,
  holidays: HolidaySet,
  weekendPlans: WeekendPlanMap,
): boolean {
  const dateStr = toDateKey(date);

  // Tatil kontrolu
  if (holidays.has(dateStr)) return false;

  const dayOfWeek = date.getDay(); // 0=Pazar, 6=Cumartesi

  // Hafta ici (1-5) = calisma gunu
  if (dayOfWeek >= 1 && dayOfWeek <= 5) return true;

  // Hafta sonu: override plani var mi?
  const makineler = weekendPlans.get(dateStr);
  if (makineler && (makineler.has(makineId) || makineler.has('*'))) return true;

  return false;
}

export function skipToNextWorkingDay(
  date: Date,
  makineId: string,
  config: MakineWorkConfig,
  holidays: HolidaySet,
  weekendPlans: WeekendPlanMap,
): Date {
  let current = new Date(date);

  for (let i = 0; i < MAX_SKIP_DAYS; i++) {
    if (isWorkingDay(current, makineId, holidays, weekendPlans)) {
      // Calisma saati kontrolu (24 saat makineler icin gerek yok)
      if (!config.calisir24Saat) {
        const minute = current.getHours() * 60 + current.getMinutes();
        if (minute >= endMinute(config)) {
          // Is gunu bitmis, ertesi gune gec
          current = atMinute(new Date(current.getFullYear(), current.getMonth(), current.getDate() + 1), startMinute(config));
          continue;
        }
        if (minute < startMinute(config)) {
          // Is gunu henuz baslamadi
          current = atMinute(current, startMinute(config));
        }
      }
      return current;
    }

    // Sonraki gune gec (is basi saatinde)
    current = atMinute(new Date(current.getFullYear(), current.getMonth(), current.getDate() + 1), startMinute(config));
  }

  return current;
}

/**
 * [baslangic, bitis] araligini makinenin calistigi takvim dilimlerine boler.
 * Calisma disi gunler ve mesai disi saatler segmentlere dahil edilmez.
 */
export function splitIntoWorkingSegments(
  baslangic: Date,
  bitis: Date,
  config: MakineWorkConfig,
  holidays: HolidaySet,
  weekendPlans: WeekendPlanMap,
): Segment[] {
  if (bitis <= baslangic) return [];

  const segments: Segment[] = [];
  let cursor = new Date(baslangic.getFullYear(), baslangic.getMonth(), baslangic.getDate(), 0, 0, 0, 0);
  const finalDay = new Date(bitis.getFullYear(), bitis.getMonth(), bitis.getDate(), 0, 0, 0, 0);

  while (cursor <= finalDay) {
    if (isWorkingDay(cursor, config.makineId, holidays, weekendPlans)) {
      const dayStart = new Date(cursor);
      const dayEnd = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1, 0, 0, 0, 0);
      const workStart = config.calisir24Saat
        ? dayStart
        : atMinute(cursor, startMinute(config));
      const workEnd = config.calisir24Saat
        ? dayEnd
        : atMinute(cursor, endMinute(config));

      const segmentStart = new Date(Math.max(workStart.getTime(), baslangic.getTime()));
      const segmentEnd = new Date(Math.min(workEnd.getTime(), bitis.getTime()));

      if (segmentEnd > segmentStart) {
        segments.push({ baslangic: segmentStart, bitis: segmentEnd });
      }
    }

    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1, 0, 0, 0, 0);
  }

  return segments;
}

/**
 * Verilen baslangictan itibaren calisma saatleri icinde sure ekler.
 * 24 saat makinelerde lineer ekler. 8-17 makinelerde gun sinirlarina uyar.
 */
export function addWorkingMinutes(
  start: Date,
  minutes: number,
  config: MakineWorkConfig,
  holidays: HolidaySet,
  weekendPlans: WeekendPlanMap,
  exactSeconds = false,
): Date {
  if (minutes <= 0) return new Date(start);

  // 24 saat calisma: tatil/hafta sonu atlayarak lineer ekle
  if (config.calisir24Saat) {
    let remaining = minutes;
    let cursor = new Date(start);

    while (remaining > 0) {
      if (!isWorkingDay(cursor, config.makineId, holidays, weekendPlans)) {
        cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1, 0, 0, 0);
        continue;
      }

      // Gunde kalan dakika
      const endOfDay = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1, 0, 0, 0);
      const remainingInDay = (exactSeconds ? (endOfDay.getTime() - cursor.getTime()) / 60_000 : Math.floor((endOfDay.getTime() - cursor.getTime()) / 60_000));
      const consume = Math.min(remaining, remainingInDay);

      remaining -= consume;
      if (remaining <= 0) {
        return new Date(cursor.getTime() + consume * 60_000);
      }

      // Sonraki gune gec
      cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1, 0, 0, 0);
    }

    return cursor;
  }

  // 8-17 calisma saatleri
  let remaining = minutes;
  let cursor = new Date(start);

  while (remaining > 0) {
    cursor = skipToNextWorkingDay(cursor, config.makineId, config, holidays, weekendPlans);

    // Gunde kalan calisma dakikasi
    const endOfWorkDay = atMinute(cursor, endMinute(config));
    const remainingInDay = Math.max(0, (exactSeconds ? (endOfWorkDay.getTime() - cursor.getTime()) / 60_000 : Math.floor((endOfWorkDay.getTime() - cursor.getTime()) / 60_000)));

    if (remainingInDay <= 0) {
      // Is gunu bitmis, ertesi gune gec
      cursor = atMinute(new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1), startMinute(config));
      continue;
    }

    const consume = Math.min(remaining, remainingInDay);
    remaining -= consume;

    if (remaining <= 0) {
      return new Date(cursor.getTime() + consume * 60_000);
    }

    // Ertesi is gunu basina gec
    cursor = atMinute(new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1), startMinute(config));
  }

  return cursor;
}

// ── Public yardimci: Tum aktif makinelerin kuyruklarini recalc et ────

/**
 * Kuyrugunda bekliyor/calisiyor is olan tum makinelerin tarihlerini yeniden hesaplar.
 * Tatil veya hafta sonu plani degistiginde cagrilmali.
 */
export async function recalcAllActiveMachines(): Promise<number> {
  const rows = await db
    .selectDistinct({ makineId: makineKuyrugu.makine_id })
    .from(makineKuyrugu)
    .where(inArray(makineKuyrugu.durum, ['bekliyor', 'calisiyor']));

  for (const row of rows) {
    await recalcMakineKuyrukTarihleri(row.makineId);
  }
  return rows.length;
}

// ── Public yardimci: Tek tarih icin calisma gunu kontrolu ────────────

/**
 * Belirtilen tarihte makine calisabilir mi?
 * repoCalculateCapacity gibi dis fonksiyonlarin kullanmasi icin export edilir.
 */
export async function isMakineWorkingDay(makineId: string, date: Date): Promise<boolean> {
  const holidays = await loadHolidays();
  const weekendPlans = await loadWeekendPlans();
  return isWorkingDay(date, makineId, holidays, weekendPlans);
}

// ── Ana fonksiyon: Makine kuyruk tarihlerini yeniden hesapla ─────────

/**
 * Belirtilen makinenin kuyruğundaki tum bekliyor/calisiyor islerinin
 * planlanan_baslangic ve planlanan_bitis tarihlerini yeniden hesaplar.
 *
 * Hesaplamada dikkate alinanlar:
 * - Makinenin calisma modeli (8h/24h)
 * - Tatil gunleri
 * - Hafta sonu calisma planlari (makine bazli)
 * - Sira numarasi (kuyruk sirasi)
 * - Calisan isin gercek baslangici
 */
export async function recalcMakineKuyrukTarihleri(makineId: string, conn: TxOrDb = db, now = new Date()): Promise<void> {
  // 1. Makine bilgisini al
  const [makine] = await conn
    .select({
      calisir24Saat: makineler.calisir_24_saat,
      ozelTakvimAktif: makineler.ozel_takvim_aktif,
      ozelTakvimBaslangic: makineler.ozel_takvim_baslangic,
      ozelTakvimBitis: makineler.ozel_takvim_bitis,
    })
    .from(makineler)
    .where(eq(makineler.id, makineId))
    .limit(1);

  const parseClock = (value: string | null | undefined, fallback: number) => {
    if (!value) return fallback;
    const [hour, minute] = value.split(':').map(Number);
    return Number.isFinite(hour) && Number.isFinite(minute) ? hour * 60 + minute : fallback;
  };
  const specialCalendar = makine?.ozelTakvimAktif === 1;
  const workStartMinute = specialCalendar ? parseClock(makine.ozelTakvimBaslangic, 7 * 60 + 30) : DEFAULT_WORK_START_HOUR * 60;
  const workEndMinute = specialCalendar ? parseClock(makine.ozelTakvimBitis, 19 * 60 + 30) : DEFAULT_WORK_END_HOUR * 60;
  const config: MakineWorkConfig = {
    makineId,
    calisir24Saat: !specialCalendar && makine?.calisir24Saat === 1,
    workStartHour: DEFAULT_WORK_START_HOUR,
    workEndHour: DEFAULT_WORK_END_HOUR,
    workStartMinute,
    workEndMinute,
    dailyWorkMinutes: workEndMinute - workStartMinute,
  };

  // 2. Kuyruktaki aktif isleri al
  const items = await conn
    .select({
      id: makineKuyrugu.id,
      sira: makineKuyrugu.sira,
      planlananSureDk: makineKuyrugu.planlanan_sure_dk,
      hazirlikSuresiDk: makineKuyrugu.hazirlik_suresi_dk,
      durum: makineKuyrugu.durum,
      gercekBaslangic: makineKuyrugu.gercek_baslangic,
      gercekBitis: makineKuyrugu.gercek_bitis,
      isLocked: makineKuyrugu.is_locked,
      planlananBaslangic: makineKuyrugu.planlanan_baslangic,
      emirOperasyonId: makineKuyrugu.emir_operasyon_id,
    })
    .from(makineKuyrugu)
    .where(
      and(
        eq(makineKuyrugu.makine_id, makineId),
        inArray(makineKuyrugu.durum, ['bekliyor', 'calisiyor', 'duraklatildi']),
      ),
    )
    .orderBy(asc(makineKuyrugu.sira));

  if (items.length === 0) return;

  const {loadQueueEstimates}=await import('./kuyruk-tahmin');
  const estimates=await loadQueueEstimates(now,{conn,machineIds:[makineId]});
  if(specialCalendar||makine?.ozelTakvimBaslangic||makine?.ozelTakvimBitis||items.some(item=>estimates.get(item.id)?.miktarHesabi)){
    for(const item of items){
      const estimate=estimates.get(item.id);if(!estimate)continue;
      const start=estimate.tahminiKalanBaslangic?new Date(estimate.tahminiKalanBaslangic):null;
      const end=estimate.tahminiBitis?new Date(estimate.tahminiBitis):null;
      await conn.update(makineKuyrugu).set({planlanan_baslangic:start,planlanan_bitis:end}).where(eq(makineKuyrugu.id,item.id));
      if(item.emirOperasyonId)await conn.update(uretimEmriOperasyonlari).set({planlanan_baslangic:start,planlanan_bitis:end}).where(eq(uretimEmriOperasyonlari.id,item.emirOperasyonId));
    }
    return;
  }
  // 3. Tatil ve hafta sonu verilerini toplu cek (N+1 sorgu onlemi)
  const holidays = await loadHolidays(conn);
  const weekendPlans = await loadWeekendPlans(conn);

  // 4. Cursor: simdiki zaman, is basina ayarla
  let cursor = skipToNextWorkingDay(new Date(), makineId, config, holidays, weekendPlans);

  // Preserve the ordinary-machine path: paused jobs were not part of its writeback.
  // 5. Her is icin tarih hesapla
  for (const item of items.filter((row) => row.durum !== 'duraklatildi')) {
    const totalDk = Number(item.hazirlikSuresiDk ?? 0) + Number(item.planlananSureDk ?? 0);

    let baslangic: Date;
    let bitis: Date;

    if (item.durum === 'calisiyor') {
      // Calisan is: gercek baslangic varsa onu kullan
      baslangic = item.gercekBaslangic ? new Date(item.gercekBaslangic) : cursor;
      bitis = addWorkingMinutes(baslangic, totalDk, config, holidays, weekendPlans);
    } else if (item.isLocked === 1 && item.planlananBaslangic) {
      // MANUEL LOCKED ITEM: Use its own set start time
      baslangic = new Date(item.planlananBaslangic);
      bitis = addWorkingMinutes(baslangic, totalDk, config, holidays, weekendPlans);
    } else {
      // Bekleyen is: onceki isin bitisinden baslat, calisma gunu kontrolu yap
      baslangic = skipToNextWorkingDay(cursor, makineId, config, holidays, weekendPlans);
      bitis = addWorkingMinutes(baslangic, totalDk, config, holidays, weekendPlans);
    }

    // Kuyruk kaydini guncelle
    await conn
      .update(makineKuyrugu)
      .set({
        planlanan_baslangic: baslangic,
        planlanan_bitis: bitis,
      })
      .where(eq(makineKuyrugu.id, item.id));

    // Emir operasyonunu da guncelle
    if (item.emirOperasyonId) {
      await conn
        .update(uretimEmriOperasyonlari)
        .set({
          planlanan_baslangic: baslangic,
          planlanan_bitis: bitis,
        })
        .where(eq(uretimEmriOperasyonlari.id, item.emirOperasyonId));
    }

    cursor = bitis;
  }
}
