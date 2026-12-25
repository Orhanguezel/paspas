import { calendarEngine, loadCalendars, type Calendars } from "./makine-takvim";
import { alias } from "drizzle-orm/mysql-core";
import { normalizeProductionQuantity, type MiktarHesabi } from "./uretim-miktar-hesabi";
import { operatorGunlukKayitlari } from "@/modules/operator/schema";
import { urunler } from "@/modules/urunler/schema";
import { makineKapaliAraliklar } from "@/modules/makine_kapali_araliklar/schema";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { makineKuyrugu, makineler } from "@/modules/makine_havuzu/schema";
import { uretimEmriOperasyonlari, uretimEmirleri } from "@/modules/uretim_emirleri/schema";
import { tatiller, tatilMakineler } from "@/modules/tanimlar/schema";
import {
  addWorkingMinutes,
  splitIntoWorkingSegments,
  skipToNextWorkingDay,
  loadWeekendPlans,
  type MakineWorkConfig,
  type WeekendPlanMap,
  type TxOrDb,
} from "./planlama";

export type KuyrukTahmin = {
  birim?: string;
  miktarHesabi?: MiktarHesabi;
  tahminiKalanBaslangic?: string | null;
  tahminiBaslangic: string | null;
  tahminiBitis: string | null;
  tahminAciklama: string;
  sureAsildi: boolean;
};
export function productionFinishEstimate(
  pendingQueueIds: readonly string[],
  estimates: ReadonlyMap<string, KuyrukTahmin>,
): string | null {
  const finishes = pendingQueueIds.map((id) => estimates.get(id)?.tahminiBitis);
  if (!finishes.every((finish): finish is string => Boolean(finish))) return null;
  return finishes.sort().at(-1) ?? null;
}

export type TahminInput = {
  birim?: string;
  miktarHesabi?: MiktarHesabi;
  miktarBelirsiz?: string;
  id: string;
  sira: number;
  durum: string;
  gercekBaslangic: Date | null;
  planlananBaslangic: Date | null;
  planlananBitis: Date | null;
  isLocked: number;
  miktar: number;
  uretilen: number;
  sure: number;
  hazirlik: number;
  cevrim: number;
};
export type Closure = { start: Date; end: Date };

// Calculate from recorded quantities, never from elapsed wall time. No DB writes.
export function projectQueue(
  items: TahminInput[],
  config: MakineWorkConfig,
  weekends: WeekendPlanMap,
  closures: Closure[],
  now: Date,
  calendar?: ReturnType<typeof calendarEngine>,
): Map<string, KuyrukTahmin> {
  const result = new Map<string, KuyrukTahmin>();
  const holidays = new Set<string>();
  const nextStart = (value: Date): Date => {
    if (calendar) return calendar.next(value) as Date;
    let cursor = skipToNextWorkingDay(value, config.makineId, config, holidays, weekends);
    for (const closure of closures) {
      if (cursor >= closure.start && cursor < closure.end)
        cursor = skipToNextWorkingDay(closure.end, config.makineId, config, holidays, weekends);
    }
    return cursor;
  };
  const advance = (start: Date, minutes: number, exactSeconds = false): Date => {
    if (calendar) return calendar.advance(start, minutes) as Date;
    let cursor = nextStart(start);
    let remaining = minutes;
    for (const closure of closures) {
      const candidate = addWorkingMinutes(cursor, remaining, config, holidays, weekends, exactSeconds);
      if (closure.end <= cursor || closure.start >= candidate) continue;
      const before = splitIntoWorkingSegments(cursor, closure.start, config, holidays, weekends).reduce(
        (sum, segment) => sum + (segment.bitis.getTime() - segment.baslangic.getTime()) / 60_000,
        0,
      );
      remaining = Math.max(0, remaining - before);
      cursor = nextStart(closure.end);
    }
    return addWorkingMinutes(cursor, remaining, config, holidays, weekends, exactSeconds);
  };
  let cursor: Date | null = nextStart(now);
  const sorted = [...items].sort(
    (a, b) =>
      Number(a.durum === "bekliyor") - Number(b.durum === "bekliyor") || a.sira - b.sira || a.id.localeCompare(b.id),
  );
  for (const item of sorted) {
    const active = item.durum !== "bekliyor";
    const remaining = Math.max(0, item.miktar - item.uretilen);
    const minutes =
      item.cevrim > 0
        ? (remaining * item.cevrim) / 60
        : item.miktar > 0 && item.sure > 0
          ? (item.sure * remaining) / item.miktar
          : null;
    const unknown: boolean =
      !cursor ||
      item.durum === "duraklatildi" ||
      minutes == null ||
      !Number.isFinite(minutes) ||
      !!item.miktarBelirsiz ||
      (active && remaining === 0);
    const start: Date | null = active
      ? (item.gercekBaslangic ?? now)
      : cursor
        ? nextStart(
            new Date(
              Math.max(
                cursor.getTime(),
                item.isLocked && item.planlananBaslangic ? item.planlananBaslangic.getTime() : 0,
              ),
            ),
          )
        : null;
    const end: Date | null = unknown || !start
      ? null
      : advance(active ? nextStart(now) : start!, item.miktarHesabi?.hesaplanabilir ? minutes!+(active?0:item.hazirlik) : Math.ceil(minutes!+(active?0:item.hazirlik)),!!item.miktarHesabi?.hesaplanabilir);
    result.set(item.id, {
      birim: item.miktarHesabi?.hesaplanabilir ? "takım" : item.birim,
      ...(item.miktarHesabi ? { miktarHesabi: item.miktarHesabi } : {}),
      tahminiKalanBaslangic: (active ? (unknown ? null : nextStart(now)) : start)?.toISOString() ?? null,
      tahminiBaslangic: start?.toISOString() ?? null,
      tahminiBitis: end?.toISOString() ?? null,
      sureAsildi: active && !!item.planlananBitis && item.planlananBitis < now,
      tahminAciklama: unknown || !end
        ? (item.miktarBelirsiz ?? "Bitiş belirsiz: devam eden işin kalan süresi veya devam zamanı kesinleşmedi.")
        : "Tahmin: kalan kayıtlı miktar, planlanan çevrim/süre ve makine çalışma takvimine göre; gerçek tamamlanma değildir.",
    });
    cursor = end;
  }
  return result;
}

type ScheduleSources = {
  weekends: WeekendPlanMap;
  holidayRows: { tarih: Date | string; start: string; end: string; machine: string | null }[];
  machineClosures: (typeof makineKapaliAraliklar.$inferSelect)[];
  calendars: Calendars;
};
export type MachineSchedule = {
  config: MakineWorkConfig;
  closures: Closure[];
  calendar?: ReturnType<typeof calendarEngine>;
};
// Calendar hours are factory local time (Europe/Istanbul), independent of the server's TZ.
export const factoryClock = (value: Date | null): Date | null =>
  value ? new Date(value.getTime() + (180 + value.getTimezoneOffset()) * 60_000) : null;
const instant = (value: string | null): string | null => {
  if (!value) return null;
  const local = new Date(value);
  return new Date(local.getTime() - (180 + local.getTimezoneOffset()) * 60_000).toISOString();
};
/** Makinenin çalışma düzenini, tatil ve kapama aralıklarıyla birlikte tahmin motorunun gördüğü biçimde kurar. */
export function machineSchedules({ weekends, holidayRows, machineClosures, calendars }: ScheduleSources) {
  return (machine: typeof makineler.$inferSelect): MachineSchedule => {
    const clock = (v: string | null, fallback: number) =>
      v ? Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5)) : fallback;
    const special = machine.ozel_takvim_aktif === 1;
    const start = special ? clock(machine.ozel_takvim_baslangic, 450) : 480;
    const end = special ? clock(machine.ozel_takvim_bitis, 1170) : 1020;
    const config: MakineWorkConfig = {
      makineId: machine.id,
      calisir24Saat: !special && machine.calisir_24_saat === 1,
      workStartHour: 8,
      workEndHour: 17,
      workStartMinute: start,
      workEndMinute: end,
      dailyWorkMinutes: end - start,
    };
    const closures: Closure[] = holidayRows
      .filter((h) => !h.machine || h.machine === machine.id)
      .map((h) => {
        const day =
          h.tarih instanceof Date
            ? `${h.tarih.getFullYear()}-${String(h.tarih.getMonth() + 1).padStart(2, "0")}-${String(h.tarih.getDate()).padStart(2, "0")}`
            : String(h.tarih).slice(0, 10);
        const a = new Date(`${day}T${h.start}:00`);
        const b = new Date(`${day}T${h.end}:00`);
        if (b <= a) b.setDate(b.getDate() + 1);
        return { start: a, end: b };
      })
      .sort((a, b) => a.start.getTime() - b.start.getTime());
    const dateKey = (v: Date | string) =>
      v instanceof Date
        ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}`
        : String(v).slice(0, 10);
    for (const closure of machineClosures.filter((c) => c.makine_id === machine.id)) {
      const end = new Date(dateKey(closure.bitis_tarih) + "T00:00:00");
      end.setDate(end.getDate() + 1);
      closures.push({ start: new Date(dateKey(closure.baslangic_tarih) + "T00:00:00"), end });
    }
    closures.sort((a, b) => a.start.getTime() - b.start.getTime());
    const merged: Closure[] = [];
    for (const closure of closures) {
      const last = merged.at(-1);
      if (last && closure.start <= last.end) last.end = new Date(Math.max(last.end.getTime(), closure.end.getTime()));
      else merged.push(closure);
    }
    const calendar = calendars.versions.some((version) => version.makine_id === machine.id)
      ? calendarEngine(machine.id, calendars, weekends, merged)
      : undefined;
    return { config, closures: merged, calendar };
  };
}

/** Tahmin motorunun kullandığı takvim kaynaklarını yükler. */
export async function loadMachineSchedules(conn: TxOrDb = db, machineIds?: string[]) {
  const [weekends, holidayRows, machineClosures, calendars] = await Promise.all([
    loadWeekendPlans(conn),
    conn
      .select({
        id: tatiller.id,
        tarih: tatiller.tarih,
        start: tatiller.baslangic_saati,
        end: tatiller.bitis_saati,
        machine: tatilMakineler.makine_id,
      })
      .from(tatiller)
      .leftJoin(tatilMakineler, eq(tatiller.id, tatilMakineler.tatil_id)).where(sql`${tatiller.iptal_at} IS NULL`),
    conn
      .select()
      .from(makineKapaliAraliklar)
      .where(and(sql`${makineKapaliAraliklar.iptal_at} IS NULL`, machineIds ? inArray(makineKapaliAraliklar.makine_id, machineIds) : undefined)),
    loadCalendars(conn),
  ]);
  return { weekends, scheduleOf: machineSchedules({ weekends, holidayRows, machineClosures, calendars }) };
}

type Connection = TxOrDb;
const targetProducts = alias(urunler, "estimate_target_products");
const operationProducts = alias(urunler, "estimate_operation_products");
type EstimateDraft = {
  id: string;
  targetId?: string;
  positions: Map<string, number>;
  position: number;
  orderId?: string;
  operation?: typeof uretimEmriOperasyonlari.$inferSelect;
};
export async function loadQueueEstimates(
  now = new Date(Math.floor(Date.now()/60000)*60000),
  options: { conn?: Connection; machineIds?: string[]; draft?: EstimateDraft; drafts?: EstimateDraft[] } = {},
): Promise<Map<string, KuyrukTahmin>> {
  const conn = options.conn ?? db;
  const [rows, machines, { weekends, scheduleOf }, entryRows] = await Promise.all([
    conn
      .select({
        id: makineKuyrugu.id,
        makineId: makineKuyrugu.makine_id,
        sira: makineKuyrugu.sira,
        durum: makineKuyrugu.durum,
        gercekBaslangic: makineKuyrugu.gercek_baslangic,
        planlananBaslangic: makineKuyrugu.planlanan_baslangic,
        planlananBitis: makineKuyrugu.planlanan_bitis,
        isLocked: makineKuyrugu.is_locked,
        miktar: uretimEmriOperasyonlari.planlanan_miktar,
        uretilen: uretimEmriOperasyonlari.uretilen_miktar,
        sure: makineKuyrugu.planlanan_sure_dk,
        hazirlik: makineKuyrugu.hazirlik_suresi_dk,
        cevrim: uretimEmriOperasyonlari.cevrim_suresi_sn,
        operationUnit: operationProducts.birim,
        targetUnit: targetProducts.birim,
        linkedTarget: sql<
          string | null
        >`NULLIF(COALESCE((select sum(link.miktar) from uretim_emri_siparis_kalemleri link inner join siparis_kalemleri sk on sk.id=link.siparis_kalem_id where link.uretim_emri_id=${makineKuyrugu.uretim_emri_id} and sk.urun_id=${targetProducts.id}),0)+COALESCE(${uretimEmirleri.stok_devam_miktari},0),0)`,
      })
      .from(makineKuyrugu)
      .leftJoin(uretimEmriOperasyonlari, eq(makineKuyrugu.emir_operasyon_id, uretimEmriOperasyonlari.id))
      .leftJoin(uretimEmirleri, eq(uretimEmirleri.id, makineKuyrugu.uretim_emri_id))
      .leftJoin(operationProducts, eq(operationProducts.id, uretimEmirleri.urun_id))
      .leftJoin(targetProducts, eq(targetProducts.id, uretimEmirleri.stok_hedef_urun_id))
      .where(
        and(
          inArray(makineKuyrugu.durum, ["bekliyor", "calisiyor", "duraklatildi"]),
          options.machineIds ? inArray(makineKuyrugu.makine_id, options.machineIds) : undefined,
        ),
      )
      .orderBy(asc(makineKuyrugu.sira)),
    conn
      .select()
      .from(makineler)
      .where(options.machineIds ? inArray(makineler.id, options.machineIds) : undefined),
    loadMachineSchedules(conn, options.machineIds),
    conn
      .select({
        queueId: makineKuyrugu.id,
        unit: operatorGunlukKayitlari.birim_tipi,
        net: sql<string>`sum(${operatorGunlukKayitlari.net_miktar})`,
      })
      .from(makineKuyrugu)
      .innerJoin(
        operatorGunlukKayitlari,
        sql`(${operatorGunlukKayitlari.emir_operasyon_id}=${makineKuyrugu.emir_operasyon_id} or (${makineKuyrugu.emir_operasyon_id} is null and ${operatorGunlukKayitlari.uretim_emri_id}=${makineKuyrugu.uretim_emri_id}))`,
      )
      .where(
        and(
          inArray(makineKuyrugu.durum, ["bekliyor", "calisiyor", "duraklatildi"]),
          options.machineIds ? inArray(makineKuyrugu.makine_id, options.machineIds) : undefined,
        ),
      )
      .groupBy(makineKuyrugu.id, operatorGunlukKayitlari.birim_tipi),
  ]);
  let projectedRows = rows;
  for (const scenario of options.drafts ?? (options.draft ? [options.draft] : [])) {
    const next = projectedRows.filter((row) => row.id !== scenario.id).map((row) => ({
      ...row, sira: scenario.positions.get(row.id) ?? row.sira,
    }));
    if (scenario.targetId) {
      const moved = projectedRows.find((row) => row.id === scenario.id);
      if (moved) next.push({ ...moved, makineId: scenario.targetId, sira: scenario.position,
        durum: 'bekliyor', gercekBaslangic: null, isLocked: moved.makineId === scenario.targetId ? moved.isLocked : 0 });
      else if (scenario.operation) {
        const op = scenario.operation;
        next.push({ id: scenario.id, makineId: scenario.targetId, sira: scenario.position,
          durum: 'bekliyor', gercekBaslangic: null, planlananBaslangic: null, planlananBitis: null, isLocked: 0,
          miktar: op.planlanan_miktar, uretilen: op.uretilen_miktar, sure: 0, hazirlik: op.hazirlik_suresi_dk,
          cevrim: op.cevrim_suresi_sn, operationUnit: null, targetUnit: null, linkedTarget: null });
      }
    }
    projectedRows = next;
  }
  const result = new Map<string, KuyrukTahmin>();
  for (const machine of machines) {
    const { config, closures: merged, calendar } = scheduleOf(machine);
    const inputs = projectedRows
      .filter((row) => row.makineId === machine.id)
      .map((row) => {
        const quantity = normalizeProductionQuantity({
          plan: Number(row.miktar),
          produced: Number(row.uretilen),
          operationUnit: row.operationUnit,
          targetUnit: row.targetUnit,
          linkedTarget: Number(row.linkedTarget),
          cycleSeconds: Number(row.cevrim),
          entries: entryRows
            .filter((e) => e.queueId === row.id && Number(e.net) !== 0)
            .map((e) => ({ unit: e.unit, net: Number(e.net) })),
        });
        return {
          ...row,
          miktar: Number(row.miktar),
          uretilen: quantity.produced,
          miktarHesabi: quantity.basis,
          miktarBelirsiz: quantity.unknown,
          cevrim: Number(row.cevrim),
          gercekBaslangic: factoryClock(row.gercekBaslangic),
          planlananBaslangic: factoryClock(row.planlananBaslangic),
          planlananBitis: factoryClock(row.planlananBitis),
        };
      });
    for (const [id, estimate] of projectQueue(inputs, config, weekends, merged, factoryClock(now)!, calendar))
      result.set(id, {
        ...estimate,
        birim: estimate.miktarHesabi?.hesaplanabilir ? "takım" : inputs.find(r=>r.id===id)?.operationUnit ?? "adet",
        tahminiBaslangic: instant(estimate.tahminiBaslangic),
        tahminiKalanBaslangic: instant(estimate.tahminiKalanBaslangic ?? null),
        tahminiBitis: instant(estimate.tahminiBitis),
      });
  }
  return result;
}
