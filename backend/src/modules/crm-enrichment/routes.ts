import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { z } from "zod";
import { defaultResearchGroups, researchGroups } from "./types";
import { makeAdminPermissionGuard } from "@/common/middleware/permissions";
import {
  companies,
  createJob,
  fieldHistory,
  getJob,
  listJobs,
  snapshot,
} from "./repository";
import { applyJob, applySchema } from "./apply";
import { importTemplate, MAX_FILE, previewImport } from "./import-file";
import {
  identitySchema,
  previewIdentity,
  previewFindings,
  findingSchema,
  reconciliationSchema, previewReconciliation, readReconciliation,
} from "./preview";
export const researchSchema = z
  .object({
    ids: z
      .array(z.string().min(1).max(36))
      .min(1)
      .max(200)
      .transform((ids) => [...new Set(ids)]),
    web: z.boolean().default(true),
    groups: z.array(z.enum(researchGroups)).min(1).max(4).default(defaultResearchGroups)
      .transform(groups => [...new Set(groups)]),
  })
  .strict();
const actor = (req: FastifyRequest) => (req.user as { sub: string }).sub;
const BASE = "/crm/veri-tamamlama";
export async function startResearch(
  actorId: string,
  body: z.infer<typeof researchSchema>,
  origin: "panel" | "assistant" = "panel",
) {
  for (const id of body.ids) await snapshot(id);
  return createJob(
    actorId,
    "research",
    `${body.ids.length} firma · Kaynaklı bilgi araştırması`,
    { ...body, origin },
  );
}
export async function registerCrmEnrichment(app: FastifyInstance) {
  const auth = makeAdminPermissionGuard("admin.crm_pipeline");
  const guard = async (req: FastifyRequest, reply: FastifyReply) => {
    reply.header("Cache-Control", "private, no-store");
    await auth(req, reply);
  };
  const error = (reply: any, e: unknown) =>
    reply
      .code(e instanceof z.ZodError ? 400 : 409)
      .send({
        error: {
          message:
            e instanceof z.ZodError
              ? "Alanları kontrol edin."
              : (e as Error).message,
        },
      });
  app.get(BASE + "/adaylar", { preHandler: guard }, async (req, reply) => {
    try {
      const q = z
        .object({
          q: z.string().max(160).default(""),
          researchOnly: z.enum(["0", "1"]).default("0"),
        })
        .parse(req.query);
      return { items: await companies(q.q, q.researchOnly === "1") };
    } catch (e) {
      return error(reply, e);
    }
  });
  app.get(BASE + "/isler", { preHandler: guard }, async (req) => ({
    items: await listJobs(actor(req)),
  }));
  app.get(BASE + "/isler/:id", { preHandler: guard }, async (req, reply) => {
    try {
      return await getJob(
        z.object({ id: z.string().uuid() }).parse(req.params).id,
        actor(req),
      );
    } catch (e) {
      return error(reply, e);
    }
  });
  app.get(BASE + "/firmalar/:id", { preHandler: guard }, async (req, reply) => {
    try {
      const { id } = z
        .object({ id: z.string().min(1).max(36) })
        .parse(req.params);
      return { ...(await snapshot(id)), evidence: await fieldHistory(id) };
    } catch (e) {
      return error(reply, e);
    }
  });
  app.get(BASE + "/firmalar/:id/kaynak-karsilastirma", { preHandler: guard }, async (req, reply) => {
    try {
      const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
      return await readReconciliation(id);
    } catch (e) { return error(reply, e); }
  });
  app.post(BASE + "/kaynak-karsilastirma-onizle", { preHandler: guard }, async (req, reply) => {
    try { return await previewReconciliation(actor(req), reconciliationSchema.parse(req.body)); }
    catch (e) { return error(reply, e); }
  });
  app.post(BASE + "/arastir", { preHandler: guard }, async (req, reply) => {
    try {
      return reply
        .code(202)
        .send(await startResearch(actor(req), researchSchema.parse(req.body)));
    } catch (e) {
      return error(reply, e);
    }
  });
  app.post(
    BASE + "/kimlik-onizle",
    { preHandler: guard },
    async (req, reply) => {
      try {
        return await previewIdentity(
          actor(req),
          identitySchema.parse(req.body),
        );
      } catch (e) {
        return error(reply, e);
      }
    },
  );
  app.post(
    BASE + "/bulgu-onizle",
    { preHandler: guard },
    async (req, reply) => {
      try {
        return await previewFindings(actor(req), findingSchema.parse(req.body));
      } catch (e) {
        return error(reply, e);
      }
    },
  );
  app.post(
    BASE + "/isler/:id/uygula",
    { preHandler: guard },
    async (req, reply) => {
      try {
        return await applyJob(
          z.object({ id: z.string().uuid() }).parse(req.params).id,
          actor(req),
          applySchema.parse(req.body),
        );
      } catch (e) {
        return error(reply, e);
      }
    },
  );
  app.get(BASE + "/excel-sablon", { preHandler: guard }, async (_req, reply) =>
    reply
      .header(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      )
      .header(
        "Content-Disposition",
        'attachment; filename="aday-musteriler.xlsx"',
      )
      .send(importTemplate()),
  );
  app.post(
    BASE + "/excel-onizle",
    { preHandler: guard, bodyLimit: MAX_FILE + 1024 * 1024 },
    async (req, reply) => {
      try {
        const parts = req.parts({
          limits: { fileSize: MAX_FILE, files: 1, fields: 3 },
        });
        let bytes: Buffer | null = null,
          fileName = "",
          mapping: Record<string, string> | undefined,
          sheet: string | undefined;
        for await (const part of parts) {
          if (part.type === "file") {
            bytes = await part.toBuffer();
            fileName = part.filename;
            if (part.file.truncated)
              throw Error("Dosya en fazla 5 MB olabilir.");
          } else if (part.fieldname === "mapping")
            mapping = z
              .record(z.string().max(255))
              .parse(JSON.parse(String(part.value)));
          else if (part.fieldname === "sheet")
            sheet = z.string().max(255).parse(part.value);
        }
        if (!bytes) throw Error("Dosya seçin.");
        return await previewImport(actor(req), bytes, fileName, {
          mapping,
          sheet,
        });
      } catch (e) {
        return error(reply, e);
      }
    },
  );
}
