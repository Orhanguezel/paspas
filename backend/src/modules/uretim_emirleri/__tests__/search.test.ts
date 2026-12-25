import { expect, it } from 'bun:test';
import { MySqlDialect } from 'drizzle-orm/mysql-core';
import { emirAramaKosulu } from '../search';

it('liste araması emir no ile birlikte ürün ve müşteri adında da arar', () => {
  const { sql, params } = new MySqlDialect().sqlToQuery(emirAramaKosulu('Kurgusal'));
  expect(sql).toContain('`uretim_emirleri`.`emir_no` like ?');
  expect(sql).toContain('`uretim_emirleri`.`musteri_ozet` like ?');
  expect(sql).toContain('`urunler`.`ad` LIKE ?');
  expect(sql).toContain('`urunler`.`kod` LIKE ?');
  expect(sql).toContain('`musteriler`.`ad` LIKE ?');
  expect(params.every((value) => value === '%Kurgusal%')).toBe(true);
});
