import { describe, expect, it } from 'bun:test';

import { splitJobByDay, workingWindows } from '../gunluk-plan';
import { gunlukPlanQuerySchema } from '../validation';
import type { MachineSchedule } from '@/modules/_shared/kuyruk-tahmin';
import type { Window } from '@/modules/_shared/makine-takvim';

// Pazartesi-Cuma 08:00-12:00 ve 13:00-17:00; hafta sonu kapalı.
const shifts = (day: Date): Window[] => day.getDay() % 6 === 0 ? [] : [
  { start: new Date(day.getFullYear(), day.getMonth(), day.getDate(), 8), end: new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12) },
  { start: new Date(day.getFullYear(), day.getMonth(), day.getDate(), 13), end: new Date(day.getFullYear(), day.getMonth(), day.getDate(), 17) },
];

describe('günlük üretim planı', () => {
  it('çok günlük işi çalışma günlerine böler ve kapalı günü atlar', () => {
    // Cuma 13:00 → Pazartesi 17:00: Cuma 4 saat, Pazartesi 8 saat.
    const parts = splitJobByDay({ kuyrukId: 'k', start: new Date(2026, 11, 25, 13), end: new Date(2026, 11, 28, 17), hazirlikDk: 0 }, shifts);
    expect(parts.map((p) => [p.tarih, p.baslangic, p.bitis, p.oncekiGundenDevam, p.sonrakiGuneDevam])).toEqual([
      ['2026-12-25', '13:00', '17:00', false, true],
      ['2026-12-28', '08:00', '17:00', true, false],
    ]);
    expect(parts[0]!.oranBaslangic).toBe(0);
    expect(parts[0]!.oranBitis).toBeCloseTo(1 / 3);
    expect(parts[1]!.oranBitis).toBe(1);
  });

  it('hazırlık süresini üretim payından düşer', () => {
    // Perşembe 15:00 → Cuma 10:00; 2 saat hazırlık Perşembe gününü tüketir.
    const parts = splitJobByDay({ kuyrukId: 'k', start: new Date(2026, 11, 24, 15), end: new Date(2026, 11, 25, 10), hazirlikDk: 120 }, shifts);
    expect(parts.map((p) => [p.tarih, p.oranBaslangic, p.oranBitis])).toEqual([
      ['2026-12-24', 0, 0],
      ['2026-12-25', 0, 1],
    ]);
  });

  it('gece yarısına kadar süren çalışmayı 24:00 olarak gösterir', () => {
    const allDay = (day: Date): Window[] => [{ start: new Date(day.getFullYear(), day.getMonth(), day.getDate()), end: new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1) }];
    const parts = splitJobByDay({ kuyrukId: 'k', start: new Date(2026, 11, 25, 18), end: new Date(2026, 11, 26, 6), hazirlikDk: 0 }, allDay);
    expect(parts.map((p) => [p.baslangic, p.bitis])).toEqual([['18:00', '24:00'], ['00:00', '06:00']]);
    expect(parts[0]!.oranBitis).toBe(0.5);
  });

  it('takvimi olmayan makinede günlük çalışma saatlerini ve kapamaları kullanır', () => {
    const schedule: MachineSchedule = {
      config: { makineId: 'm', calisir24Saat: false, workStartHour: 8, workEndHour: 17, workStartMinute: 480, workEndMinute: 1020, dailyWorkMinutes: 540 },
      closures: [{ start: new Date(2026, 11, 24, 0), end: new Date(2026, 11, 25, 0) }],
    };
    expect(workingWindows(schedule, new Map(), new Date(2026, 11, 23))).toEqual([{ start: new Date(2026, 11, 23, 8), end: new Date(2026, 11, 23, 17) }]);
    expect(workingWindows(schedule, new Map(), new Date(2026, 11, 24))).toEqual([]);
    expect(workingWindows(schedule, new Map(), new Date(2026, 11, 26))).toEqual([]);
  });

  it('yalnız 7, 14 ve 30 günlük görünümü kabul eder', () => {
    expect(gunlukPlanQuerySchema.parse({ baslangic: '2026-12-25' }).gun).toBe(7);
    expect(gunlukPlanQuerySchema.safeParse({ baslangic: '2026-12-25', gun: '30' }).success).toBe(true);
    expect(gunlukPlanQuerySchema.safeParse({ baslangic: '2026-12-25', gun: '10' }).success).toBe(false);
    expect(gunlukPlanQuerySchema.safeParse({ baslangic: '25.12.2026' }).success).toBe(false);
  });
});
