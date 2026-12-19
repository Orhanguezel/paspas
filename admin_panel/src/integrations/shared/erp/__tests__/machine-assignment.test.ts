import { expect, it } from 'vitest';

import { selectAssembly } from '@/app/(main)/admin/is-yukler/_components/assembly-selection';
import { operationAmounts } from '@/lib/erp/operation-amounts';
import { normalizeIsYuku } from '../is_yukler.types';
import { normalizeAtanmamisOperasyon } from '../makine_havuzu.types';

it('92138a92 | atama operasyon birimini korur, adet sayısı mamul takımı ile karışmaz', () => {
  const operation = { planlananMiktar: 20, operasyonBirim: 'adet', assemblyContext: { key: 'A', side: 'sol' } };
  const pending = normalizeAtanmamisOperasyon(operation);
  const job = normalizeIsYuku({
    ...operation, birim: 'takım', uretilenMiktar: 4, miktarHesabi: { hesaplanabilir: true, uretilenBaski: 8 },
  });
  expect(pending.operasyonBirim).toBe('adet');
  expect(pending.assemblyContext).toEqual(job.assemblyContext);
  expect(operationAmounts(job)).toEqual({ birim: 'adet', planlananMiktar: 20, uretilenMiktar: 8 });
  expect(operationAmounts({ ...job, operasyonBirim: 'takim' })).toEqual({ birim: 'takım', planlananMiktar: 20, uretilenMiktar: 4 });
});

it('92138a92 | sadece açıkça seçilen çiftin montajını değiştirir, geçmiş ve belirsiz eş korunur', () => {
  const base = { unassigned: true, locked: false, produced: 0 };
  const right = { ...base, id: 'r', assembly: false, assemblyContext: { key: 'A', side: 'sag' as const } };
  const left = { ...base, id: 'l', assembly: true, assemblyContext: { key: 'A', side: 'sol' as const } };
  const other = { ...left, id: 'x', assemblyContext: { key: 'B', side: 'sol' as const } };
  const cards = [right, left, other];
  const change = selectAssembly(cards, [], right, true);
  expect(change).toEqual([
    { id: 'r', unassigned: true, enabled: true },
    { id: 'l', unassigned: true, enabled: false },
  ]);
  expect(selectAssembly(cards, change, left, true)).toEqual([]);
  expect(selectAssembly([right, other], [], right, true)).toEqual([]);
  expect(selectAssembly([right, { ...left, produced: 1 }], [], right, true)).toEqual([]);
  expect(selectAssembly([right, { ...left, locked: true }], [], right, true)).toEqual([]);
});
