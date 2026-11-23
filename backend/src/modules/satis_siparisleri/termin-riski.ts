import { and, asc, eq, inArray, ne } from 'drizzle-orm';

import { db } from '@/db/client';
import { loadQueueEstimates, productionFinishEstimate } from '@/modules/_shared/kuyruk-tahmin';
import { makineKuyrugu } from '@/modules/makine_havuzu/schema';
import { uretimEmirleri, uretimEmriSiparisKalemleri } from '@/modules/uretim_emirleri/schema';
import { repoGetById } from './repository';
import { siparisRowToDto } from './schema';

const turkeyDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul', dateStyle: 'short' });

export async function repoGetTerminRiskiDetay(id: string) {
  const detail = await repoGetById(id);
  if (!detail) return null;

  const { terminTarihi } = siparisRowToDto(detail.siparis);
  const kalemIds = detail.items.map((item) => item.id);
  const links = kalemIds.length ? await db.select({
    kalemId: uretimEmriSiparisKalemleri.siparis_kalem_id,
    id: uretimEmirleri.id,
    emirNo: uretimEmirleri.emir_no,
    durum: uretimEmirleri.durum,
  })
    .from(uretimEmriSiparisKalemleri)
    .innerJoin(uretimEmirleri, eq(uretimEmirleri.id, uretimEmriSiparisKalemleri.uretim_emri_id))
    .where(and(
      inArray(uretimEmriSiparisKalemleri.siparis_kalem_id, kalemIds),
      eq(uretimEmirleri.is_active, 1),
      ne(uretimEmirleri.durum, 'iptal'),
    ))
    .orderBy(asc(uretimEmirleri.emir_no)) : [];

  const pendingIds = [...new Set(links.filter((link) => link.durum !== 'tamamlandi').map((link) => link.id))];
  const queue = pendingIds.length ? await db.select({
    id: makineKuyrugu.id,
    machineId: makineKuyrugu.makine_id,
    emirId: makineKuyrugu.uretim_emri_id,
  }).from(makineKuyrugu).where(and(
    inArray(makineKuyrugu.uretim_emri_id, pendingIds),
    inArray(makineKuyrugu.durum, ['bekliyor', 'calisiyor', 'duraklatildi']),
  )) : [];
  const machineIds = [...new Set(queue.map((item) => item.machineId))];
  const estimates = machineIds.length ? await loadQueueEstimates(undefined, { machineIds }) : new Map();

  return {
    terminTarihi,
    kalemler: detail.items.map((item) => ({
      id: item.id,
      sira: item.sira,
      urunKod: item.urun_kod ?? null,
      urunAd: item.urun_ad ?? null,
      emirler: links.filter((link) => link.kalemId === item.id).map(({ id, emirNo, durum }) => {
        const tahminiBitis = productionFinishEstimate(queue.filter((entry) => entry.emirId === id).map((entry) => entry.id), estimates);
        // The due date includes the whole calendar day in Turkey.
        const gecikmeGun = tahminiBitis && terminTarihi
          ? Math.max(0, (Date.parse(turkeyDate.format(new Date(tahminiBitis))) - Date.parse(terminTarihi)) / 86_400_000)
          : null;
        return { id, emirNo, tamamlandi: durum === 'tamamlandi', tahminiBitis, gecikmeGun };
      }),
    })),
  };
}
