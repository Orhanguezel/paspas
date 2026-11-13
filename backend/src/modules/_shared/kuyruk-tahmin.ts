import { asc, eq, inArray } from 'drizzle-orm';
import { db } from '@/db/client';
import { makineKuyrugu, makineler } from '@/modules/makine_havuzu/schema';
import { uretimEmriOperasyonlari } from '@/modules/uretim_emirleri/schema';
import { tatiller, tatilMakineler } from '@/modules/tanimlar/schema';
import { addWorkingMinutes, splitIntoWorkingSegments, skipToNextWorkingDay, loadWeekendPlans, type MakineWorkConfig, type WeekendPlanMap } from './planlama';

export type KuyrukTahmin = { tahminiBaslangic: string | null; tahminiBitis: string | null; tahminAciklama: string; sureAsildi: boolean };
export type TahminInput = { id: string; sira: number; durum: string; gercekBaslangic: Date | null; planlananBaslangic: Date | null; planlananBitis: Date | null; isLocked: number; miktar: number; uretilen: number; sure: number; hazirlik: number; cevrim: number };
export type Closure = { start: Date; end: Date };

// Calculate from recorded quantities, never from elapsed wall time. No DB writes.
export function projectQueue(items: TahminInput[], config: MakineWorkConfig, weekends: WeekendPlanMap, closures: Closure[], now: Date): Map<string, KuyrukTahmin> {
  const result = new Map<string, KuyrukTahmin>();
  const holidays = new Set<string>();
  const nextStart = (value: Date): Date => {
    let cursor = skipToNextWorkingDay(value, config.makineId, config, holidays, weekends);
    for (const closure of closures) {
      if (cursor >= closure.start && cursor < closure.end) cursor = skipToNextWorkingDay(closure.end, config.makineId, config, holidays, weekends);
    }
    return cursor;
  };
  const advance = (start: Date, minutes: number): Date => {
    let cursor = nextStart(start);
    let remaining = minutes;
    for (const closure of closures) {
      const candidate = addWorkingMinutes(cursor, remaining, config, holidays, weekends);
      if (closure.end <= cursor || closure.start >= candidate) continue;
      const before = splitIntoWorkingSegments(cursor, closure.start, config, holidays, weekends)
        .reduce((sum, segment) => sum + (segment.bitis.getTime()-segment.baslangic.getTime())/60_000, 0);
      remaining = Math.max(0, remaining-before);
      cursor = nextStart(closure.end);
    }
    return addWorkingMinutes(cursor, remaining, config, holidays, weekends);
  };
  let cursor: Date | null = nextStart(now);
  const sorted = [...items].sort((a,b) => Number(a.durum === 'bekliyor') - Number(b.durum === 'bekliyor') || a.sira-b.sira || a.id.localeCompare(b.id));
  for (const item of sorted) {
    const active = item.durum !== 'bekliyor';
    const remaining = Math.max(0, item.miktar-item.uretilen);
    const minutes = item.cevrim > 0 ? remaining*item.cevrim/60 : item.miktar > 0 && item.sure > 0 ? item.sure*remaining/item.miktar : null;
    const unknown: boolean = !cursor || item.durum === 'duraklatildi' || minutes == null || (active && remaining === 0);
    const start: Date | null = active ? item.gercekBaslangic ?? now : cursor ? nextStart(new Date(Math.max(cursor.getTime(), item.isLocked && item.planlananBaslangic ? item.planlananBaslangic.getTime() : 0))) : null;
    const end: Date | null = unknown ? null : advance(active ? nextStart(now) : start!, Math.ceil(minutes! + (active ? 0 : item.hazirlik)));
    result.set(item.id, {
      tahminiBaslangic: start?.toISOString() ?? null,
      tahminiBitis: end?.toISOString() ?? null,
      sureAsildi: active && !!item.planlananBitis && item.planlananBitis < now,
      tahminAciklama: unknown ? 'Bitiş belirsiz: devam eden işin kalan süresi veya devam zamanı kesinleşmedi.' : 'Tahmin: kalan kayıtlı miktar, planlanan çevrim/süre ve makine çalışma takvimine göre; gerçek tamamlanma değildir.',
    });
    cursor = end;
  }
  return result;
}

export async function loadQueueEstimates(now = new Date()): Promise<Map<string, KuyrukTahmin>> {
  const [rows, machines, weekends, holidayRows] = await Promise.all([
    db.select({ id: makineKuyrugu.id, makineId: makineKuyrugu.makine_id, sira: makineKuyrugu.sira, durum: makineKuyrugu.durum, gercekBaslangic: makineKuyrugu.gercek_baslangic, planlananBaslangic: makineKuyrugu.planlanan_baslangic, planlananBitis: makineKuyrugu.planlanan_bitis, isLocked: makineKuyrugu.is_locked, miktar: uretimEmriOperasyonlari.planlanan_miktar, uretilen: uretimEmriOperasyonlari.uretilen_miktar, sure: makineKuyrugu.planlanan_sure_dk, hazirlik: makineKuyrugu.hazirlik_suresi_dk, cevrim: uretimEmriOperasyonlari.cevrim_suresi_sn }).from(makineKuyrugu).leftJoin(uretimEmriOperasyonlari, eq(makineKuyrugu.emir_operasyon_id, uretimEmriOperasyonlari.id)).where(inArray(makineKuyrugu.durum, ['bekliyor','calisiyor','duraklatildi'])).orderBy(asc(makineKuyrugu.sira)),
    db.select().from(makineler), loadWeekendPlans(),
    db.select({ id: tatiller.id, tarih: tatiller.tarih, start: tatiller.baslangic_saati, end: tatiller.bitis_saati, machine: tatilMakineler.makine_id }).from(tatiller).leftJoin(tatilMakineler, eq(tatiller.id, tatilMakineler.tatil_id)),
  ]);
  const result = new Map<string, KuyrukTahmin>();
  for (const machine of machines) {
    const clock = (v: string | null, fallback: number) => v ? Number(v.slice(0,2))*60+Number(v.slice(3,5)) : fallback;
    const special = machine.ozel_takvim_aktif === 1;
    const start = special ? clock(machine.ozel_takvim_baslangic, 450) : 480;
    const end = special ? clock(machine.ozel_takvim_bitis, 1170) : 1020;
    const config: MakineWorkConfig = { makineId: machine.id, calisir24Saat: !special && machine.calisir_24_saat === 1, workStartHour: 8, workEndHour: 17, workStartMinute: start, workEndMinute: end, dailyWorkMinutes: end-start };
    const closures: Closure[] = holidayRows.filter(h => !h.machine || h.machine === machine.id).map(h => {
      const day = h.tarih instanceof Date ? `${h.tarih.getFullYear()}-${String(h.tarih.getMonth()+1).padStart(2,'0')}-${String(h.tarih.getDate()).padStart(2,'0')}` : String(h.tarih).slice(0,10);
      const a = new Date(`${day}T${h.start}:00`); const b = new Date(`${day}T${h.end}:00`);
      if (b <= a) b.setDate(b.getDate()+1);
      return {start: a, end:b};
    }).sort((a,b) => a.start.getTime()-b.start.getTime());
    const merged: Closure[] = [];
    for (const closure of closures) { const last=merged.at(-1); if(last && closure.start <= last.end) last.end=new Date(Math.max(last.end.getTime(),closure.end.getTime())); else merged.push(closure); }
    // Calendar hours are factory local time (Europe/Istanbul), independent of the server's TZ.
    const factoryClock = (value: Date | null): Date | null => value ? new Date(value.getTime() + (180 + value.getTimezoneOffset()) * 60_000) : null;
    const instant = (value: string | null): string | null => {
      if (!value) return null;
      const local = new Date(value);
      return new Date(local.getTime() - (180 + local.getTimezoneOffset()) * 60_000).toISOString();
    };
    const inputs = rows.filter(row => row.makineId === machine.id).map(row => ({...row, miktar:Number(row.miktar), uretilen:Number(row.uretilen), cevrim:Number(row.cevrim), gercekBaslangic:factoryClock(row.gercekBaslangic), planlananBaslangic:factoryClock(row.planlananBaslangic), planlananBitis:factoryClock(row.planlananBitis)}));
    for (const [id, estimate] of projectQueue(inputs, config, weekends, merged, factoryClock(now)!)) result.set(id, {...estimate, tahminiBaslangic:instant(estimate.tahminiBaslangic), tahminiBitis:instant(estimate.tahminiBitis)});
  }
  return result;
}
