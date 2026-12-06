// ===================================================================
// FILE: src/modules/mail/router.ts
// ===================================================================

import type { FastifyInstance } from "fastify";
import { makeAdminPermissionGuard } from "@/common/middleware/permissions";
import { getSmtpConfigSource, readEnvironmentSmtpSettings } from "@/modules/siteSettings/smtp-settings";
import {
  sendTestMail,
  sendMailHandler,
  sendOrderCreatedMailHandler,
} from "./controller";

const BASE = "/mail";

export async function registerMail(app: FastifyInstance) {
  const guard = makeAdminPermissionGuard("admin.app_settings");
  app.get(`${BASE}/settings-source`, { preHandler: guard }, (_req, reply) => {
    const source = getSmtpConfigSource();
    return reply.header("Cache-Control", "private, no-store").send({
      source,
      ...(source === "environment" ? { configured: Boolean(readEnvironmentSmtpSettings()) } : {}),
    });
  });
  app.post(`${BASE}/test`, { preHandler: guard }, sendTestMail);
  app.post(`${BASE}/send`, { preHandler: guard }, sendMailHandler);
  app.post(
    `${BASE}/order-created`,
    { preHandler: guard },
    sendOrderCreatedMailHandler,
  );
}
