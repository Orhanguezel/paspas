import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const repo = read('../repository.ts');
const components = '../../../../../admin_panel/src/app/(main)/admin/operator/_components/';
const selector = read(components + 'vardiya-secici.tsx');
const client = read(components + 'operator-client.tsx');

function section(source, start, end) {
  const a = source.indexOf(start);
  const b = source.indexOf(end, a + 1);
  assert.ok(a >= 0 && b > a, start);
  return source.slice(a, b);
}

function load(source, names, mocks = {}) {
  const js = stripTypeScriptTypes(source.replace(/^export /gm, ''));
  return Function(...Object.keys(mocks), js + '\nreturn {' + names + '};')(...Object.values(mocks));
}

const code = section(repo, 'function parseClockToMinutes', 'async function listActiveVardiyaTanimlari')
  + section(repo, 'const VIRTUAL_SHIFT_PREFIX', 'async function materializeVirtualShift')
  + section(repo, 'export function dailyShiftOptions', '// 6) Sevkiyat');
const { dailyShiftOptions, parseVirtualShiftId } = load(code, 'dailyShiftOptions,parseVirtualShiftId');
const ui = load(section(selector, 'const dayFormat', 'export function VardiyaSecici'),
  'formatShiftWindow, dailyLabel: typeof formatDailyShiftWindow === "function" && formatDailyShiftWindow, resolve: typeof resolveDailyShift === "function" && resolveDailyShift');

const at = time => new Date('2026-04-' + time + ':00+03:00');
const night = { vardiyaTipi: 'm000000000001', ad: 'A', baslangic: at('10T22:00'), bitis: at('11T06:00') };
const day = { vardiyaTipi: 'm000000000002', ad: 'B', baslangic: night.bitis, bitis: at('11T14:00') };
const saved = { ...night, id: 'real', bitis: null };
const now = at('11T00:00');

test('model saatleri başlangıç dahil, bitiş hariç ve Türkiye gece yarısında geçerli', () => {
  const options = time => dailyShiftOptions([day, night], [], time);
  assert.deepEqual(options(new Date(+night.baslangic - 1)), []);
  for (const time of [night.baslangic, now, new Date(+night.bitis - 1)]) {
    const list = options(time);
    assert.equal(list.length, 1);
    assert.equal(list[0].devamEdiyor, true);
    assert.deepEqual(parseVirtualShiftId(list[0].id), { vardiyaTipi: night.vardiyaTipi, baslangic: night.baslangic });
  }
  assert.deepEqual(options(day.baslangic).map(s => [s.vardiyaTipi, s.devamEdiyor]),
    [[day.vardiyaTipi, true], [night.vardiyaTipi, false]]);
});

test('gerçek kayıt tek kalır, bitmiş kısa kayıttan önce gelir ve gelecek gizlenir', () => {
  const past = { id: 'short', vardiyaTipi: 'gece', baslangic: at('10T23:00'), bitis: at('10T23:30') };
  const list = dailyShiftOptions([night, day], [past, saved, { ...day, id: 'future' }], now);
  assert.deepEqual(list.map(s => s.id), ['real', 'short']);
  assert.equal(+list[0].planlananBitis, +night.bitis);
  assert.equal(dailyShiftOptions([night], [saved], night.bitis)[0].devamEdiyor, false);
});

test('repo model ve eski UTC tanımlarını makine bazında ayırır, açık kaydı kaybetmez', async () => {
  const results = [[], [{ makineId: 'legacy' }, { makineId: 'model' },
    { makineId: 'open', acikVardiyaId: 'real', vardiyaTipi: night.vardiyaTipi, baslangic: night.baslangic }], [], [], []];
  const noop = () => {};
  const db = { select() {
    const rows = results.shift();
    return { from(){ return this; }, leftJoin(){ return this; }, where(){ return this; },
      orderBy(){ return Object.assign(rows, { limit: () => rows }); } };
  }};
  const { repoGetAcikVardiyalar } = load(code, 'repoGetAcikVardiyalar', {
    db, makineler: {}, vardiyaKayitlari: {}, sql: noop, and: noop, eq: noop, asc: noop, desc: noop,
    getCurrentShiftWindow: () => null, shiftSchedule: () => () => false,
    listActiveVardiyaTanimlari: () => [{ ad: 'Gece', vardiyaTipi: 'gece', baslangicSaati: '19:00', bitisSaati: '03:00' }],
    machineModelShifts: id => ({ modelled: id !== 'legacy', windows: [day, night] }),
  });
  const rows = await repoGetAcikVardiyalar(now);
  const first = rows.map(r => r.gunlukVardiyalar[0]);
  assert.equal(first[2].id, 'real');
  assert.deepEqual(first.map(s => s.vardiyaTipi), ['gece', night.vardiyaTipi, night.vardiyaTipi]);
  assert.ok(first.every(s => s.devamEdiyor && !s.planliCalisma && +s.baslangic === +night.baslangic));
});

test('günlük etiket İstanbul tarihlerini ve yalnız aktif vardiyada durumu gösterir', () => {
  const [active, old] = JSON.parse(JSON.stringify(dailyShiftOptions([night, day], [], day.baslangic)));
  assert.equal(ui.formatShiftWindow(old), '10.04.2026 22:00–11.04.2026 06:00');
  assert.equal(ui.dailyLabel(old), ui.formatShiftWindow(old));
  assert.equal(ui.dailyLabel(active), '11.04.2026 06:00–14:00 · Devam Ediyor');
});

test('yenilemede yalnız aynı sanal vardiyanın gerçek kaydına geçilir', () => {
  const [virtual] = dailyShiftOptions([night], [], now);
  assert.equal(ui.resolve([saved], null), undefined);
  assert.equal(ui.resolve([saved], virtual), saved);
  assert.equal(ui.resolve([day], virtual), undefined);
});

test('günlük form devam eden vardiyanın kimliğiyle üretim ve fireyi iletir', async () => {
  const [selectedDailyShift] = dailyShiftOptions([night], [], now);
  let sent;
  const noop = () => {};
  const { confirmDailyEntry } = load(section(client, 'async function confirmDailyEntry', 'function openPause'),
    'confirmDailyEntry', {
      selectedDailyShift, dailyEntry: { id: 'job' }, dailyUretilenMiktar: '8', dailyFireMiktar: '2',
      dailyCalendarReason: '', dailyNotlar: '', queueContext: () => ({}), actionLock: { current: false },
      setActionBusy: noop, setDailyEntry: noop, toast: { success: noop },
      gunlukUretimGir: body => ({ unwrap: async () => { sent = body; return {}; } }),
    });
  await confirmDailyEntry();
  assert.deepEqual([sent.vardiyaKayitId, sent.uretilenMiktar, sent.fireMiktar], [selectedDailyShift.id, 8, 2]);
});
