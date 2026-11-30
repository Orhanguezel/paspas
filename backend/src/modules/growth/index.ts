import type { FastifyInstance, FastifyRequest } from "fastify";
import type { RowDataPacket } from "mysql2";
import { requireAuth, requireAdmin, type JwtUser } from "@/common/middleware/auth";
import { z } from "zod";
import { readTrafficStats } from "./traffic";
import { measureGrowth } from "./measure";
import { registerGrowthCompetitors } from "./competitors";
import { registerGrowthSerp } from "./serp";
import {
  deleteJournal, deleteTask, getMeasurement, insertJournal, insertTask, loadGrowth, saveMeasurement,
  saveTarget, setTaskStatus, updateJournal, updateMeasurementSummary, updateTask,
} from "./repository";

/**
 * Büyüme günlüğü (2026-10-08) — admin /admin/buyume:
 *   GET    /admin/growth                       → hedefler, ölçümler (sonuncusu verisiyle), günlük, görevler
 *   POST   /admin/growth/measure               → GSC + dizin + beacon ölçümü, bugünün satırına yazar
 *   GET    /admin/growth/measurements/:id      → bir ölçümün tam verisi
 *   PATCH  /admin/growth/measurements/:id      → { summary } ölçüm yorumu
 *   POST   /admin/growth/journal · PATCH/DELETE /admin/growth/journal/:id
 *   POST   /admin/growth/tasks   · PATCH/DELETE /admin/growth/tasks/:id
 *   POST   /admin/growth/tasks/:id/status      → { status, note } — "yapildi" notu günlüğe düşer
 */
const dateStr = z.string().date();
const journalBody = z.object({
  entryDate: dateStr,
  kind: z.enum(["yapildi", "gozlem", "karar", "olcum"]),
  title: z.string().trim().min(2).max(200),
  body: z.string().max(20_000).optional().nullable(),
});
const taskBody = z.object({
  dueDate: dateStr,
  title: z.string().trim().min(2).max(240),
  detail: z.string().max(5_000).optional().nullable(),
  owner: z.enum(["ekip", "codex"]),
});
const statusBody = z.object({ status: z.enum(["acik", "yapildi", "iptal"]), note: z.string().max(5_000).optional().nullable() });
const targetNumber = z.number().int().min(0).max(4_294_967_295);
const targetBody = z.object({
  targetDate: dateStr, indexedUrls: targetNumber, impressionsPerDay: targetNumber, clicksPerDay: targetNumber,
  label: z.string().trim().max(200).optional(),
});
const summaryBody = z.object({ summary: z.string().max(20_000) });

const issues = (e: z.ZodError) => e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
const idOf = (req: FastifyRequest<{ Params: { id: string } }>) => { const n = Number(req.params.id); return Number.isInteger(n) && n > 0 ? n : null; };
async function author(req: FastifyRequest) {
  const claims = req.user as JwtUser | undefined;
  const id = claims?.sub ?? claims?.id;
  if (typeof id !== 'string') return '';
  const [[row]] = await req.server.mysql.execute<RowDataPacket[]>('SELECT full_name FROM users WHERE id = ?', [id]);
  return String(row?.full_name || id).slice(0, 120);
}

let measuring = false;

export async function registerGrowthAdmin(adminApi: FastifyInstance) {
  adminApi.addHook("preHandler", requireAuth);
  adminApi.addHook("preHandler", requireAdmin);
  adminApi.addHook("onRequest", async (_req, reply) => { reply.header("Cache-Control", "private, no-store"); });
  registerGrowthCompetitors(adminApi);
  registerGrowthSerp(adminApi);
  adminApi.get("/growth/traffic", async (req, reply) => {
    try {
      const traffic = await readTrafficStats(28);
      return reply.send(traffic);
    } catch (err) {
      req.log.warn({ event: "growth_traffic_failed" }, "growth_traffic_failed");
      return reply.status(503).send({ error: "traffic_unavailable" });
    }
  });
  adminApi.get("/growth", async (_req, reply) => reply.send(await loadGrowth()));

  adminApi.put("/growth/targets", async (req, reply) => {
    const parsed = targetBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: issues(parsed.error) });
    await saveTarget(parsed.data);
    return reply.send(await loadGrowth());
  });

  adminApi.post("/growth/measure", async (req, reply) => {
    // Tek seferde bir ölçüm: GSC kotası ve tek çekirdekli sunucu için ikinci tık beklemez, 409 alır.
    if (measuring) return reply.status(409).header("Retry-After", "30").send({ error: "Ölçüm sürüyor" });
    measuring = true;
    try {
      const m = await measureGrowth();
      await saveMeasurement(m, "panel");
      req.log.info({ event: "growth_measured", clicks: m.clicks, impressions: m.impressions, indexed: m.indexedUrls }, "growth_measured");
      return reply.send(await loadGrowth());
    } catch (err) {
      if (err instanceof Error && err.message === "growth_gsc_not_configured") return reply.status(503).send({ error: "Promats Search Console bağlantısı yapılandırılmamış." });
      req.log.warn({ event: "growth_measure_failed" }, "growth_measure_failed");
      if (err instanceof Error && err.message.startsWith("Sitemap okunamadı")) {
        return reply.status(503).send({ error: "Site haritası okunamadı; ölçüm kaydedilmedi. Biraz sonra yeniden deneyin." });
      }
      return reply.status(502).send({ error: "GSC ölçümü başarısız (Google bağlantısını kontrol edin)" });
    } finally {
      measuring = false;
    }
  });

  adminApi.get<{ Params: { id: string } }>("/growth/measurements/:id", async (req, reply) => {
    const id = idOf(req);
    const m = id ? await getMeasurement(id) : null;
    return m ? reply.send(m) : reply.status(404).send({ error: "Ölçüm bulunamadı" });
  });

  adminApi.patch<{ Params: { id: string } }>("/growth/measurements/:id", async (req, reply) => {
    const id = idOf(req), parsed = summaryBody.safeParse(req.body ?? {});
    if (!id || !parsed.success) return reply.status(400).send({ error: parsed.success ? "Gecersiz id" : issues(parsed.error) });
    await updateMeasurementSummary(id, parsed.data.summary.trim());
    return reply.send(await loadGrowth());
  });

  adminApi.post("/growth/journal", async (req, reply) => {
    const parsed = journalBody.safeParse(req.body ?? {});
    if (!parsed.success) return reply.status(400).send({ error: issues(parsed.error) });
    await insertJournal(parsed.data, await author(req));
    return reply.send(await loadGrowth());
  });
  adminApi.patch<{ Params: { id: string } }>("/growth/journal/:id", async (req, reply) => {
    const id = idOf(req), parsed = journalBody.safeParse(req.body ?? {});
    if (!id || !parsed.success) return reply.status(400).send({ error: parsed.success ? "Gecersiz id" : issues(parsed.error) });
    await updateJournal(id, parsed.data);
    return reply.send(await loadGrowth());
  });
  adminApi.delete<{ Params: { id: string } }>("/growth/journal/:id", async (req, reply) => {
    const id = idOf(req);
    if (!id) return reply.status(400).send({ error: "Gecersiz id" });
    await deleteJournal(id);
    return reply.send(await loadGrowth());
  });

  adminApi.post("/growth/tasks", async (req, reply) => {
    const parsed = taskBody.safeParse(req.body ?? {});
    if (!parsed.success) return reply.status(400).send({ error: issues(parsed.error) });
    await insertTask(parsed.data);
    return reply.send(await loadGrowth());
  });
  adminApi.patch<{ Params: { id: string } }>("/growth/tasks/:id", async (req, reply) => {
    const id = idOf(req), parsed = taskBody.safeParse(req.body ?? {});
    if (!id || !parsed.success) return reply.status(400).send({ error: parsed.success ? "Gecersiz id" : issues(parsed.error) });
    await updateTask(id, parsed.data);
    return reply.send(await loadGrowth());
  });
  adminApi.post<{ Params: { id: string } }>("/growth/tasks/:id/status", async (req, reply) => {
    const id = idOf(req), parsed = statusBody.safeParse(req.body ?? {});
    if (!id || !parsed.success) return reply.status(400).send({ error: parsed.success ? "Gecersiz id" : issues(parsed.error) });
    const ok = await setTaskStatus(id, parsed.data.status, (parsed.data.note ?? "").trim(), await author(req));
    return ok ? reply.send(await loadGrowth()) : reply.status(404).send({ error: "Görev bulunamadı" });
  });
  adminApi.delete<{ Params: { id: string } }>("/growth/tasks/:id", async (req, reply) => {
    const id = idOf(req);
    if (!id) return reply.status(400).send({ error: "Gecersiz id" });
    return await deleteTask(id) ? reply.send(await loadGrowth()) : reply.code(404).send({ error: "Görev bulunamadı" });
  });
}
