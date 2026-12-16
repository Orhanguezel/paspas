import type { FastifyInstance } from 'fastify';

import { makeAdminPermissionGuard } from '@/common/middleware/permissions';
import { shipmentLineHistory, shipmentOrders, shipmentHistory, shipmentSettings, updateShipmentSettings, directPhysicalShipment, listBekleyenler, listSiparissizUrunler, listSevkEmirleri, getSevkEmri, createSevkEmri, patchSevkEmri } from './controller';

export async function registerSevkiyat(app: FastifyInstance) {
  const BASE = '/sevkiyat';
  const guard = makeAdminPermissionGuard('admin.sevkiyat');

  app.get(`${BASE}/kalem-gecmisi`,{preHandler:guard},shipmentLineHistory);
  app.get(`${BASE}/siparisler`, {preHandler:guard}, shipmentOrders);
  app.get(`${BASE}/gecmis`, {preHandler:guard}, shipmentHistory);
  app.get(`${BASE}/ayarlar`, {preHandler:guard}, shipmentSettings);
  app.patch(`${BASE}/ayarlar`, {preHandler:guard}, updateShipmentSettings);
  app.post(`${BASE}/fiziksel-sevk`, {preHandler:guard}, directPhysicalShipment);
  app.get(`${BASE}/bekleyenler`, { preHandler: guard }, listBekleyenler);
  app.get(`${BASE}/siparissiz`, { preHandler: guard }, listSiparissizUrunler);
  app.get(`${BASE}/emirler`, { preHandler: guard }, listSevkEmirleri);
  app.get(`${BASE}/emirler/:id`, { preHandler: guard }, getSevkEmri);
  app.post(`${BASE}/emri`, { preHandler: guard }, createSevkEmri);
  app.patch(`${BASE}/emirler/:id`, { preHandler: guard }, patchSevkEmri);
}
