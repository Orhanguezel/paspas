// =============================================================
// FILE: src/integrations/shared/growth/growth-config.ts
// =============================================================
import type { GrowthJournalEntry, GrowthMeasurement, GrowthState, GrowthTarget, GrowthTask } from './growth-types';

export const GROWTH_ADMIN_BASE = '/admin/growth';
/** GSC verisi ~3 gün gecikir: son üç gün grafikte "eksik gün" sayılır. */
export const GROWTH_GSC_LAG_DAYS = 3;
export const GROWTH_WINDOW_DAYS = 7;

const DAY_MS = 864e5;
const toMs = (iso: string) => Date.parse(`${iso}T12:00:00Z`);

export const growthDaysBetween = (from: string, to: string) => Math.round((toMs(to) - toMs(from)) / DAY_MS);
export const growthAddDays = (iso: string, n: number) => new Date(toMs(iso) + n * DAY_MS).toISOString().slice(0, 10);
export const growthIsPartialDay = (date: string, today: string) => growthDaysBetween(date, today) < GROWTH_GSC_LAG_DAYS;
export const growthPerDay = (total: number) => Math.round((total / GROWTH_WINDOW_DAYS) * 10) / 10;

export function formatGrowthDay(iso: string, withWeekday = false) {
  return new Date(toMs(iso)).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric', ...(withWeekday ? { weekday: 'long' } : {}), timeZone: 'UTC' });
}

export const formatGrowthNumber = (n: number | null | undefined, digits = 1) =>
  n == null ? '—' : n.toLocaleString('tr-TR', { maximumFractionDigits: digits });

/** Bugünden sonraki ilk ara hedef; hepsi geçtiyse sonuncusu. */
export function nextGrowthTarget(targets: GrowthTarget[], today: string): GrowthTarget | null {
  return targets.find((t) => t.targetDate >= today) ?? targets[targets.length - 1] ?? null;
}

export type GrowthTaskGroup = { date: string; overdue: boolean; tasks: GrowthTask[] };

/** Açık görevler gün gün (geciken gün en üstte, işaretli); kapananlar ayrı liste, en yeni kapanış önce. */
export function groupGrowthTasks(tasks: GrowthTask[], today: string) {
  const open = tasks.filter((t) => t.status === 'acik');
  const byDay = new Map<string, GrowthTask[]>();
  for (const t of open) byDay.set(t.dueDate, [...(byDay.get(t.dueDate) ?? []), t]);
  const groups: GrowthTaskGroup[] = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([date, list]) => ({ date, overdue: date < today, tasks: list }));
  const closed = tasks.filter((t) => t.status !== 'acik').sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? ''));
  return { groups, closed, openCount: open.length, overdueCount: open.filter((t) => t.dueDate < today).length };
}

export type GrowthStoryItem =
  | { type: 'journal'; date: string; entry: GrowthJournalEntry }
  | { type: 'measurement'; date: string; measurement: GrowthMeasurement };

/** Hikâye: günlük kayıtları ve ölçümler tek zaman çizgisinde, yeniden eskiye; aynı günde ölçüm önce. */
export function buildGrowthStory(state: Pick<GrowthState, 'journal' | 'measurements'>): Array<{ date: string; items: GrowthStoryItem[] }> {
  const items: GrowthStoryItem[] = [
    ...state.measurements.map((m) => ({ type: 'measurement' as const, date: m.measuredOn, measurement: m })),
    ...state.journal.map((e) => ({ type: 'journal' as const, date: e.entryDate, entry: e })),
  ];
  const byDay = new Map<string, GrowthStoryItem[]>();
  for (const it of items) byDay.set(it.date, [...(byDay.get(it.date) ?? []), it]);
  return [...byDay.entries()].sort(([a], [b]) => b.localeCompare(a))
    .map(([date, list]) => ({ date, items: list.sort((a, b) => (a.type === b.type ? 0 : a.type === 'measurement' ? -1 : 1)) }));
}

/** Önceki pencereye göre yüzde değişim; önceki 0 ise null (sıfırdan büyüme yüzdesi anlamsız). */
export function growthChangePct(cur: number, prev: number): number | null {
  return prev > 0 ? Math.round(((cur / prev) - 1) * 100) : null;
}

/** Günlük kaydı türlerinin rozet renkleri (tema token'larından). */
export const GROWTH_KIND_TONE: Record<string, string> = {
  yapildi: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  gozlem: 'border-border bg-muted text-foreground',
  karar: 'border-primary/30 bg-primary/10 text-primary',
  olcum: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
};
export const GROWTH_JOURNAL_KINDS = ['yapildi', 'gozlem', 'karar', 'olcum'] as const;
export const GROWTH_TASK_OWNERS = ['ekip', 'codex'] as const;

/** GSC kapsam durumu dizinde mi ("Submitted and indexed", "Indexed, not submitted…"; "… not indexed" hariç). */
export const growthIsIndexedState = (state: string) => /indexed/i.test(state) && !/not indexed/i.test(state);
