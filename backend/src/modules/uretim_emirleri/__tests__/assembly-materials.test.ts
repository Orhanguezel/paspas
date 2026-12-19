import { expect, test } from 'bun:test';
import { assemblyShortages, recipeComponents, remainingSets } from '../assembly-materials';

const part = {
  urun_id: 'p', miktar: '2', ad: 'Parça', kategori: 'operasyonel_ym', birim: 'adet', stok: 4, stokTakipAktif: 1,
};
const box = { ...part, urun_id: 'b', ad: 'Kutu', kategori: 'yarimamul', stok: 0 };

test('tekrarlanan parça satırları reçete hedefine göre birleştirilir', () => {
  expect(recipeComponents([part, part, box], 2).map(row => row.ratio)).toEqual([2, 1]);
  expect(() => recipeComponents([part], 0)).toThrow('montaj_recete_orani_gecersiz');
  expect(() => recipeComponents([{ ...part, miktar: '-1' }], 1)).toThrow();
});

test('önceki girişler düşülür, ters kayıttan sonra yalnız eksik takım üretilir', () => {
  expect(remainingSets(12, 12)).toBe(0);
  expect(remainingSets(12, 12 - 3)).toBe(3);
  expect(remainingSets(12, 14)).toBe(0);
  expect(() => remainingSets(12, -1)).toThrow('montaj_gecmisi_tutarsiz');
});

test('kalan takım için montaj ve ambalaj ayrı, takipsiz kalemler hariç', () => {
  const ignored = { ...part, urun_id: 'ignored', stokTakipAktif: 0, stok: 0 };
  const alerts = assemblyShortages([part, part, box, ignored], 2, 'p', 12, 2);
  expect(alerts.map(row => [row.stage, row.gerekliMiktar, row.eksikMiktar]))
    .toEqual([['Montaj', 8, 4], ['Paketleme', 4, 4]]);
  expect(assemblyShortages([part, part, box], 2, 'p', 12, 6)).toEqual([]);
});

test('eski reçetede tek yarı mamul montaj girdisidir', () => {
  expect(assemblyShortages([box], 2, 'b', 5, 1)[0]?.stage).toBe('Montaj');
});
