import { char, datetime, decimal, index, int, mysqlTable } from 'drizzle-orm/mysql-core';

export const ekstruzyonUretimleri = mysqlTable('ekstruzyon_uretimleri', {
  id: char('id', { length: 36 }).notNull().primaryKey(),
  makine_id: char('makine_id', { length: 36 }).notNull(),
  granul_id: char('granul_id', { length: 36 }).notNull(),
  baslatan_user_id: char('baslatan_user_id', { length: 36 }),
  bitiren_user_id: char('bitiren_user_id', { length: 36 }),
  baslangic: datetime('baslangic').notNull(),
  bitis: datetime('bitis'),
  recete_id: char('recete_id', { length: 36 }),
  formul_sayisi: int('formul_sayisi', { unsigned: true }),
  formul_kg: decimal('formul_kg', { precision: 12, scale: 4 }),
  toplam_kg: decimal('toplam_kg', { precision: 12, scale: 4 }),
  stok_hareket_id: char('stok_hareket_id', { length: 36 }),
}, (table) => ({
  makineBitis: index('ekstruzyon_makine_bitis').on(table.makine_id, table.bitis),
}));

export type EkstruzyonUretimRow = typeof ekstruzyonUretimleri.$inferSelect;
