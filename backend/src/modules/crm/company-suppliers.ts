import { randomUUID } from 'node:crypto';
import type { RowDataPacket } from 'mysql2';
import { z } from 'zod';
import { pool } from '@/db/client';

export const companySupplierSchema = z.object({
  supplierName: z.string().trim().min(1).max(160),
  country: z.string().trim().min(1).max(80),
  product: z.string().trim().min(1).max(180),
  importConfirmed: z.boolean(),
  sourceLabel: z.string().trim().max(255).nullable(),
  observedAt: z.string().date().nullable(),
});

export async function saveCompanySupplier(
  companyId: string,
  supplierId: string | null,
  body: z.infer<typeof companySupplierSchema>,
) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[company]] = await connection.execute<RowDataPacket[]>(
      'SELECT id FROM musteriler WHERE id=? AND tur=? FOR UPDATE', [companyId, 'musteri'],
    );
    if (!company) throw new Error('firma_bulunamadi');
    const id = supplierId ?? randomUUID();
    const fields = [body.supplierName, body.country, body.product, Number(body.importConfirmed), body.sourceLabel, body.observedAt];
    let before = null;
    if (supplierId) {
      const [[supplier]] = await connection.execute<RowDataPacket[]>(
        'SELECT * FROM crm_company_suppliers WHERE id=? AND customer_id=? FOR UPDATE', [id, companyId],
      );
      if (!supplier) throw new Error('tedarikci_bulunamadi');
      before = supplier;
      await connection.execute(
        'UPDATE crm_company_suppliers SET supplier_name=?, country=?, product=?, import_confirmed=?, source_label=?, observed_at=? WHERE id=? AND customer_id=?',
        [...fields, id, companyId],
      );
    } else {
      await connection.execute(
        'INSERT INTO crm_company_suppliers (id,customer_id,supplier_name,country,product,import_confirmed,source_label,observed_at) VALUES (?,?,?,?,?,?,?,?)',
        [id, companyId, ...fields],
      );
    }
    const [[after]] = await connection.execute<RowDataPacket[]>(
      'SELECT * FROM crm_company_suppliers WHERE id=? AND customer_id=?', [id, companyId],
    );
    await connection.commit();
    return { before, after };
  } catch (error) {
    await connection.rollback();
    if ((error as { code?: string }).code === 'ER_DUP_ENTRY') throw new Error('tedarikci_urun_zaten_kayitli');
    throw error;
  } finally {
    connection.release();
  }
}
