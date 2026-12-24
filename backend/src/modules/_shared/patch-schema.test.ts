import { expect, test } from 'bun:test';
import { z } from 'zod';
import { patchOf } from './patch-schema';

test('kısmi güncelleme gönderilmeyen alanı varsayılanla doldurmaz', () => {
  const schema = patchOf(z.object({ name: z.string().min(1), currency: z.enum(['TRY', 'USD']).default('USD') }).strict());
  expect(schema.parse({})).toEqual({});
  expect(schema.parse({ name: 'A' })).toEqual({ name: 'A' });
  expect(schema.safeParse({ currency: 'XXX' }).success).toBe(false);
});

test('dönüşümden önceki varsayılan ve kural kısmi güncellemede de doğru çalışır', () => {
  const schema = patchOf(z.object({
    ids: z.array(z.string()).default([]).transform((list) => list.map((id) => ({ id }))),
    note: z.string().default('yok').refine((value) => value !== 'yasak'),
  }));
  expect(schema.parse({})).toEqual({});
  expect(schema.parse({ ids: ['a'] })).toEqual({ ids: [{ id: 'a' }] });
  expect(schema.safeParse({ note: 'yasak' }).success).toBe(false);
});
