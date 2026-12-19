import { describe, it } from 'vitest';
import { deepStrictEqual, strictEqual } from 'node:assert';
import { aktifGranuluOneAl, uretimToplamiKg } from '../ekstruzyon-gorunum';

describe('Ekstrüzyon görünümü', () => {
  it('aktif granülü öne alır ve API ihtiyaç sırasını korur', () => {
    const oneriler = Object.freeze([{ id: 'acil' }, { id: 'sonraki' }, { id: 'secilen' }]);
    deepStrictEqual(aktifGranuluOneAl(oneriler, 'secilen').map(({ id }) => id), ['secilen', 'acil', 'sonraki']);
    deepStrictEqual(oneriler.map(({ id }) => id), ['acil', 'sonraki', 'secilen']);
    strictEqual(aktifGranuluOneAl(oneriler), oneriler);
    strictEqual(aktifGranuluOneAl(oneriler, 'pasif-granul'), oneriler);
  });

  it('geçerli formül toplamını stok hassasiyetinde hesaplar', () => {
    strictEqual(uretimToplamiKg(2, 119.10), 238.20);
    strictEqual(uretimToplamiKg(3, 0.0007), 0.0021);
    strictEqual(uretimToplamiKg(2, null), null);
    strictEqual(uretimToplamiKg(0, 119.10), null);
    strictEqual(uretimToplamiKg(1.5, 119.10), null);
    strictEqual(uretimToplamiKg(100_000_000, 0.0001), null);
    strictEqual(uretimToplamiKg(2, 50_000_000), null);
  });
});
