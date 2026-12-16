import { randomUUID } from 'node:crypto';
import type { RowDataPacket } from 'mysql2';
import { pool } from '@/db/client';
import { internationalPhone, whatsappNumber } from './whatsapp';

type Row = RowDataPacket & Record<string, unknown>;

export async function listCompanyResearch(search = '') {
  const query = search.trim();
  const [rows] = await pool.execute<Row[]>(`SELECT r.id,r.customer_id,r.finding,r.information_type,r.source_url,r.source_label,r.observed_at,r.verification_status,r.created_at,m.ad company_name,m.kod company_code
    FROM crm_company_research r JOIN musteriler m ON m.id=r.customer_id
    WHERE (?='' OR m.ad LIKE CONCAT('%',?,'%') OR r.finding LIKE CONCAT('%',?,'%'))
    ORDER BY r.created_at DESC,r.id DESC LIMIT 200`, [query,query,query]);
  return rows;
}

export async function getCompanyDesk(customerId: string) {
  const [[company], [profile], [contacts], [research], [products], [activities], [suppliers]] = await Promise.all([
    pool.execute<Row[]>('SELECT id, ad, kod, musteri_durumu, telefon FROM musteriler WHERE id=? AND tur=?', [customerId, 'musteri']),
    pool.execute<Row[]>('SELECT * FROM crm_company_profiles WHERE customer_id=?', [customerId]),
    pool.execute<Row[]>('SELECT * FROM crm_company_contacts WHERE customer_id=? ORDER BY created_at, id', [customerId]),
    pool.execute<Row[]>('SELECT * FROM crm_company_research WHERE customer_id=? ORDER BY created_at DESC, id DESC', [customerId]),
    pool.execute<Row[]>('SELECT * FROM crm_company_product_interest WHERE customer_id=? ORDER BY FIELD(product_group,\'PROMATS\',\'MEFATECH\',\'WOGEN\')', [customerId]),
    pool.execute<Row[]>(`
      SELECT a.id,a.type,a.subject,a.body,a.result,a.done,a.task_resolution,a.done_at,a.planned_start_at,a.due_at,a.created_at,
        x.channel,x.topic,x.occurred_at,x.source_task_id,x.interaction_kind,c.name AS contact_name
      FROM crm_activities a
      LEFT JOIN crm_deals d ON a.ref_type='firsat' AND d.id=a.ref_id
      LEFT JOIN crm_activity_contacts x ON x.activity_id=a.id
      LEFT JOIN crm_company_contacts c ON c.id=x.contact_id AND c.customer_id=COALESCE(d.musteri_id,a.ref_id)
      WHERE (a.ref_type='musteri' AND a.ref_id=?) OR d.musteri_id=?
      ORDER BY COALESCE(x.occurred_at,a.created_at) DESC,a.id DESC
    `, [customerId, customerId]),
    pool.execute<Row[]>(
      'SELECT * FROM crm_company_suppliers WHERE customer_id=? ORDER BY supplier_name,country,product,id', [customerId],
    ),
  ]);
  if (!company[0]) return null;
  return { company: company[0], profile: profile[0] ?? null, contacts, research, products, activities, suppliers };
}

export async function saveCompanyProfile(customerId: string, body: {
  buyerType?: string | null; companyNote?: string | null; companySummary?: string | null;
}) {
  const [[company]] = await pool.execute<Row[]>('SELECT id FROM musteriler WHERE id=? AND tur=?', [customerId, 'musteri']);
  if (!company) return null;
  await pool.execute(`INSERT INTO crm_company_profiles (customer_id,buyer_type,company_note,company_summary) VALUES (?,?,?,?)
    ON DUPLICATE KEY UPDATE
      buyer_type=IF(?,VALUES(buyer_type),buyer_type),
      company_note=IF(?,VALUES(company_note),company_note),
      company_summary=IF(?,VALUES(company_summary),company_summary)`, [
    customerId, body.buyerType ?? null, body.companyNote ?? null, body.companySummary ?? null,
    body.buyerType !== undefined, body.companyNote !== undefined, body.companySummary !== undefined,
  ]);
  const [[profile]] = await pool.execute<Row[]>('SELECT * FROM crm_company_profiles WHERE customer_id=?', [customerId]);
  return profile ?? null;
}

type ContactInput = {
  name: string; title?: string | null; email?: string | null; phone?: string | null;
  linkedinUrl?: string | null; note?: string | null;
  whatsappEnabled?: boolean | null; whatsappPhone?: string | null;
};

function contactWhatsapp(phone: string | null, enabled: boolean | null, alternate: string | null) {
  const normalized = alternate ? internationalPhone(alternate) : null;
  if ((alternate && !normalized) || (enabled && !whatsappNumber(phone, normalized))) {
    throw new Error('gecersiz_whatsapp_numarasi');
  }
  return { enabled: enabled === null ? null : Number(enabled), alternate: normalized };
}

export async function addCompanyContact(customerId: string, body: ContactInput) {
  const [companies] = await pool.execute<Row[]>('SELECT id FROM musteriler WHERE id=? AND tur=?', [customerId, 'musteri']);
  if (!companies.length) return null;
  const id = randomUUID();
  const whatsapp = contactWhatsapp(body.phone ?? null, body.whatsappEnabled ?? null, body.whatsappPhone ?? null);
  await pool.execute(`
    INSERT INTO crm_company_contacts (id,customer_id,name,title,email,phone,linkedin_url,note,whatsapp_enabled,whatsapp_phone)
    VALUES (?,?,?,?,?,?,?,?,?,?)
  `, [id, customerId, body.name, body.title ?? null, body.email ?? null, body.phone ?? null,
    body.linkedinUrl ?? null, body.note ?? null, whatsapp.enabled, whatsapp.alternate]);
  const [rows] = await pool.execute<Row[]>('SELECT * FROM crm_company_contacts WHERE id=?', [id]);
  return rows[0];
}

export async function editCompanyContact(customerId: string, contactId: string, body: Partial<ContactInput>) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[before]] = await connection.execute<Row[]>(
      'SELECT * FROM crm_company_contacts WHERE id=? AND customer_id=? FOR UPDATE', [contactId, customerId],
    );
    if (!before) {
      await connection.rollback();
      return null;
    }
    const phone = body.phone === undefined ? before.phone : body.phone;
    const enabled = body.whatsappEnabled === undefined
      ? before.whatsapp_enabled === null ? null : Number(before.whatsapp_enabled) === 1
      : body.whatsappEnabled;
    const alternate = body.whatsappPhone === undefined ? before.whatsapp_phone : body.whatsappPhone;
    const whatsapp = contactWhatsapp(phone, enabled, alternate);
    await connection.execute(`
      UPDATE crm_company_contacts SET name=?,title=?,email=?,phone=?,linkedin_url=?,note=?,whatsapp_enabled=?,whatsapp_phone=?
      WHERE id=? AND customer_id=?
    `, [body.name ?? before.name, body.title === undefined ? before.title : body.title,
      body.email === undefined ? before.email : body.email, phone,
      body.linkedinUrl === undefined ? before.linkedin_url : body.linkedinUrl,
      body.note === undefined ? before.note : body.note, whatsapp.enabled, whatsapp.alternate, contactId, customerId]);
    const [[after]] = await connection.execute<Row[]>('SELECT * FROM crm_company_contacts WHERE id=? AND customer_id=?', [contactId, customerId]);
    await connection.commit();
    return { before, after };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function saveCompanyWhatsapp(customerId: string, enabled: boolean | null, alternate: string | null) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[company]] = await connection.execute<Row[]>(
      'SELECT telefon FROM musteriler WHERE id=? AND tur=? FOR UPDATE', [customerId, 'musteri'],
    );
    if (!company) {
      await connection.rollback();
      return null;
    }
    const whatsapp = contactWhatsapp(company.telefon, enabled, alternate);
    await connection.execute(`
      INSERT INTO crm_company_profiles (customer_id,whatsapp_enabled,whatsapp_phone) VALUES (?,?,?)
      ON DUPLICATE KEY UPDATE whatsapp_enabled=VALUES(whatsapp_enabled), whatsapp_phone=VALUES(whatsapp_phone)
    `, [customerId, whatsapp.enabled, whatsapp.alternate]);
    await connection.commit();
    return { customer_id: customerId, whatsapp_enabled: whatsapp.enabled, whatsapp_phone: whatsapp.alternate };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function addCompanyResearch(customerId: string, body: { finding: string; informationType: 'research' | 'customer_statement'; sourceUrl?: string | null; sourceLabel?: string | null; observedAt?: string | null; verificationStatus: 'unverified' | 'verified' | 'disputed' }) {
  if (!await getCompanyDesk(customerId)) return null;
  const id = randomUUID();
  await pool.execute('INSERT INTO crm_company_research (id,customer_id,finding,information_type,source_url,source_label,observed_at,verification_status) VALUES (?,?,?,?,?,?,?,?)',
    [id, customerId, body.finding, body.informationType, body.sourceUrl ?? null, body.sourceLabel ?? null, body.observedAt ?? null, body.verificationStatus]);
  const [rows] = await pool.execute<Row[]>('SELECT * FROM crm_company_research WHERE id=?', [id]);
  return rows[0];
}

export async function saveCompanyProduct(customerId: string, body: { productGroup: 'PROMATS' | 'MEFATECH' | 'WOGEN'; interestStatus: 'unknown' | 'possible' | 'confirmed' | 'not_interested'; currentSupplier?: string | null; blocker?: string | null; purchaseTiming?: string | null; evidenceNote?: string | null }) {
  if (!await getCompanyDesk(customerId)) return null;
  const id = randomUUID();
  await pool.execute(`INSERT INTO crm_company_product_interest (id,customer_id,product_group,interest_status,current_supplier,blocker,purchase_timing,evidence_note)
    VALUES (?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE interest_status=VALUES(interest_status),current_supplier=VALUES(current_supplier),blocker=VALUES(blocker),purchase_timing=VALUES(purchase_timing),evidence_note=VALUES(evidence_note)`,
    [id, customerId, body.productGroup, body.interestStatus, body.currentSupplier ?? null, body.blocker ?? null, body.purchaseTiming ?? null, body.evidenceNote ?? null]);
  const [rows] = await pool.execute<Row[]>('SELECT * FROM crm_company_product_interest WHERE customer_id=? AND product_group=?', [customerId, body.productGroup]);
  return rows[0];
}
