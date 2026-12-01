import { randomUUID } from 'node:crypto';

import { and, eq, inArray, ne, sql } from 'drizzle-orm';

import { db } from '@/db/client';
import type { MySql2Database } from 'drizzle-orm/mysql2';
import { hareketler } from '@/modules/hareketler/schema';
import { receteler, receteKalemleri } from '@/modules/receteler/schema';
import { urunler, hammaddeRezervasyonlari } from '@/modules/urunler/schema';

type TxOrDb = MySql2Database<any> | Parameters<Parameters<typeof db.transaction>[0]>[0];

type RezervasyonKalem = {
  urunId: string;
  miktar: number;
};

export type ReceteIhtiyacKalemi = {
  urunId: string;
  miktar: number | string | null;
  fireOrani: number | string | null;
};

export type StokAkisState = {
  stok: number;
  rezerveStok: number;
  stokTakipAktif: boolean;
};

export type HammaddeUyari = {
  urunId: string;
  urunAd: string;
  urunKod: string;
  gerekliMiktar: number;
  mevcutStok: number;
  eksikMiktar: number;
};

export function calculateReceteIhtiyaclari(
  kalemler: ReceteIhtiyacKalemi[],
  hedefMiktar: number,
  planlananMiktar: number,
): RezervasyonKalem[] {
  const carpan = planlananMiktar / (hedefMiktar || 1);
  return kalemler.map((kalem) => {
    const baseMiktar = Number(kalem.miktar ?? 0) * carpan;
    const fireOrani = Number(kalem.fireOrani ?? 0);
    const rawMiktar = baseMiktar * (1 + fireOrani / 100);
    return {
      urunId: kalem.urunId,
      miktar: Math.ceil(rawMiktar),
    };
  });
}

export function previewRezervasyonSonrasi(state: StokAkisState, miktar: number): StokAkisState {
  if (!state.stokTakipAktif) return { ...state };
  return {
    ...state,
    rezerveStok: state.rezerveStok + miktar,
  };
}

export function previewStokDusSonrasi(state: StokAkisState, miktar: number): StokAkisState {
  if (!state.stokTakipAktif) return { ...state };
  return {
    ...state,
    stok: state.stok - miktar,
    rezerveStok: Math.max(state.rezerveStok - miktar, 0),
  };
}

export function previewStokGeriAlSonrasi(state: StokAkisState, miktar: number): StokAkisState {
  if (!state.stokTakipAktif) return { ...state };
  return {
    ...state,
    stok: state.stok + miktar,
    rezerveStok: state.rezerveStok + miktar,
  };
}

/**
 * Reçeteden hammadde ihtiyaçlarını hesaplar.
 * gerekenMiktar = (planlananMiktar / hedefMiktar) × kalemMiktar × (1 + fireOrani/100)
 */
async function getReceteIhtiyaclari(
  receteId: string,
  planlananMiktar: number,
  conn: TxOrDb = db,
): Promise<RezervasyonKalem[]> {
  const [recete] = await conn
    .select({ hedefMiktar: receteler.hedef_miktar })
    .from(receteler)
    .where(eq(receteler.id, receteId))
    .limit(1);

  if (!recete) return [];

  const hedefMiktar = Number(recete.hedefMiktar ?? 1);

  const kalemRows = await conn
    .select({
      urunId: receteKalemleri.urun_id,
      miktar: receteKalemleri.miktar,
      fireOrani: receteKalemleri.fire_orani,
    })
    .from(receteKalemleri)
    .innerJoin(urunler, eq(receteKalemleri.urun_id, urunler.id))
    .where(and(eq(receteKalemleri.recete_id, receteId), ne(urunler.kategori, 'operasyonel_ym')));

  return calculateReceteIhtiyaclari(kalemRows, hedefMiktar, planlananMiktar);
}

/**
 * Üretim emri oluşturulduğunda hammaddeleri rezerve eder.
 * - urunler.rezerve_stok artırılır
 * - hammadde_rezervasyonlari tablosuna kayıt eklenir
 * - Stok yetersizse uyarı listesi döner (rezervasyon yine yapılır)
 */
export async function rezerveHammaddeler(
  uretimEmriId: string,
  receteId: string | undefined,
  planlananMiktar: number,
  conn?: TxOrDb,
): Promise<HammaddeUyari[]> {
  if (!receteId) return [];

  const activeConn = conn ?? db;
  const ihtiyaclar = await getReceteIhtiyaclari(receteId, planlananMiktar, activeConn);
  if (ihtiyaclar.length === 0) return [];

  // Stok bilgilerini çek — uyarı üretmek için
  const urunIds = ihtiyaclar.map((k) => k.urunId);
  const stokRows = await activeConn
    .select({
      id: urunler.id,
      ad: urunler.ad,
      kod: urunler.kod,
      stok: urunler.stok,
      rezerveStok: urunler.rezerve_stok,
      stokTakipAktif: urunler.stok_takip_aktif,
    })
    .from(urunler)
    .where(inArray(urunler.id, urunIds));

  const stokMap = new Map(stokRows.map((r) => [r.id, r]));

  const uyarilar: HammaddeUyari[] = [];

  const write = async (tx: TxOrDb) => {
    for (const kalem of ihtiyaclar) {
      const info = stokMap.get(kalem.urunId);
      const stokTakipAktif = info?.stokTakipAktif !== 0;

      if (stokTakipAktif) {
        // rezerve_stok artır
        await tx
          .update(urunler)
          .set({
            rezerve_stok: sql`${urunler.rezerve_stok} + ${kalem.miktar.toFixed(4)}`,
          })
          .where(eq(urunler.id, kalem.urunId));
      }

      // Rezervasyon kaydı ekle
      await tx.insert(hammaddeRezervasyonlari).values({
        id: randomUUID(),
        uretim_emri_id: uretimEmriId,
        urun_id: kalem.urunId,
        miktar: kalem.miktar.toFixed(4),
        durum: 'rezerve',
      });

      // Stok yeterlilik kontrolü
      if (info && stokTakipAktif) {
        const mevcutStok = Number(info.stok ?? 0) - Number(info.rezerveStok ?? 0);
        if (mevcutStok < kalem.miktar) {
          uyarilar.push({
            urunId: kalem.urunId,
            urunAd: info.ad ?? '',
            urunKod: info.kod ?? '',
            gerekliMiktar: kalem.miktar,
            mevcutStok,
            eksikMiktar: kalem.miktar - mevcutStok,
          });
        }
      }
    }
  };
  if (conn) await write(conn);
  else await db.transaction(write);

  return uyarilar;
}

/**
 * Üretim emri iptal/silindiğinde rezervasyonları geri alır.
 * - urunler.rezerve_stok azaltılır
 * - hammadde_rezervasyonlari durumu 'iptal' yapılır
 */
export async function iptalRezervasyon(uretimEmriId: string, conn?: TxOrDb): Promise<void> {
  const activeConn = conn ?? db;
  const rezervasyonlar = await activeConn
    .select()
    .from(hammaddeRezervasyonlari)
    .where(
      and(
        eq(hammaddeRezervasyonlari.uretim_emri_id, uretimEmriId),
        eq(hammaddeRezervasyonlari.durum, 'rezerve'),
      ),
    );

  if (rezervasyonlar.length === 0) return;

  const write = async (tx: TxOrDb) => {
    for (const rez of rezervasyonlar) {
      const [urun] = await tx
        .select({ stokTakipAktif: urunler.stok_takip_aktif })
        .from(urunler)
        .where(eq(urunler.id, rez.urun_id))
        .limit(1);
      if (urun?.stokTakipAktif === 0) continue;

      // rezerve_stok azalt (negatife düşmesini engelle)
      await tx
        .update(urunler)
        .set({
          rezerve_stok: sql`GREATEST(${urunler.rezerve_stok} - ${Number(rez.miktar).toFixed(4)}, 0)`,
        })
        .where(eq(urunler.id, rez.urun_id));
    }

    // Tüm aktif rezervasyonları iptal et
    await tx
      .update(hammaddeRezervasyonlari)
      .set({ durum: 'iptal' })
      .where(
        and(
          eq(hammaddeRezervasyonlari.uretim_emri_id, uretimEmriId),
          eq(hammaddeRezervasyonlari.durum, 'rezerve'),
        ),
      );
  };
  if (conn) await write(conn);
  else await db.transaction(write);
}

/**
 * Makineye atama öncesi hammadde yeterlilik kontrolü.
 * Stok yetersizse uyarı listesi döner.
 */
export async function checkHammaddeYeterlilik(uretimEmriId: string, conn: TxOrDb = db): Promise<HammaddeUyari[]> {
  const rezervasyonlar = await conn
    .select({
      urunId: hammaddeRezervasyonlari.urun_id,
      miktar: hammaddeRezervasyonlari.miktar,
    })
    .from(hammaddeRezervasyonlari)
    .where(
      and(
        eq(hammaddeRezervasyonlari.uretim_emri_id, uretimEmriId),
        eq(hammaddeRezervasyonlari.durum, 'rezerve'),
      ),
    );

  if (rezervasyonlar.length === 0) return [];

  const urunIds = rezervasyonlar.map((r) => r.urunId);
  const stokRows = await conn
    .select({
      id: urunler.id,
      ad: urunler.ad,
      kod: urunler.kod,
      stok: urunler.stok,
      rezerveStok: urunler.rezerve_stok,
      stokTakipAktif: urunler.stok_takip_aktif,
    })
    .from(urunler)
    .where(inArray(urunler.id, urunIds));

  const stokMap = new Map(stokRows.map((r) => [r.id, r]));

  // Aynı ürün için birden fazla rezervasyon satırı olabilir (cift tarafli operasyon gibi)
  // Ürün bazında topla
  const urunBazliMiktar = new Map<string, number>();
  for (const rez of rezervasyonlar) {
    const miktar = Number(rez.miktar);
    urunBazliMiktar.set(rez.urunId, (urunBazliMiktar.get(rez.urunId) ?? 0) + miktar);
  }

  const uyarilar: HammaddeUyari[] = [];
  for (const [urunId, miktar] of urunBazliMiktar) {
    const info = stokMap.get(urunId);
    if (!info) continue;
    if (info.stokTakipAktif === 0) continue;
    // mevcutStok = fiziksel stok (müşteri beklentisi: basit karşılaştırma)
    const mevcutStok = Math.max(Number(info.stok ?? 0), 0);
    const eksikMiktar = Math.max(miktar - mevcutStok, 0);
    if (eksikMiktar > 0) {
      uyarilar.push({
        urunId,
        urunAd: info.ad ?? '',
        urunKod: info.kod ?? '',
        gerekliMiktar: miktar,
        mevcutStok,
        eksikMiktar,
      });
    }
  }

  return uyarilar;
}
