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
  const scope = { VARDIYA_TZ_OFFSET_DK: 180, ...mocks };
  return Function(...Object.keys(scope), js + '\nreturn {' + names + '};')(...Object.values(scope));
}

const code = section(repo, 'function parseClockToMinutes', 'async function listActiveVardiyaTanimlari')
  + section(repo, 'const VIRTUAL_SHIFT_PREFIX', 'async function materializeVirtualShift')
  + section(repo, 'export function dailyShiftOptions', '// 6) Sevkiyat');
const { dailyShiftOptions, parseVirtualShiftId, buildLegacyShiftWindows } = load(code, 'dailyShiftOptions,parseVirtualShiftId,buildLegacyShiftWindows');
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

const definitions = [
  { ad: 'Gündüz', vardiyaTipi: 'gunduz', baslangicSaati: '07:30', bitisSaati: '19:30' },
  { ad: 'Gece', vardiyaTipi: 'gece', baslangicSaati: '19:30', bitisSaati: '07:30' },
];
const label = shift => [ui.formatShiftWindow(JSON.parse(JSON.stringify(shift))), shift.devamEdiyor];

test('tanımlı saatler Türkiye saatidir; en çok beş vardiya yeniden eskiye sıralanır', () => {
  const list = time => dailyShiftOptions(buildLegacyShiftWindows(time, definitions, 5), [], time).map(label);
  assert.deepEqual(list(at('11T05:57')), [
    ['10.04.2026 19:30–11.04.2026 07:30', true], ['10.04.2026 07:30–19:30', false],
    ['09.04.2026 19:30–10.04.2026 07:30', false], ['09.04.2026 07:30–19:30', false],
    ['08.04.2026 19:30–09.04.2026 07:30', false],
  ]);
  const changed = list(at('11T07:30'));
  assert.equal(changed.length, 5);
  assert.deepEqual(changed.slice(0, 2), [['11.04.2026 07:30–19:30', true], ['10.04.2026 19:30–11.04.2026 07:30', false]]);
});

test('farklı saatli makine kendi vardiyasını gösterir', () => {
  const time = at('11T06:30');
  assert.equal(dailyShiftOptions([day, night], [], time)[0].vardiyaTipi, day.vardiyaTipi);
  assert.equal(dailyShiftOptions(buildLegacyShiftWindows(time, definitions, 5), [], time)[0].vardiyaTipi, 'gece');
});

test('planlanan saatten geç başlamış kayıt listede bir kez ve planlanan saatiyle görünür', () => {
  const time = at('11T12:00');
  const stored = [
    { id: 'd', vardiyaTipi: 'gunduz', baslangic: at('11T10:30'), bitis: null, planlananBitis: null },
    { id: 'n', vardiyaTipi: 'gece', baslangic: at('10T22:30'), bitis: at('11T10:30'), planlananBitis: null },
    { id: 'p', vardiyaTipi: 'gunduz', baslangic: at('10T10:30'), bitis: at('10T22:30'), planlananBitis: at('10T22:30') },
  ];
  const list = dailyShiftOptions(buildLegacyShiftWindows(time, definitions, 5), stored, time);
  assert.deepEqual(list.slice(0, 3).map(shift => [shift.id, ...label(shift)]), [
    ['d', '11.04.2026 07:30–19:30', true], ['n', '10.04.2026 19:30–11.04.2026 07:30', false],
    ['p', '10.04.2026 07:30–19:30', false],
  ]);
  assert.equal(list.length, 5);
});

test('repo model ve tanımlı vardiyaları makine bazında ayırır, açık kaydı kaybetmez', async () => {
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
    listActiveVardiyaTanimlari: () => [{ ad: 'Gece', vardiyaTipi: 'gece', baslangicSaati: '22:00', bitisSaati: '06:00' }],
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

test('yeni vardiya seçilince giriş payındaki gece kaydı kapanır, aynı vardiyaya ikinci kayıt açılmaz', async () => {
  const time = at('11T08:00');
  const [current] = dailyShiftOptions(buildLegacyShiftWindows(time, definitions, 5), [], time);
  const materialize = (existing, open) => {
    const log = [];
    const tx = {
      select() { return this; }, from() { return this; }, where() { return this; }, orderBy() { return this; },
      limit: async () => existing,
      update: () => ({ set: values => ({ where: async () => log.push(['kapandı', values.bitis.toISOString()]) }) }),
      insert: () => ({ values: async row => log.push(['açıldı', row.vardiya_tipi, row.baslangic.toISOString()]) }),
    };
    const noop = () => {};
    const { materializeVirtualShift } = load(section(repo, 'function parseClockToMinutes', 'async function listActiveVardiyaTanimlari')
      + section(repo, 'const VIRTUAL_SHIFT_PREFIX', '/**\n * Consumes raw materials'), 'materializeVirtualShift', {
      vardiyaKayitlari: {}, and: noop, eq: noop, gte: noop, lt: noop, desc: noop, randomUUID: () => 'yeni',
      listActiveVardiyaTanimlari: async () => definitions, closeExpiredOpenShiftForMachine: async () => open,
    });
    return materializeVirtualShift(tx, 'makine', current.id, time, null).then(id => ({ id, log }));
  };
  const openNight = { id: 'gece', vardiya_tipi: 'gece', baslangic: at('10T19:30') };
  assert.deepEqual(await materialize([], openNight), {
    id: 'yeni', log: [['kapandı', at('11T07:30').toISOString()], ['açıldı', 'gunduz', at('11T07:30').toISOString()]],
  });
  assert.deepEqual(await materialize([{ id: 'var' }], null), { id: 'var', log: [] });
  await assert.rejects(materialize([], { id: 'x', vardiya_tipi: 'gunduz', baslangic: at('11T07:30') }), /vardiya_saati_gecersiz/);
});
