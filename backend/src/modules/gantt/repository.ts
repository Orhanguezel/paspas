import {loadCalendars,loadCalendarClosures,calendarEngine,subtractWindows} from '@/modules/_shared/makine-takvim';
import {loadWeekendPlans} from '@/modules/_shared/planlama';
import { loadQueueEstimates } from '@/modules/_shared/kuyruk-tahmin';
import { and, asc, eq, gt, gte, inArray, like, lt, lte, ne, or, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';

import { db } from '@/db/client';
import { makineKuyrugu, makineler } from '@/modules/makine_havuzu/schema';
import { musteriler } from '@/modules/musteriler/schema';
import { durusKayitlari } from '@/modules/operator/schema';
import { satisSiparisleri, siparisKalemleri } from '@/modules/satis_siparisleri/schema';
import { haftaSonuPlanlari, tatilMakineler, tatiller } from '@/modules/tanimlar/schema';
import { uretimEmirleri, uretimEmriOperasyonlari, uretimEmriSiparisKalemleri } from '@/modules/uretim_emirleri/schema';
import { urunler } from '@/modules/urunler/schema';
import {
  splitIntoWorkingSegments,
  type HolidaySet,
  type MakineWorkConfig,
  type WeekendPlanMap,
} from '@/modules/_shared/planlama';

import type { GanttBarDto, GanttBlockDto, GanttMachineDto } from './schema';
import type { ListQuery, PatchBody } from './validation';

const OPEN_QUEUE_STATES = new Set(['bekliyor', 'calisiyor', 'duraklatildi']);

/** Tarih aralığı yalnız biten işleri süzer; makineye atanmış açık işler her aralıkta listelenir. */
export function isListedInRange(
  item: { durum: string; bitti: boolean; baslangicTarihi: string | null; bitisTarihi: string | null },
  from: Date | null,
  to: Date | null,
): boolean {
  if (!item.bitti && OPEN_QUEUE_STATES.has(item.durum)) return true;
  const start = item.baslangicTarihi ? new Date(item.baslangicTarihi) : null;
  const end = item.bitisTarihi ? new Date(item.bitisTarihi) : null;
  if (!start && !end) return !to || to >= new Date();
  return !(from && end && end < from) && !(to && start && start > to);
}

const mamulUrunler = alias(urunler, 'mamul_urunler');

type QueryRow = {
  kuyrukId: string;
  makineId: string;
  makineKod: string;
  makineAd: string;
  calisir24Saat?: number | boolean | null;
  uretimEmriId: string;
  emirOperasyonId: string | null;
  emir_no: string;
  urun_id: string;
  musteri_ozet: string | null;
  siparisNo: string | null;
  planlanan_miktar: string | null;
  uretilen_miktar: string | null;
  planlanan_baslangic: Date | null;
  planlanan_bitis: Date | null;
  gercek_baslangic: Date | null;
  gercek_bitis: Date | null;
  termin_tarihi: Date | null;
  durum: string;
  urunKod: string | null;
  urunAd: string | null;
  mamulKod: string | null;
  mamulAd: string | null;
  taraf: string | null;
  montaj: number | boolean | null;
  operasyonAdi: string | null;
  sira: number;
  duraklatmaZamani: Date | string | null;
};

function buildWhere(query: ListQuery): SQL | undefined {
  const conditions: SQL[] = [eq(makineler.is_yuklerinde_goster, 1)];
  if (query.dateFrom) {
    const from = new Date(`${query.dateFrom}T00:00:00`);
    conditions.push(sql`((${makineKuyrugu.durum} in ('bekliyor','calisiyor','duraklatildi') and ${makineKuyrugu.gercek_bitis} is null) or coalesce(${makineKuyrugu.gercek_bitis}, ${makineKuyrugu.planlanan_bitis}) >= ${from})`);
  }
  if (query.dateTo) {
    const to = new Date(`${query.dateTo}T23:59:59`);
    conditions.push(sql`((${makineKuyrugu.durum} in ('bekliyor','calisiyor','duraklatildi') and ${makineKuyrugu.gercek_bitis} is null) or coalesce(${makineKuyrugu.gercek_baslangic}, ${makineKuyrugu.planlanan_baslangic}) <= ${to})`);
  }
  if (query.durum) conditions.push(eq(makineKuyrugu.durum, query.durum));
  if (query.q) {
    const pattern = `%${query.q}%`;
    conditions.push(
      or(
        like(uretimEmirleri.emir_no, pattern),
        like(satisSiparisleri.siparis_no, pattern),
        like(urunler.kod, pattern),
        like(urunler.ad, pattern),
        like(musteriler.ad, pattern),
        like(makineler.kod, pattern),
        like(makineler.ad, pattern),
        like(uretimEmriOperasyonlari.operasyon_adi, pattern),
      ) as SQL,
    );
  }
  if (query.makineId) conditions.push(eq(makineKuyrugu.makine_id, query.makineId));
  if (conditions.length === 0) return undefined;
  if (conditions.length === 1) return conditions[0];
  return and(...conditions);
}

type MachineCalendarData = {
  blocksByMachine: Map<string, GanttBlockDto[]>;
  holidaysByMachine: Map<string, HolidaySet>;
  weekendPlans: WeekendPlanMap;
};

function workConfigForMachine(machine: { id: string; calisir24Saat: number | boolean | null }): MakineWorkConfig {
  const calisir24Saat = machine.calisir24Saat === 1 || machine.calisir24Saat === true;
  return {
    makineId: machine.id,
    calisir24Saat,
    workStartHour: calisir24Saat ? 0 : 8,
    workEndHour: calisir24Saat ? 24 : 17,
    dailyWorkMinutes: calisir24Saat ? 1440 : 540,
  };
}

export async function repoList(query: ListQuery): Promise<{ items: GanttMachineDto[]; total: number }> {
  const where = buildWhere(query);
  const defaultRangeStart = new Date();
  const defaultRangeEnd = new Date(defaultRangeStart);
  defaultRangeEnd.setDate(defaultRangeEnd.getDate() + 30);
  const rangeStart = new Date(`${query.dateFrom ?? defaultRangeStart.toISOString().slice(0, 10)}T00:00:00`);
  const rangeEnd = new Date(`${query.dateTo ?? defaultRangeEnd.toISOString().slice(0, 10)}T23:59:59`);
  const [rows, machineRows] = await Promise.all([
    db
      .select({
        kuyrukId: makineKuyrugu.id,
        makineId: makineler.id,
        makineKod: makineler.kod,
        makineAd: makineler.ad,
        uretimEmriId: uretimEmirleri.id,
        emirOperasyonId: makineKuyrugu.emir_operasyon_id,
        emir_no: uretimEmirleri.emir_no,
        urun_id: uretimEmirleri.urun_id,
        musteri_ozet: sql<string | null>`coalesce(group_concat(distinct ${musteriler.ad} order by ${musteriler.ad} separator ', '), ${uretimEmirleri.musteri_ozet})`,
        siparisNo: sql<string | null>`group_concat(distinct ${satisSiparisleri.siparis_no} order by ${satisSiparisleri.siparis_no} separator ', ')`,
        planlanan_miktar: uretimEmriOperasyonlari.planlanan_miktar,
        uretilen_miktar: uretimEmriOperasyonlari.uretilen_miktar,
        planlanan_baslangic: makineKuyrugu.planlanan_baslangic,
        planlanan_bitis: makineKuyrugu.planlanan_bitis,
        gercek_baslangic: makineKuyrugu.gercek_baslangic,
        gercek_bitis: makineKuyrugu.gercek_bitis,
        termin_tarihi: uretimEmirleri.termin_tarihi,
        durum: makineKuyrugu.durum,
        urunKod: urunler.kod,
        urunAd: urunler.ad,
        mamulKod: mamulUrunler.kod,
        mamulAd: mamulUrunler.ad,
        taraf: uretimEmirleri.taraf,
        montaj: uretimEmriOperasyonlari.montaj,
        operasyonAdi: uretimEmriOperasyonlari.operasyon_adi,
        sira: makineKuyrugu.sira,
        duraklatmaZamani: sql<Date | string | null>`max(case when ${durusKayitlari.bitis} is null then ${durusKayitlari.baslangic} else null end)`,
      })
      .from(makineKuyrugu)
      .innerJoin(makineler, eq(makineKuyrugu.makine_id, makineler.id))
      .innerJoin(uretimEmirleri, eq(makineKuyrugu.uretim_emri_id, uretimEmirleri.id))
      .innerJoin(urunler, eq(uretimEmirleri.urun_id, urunler.id))
      .innerJoin(mamulUrunler, eq(uretimEmirleri.mamul_urun_id, mamulUrunler.id))
      .leftJoin(uretimEmriOperasyonlari, eq(makineKuyrugu.emir_operasyon_id, uretimEmriOperasyonlari.id))
      .leftJoin(uretimEmriSiparisKalemleri, eq(uretimEmirleri.id, uretimEmriSiparisKalemleri.uretim_emri_id))
      .leftJoin(siparisKalemleri, eq(uretimEmriSiparisKalemleri.siparis_kalem_id, siparisKalemleri.id))
      .leftJoin(satisSiparisleri, eq(siparisKalemleri.siparis_id, satisSiparisleri.id))
      .leftJoin(musteriler, eq(satisSiparisleri.musteri_id, musteriler.id))
      .leftJoin(durusKayitlari, eq(durusKayitlari.makine_kuyruk_id, makineKuyrugu.id))
      .where(where)
      .orderBy(asc(makineler.gosterim_sira), asc(makineler.kod), asc(makineKuyrugu.sira), asc(makineKuyrugu.planlanan_baslangic))
      .groupBy(
        makineKuyrugu.id,
        makineler.id,
        makineler.kod,
        makineler.ad,
        makineKuyrugu.emir_operasyon_id,
        uretimEmirleri.id,
        urunler.id,
        mamulUrunler.id,
        uretimEmriOperasyonlari.id,
      ),
    db
      .select({
        id: makineler.id,
        kod: makineler.kod,
        ad: makineler.ad,
        calisir24Saat: makineler.calisir_24_saat,
        saatlikKapasite: makineler.saatlik_kapasite,
      })
      .from(makineler)
      .where(and(
        eq(makineler.is_active, 1),
        eq(makineler.durum, 'aktif'),
        eq(makineler.is_yuklerinde_goster, 1),
        query.makineId ? eq(makineler.id, query.makineId) : undefined,
      ))
      .orderBy(asc(makineler.gosterim_sira), asc(makineler.kod)),
  ]);

  const machineIds = machineRows.map((machine) => machine.id);
  const calendarData = await loadMachineBlocks(machineIds, rangeStart, rangeEnd);
  const machineConfigs = new Map(machineRows.map((machine) => [machine.id, workConfigForMachine(machine)]));
  const [calendars,weekends]=await Promise.all([loadCalendars(),loadWeekendPlans()]);
  await Promise.all(machineIds.map(async id=>{
    const closures=await loadCalendarClosures(id);const engine=calendarEngine(id,calendars,weekends,closures);
    const open=[];for(let day=new Date(rangeStart);day<=rangeEnd;day=new Date(+day+86400000))open.push(...engine.intervals(day));
    const closed=subtractWindows([{start:rangeStart,end:rangeEnd}],open);
    const instant=(d:Date)=>new Date(+d-(180+d.getTimezoneOffset())*60000).toISOString();
    const downtime=(calendarData.blocksByMachine.get(id)??[]).filter(b=>b.tip==='durus');
    calendarData.blocksByMachine.set(id,[...downtime,...closed.map((w,i)=>({id:`calendar-${id}-${i}`,tip:'hafta_sonu' as const,baslangicTarihi:instant(w.start),bitisTarihi:instant(w.end),etiket:'Çalışma takvimine göre kapalı'}))]);
  }));


  const grouped = new Map<string, GanttMachineDto>();
  for (const machine of machineRows) {
    grouped.set(machine.id, {
      makineId: machine.id,
      makineKod: machine.kod,
      makineAd: machine.ad,
      calisir24Saat: machine.calisir24Saat === 1,
      saatlikKapasite: machine.saatlikKapasite != null ? Number(machine.saatlikKapasite) : null,
      gunlukCalismaSaati: machine.calisir24Saat === 1 ? 24 : 8,
      blocks: calendarData.blocksByMachine.get(machine.id) ?? [],
      items: [],
    });
  }

  const estimates = await loadQueueEstimates();
  let visibleTotal = 0;
  for (const row of rows) {
    const group = grouped.get(row.makineId);
    if (!group) continue;
    const dto = rowToDto(row, machineConfigs.get(row.makineId), calendarData.holidaysByMachine.get(row.makineId), calendarData.weekendPlans);
    const estimate = estimates.get(row.kuyrukId);
    if (estimate) {
      Object.assign(dto, estimate);
      dto.baslangicTarihi = estimate.tahminiBaslangic;
      dto.bitisTarihi = estimate.tahminiBitis ?? (dto.acikDurus ? new Date().toISOString() : null);
      dto.segmentler = []; // Original-plan segments must not masquerade as the current estimate.
    }
    if (!isListedInRange({ ...dto, bitti: !!row.gercek_bitis }, query.dateFrom ? rangeStart : null, query.dateTo ? rangeEnd : null)) continue;
    const index = visibleTotal++;
    if (index >= query.offset && index < query.offset + query.limit) group.items.push(dto);
  }

  return {
    items: Array.from(grouped.values()),
    total: visibleTotal,
  };
}

async function loadMachineBlocks(machineIds: string[], rangeStart: Date, rangeEnd: Date): Promise<MachineCalendarData> {
  const map = new Map<string, GanttBlockDto[]>();
  const holidaysByMachine = new Map<string, HolidaySet>();
  const weekendPlans: WeekendPlanMap = new Map();
  if (machineIds.length === 0) return { blocksByMachine: map, holidaysByMachine, weekendPlans };

  const holidayRows = await db
    .select({
      id: tatiller.id,
      ad: tatiller.ad,
      tarih: tatiller.tarih,
      baslangicSaati: tatiller.baslangic_saati,
      bitisSaati: tatiller.bitis_saati,
      makineId: tatilMakineler.makine_id,
    })
    .from(tatiller)
    .leftJoin(tatilMakineler, eq(tatiller.id, tatilMakineler.tatil_id))
    .where(
      and(
        gte(tatiller.tarih, rangeStart),
        lte(tatiller.tarih, rangeEnd),
      ),
    );

  const downtimeRows = await db
    .select({
      id: durusKayitlari.id,
      makineId: durusKayitlari.makine_id,
      neden: durusKayitlari.neden,
      baslangic: durusKayitlari.baslangic,
      bitis: durusKayitlari.bitis,
    })
    .from(durusKayitlari)
    .where(
      and(
        inArray(durusKayitlari.makine_id, machineIds),
        lte(durusKayitlari.baslangic, rangeEnd),
        sql`${durusKayitlari.bitis} IS NULL OR ${durusKayitlari.bitis} >= ${rangeStart}`,
      ),
    );

  // hafta_baslangic = Monday; Saturday = Monday+5, Sunday = Monday+6
  // Expand query range: Monday could be up to 6 days before rangeStart
  const weekendQueryStart = new Date(rangeStart.getTime() - 6 * 86_400_000);
  const weekendPlanRows = await db
    .select({
      haftaBaslangic: haftaSonuPlanlari.hafta_baslangic,
      makineId: haftaSonuPlanlari.makine_id,
      cumartesiCalisir: haftaSonuPlanlari.cumartesi_calisir,
      pazarCalisir: haftaSonuPlanlari.pazar_calisir,
    })
    .from(haftaSonuPlanlari)
    .where(
      and(
        gte(haftaSonuPlanlari.hafta_baslangic, weekendQueryStart),
        lte(haftaSonuPlanlari.hafta_baslangic, rangeEnd),
      ),
    );

  const pushBlock = (machineId: string, block: GanttBlockDto) => {
    map.set(machineId, [...(map.get(machineId) ?? []), block]);
  };

  // Timezone-safe local date formatter (avoids toISOString UTC shift)
  const toLocalDateStr = (d: Date): string => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  // hafta_baslangic may be Monday (seed) or actual weekend date (UI-created)
  // Key format: "machineId:YYYY-MM-DD" or "*:YYYY-MM-DD" for global plans
  const workingWeekendSet = new Set<string>();
  for (const row of weekendPlanRows) {
    const baseDate = row.haftaBaslangic instanceof Date ? row.haftaBaslangic : new Date(String(row.haftaBaslangic));
    const dow = baseDate.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
    const machineKey = row.makineId ?? '*';
    if (row.cumartesiCalisir) {
      // If baseDate is already Saturday (6), use it; if Monday (1), add 5; otherwise find next Saturday
      const daysToSat = dow === 6 ? 0 : (6 - dow + 7) % 7;
      const saturday = new Date(baseDate.getTime() + daysToSat * 86_400_000);
      const dateKey = toLocalDateStr(saturday);
      workingWeekendSet.add(`${machineKey}:${dateKey}`);
      const targetMachineIds = row.makineId ? [row.makineId] : machineIds;
      if (!weekendPlans.has(dateKey)) weekendPlans.set(dateKey, new Set());
      for (const machineId of targetMachineIds) weekendPlans.get(dateKey)!.add(machineId);
    }
    if (row.pazarCalisir) {
      // If baseDate is already Sunday (0), use it; if Monday (1), add 6; otherwise find next Sunday
      const daysToSun = dow === 0 ? 0 : (7 - dow);
      const sunday = new Date(baseDate.getTime() + daysToSun * 86_400_000);
      const dateKey = toLocalDateStr(sunday);
      workingWeekendSet.add(`${machineKey}:${dateKey}`);
      const targetMachineIds = row.makineId ? [row.makineId] : machineIds;
      if (!weekendPlans.has(dateKey)) weekendPlans.set(dateKey, new Set());
      for (const machineId of targetMachineIds) weekendPlans.get(dateKey)!.add(machineId);
    }
  }

  for (const machineId of machineIds) {
    let cursor = new Date(rangeStart);
    while (cursor <= rangeEnd) {
      const dayStart = new Date(cursor);
      dayStart.setHours(0, 0, 0, 0);
      const dayEnd = new Date(cursor);
      dayEnd.setHours(23, 59, 59, 999);
      const localDate = toLocalDateStr(dayStart);
      const isWeekend = dayStart.getDay() === 0 || dayStart.getDay() === 6;
      if (isWeekend) {
        const calisiyor = workingWeekendSet.has(`${machineId}:${localDate}`) || workingWeekendSet.has(`*:${localDate}`);
        if (!calisiyor) {
          pushBlock(machineId, {
            id: `weekend-${machineId}-${localDate}`,
            tip: 'hafta_sonu',
            baslangicTarihi: `${localDate}T00:00:00`,
            bitisTarihi: `${localDate}T23:59:59.999`,
            etiket: 'Hafta sonu',
          });
        }
      }
      cursor = new Date(cursor.getTime() + 86_400_000);
    }
  }

  for (const row of holidayRows) {
    const targetMachineIds = row.makineId ? [row.makineId] : machineIds;
    const day = row.tarih instanceof Date ? toLocalDateStr(row.tarih) : String(row.tarih).slice(0, 10);
    const startIso = `${day}T${row.baslangicSaati}:00`;
    const endIso = `${day}T${row.bitisSaati}:00`;
    for (const machineId of targetMachineIds) {
      if (!holidaysByMachine.has(machineId)) holidaysByMachine.set(machineId, new Set());
      holidaysByMachine.get(machineId)!.add(day);
      pushBlock(machineId, {
        id: `holiday-${row.id}-${machineId}`,
        tip: 'tatil',
        baslangicTarihi: startIso,
        bitisTarihi: endIso,
        etiket: row.ad,
      });
    }
  }

  for (const row of downtimeRows) {
    pushBlock(row.makineId, {
      id: row.id,
      tip: 'durus',
      baslangicTarihi: row.baslangic instanceof Date ? row.baslangic.toISOString() : String(row.baslangic),
      bitisTarihi: row.bitis instanceof Date ? row.bitis.toISOString() : row.bitis ? String(row.bitis) : rangeEnd.toISOString(),
      etiket: row.neden,
      acik: !row.bitis, // bitis=NULL → devam eden arıza
    });
  }

  const blocksByMachine = new Map(
    Array.from(map.entries()).map(([machineId, blocks]) => [
      machineId,
      blocks.sort((a, b) => a.baslangicTarihi.localeCompare(b.baslangicTarihi)),
    ]),
  );
  return { blocksByMachine, holidaysByMachine, weekendPlans };
}

function rowToDto(
  row: QueryRow,
  config?: MakineWorkConfig,
  holidays: HolidaySet = new Set(),
  weekendPlans: WeekendPlanMap = new Map(),
): GanttBarDto {
  const toDateTimeString = (value: Date | string | null | undefined): string | null => {
    if (!value) return null;
    if (value instanceof Date) return value.toISOString();
    return String(value);
  };

  const toDateString = (value: Date | string | null | undefined): string | null => {
    const raw = toDateTimeString(value);
    return raw ? raw.slice(0, 10) : null;
  };

  const baslangicValue = row.gercek_baslangic ?? row.planlanan_baslangic;
  const rawBitisValue = row.gercek_bitis ?? row.planlanan_bitis;

  // Devam eden iş (calisiyor/duraklatildi) çubuğu "şimdi"nin SOLUNDA bitmemeli:
  // planlanan bitiş geçmişte kalmışsa (iş gecikmiş) çubuk en az şimdiye kadar uzar,
  // planlanan bitiş ileride ise onu kullanır — yani asla now'da KESİLMEZ (YN-V15 K3),
  // ama biten gibi de görünmez. Tamamlanan işlerde gerçek bitiş aynen kullanılır.
  const aktifIs = !row.gercek_bitis && (row.durum === 'calisiyor' || row.durum === 'duraklatildi');
  const rawBitisDate = rawBitisValue
    ? (rawBitisValue instanceof Date ? rawBitisValue : new Date(String(rawBitisValue)))
    : null;
  const bitisValue = aktifIs && rawBitisDate
    ? new Date(Math.max(rawBitisDate.getTime(), Date.now()))
    : rawBitisDate;

  const baslangicTarihi = toDateTimeString(baslangicValue);
  const bitisTarihi = toDateTimeString(bitisValue);
  const segmentler = config && baslangicValue && bitisValue
    ? splitIntoWorkingSegments(
      baslangicValue instanceof Date ? baslangicValue : new Date(String(baslangicValue)),
      bitisValue,
      config,
      holidays,
      weekendPlans,
    ).map((segment) => ({
      baslangicTarihi: segment.baslangic.toISOString(),
      bitisTarihi: segment.bitis.toISOString(),
    }))
    : [];

  return {
    gercekBaslangic: toDateTimeString(row.gercek_baslangic),
    kuyrukId: row.kuyrukId,
    makineId: row.makineId,
    uretimEmriId: row.uretimEmriId,
    emirOperasyonId: row.emirOperasyonId ?? null,
    emirNo: row.emir_no,
    siparisNo: row.siparisNo ?? null,
    urunId: row.urun_id,
    urunKod: row.urunKod ?? null,
    urunAd: row.urunAd ?? null,
    mamulKod: row.mamulKod ?? null,
    mamulAd: row.mamulAd ?? null,
    taraf: row.taraf ?? null,
    musteriOzet: row.musteri_ozet ?? null,
    operasyonAdi: row.operasyonAdi ?? null,
    montaj: Number(row.montaj ?? 0) > 0,
    sira: Number(row.sira ?? 0),
    baslangicTarihi,
    bitisTarihi,
    segmentler,
    acikDurus: !row.gercek_bitis && (row.durum === 'calisiyor' || row.durum === 'duraklatildi'),
    planlananBaslangicTarihi: toDateTimeString(row.planlanan_baslangic),
    planlananBitisTarihi: toDateTimeString(row.planlanan_bitis),
    terminTarihi: toDateString(row.termin_tarihi),
    planlananMiktar: Number(row.planlanan_miktar ?? 0),
    uretilenMiktar: Number(row.uretilen_miktar ?? 0),
    durum: row.durum,
    duraklatmaZamani: toDateTimeString(row.duraklatmaZamani),
  };
}

function mapPatchInput(data: PatchBody): Partial<typeof makineKuyrugu.$inferInsert> {
  const payload: Partial<typeof makineKuyrugu.$inferInsert> = {};
  if (data.baslangicTarihi !== undefined) {
    payload.planlanan_baslangic = data.baslangicTarihi ? new Date(`${data.baslangicTarihi}T00:00:00`) : null;
  }
  if (data.bitisTarihi !== undefined) {
    payload.planlanan_bitis = data.bitisTarihi ? new Date(`${data.bitisTarihi}T23:59:59`) : null;
  }
  if (data.durum !== undefined) payload.durum = data.durum;
  return payload;
}

export async function repoGetById(id: string): Promise<GanttBarDto | null> {
  const rows = await db
    .select({
      kuyrukId: makineKuyrugu.id,
      makineId: makineler.id,
      makineKod: makineler.kod,
      makineAd: makineler.ad,
      calisir24Saat: makineler.calisir_24_saat,
      uretimEmriId: uretimEmirleri.id,
      emirOperasyonId: makineKuyrugu.emir_operasyon_id,
      emir_no: uretimEmirleri.emir_no,
      urun_id: uretimEmirleri.urun_id,
      musteri_ozet: sql<string | null>`coalesce(group_concat(distinct ${musteriler.ad} order by ${musteriler.ad} separator ', '), ${uretimEmirleri.musteri_ozet})`,
      siparisNo: sql<string | null>`group_concat(distinct ${satisSiparisleri.siparis_no} order by ${satisSiparisleri.siparis_no} separator ', ')`,
      planlanan_miktar: uretimEmriOperasyonlari.planlanan_miktar,
      uretilen_miktar: uretimEmriOperasyonlari.uretilen_miktar,
      planlanan_baslangic: makineKuyrugu.planlanan_baslangic,
      planlanan_bitis: makineKuyrugu.planlanan_bitis,
      gercek_baslangic: makineKuyrugu.gercek_baslangic,
      gercek_bitis: makineKuyrugu.gercek_bitis,
      termin_tarihi: uretimEmirleri.termin_tarihi,
      durum: makineKuyrugu.durum,
      urunKod: urunler.kod,
      urunAd: urunler.ad,
      mamulKod: mamulUrunler.kod,
      mamulAd: mamulUrunler.ad,
      taraf: uretimEmirleri.taraf,
      montaj: uretimEmriOperasyonlari.montaj,
      operasyonAdi: uretimEmriOperasyonlari.operasyon_adi,
      sira: makineKuyrugu.sira,
    })
    .from(makineKuyrugu)
    .innerJoin(makineler, eq(makineKuyrugu.makine_id, makineler.id))
    .innerJoin(uretimEmirleri, eq(makineKuyrugu.uretim_emri_id, uretimEmirleri.id))
    .innerJoin(urunler, eq(uretimEmirleri.urun_id, urunler.id))
    .innerJoin(mamulUrunler, eq(uretimEmirleri.mamul_urun_id, mamulUrunler.id))
    .leftJoin(uretimEmriOperasyonlari, eq(makineKuyrugu.emir_operasyon_id, uretimEmriOperasyonlari.id))
    .leftJoin(uretimEmriSiparisKalemleri, eq(uretimEmirleri.id, uretimEmriSiparisKalemleri.uretim_emri_id))
    .leftJoin(siparisKalemleri, eq(uretimEmriSiparisKalemleri.siparis_kalem_id, siparisKalemleri.id))
    .leftJoin(satisSiparisleri, eq(siparisKalemleri.siparis_id, satisSiparisleri.id))
    .leftJoin(musteriler, eq(satisSiparisleri.musteri_id, musteriler.id))
    .where(eq(makineKuyrugu.id, id))
    .groupBy(
      makineKuyrugu.id,
      makineler.id,
      makineler.kod,
      makineler.ad,
      makineler.calisir_24_saat,
      makineKuyrugu.emir_operasyon_id,
      uretimEmirleri.id,
      urunler.id,
      mamulUrunler.id,
      uretimEmriOperasyonlari.id,
    )
    .limit(1) as QueryRow[];
  const row = rows[0];
  if (!row) return null;

  const baslangicValue = row.gercek_baslangic ?? row.planlanan_baslangic;
  const bitisValue = row.gercek_bitis ?? row.planlanan_bitis;
  if (!baslangicValue || !bitisValue) return rowToDto(row);

  const rangeStart = baslangicValue instanceof Date ? baslangicValue : new Date(String(baslangicValue));
  const rangeEnd = bitisValue instanceof Date ? bitisValue : new Date(String(bitisValue));
  const calendarData = await loadMachineBlocks([row.makineId], rangeStart, rangeEnd);
  return rowToDto(
    row,
    workConfigForMachine({ id: row.makineId, calisir24Saat: row.calisir24Saat ?? false }),
    calendarData.holidaysByMachine.get(row.makineId),
    calendarData.weekendPlans,
  );
}

export async function repoUpdateById(id: string, patch: PatchBody): Promise<GanttBarDto | null> {
  const [existing] = await db.select().from(makineKuyrugu).where(eq(makineKuyrugu.id, id)).limit(1);
  if (!existing) return null;

  const payload = mapPatchInput(patch);

  // Çakışma kontrolü: yeni baslangic/bitis aralığı aynı makinedeki başka aktif
  // (durum != 'tamamlandi' ve != 'iptal') kuyruk satırıyla overlap ediyorsa reddet.
  if (payload.planlanan_baslangic !== undefined || payload.planlanan_bitis !== undefined) {
    const yeniBas = payload.planlanan_baslangic !== undefined ? payload.planlanan_baslangic : existing.planlanan_baslangic;
    const yeniBit = payload.planlanan_bitis !== undefined ? payload.planlanan_bitis : existing.planlanan_bitis;
    if (yeniBas && yeniBit) {
      const cakisanlar = await db
        .select({ id: makineKuyrugu.id })
        .from(makineKuyrugu)
        .where(
          and(
            eq(makineKuyrugu.makine_id, existing.makine_id),
            ne(makineKuyrugu.id, id),
            sql`${makineKuyrugu.durum} NOT IN ('tamamlandi', 'iptal')`,
            // Overlap: existing.bas < new.bit AND existing.bit > new.bas
            lt(makineKuyrugu.planlanan_baslangic, yeniBit),
            gt(makineKuyrugu.planlanan_bitis, yeniBas),
          ),
        )
        .limit(1);
      if (cakisanlar.length > 0) {
        const err = new Error('makine_kuyrugu_cakisma');
        (err as any).detail = 'Bu tarih aralığında aynı makinede başka kuyruk satırı var.';
        throw err;
      }
    }
  }

  await db.update(makineKuyrugu).set(payload).where(eq(makineKuyrugu.id, id));

  // Bağlı emir operasyonu tarihlerini de senkronla.
  if (existing.emir_operasyon_id && (payload.planlanan_baslangic !== undefined || payload.planlanan_bitis !== undefined)) {
    const opPatch: Partial<typeof uretimEmriOperasyonlari.$inferInsert> = {};
    if (payload.planlanan_baslangic !== undefined) opPatch.planlanan_baslangic = payload.planlanan_baslangic;
    if (payload.planlanan_bitis !== undefined) opPatch.planlanan_bitis = payload.planlanan_bitis;
    await db
      .update(uretimEmriOperasyonlari)
      .set(opPatch)
      .where(eq(uretimEmriOperasyonlari.id, existing.emir_operasyon_id));
  }

  return repoGetById(id);
}
