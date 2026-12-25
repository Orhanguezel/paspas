import { and, eq, inArray, sql } from 'drizzle-orm';

import { db } from '@/db/client';
import { factoryClock, loadMachineSchedules, loadQueueEstimates, type MachineSchedule } from '@/modules/_shared/kuyruk-tahmin';
import { dayKey, localDate, subtractWindows, type Window } from '@/modules/_shared/makine-takvim';
import { splitIntoWorkingSegments, type WeekendPlanMap } from '@/modules/_shared/planlama';
import { makineKuyrugu, makineler } from '@/modules/makine_havuzu/schema';

import type { GunlukPlanQuery } from './validation';

export type GunlukDilim = {
  kuyrukId: string;
  tarih: string;
  baslangic: string;
  bitis: string;
  /** İşin kalan üretiminin bu günün başına ve sonuna kadar tamamlanan oranı (0-1). */
  oranBaslangic: number;
  oranBitis: number;
  oncekiGundenDevam: boolean;
  sonrakiGuneDevam: boolean;
};

export type GunlukMakinePlani = {
  makineId: string;
  gunler: { tarih: string; calisir: boolean }[];
  dilimler: GunlukDilim[];
};

export type GunlukPlanJob = { kuyrukId: string; start: Date; end: Date; hazirlikDk: number };

const DAY_MS = 86_400_000;
const MAX_DAYS = 3660;

const nextDay = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
const startOfDay = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate());
const clockText = (value: Date, day: Date) =>
  +value >= +nextDay(day) ? '24:00' : value.toTimeString().slice(0, 5);

/** Bir günün çalışma aralıkları; takvimi olmayan makinede eski günlük çalışma saatleri kullanılır. */
export function workingWindows(schedule: MachineSchedule, weekends: WeekendPlanMap, day: Date): Window[] {
  if (schedule.calendar) return schedule.calendar.intervals(day);
  const from = startOfDay(day);
  return subtractWindows(
    splitIntoWorkingSegments(from, nextDay(from), schedule.config, new Set(), weekends)
      .map((segment) => ({ start: segment.baslangic, end: segment.bitis })),
    schedule.closures,
  );
}

/**
 * İşi çalışma günlerine böler. Miktar payı o günün çalışma dakikasına göre verilir;
 * bekleyen işin hazırlık süresi üretim payına katılmaz.
 */
export function splitJobByDay(job: GunlukPlanJob, windows: (day: Date) => Window[]): GunlukDilim[] {
  if (!(job.end > job.start)) return [];
  const days: { day: Date; start: Date; end: Date; minutes: number }[] = [];
  for (let day = startOfDay(job.start), i = 0; day < job.end && i < MAX_DAYS; day = nextDay(day), i++) {
    const parts = windows(day)
      .map((w) => ({ start: new Date(Math.max(+w.start, +job.start)), end: new Date(Math.min(+w.end, +job.end)) }))
      .filter((w) => w.end > w.start);
    if (!parts.length) continue;
    days.push({
      day,
      start: parts[0]!.start,
      end: parts.at(-1)!.end,
      minutes: parts.reduce((sum, w) => sum + (+w.end - +w.start) / 60_000, 0),
    });
  }
  const worked = days.reduce((sum, d) => sum + d.minutes, 0);
  const setup = Math.min(Math.max(0, job.hazirlikDk), worked);
  const productive = worked - setup;
  const share = (done: number) => productive > 0 ? Math.max(0, done - setup) / productive : worked > 0 ? done / worked : 1;
  let done = 0;
  return days.map((d, index) => {
    const before = share(done);
    done += d.minutes;
    return {
      kuyrukId: job.kuyrukId,
      tarih: dayKey(d.day),
      baslangic: clockText(d.start, d.day),
      bitis: clockText(d.end, d.day),
      oranBaslangic: before,
      oranBitis: index === days.length - 1 ? 1 : share(done),
      oncekiGundenDevam: index > 0,
      sonrakiGuneDevam: index < days.length - 1,
    };
  });
}

/** Pano için makine × gün planını canlı kuyruk tahmininden üretir. */
export async function loadGunlukPlan(query: GunlukPlanQuery, now = new Date(Math.floor(Date.now() / 60_000) * 60_000)) {
  const machineFilter = and(
    eq(makineler.is_yuklerinde_goster, 1),
    query.makineId ? eq(makineler.id, query.makineId) : undefined,
  );
  const machines = await db.select().from(makineler).where(machineFilter);
  const machineIds = machines.map((machine) => machine.id);
  if (!machineIds.length) return { baslangic: query.baslangic, gun: query.gun, makineler: [] };
  const [rows, estimates, { weekends, scheduleOf }] = await Promise.all([
    db.select({ id: makineKuyrugu.id, makineId: makineKuyrugu.makine_id, durum: makineKuyrugu.durum, hazirlik: makineKuyrugu.hazirlik_suresi_dk })
      .from(makineKuyrugu)
      .where(and(inArray(makineKuyrugu.makine_id, machineIds), sql`${makineKuyrugu.durum} NOT IN ('tamamlandi', 'iptal')`)),
    loadQueueEstimates(now, { machineIds }),
    loadMachineSchedules(db, machineIds),
  ]);
  const first = localDate(query.baslangic + 'T00:00:00');
  const visible = Array.from({ length: query.gun }, (_, i) => startOfDay(new Date(+first + i * DAY_MS + DAY_MS / 2)));
  const keys = new Set(visible.map(dayKey));
  return {
    baslangic: query.baslangic,
    gun: query.gun,
    makineler: machines.map((machine): GunlukMakinePlani => {
      const schedule = scheduleOf(machine);
      const cache = new Map<string, Window[]>();
      const windows = (day: Date) => {
        const key = dayKey(day);
        const cached = cache.get(key) ?? workingWindows(schedule, weekends, day);
        cache.set(key, cached);
        return cached;
      };
      const dilimler = rows.filter((row) => row.makineId === machine.id).flatMap((row) => {
        const estimate = estimates.get(row.id);
        const start = estimate?.tahminiKalanBaslangic ?? estimate?.tahminiBaslangic;
        if (!start || !estimate?.tahminiBitis) return [];
        return splitJobByDay({
          kuyrukId: row.id,
          start: factoryClock(new Date(start))!,
          end: factoryClock(new Date(estimate.tahminiBitis))!,
          hazirlikDk: row.durum === 'bekliyor' ? Number(row.hazirlik) : 0,
        }, windows).filter((dilim) => keys.has(dilim.tarih));
      });
      return {
        makineId: machine.id,
        gunler: visible.map((day) => ({ tarih: dayKey(day), calisir: windows(day).length > 0 })),
        dilimler,
      };
    }),
  };
}
