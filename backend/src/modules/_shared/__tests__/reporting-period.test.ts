import {describe,it,expect} from 'bun:test';
import {reportingRange} from '../reporting-period';
import {reportingRange as browserRange} from '../../../../../admin_panel/src/lib/reporting-period';
for(const [label,range] of [['server',reportingRange],['browser',browserRange]] as const){
 describe(label+' Turkey reporting periods',()=>{
  it('uses inclusive trailing seven days and never a future end',()=>{
   const now=new Date('2026-11-19T12:00:00Z');const r=range('week',now);
   expect(r.dateFrom).toBe('2026-11-13');expect(r.start?.toISOString()).toBe('2026-11-12T21:00:00.000Z');expect(r.end).toEqual(now);
  });
  it('uses November 25 through December 1 as soon as December starts in Turkey', () => {
   const rangeAtMidnight = range('week', new Date('2026-11-30T21:00:00Z'));
   expect(rangeAtMidnight.dateFrom).toBe('2026-11-25');
   expect(rangeAtMidnight.dateTo).toBe('2026-12-01');
   expect(rangeAtMidnight.start?.toISOString()).toBe('2026-11-24T21:00:00.000Z');
  });
  it('uses a calendar month, clamped at month end and leap February',()=>{
   for(const [now,from] of [['2026-11-19','2026-10-19'],['2026-12-01','2026-11-01'],['2026-03-31','2026-02-28'],['2024-03-31','2024-02-29'],['2026-01-31','2025-12-31']])expect(range('month',new Date(now+'T12:00:00Z')).dateFrom).toBe(from);
  });
  it('changes civil day at Turkey midnight across year boundary',()=>{
   expect(range('today',new Date('2026-12-31T20:59:59Z')).dateFrom).toBe('2026-12-31');
   expect(range('today',new Date('2026-12-31T21:00:00Z')).dateFrom).toBe('2027-01-01');
   const yesterday=range('yesterday',new Date('2026-12-31T21:00:00Z'));
   expect(yesterday.dateFrom).toBe('2026-12-31');expect(yesterday.end.toISOString()).toBe('2026-12-31T20:59:59.999Z');
  });
  it('keeps all historical dates but excludes future',()=>{const now=new Date('2026-11-19T12:00:00Z');expect(range('all',now).start).toBeUndefined();expect(range('all',now).end).toEqual(now);});
 });
}
