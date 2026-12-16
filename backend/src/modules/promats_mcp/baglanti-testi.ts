import { createHash } from 'node:crypto';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { pool } from '@/db/client';

export function katalogOzeti(tools: Tool[]) {
  const sorted = [...tools].sort((a, b) => a.name.localeCompare(b.name, 'en'));
  return {
    surum: createHash('sha256').update(JSON.stringify(sorted)).digest('hex'),
    aracSayisi: sorted.length,
    araclar: sorted.map(({ name, title }) => ({ ad: name, baslik: title ?? name })),
  };
}

export async function istemciKatalogKaydet(id: string, tools: Tool[]) {
  const { surum, aracSayisi } = katalogOzeti(tools);
  await pool.query(
    `INSERT INTO promats_mcp_baglanti_testi (jeton_id, katalog_surumu, arac_sayisi, katalog_at)
     VALUES (?, ?, ?, NOW(3)) AS yeni
     ON DUPLICATE KEY UPDATE katalog_surumu=yeni.katalog_surumu, arac_sayisi=yeni.arac_sayisi, katalog_at=yeni.katalog_at`,
    [id, surum, aracSayisi],
  );
}

export async function sohbetTestiKaydet(id: string) {
  await pool.query(
    `INSERT INTO promats_mcp_baglanti_testi (jeton_id, test_at) VALUES (?, NOW(3)) AS yeni
     ON DUPLICATE KEY UPDATE test_at=yeni.test_at`, [id],
  );
}
