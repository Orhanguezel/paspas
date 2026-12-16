import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const path = '../../../../../admin_panel/src/app/(main)/admin/operator/_components/vardiya-secici.tsx';
const source = readFileSync(new URL(path, import.meta.url), 'utf8');
const start = source.indexOf('export function resolveDailyShift');
const end = source.indexOf('export function VardiyaSecici', start);
assert.ok(start >= 0 && end > start);
const code = stripTypeScriptTypes(source.slice(start, end).replace(/^export /, ''));
const resolve = Function(code + '\nreturn resolveDailyShift;')();

const shift = { vardiyaTipi: 'gece', baslangic: '2026-04-10T22:00:00+03:00', bitis: null };
const virtual = { ...shift, id: 'virtual:gece:' + Date.parse(shift.baslangic) };
const saved = { ...shift, id: 'real' };
const invalid = [shift, ...[null, '', '  ', 12, false, {}].map(id => ({ ...shift, id })), null, undefined];

test('eksik veya geçersiz seçim kendi kopyasıyla bile eşleşmez', () => {
  for (const selected of invalid) {
    assert.equal(resolve([saved, selected], selected), undefined);
  }
});

test('eksik liste ve geçersiz adaylar sanal vardiyaya karşılık gelmez', () => {
  for (const options of [[...invalid], [], null, undefined]) {
    assert.equal(resolve(options, virtual), undefined);
  }
  assert.equal(resolve([...invalid, saved], virtual), saved);
});

test('tam kimlik önceliklidir ve gerçek seçim başka kimliğe geçmez', () => {
  const refreshed = { ...virtual };
  assert.equal(resolve([saved, refreshed], virtual), refreshed);
  assert.equal(resolve([saved], { ...saved }), saved);
  assert.equal(resolve([saved], { ...saved, id: 'other' }), undefined);
});

test('sanal seçim yalnız aynı tip ve başlangıç anındaki gerçek kayda geçer', () => {
  const others = [
    { ...virtual, id: 'virtual:other' },
    { ...saved, vardiyaTipi: 'gunduz' },
    { ...saved, baslangic: '2026-04-10T19:01:00Z' },
  ];
  const matching = { ...saved, baslangic: '2026-04-10T19:00:00Z' };
  assert.equal(resolve(others, virtual), undefined);
  assert.equal(resolve([...others, matching], virtual), matching);
});
