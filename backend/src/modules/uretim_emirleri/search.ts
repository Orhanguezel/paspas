import { like, or, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';

import { musteriler } from '@/modules/musteriler/schema';
import { satisSiparisleri, siparisKalemleri } from '@/modules/satis_siparisleri/schema';
import { urunler } from '@/modules/urunler/schema';
import { uretimEmirleri, uretimEmriSiparisKalemleri } from './schema';

/** Liste araması: emir no, ürün/mamul adı veya kodu ve müşteri adı. */
export function emirAramaKosulu(q: string): SQL {
  const desen = `%${q}%`;
  return or(
    like(uretimEmirleri.emir_no, desen),
    like(uretimEmirleri.musteri_ozet, desen),
    sql`EXISTS (SELECT 1 FROM ${urunler}
      WHERE ${urunler.id} IN (${uretimEmirleri.urun_id}, ${uretimEmirleri.mamul_urun_id})
      AND (${urunler.ad} LIKE ${desen} OR ${urunler.kod} LIKE ${desen}))`,
    sql`EXISTS (SELECT 1 FROM ${uretimEmriSiparisKalemleri}
      INNER JOIN ${siparisKalemleri} ON ${siparisKalemleri.id} = ${uretimEmriSiparisKalemleri.siparis_kalem_id}
      INNER JOIN ${satisSiparisleri} ON ${satisSiparisleri.id} = ${siparisKalemleri.siparis_id}
      INNER JOIN ${musteriler} ON ${musteriler.id} = ${satisSiparisleri.musteri_id}
      WHERE ${uretimEmriSiparisKalemleri.uretim_emri_id} = ${uretimEmirleri.id} AND ${musteriler.ad} LIKE ${desen})`,
  ) as SQL;
}
