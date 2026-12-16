import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

const source = readFileSync(new URL('./machine-display-order.ts', import.meta.url), 'utf8');
const { orderMachineGroups, machineSortName } = await import(
  'data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(source))
);

test('Görünen ada göre sıralar, boş ve aynı adlı grupları korur', () => {
  const groups = Object.freeze(['Ekstrüzyon', 'Pres', 'Enjeksiyon 2', 'Boya', 'Enjeksiyon 1', 'Pres']
    .map((label, id) => Object.freeze({ id, label, items: Object.freeze([]) })));
  const result = orderMachineGroups(groups, group => group.label);
  assert.notEqual(result, groups);
  assert.deepEqual(result.map(group => group.id), [4, 2, 1, 3, 5, 0]);
  result.forEach(group => assert.equal(group, groups[group.id]));
});

test('Türkçe ve ASCII harfleri, farklı boşluk ve tireleri tanır', () => {
  const labels = ['EKSTRUZYON', 'Kesim', 'ENJEKSIYON-2', '  ENJEKSİYON  –  1 ', 'Ekstru\u0308zyon'];
  assert.deepEqual(orderMachineGroups(labels, label => label),
    [labels[3], labels[2], labels[1], labels[0], labels[4]]);
});

test('10 ve 20 normal makineler arasında giriş sırasını korur', () => {
  const labels = ['Zımba', 'Enjeksiyon 10', 'Enjeksiyon-20', 'Enjeksiyon 2', 'Enjeksiyon 1', 'A'];
  assert.deepEqual(orderMachineGroups(labels, label => label),
    [labels[4], labels[3], labels[0], labels[1], labels[2], labels[5]]);
});

test('makine adı teknik tanımsa kodu kullanır', () => {
  const groups = [['Ekstrüzyon','Hat 1'],['ZNC','Hat 2'],['Enjeksiyon 2','900 T (ARKA)'],['Enjeksiyon 1','900 T (ÖN)']];
  assert.deepEqual(orderMachineGroups(groups, ([code, name]) => machineSortName(code, name)).map(([code])=>code),
    ['Enjeksiyon 1','Enjeksiyon 2','ZNC','Ekstrüzyon']);
});
