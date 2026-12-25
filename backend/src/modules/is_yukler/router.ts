import type { FastifyInstance } from 'fastify';

import { assignmentDraft } from './atama-taslagi';
import { previewQueueChange } from './kuyruk-onizleme';
import { controlledTransfer } from './kontrollu-devir';
import { makeAdminPermissionGuard, requireAdminPermission } from '@/common/middleware/permissions';

import { createIsYuku, deleteIsYuku, getGunlukPlan, getIsYuku, listIsYukleri, updateIsYuku } from './controller';

export async function registerIsYukleri(app: FastifyInstance) {
  const BASE = '/is-yukler';
  const guard = makeAdminPermissionGuard('admin.is_yukler');
  app.get(`${BASE}`, { preHandler: guard }, listIsYukleri);
  app.get(`${BASE}/gunluk-plan`, { preHandler: guard }, getGunlukPlan);
  const assignmentGuards: typeof guard[] = [
    guard, async (request, reply) => { await requireAdminPermission(request, reply, 'admin.makine_havuzu'); },
  ];
  app.post(`${BASE}/atama-taslagi`, { preHandler: assignmentGuards }, assignmentDraft(false));
  app.post(`${BASE}/atama-taslagi/uygula`, { preHandler: assignmentGuards }, assignmentDraft(true));
  app.post(`${BASE}/atama-onizleme`, { preHandler: guard }, previewQueueChange);
  app.get(`${BASE}/:id`, { preHandler: guard }, getIsYuku);
  app.post(`${BASE}`, { preHandler: guard }, createIsYuku);
  app.post(`${BASE}/:id/kontrollu-devir`, { preHandler: guard }, controlledTransfer);
  app.patch(`${BASE}/:id`, { preHandler: guard }, updateIsYuku);
  app.delete(`${BASE}/:id`, { preHandler: guard }, deleteIsYuku);
}
