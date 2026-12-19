import { expect, test } from 'bun:test';

import { granulIhtiyacOzeti, kgCarpani } from '../ekstruzyon-hesap';

test('621b2520 | allocate once in plan order and include the remaining demand', () => {
  const jobs = [
    { emirNo: 'B', tarih: null, siraZamani: null, kg: 80 },
    { emirNo: 'A', tarih: '2026-01-02', siraZamani: '2026-01-02', kg: 300 },
  ];
  expect(granulIhtiyacOzeti(jobs, 80)).toMatchObject({
    toplamIhtiyacKg: 380, netAcikKg: 300, ilkAcik: { emirNo: 'A', acikKg: 220 },
  });
  expect(granulIhtiyacOzeti(jobs, 310).ilkAcik).toMatchObject({ emirNo: 'B', acikKg: 70 });
  expect(granulIhtiyacOzeti(jobs, 400)).toMatchObject({ ilkAcik: null, netAcikKg: 0 });
  expect(kgCarpani('gr')).toBe(0.001);
  expect(kgCarpani('çuval')).toBeNull();
});
