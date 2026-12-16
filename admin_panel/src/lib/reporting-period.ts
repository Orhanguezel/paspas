// Reporting shortcuts use Turkey civil days, regardless of browser/server timezone.
export type ReportingPeriod = 'yesterday' | 'today' | 'week' | 'month' | 'all';
export function turkeyDay(now: Date): string {
  return new Date(now.getTime() + 3 * 3600000).toISOString().slice(0, 10);
}
export function reportingRange(period: ReportingPeriod, now = new Date()) {
  const today = turkeyDay(now);
  const day = new Date(today + 'T00:00:00Z');
  if (period === 'yesterday') day.setUTCDate(day.getUTCDate() - 1);
  if (period === 'week') day.setUTCDate(day.getUTCDate() - 6);
  if (period === 'month') {
    const originalDay = day.getUTCDate();
    day.setUTCDate(1);
    day.setUTCMonth(day.getUTCMonth() - 1);
    const lastDay = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 0)).getUTCDate();
    day.setUTCDate(Math.min(originalDay, lastDay));
  }
  const dateFrom = period === 'all' ? undefined : day.toISOString().slice(0, 10);
  const dateTo = period === 'yesterday' ? dateFrom! : today;
  return {
    dateFrom, dateTo,
    start: dateFrom ? new Date(dateFrom + 'T00:00:00+03:00') : undefined,
    end: period === 'yesterday' ? new Date(new Date(today + 'T00:00:00+03:00').getTime() - 1) : now,
  };
}
