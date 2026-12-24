import {lockWorkConfig,loadWorkModels} from './work-models';
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { makeAdminPermissionGuard } from "@/common/middleware/permissions";
import { makineler } from "./schema";
import {
	loadCalendars,
	loadCalendarClosures,
	calendarEngine,
	dayKey,
	localDate,
} from "../_shared/makine-takvim";
import {
	recalcMakineKuyrukTarihleri,
	loadWeekendPlans,
} from "../_shared/planlama";
import { randomUUID } from "node:crypto";
const uuid = z.string().guid();
const machineKey = z
	.string()
	.min(1)
	.max(36)
	.regex(/^[a-zA-Z0-9_-]+$/);
const date = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/)
	.refine(
		(v) => !isNaN(+new Date(v)) && new Date(v).toISOString().slice(0, 10) === v,
	);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const effective = z
	.string()
	.datetime({ offset: true })
	.refine(
		(s) => new Date(s).getTime() >= Date.now() - 60000,
		"Gecmis_tarih_degistirilemez",
	);
const pattern = z
	.object({
		effective,
		until: z.string().datetime({ offset: true }).nullable().optional(),
		days: z.array(z.array(uuid).max(12)).length(7).optional(),
		restore: uuid.optional(),
		revision: z.string(),
        modelVersionId:z.string().guid().optional(),
		closedConfirmed: z.boolean().optional(),
	})
	.refine((v) => !!v.days !== !!v.restore);
const exception = z.object({
	machines: z.array(machineKey).min(1).max(100),
	start: date,
	end: date,
	shifts: z.array(uuid).max(12),
	hours: z.array(z.object({ start: clock, end: clock })).max(12),
	description: z.string().max(500),
	revision: z.string(),
});
const wall = (s: string) =>
	new Date(new Date(s).getTime() + 180 * 60000)
		.toISOString()
		.slice(0, 23)
		.replace("T", " ");
function revision(data: Awaited<ReturnType<typeof loadCalendars>>) {
	return [
		...data.versions.map((v) => v.id),
		...data.exceptions.map((e) => e.id),
	].join(",");
}
export async function registerMachineCalendar(app: FastifyInstance) {
	const guard = makeAdminPermissionGuard("admin.makine_havuzu");
	const base = "/makine-havuzu/takvim";
	app.get(base, { preHandler: guard }, async () => {
		const data = await loadCalendars();
		return {
			...data,
			revision: revision(data),
			precedence:
				"Makine kapama ve tesis tatili > tarihli istisna > haftalık düzen. Gece vardiyası başladığı iş gününe aittir.",
		};
	});
	app.get(
		base + "/araliklar/:id",
		{ preHandler: guard },
		async (req, reply) => {
			const q = z.object({ from: date }).safeParse(req.query);
			if (!q.success)
				return reply.code(400).send({ error: { message: "gecersiz_tarih" } });
			const id = (req.params as { id: string }).id;
			const [data, weekends, closures] = await Promise.all([
				loadCalendars(),
				loadWeekendPlans(),
				loadCalendarClosures(id),
			]);
			const engine = calendarEngine(id, data, weekends, closures);
			const from = localDate(q.data.from + "T00:00:00");
			return {
				days: Array.from({ length: 14 }, (_, i) => {
					const d = new Date(+from + i * 86400000);
					return {
						date: dayKey(d),
						intervals: engine.intervals(d).map((w) => ({
							start: dayKey(w.start) + " " + w.start.toTimeString().slice(0, 5),
							end: dayKey(w.end) + " " + w.end.toTimeString().slice(0, 5),
						})),
					};
				}),
			};
		},
	);
	app.post(base + "/:id", { preHandler: guard }, async (req, reply) => {
		const parsed = pattern.safeParse(req.body);
		if (!parsed.success)
			return reply.code(400).send({
				error: {
					message: "Takvim alanlarını ve geçerlilik tarihini kontrol edin.",
					issues: parsed.error.flatten(),
				},
			});
		const id = (req.params as { id: string }).id;
		if (!machineKey.safeParse(id).success)
			return reply.code(400).send({ error: { message: "gecersiz_makine" } });
		const p = parsed.data;
		if (p.until && new Date(p.until) <= new Date(p.effective))
			return reply
				.code(400)
				.send({ error: { message: "Bitis_baslangictan_sonra_olmali" } });
		return db.transaction(async (tx) => {
            await lockWorkConfig(tx);
			const [machine] = await tx
				.select({ id: makineler.id })
				.from(makineler)
				.where(eq(makineler.id, id))
				.for("update");
			if (!machine)
				return reply
					.code(404)
					.send({ error: { message: "makine_bulunamadi" } });
			const data = await loadCalendars(tx);
			if (revision(data) !== p.revision)
				return reply.code(409).send({
					error: { message: "Takvim değişti. Yenileyip tekrar deneyin." },
				});
			const restored = p.restore
				? data.versions.find((v) => v.id === p.restore && v.makine_id === id)
				: undefined;
			if (p.restore && !restored)
				return reply
					.code(400)
					.send({ error: { message: "geri_donus_bulunamadi" } });
            const models=await loadWorkModels(tx);
            const model=p.modelVersionId?models.find(m=>m.id===p.modelVersionId):undefined;
            const latestModel=model?models.filter(m=>m.model_id===model.model_id&&m.gecerli_baslangic<=wall(p.effective)).at(-1):undefined;
            const assigned=data.versions.filter(v=>v.makine_id===id&&v.gecerli_baslangic<=wall(p.effective)&&(!v.gecerli_bitis||v.gecerli_bitis>wall(p.effective))).at(-1);
            if(model&&latestModel?.id!==model.id&&!(latestModel?.is_active===0&&assigned?.haftalik.modelVersionId===model.id))return reply.code(400).send({error:{message:'Model sürümü değişti veya pasif. Güncel modeli seçin.'}});
            if(p.modelVersionId&&(!model||!model.is_active||model.gecerli_baslangic>wall(p.effective)))return reply.code(400).send({error:{message:'Model bu tarihte aktif değil.'}});
            if(model&&p.days?.flat().some(id=>!model.vardiyalar.some(s=>s.id===id&&s.active)))return reply.code(400).send({error:{message:'Seçilen vardiya bu modele ait değil.'}});
            const selectedWeek=restored?.haftalik??{days:p.days,...(model?{modelId:model.model_id,modelVersionId:model.id,modelName:model.ad,workdayStart:model.is_gunu_baslangici}:{})};
            if(selectedWeek.days&&!selectedWeek.days.flat().length&&!p.closedConfirmed)return reply.code(400).send({error:{message:'Tüm haftayı kapatmak için kapalı düzen seçimini açıkça işaretleyin.'}});

			if (
				p.days
					?.flat()
					.some(
						(id) => !data.shifts.some((s) => s.id === id && s.is_active === 1),
					)
			)
				return reply.code(400).send({
					error: {
						message:
							"Vardiya aktif değil. Ortak vardiya tanımlarını kontrol edin.",
					},
				});
			const newId = randomUUID();
			await tx.execute(
				sql`insert into makine_takvimleri (id,makine_id,gecerli_baslangic,gecerli_bitis,haftalik,kaynak) values (${newId},${id},${wall(p.effective)},${p.until ? wall(p.until) : null},${JSON.stringify(selectedWeek)},${p.restore ? "geri_donus" : "yonetici"})`,
			);
			await recalcMakineKuyrukTarihleri(id, tx);
			return { ok: true, id: newId };
		});
	});
	app.post(base + "/istisnalar", { preHandler: guard }, async (req, reply) => {
		const parsed = exception.safeParse(req.body);
		if (!parsed.success)
			return reply.code(400).send({
				error: {
					message: "gecersiz_istisna",
					issues: parsed.error.flatten(),
				},
			});
		const p = parsed.data;
		const today = new Date(Date.now() + 180 * 60000).toISOString().slice(0, 10);
		if (p.start < today || p.end < p.start)
			return reply.code(400).send({
				error: {
					message:
						"İstisna bugünden önce başlayamaz; tarih aralığını kontrol edin.",
				},
			});
		return db.transaction(async (tx) => {
            await lockWorkConfig(tx);
			for (const id of [...new Set(p.machines)].sort()) {
				const [m] = await tx
					.select({ id: makineler.id })
					.from(makineler)
					.where(eq(makineler.id, id))
					.for("update");
				if (!m)
					return reply
						.code(404)
						.send({ error: { message: "makine_bulunamadi" } });
			}
			const data = await loadCalendars(tx);
			if (revision(data) !== p.revision)
				return reply
					.code(409)
					.send({ error: { message: "Takvim değişti. Yenileyin." } });
			if (
				p.shifts.some(
					(id) => !data.shifts.some((s) => s.id === id && s.is_active === 1),
				)
			)
				return reply.code(400).send({ error: { message: "gecersiz_vardiya" } });
			for (const id of [...new Set(p.machines)])
				if (
					data.exceptions.some(
						(e) =>
							e.makine_id === id && e.baslangic <= p.end && e.bitis >= p.start,
					)
				)
					return reply.code(409).send({
						error: {
							message:
								"Bu tarihlerde istisna var; önce mevcut istisnayı kaldırın.",
						},
					});
			for (const id of [...new Set(p.machines)]) {
				await tx.execute(
					sql`insert into makine_takvim_istisnalari (id,makine_id,baslangic,bitis,vardiyalar,saatler,aciklama) values (${randomUUID()},${id},${p.start},${p.end},${JSON.stringify(p.shifts)},${JSON.stringify(p.hours)},${p.description})`,
				);
				await recalcMakineKuyrukTarihleri(id, tx);
			}
			return { ok: true };
		});
	});
	app.delete(
		base + "/istisnalar/:id",
		{ preHandler: guard },
		async (req, reply) => {
			const id = (req.params as { id: string }).id;
			return db.transaction(async (tx) => {
            await lockWorkConfig(tx);
				const [rows] = await tx.execute(
					sql`select * from makine_takvim_istisnalari where id=${id}`,
				);
				const e = (rows as unknown as any[])[0];
				if (!e)
					return reply
						.code(404)
						.send({ error: { message: "istisna_bulunamadi" } });
				await tx
					.select({ id: makineler.id })
					.from(makineler)
					.where(eq(makineler.id, e.makine_id))
					.for("update");
				await tx.execute(
					sql`update makine_takvim_istisnalari set iptal_at=CURRENT_TIMESTAMP(3) where id=${id}`,
				);
				await recalcMakineKuyrukTarihleri(e.makine_id, tx);
				return { ok: true };
			});
		},
	);
}
