import type { FastifyInstance } from 'fastify';
import { directPhysicalShipment } from '@/modules/sevkiyat/controller';

import { makeAdminPermissionGuard } from '@/common/middleware/permissions';
import { registerEkstruzyonRoutes } from './ekstruzyon-routes';

import {
  listMakineKuyrugu,
  uretimBaslat,
  uretimBitir,
  geriAl,
  duraklat,
  devamEt,
  vardiyaBasi,
  vardiyaSonu,
  gunlukUretimGir,
  duzeltGunlukVardiya,
  updateGunlukUretimKaydi,
  getAcikVardiyalar,
  sevkiyatOlustur,
  malKabul,
  listGunlukGirisler,
  listDuruslar,
  listAktifKalipDegisimleri,
  kalipDegisimBaslat,
  kalipDegisimBitir,
} from './controller';

export async function registerOperator(app: FastifyInstance) {
  const BASE = '/operator';
  const guard = makeAdminPermissionGuard('admin.operator');
  registerEkstruzyonRoutes(app);

  // Tab 1: Makine Kuyrugu
  app.get(`${BASE}/kuyruk`, { preHandler: guard }, listMakineKuyrugu);
  app.post(`${BASE}/baslat`, { preHandler: guard }, uretimBaslat);
  app.post(`${BASE}/bitir`, { preHandler: guard }, uretimBitir);
  app.post(`${BASE}/duraklat`, { preHandler: guard }, duraklat);
  app.post(`${BASE}/devam-et`, { preHandler: guard }, devamEt);

  app.post(`${BASE}/geri-al`, { preHandler: guard }, geriAl);

  // Vardiya
  app.get(`${BASE}/acik-vardiyalar`, { preHandler: guard }, getAcikVardiyalar);
  app.post(`${BASE}/vardiya-basi`, { preHandler: guard }, vardiyaBasi);
  app.post(`${BASE}/vardiya-sonu`, { preHandler: guard }, vardiyaSonu);
  app.post(`${BASE}/gunluk-giris`, { preHandler: guard }, gunlukUretimGir);
  app.patch(`${BASE}/gunluk-giris/:id`, { preHandler: guard }, updateGunlukUretimKaydi);
  app.patch(`${BASE}/gunluk-giris/:id/vardiya`, { preHandler: guard }, duzeltGunlukVardiya);

  // Tab 2: Sevkiyat
  app.post(`${BASE}/sevkiyat`, { preHandler: makeAdminPermissionGuard('admin.sevkiyat') }, directPhysicalShipment);

  // Tab 3: Mal Kabul
  app.post(`${BASE}/mal-kabul`, { preHandler: guard }, malKabul);

  // Loglar
  app.get(`${BASE}/gunluk-girisler`, { preHandler: guard }, listGunlukGirisler);
  app.get(`${BASE}/duruslar`, { preHandler: guard }, listDuruslar);
  app.get(`${BASE}/kalip-degisimleri/aktif`, { preHandler: guard }, listAktifKalipDegisimleri);
  app.post(`${BASE}/kalip-degisimi/baslat`, { preHandler: guard }, kalipDegisimBaslat);
  app.post(`${BASE}/kalip-degisimi/bitir`, { preHandler: guard }, kalipDegisimBitir);
}
