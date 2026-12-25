import assert from 'node:assert/strict';
import { test } from 'node:test';
import { replies, threads } from './not-hatti.mjs';

const desk = 'cbb8454c-c1be-4f69-8b01-8ae638c09958';
const row = (ileti, more = {}) => ({ id: 'n', baslik: 'Liste', sayfa: '/uretim', durum: 'open', gorev: 'g', ileti, tur: 'report', metin: ileti, yazar: 'k', ad: 'Kişi', etkin: 1, yonetici: 0, ek: 0, zaman: 1798200000, yas: 5, ...more });
const answer = row('b', { yazar: desk, tur: 'answer', yonetici: 1 });

test('yeni not koordinatörün görevini, yanıtın ardından da aynı görevi taşır', () => {
  for (const rows of [[row('a')], [row('a'), answer]]) {
    const [note] = threads(rows);
    assert.equal(note.koordinator, 'bekliyor'); assert.equal(note.gorev, 'g');
  }
  assert.deepEqual(threads([row('a'), answer])[0].iletiler.map((m) => m.kim), ['kişi', 'ofis']);
});
test('sonraki ileti ve ofise gitmemiş not doğrudan yazılımcıyadır', () => {
  assert.equal(threads([row('a'), answer, row('c', { tur: 'comment' })])[0].koordinator, null);
  assert.equal(threads([row('a', { gorev: null })])[0].koordinator, null);
});
test('yazılımcı, bakım hesabı ve yönetici ayrılır', () => {
  const [note] = threads([row('a', { yonetici: 1 }), row('b', { yazar: desk, tur: 'solution' }), row('c', { yazar: 'y' })], ['y']);
  assert.deepEqual(note.iletiler.map((m) => [m.kim, m.bakim]), [['yönetici', false], ['yazılımcı', true], ['yazılımcı', false]]);
  assert.equal(note.iletiler[0].zaman, new Date(1798200000000).toISOString());
});
test('her yanıt türü yalnız kendi durumlarıyla yazılır', () => {
  assert.deepEqual(replies, { comment: ['resolved', 'in_review'], question: ['needs_info'], solution: ['in_review'] });
});
