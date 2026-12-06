// ===================================================================
// FILE: src/modules/mail/router.ts
// ===================================================================

import type { FastifyInstance } from "fastify";
import { makeAdminPermissionGuard } from "@/common/middleware/permissions";
import {
  sendTestMail,
  sendMailHandler,
  sendOrderCreatedMailHandler,
} from "./controller";

const BASE = "/mail";

export async function registerMail(app: FastifyInstance) {
  const guard = makeAdminPermissionGuard("admin.app_settings");
  app.post(`${BASE}/test`, { preHandler: guard }, sendTestMail);
  app.post(`${BASE}/send`, { preHandler: guard }, sendMailHandler);
  app.post(
    `${BASE}/order-created`,
    { preHandler: guard },
    sendOrderCreatedMailHandler,
  );
}
