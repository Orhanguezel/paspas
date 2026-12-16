import type { RowDataPacket } from 'mysql2';
import { pool } from '@/db/client';

const islemAdlari: Record<string, string> = {
  not_ac: 'Yazılımcı notu oluşturma',
  not_yorum: 'Yazılımcı notuna yorum ekleme',
  not_durum: 'Yazılımcı notunun durumunu değiştirme',
  tema_kaydet: 'Panel temasını kaydetme',
  tema_geri_al: 'Panel temasını geri yükleme',
  panel_sayfa_taslak: 'Özel ERP sayfası taslağını kaydetme',
  teklif_kurali_guncelle: 'Teklif kurallarını veya maliyetleri güncelleme',
  crm_research: 'CRM bilgi araştırması',
  crm_identity: 'CRM firma kimliği önizlemesi',
  crm_finding: 'CRM kaynaklı bulgu önizlemesi',
  crm_reconciliation: 'CRM kaynak uzlaştırma önizlemesi',
  crm_import: 'CRM Excel/CSV aday aktarımı',
};

export async function kaydetOnaySonucu(id: string, sonuc: 'yapildi' | 'basarisiz') {
  await pool.query('UPDATE promats_mcp_onay SET sonuc=?, sonuc_at=NOW(3) WHERE id=?', [sonuc, id]);
}

export async function mcpIslemGecmisi(userId: string, hepsi: boolean) {
  type GecmisRow = RowDataPacket & {
    id: string; islem: string; user_id: string; sahip: string | null; baglanti: string | null;
    created_at: Date; kullanildi_at: Date | null; son_kullanma: Date | null; sonuc_at: Date | null; durum: string; ozet: string | null;
  };
  const [rows] = await pool.query<GecmisRow[]>(
    `SELECT * FROM (
       SELECT a.id, a.islem, a.user_id, u.full_name AS sahip, j.ad AS baglanti, a.created_at,
         a.kullanildi_at, a.son_kullanma, a.sonuc_at,
         COALESCE(a.sonuc, CASE WHEN a.kullanildi_at IS NOT NULL THEN 'sonuc_yok'
           WHEN a.son_kullanma <= NOW(3) THEN 'onaylanmadi' ELSE 'bekliyor' END) AS durum,
         CASE a.islem WHEN 'not_ac' THEN LEFT(a.govde->>'$.subject', 255)
           WHEN 'panel_sayfa_taslak' THEN LEFT(a.govde->>'$.content.title', 255) END AS ozet
       FROM promats_mcp_onay a JOIN promats_mcp_jeton j ON j.id=a.jeton_id
       LEFT JOIN users u ON u.id=a.user_id
       ${hepsi ? '' : 'WHERE a.user_id=?'}
       UNION ALL
       SELECT c.id, CONCAT('crm_', c.kind), c.actor_id, u.full_name, t.ad, c.created_at,
         c.applied_at, NULL, CASE WHEN c.status='error' THEN c.updated_at ELSE c.applied_at END,
         CASE c.status WHEN 'applied' THEN 'yapildi' WHEN 'error' THEN 'basarisiz'
           WHEN 'queued' THEN 'suruyor' WHEN 'running' THEN 'suruyor' ELSE 'bekliyor' END,
         CASE c.kind WHEN 'research' THEN c.label END
       FROM crm_research_jobs c LEFT JOIN users u ON u.id=c.actor_id
       LEFT JOIN promats_mcp_jeton t ON t.id=c.input_json->>'$.mcpConnectionId' AND t.user_id=c.actor_id
       WHERE (c.input_json->>'$.origin'='assistant' OR c.input_json->>'$.mcpConnectionId' IS NOT NULL)
       ${hepsi ? '' : 'AND c.actor_id=?'}
     ) islemler ORDER BY created_at DESC, id DESC LIMIT 100`, hepsi ? [] : [userId, userId],
  );
  return rows.map((row) => ({
    id: row.id, islem: row.islem, baslik: islemAdlari[row.islem] ?? row.islem,
    sahip: row.sahip, baglanti: row.baglanti, durum: row.durum, userId: row.user_id, ozet: row.ozet,
    createdAt: row.created_at, kullanildiAt: row.kullanildi_at, sonKullanma: row.son_kullanma, sonucAt: row.sonuc_at,
  }));
}
