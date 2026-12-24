import { expect, test } from 'bun:test';
import { isLoopbackHost } from './loopback';

test('anahtar izni yalnız aynı makinedeki veritabanına verilir', () => {
  for (const host of ['127.0.0.1', 'localhost', '::1']) expect(isLoopbackHost(host)).toBe(true);
  for (const host of ['10.0.0.5', 'db.example.com', '127.0.0.1.example.com', '', undefined]) expect(isLoopbackHost(host)).toBe(false);
});
