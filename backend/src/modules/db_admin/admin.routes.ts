// =============================================================
// FILE: src/routes/admin/registerDbAdmin.ts
// =============================================================
import type { FastifyInstance } from "fastify";
import { makeAdminPermissionGuard } from "@/common/middleware/permissions";
import { listAutomaticDbBackups, listLegacyDbSnapshots } from "./automatic-backups";
import { getServerResources } from "./server-resources";
import {
  adminGetDbInfo,
  adminExportSql,
  adminImportSqlText,
  adminImportSqlFromUrl,
  adminImportSqlFromFile,
  // NEW snapshot handlers
  adminListDbSnapshots,
  adminCreateDbSnapshot,
  adminRestoreDbSnapshot,
  adminDeleteDbSnapshot,
} from "./admin.controller";

export async function registerDbAdmin(app: FastifyInstance) {
  const guard = makeAdminPermissionGuard('admin.db_admin');

  // DB info (stats + environment detection)
  app.get("/db/info", { preHandler: guard }, adminGetDbInfo);

  app.get("/db/server-resources", { preHandler: guard }, async (req, reply) => {
    reply.header("Cache-Control", "private, no-store");
    try {
      return await getServerResources();
    } catch (error) {
      req.log.warn({ error }, "server_resources_unavailable");
      return reply.code(503).send({ error: { message: "server_resources_unavailable" } });
    }
  });

  app.get("/db/automatic-backups", { preHandler: guard }, async (req, reply) => {
    reply.header("Cache-Control", "private, no-store");
    try {
      return await listAutomaticDbBackups();
    } catch (error) {
      req.log.warn({ error }, "automatic_db_backups_unavailable");
      return reply.code(503).send({ error: { message: "automatic_db_backups_unavailable" } });
    }
  });

  app.get("/db/legacy-backups", { preHandler: guard }, async (req, reply) => {
    reply.header("Cache-Control", "private, no-store");
    try {
      return await listLegacyDbSnapshots();
    } catch (error) {
      req.log.warn({ error }, "legacy_db_backups_unavailable");
      return reply.code(503).send({ error: { message: "legacy_db_backups_unavailable" } });
    }
  });

  // Export (full backup - download)
  app.get("/db/export", { preHandler: guard }, adminExportSql);

  // Import seçenekleri
  app.post("/db/import-sql", { preHandler: guard }, adminImportSqlText);
  app.post("/db/import-url", { preHandler: guard }, adminImportSqlFromUrl);
  app.post("/db/import-file", { preHandler: guard }, adminImportSqlFromFile);

  // === SNAPSHOT API ===
  // Sunucuda saklanan snapshot listesi
  app.get("/db/snapshots", { preHandler: guard }, adminListDbSnapshots);

  // Yeni snapshot oluştur (uploads/db_snapshots içine .sql kaydeder)
  app.post("/db/snapshots", { preHandler: guard }, adminCreateDbSnapshot);

  // Snapshot'tan geri yükle
  app.post(
    "/db/snapshots/:id/restore",
    { preHandler: guard },
    adminRestoreDbSnapshot
  );

  // Snapshot sil
  app.delete(
    "/db/snapshots/:id",
    { preHandler: guard },
    adminDeleteDbSnapshot
  );
}
