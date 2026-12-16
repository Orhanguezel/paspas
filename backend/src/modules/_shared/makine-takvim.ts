import {loadWorkModels} from "@/modules/makine_havuzu/work-models";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { vardiyalar, vardiyaTarihceleri } from "@/modules/tanimlar/schema";
import type { TxOrDb, WeekendPlanMap } from "./planlama";
export type Window = { start: Date; end: Date };
type PlannedShiftWindow = Window & { workday: string; name?: string };
export type Week = {
  modelId?:string;modelVersionId?:string;modelName?:string;workdayStart?:string;
	days?: string[][];
	legacy24?: boolean;
	legacyStart?: string | null;
	legacyEnd?: string | null;
};
export type Version = {
	id: string;
	makine_id: string;
	gecerli_baslangic: string;
	gecerli_bitis: string | null;
	haftalik: Week;
	kaynak: string;
	created_at: string;
};
export type Exception = {
  kapsam?: string; kesin_baslangic?:string|null; kesin_bitis?:string|null;
	id: string;
	makine_id: string;
	baslangic: string;
	bitis: string;
	vardiyalar: string[];
	saatler: { start: string; end: string }[];
	aciklama: string;
};
export const dayKey = (d: Date) =>
	`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const localDate = (s: string) => new Date(s.replace(" ", "T"));
const parse = <T>(v: T | string): T =>
	typeof v === "string" ? JSON.parse(v) : v;
export async function loadCalendars(conn: TxOrDb = db) {
	const [v, e, shifts, history, models] = await Promise.all([
		conn.execute(
			sql`select * from makine_takvimleri order by gecerli_baslangic, sira`,
		),
		conn.execute(
			sql`select * from makine_takvim_istisnalari where iptal_at is null order by sira`,
		),
		conn.select().from(vardiyalar),
		conn.select().from(vardiyaTarihceleri),
        loadWorkModels(conn),
	]);
	return {
		versions: (v[0] as unknown as any[]).map((r) => ({
			...r,
			haftalik: parse<Week>(r.haftalik),
		})) as Version[],
		exceptions: (e[0] as unknown as any[]).map((r) => ({
			...r,
			vardiyalar: parse<string[]>(r.vardiyalar),
			saatler: parse<Exception["saatler"]>(r.saatler),
		})) as Exception[],
		shifts: [...shifts,...models.flatMap(m=>m.vardiyalar.filter(s=>!shifts.some(o=>o.id===s.id)).map(s=>({id:s.id,ad:s.ad,baslangic_saati:s.start,bitis_saati:s.end,is_active:s.active?1:0,aciklama:null,gecerlilik_baslangici:new Date(m.gecerli_baslangic),created_at:new Date(m.gecerli_baslangic),updated_at:new Date(m.gecerli_baslangic)})))],
        models,
		history,
	};
}
export type Calendars = Awaited<ReturnType<typeof loadCalendars>>;
export function mergeWindows(windows: Window[]): Window[] {
	const out: Window[] = [];
	for (const w of windows
		.filter((w) => w.end > w.start)
		.sort((a, b) => +a.start - +b.start)) {
		const last = out.at(-1);
		if (last && w.start <= last.end)
			last.end = new Date(Math.max(+last.end, +w.end));
		else out.push({ ...w });
	}
	return out;
}
export function subtractWindows(
	windows: Window[],
	closures: Window[],
): Window[] {
	let out = windows;
	for (const c of closures)
		out = out.flatMap((w) =>
			c.end <= w.start || c.start >= w.end
				? [w]
				: [
						...(c.start > w.start ? [{ start: w.start, end: c.start }] : []),
						...(c.end < w.end ? [{ start: c.end, end: w.end }] : []),
					],
		);
	return out;
}
// All values here are factory wall-clock dates. Conversion to instants happens once in the caller.
export function calendarEngine(
	machine: string,
	data: Calendars,
	weekends: WeekendPlanMap,
	closures: Window[],
) {
	const versions = data.versions.filter((v) => v.makine_id === machine);
	const exceptions = data.exceptions.filter((e) => e.makine_id === machine && e.kapsam!=='kapama');
    const effectiveClosures=[...closures,...data.exceptions.filter(e=>e.makine_id===machine&&e.kapsam==='kapama'&&e.kesin_baslangic&&e.kesin_bitis).map(e=>({start:localDate(e.kesin_baslangic!),end:localDate(e.kesin_bitis!)}))];
	const cache = new Map<string, Window[]>();
	const plannedIntervals = (day: Date): PlannedShiftWindow[] => {
		const key = dayKey(day);
		const midnight = localDate(key + "T00:00:00");
		const tomorrow = new Date(+midnight + 86400000);
		// Overnight shifts are attached to their STARTING work day. Include yesterday's tail.
		const requested: PlannedShiftWindow[] = [];
		for (let offset = -1; offset <= 0; offset++) {
			const workday = new Date(+midnight + offset * 86400000);
			const date = dayKey(workday);
			const boundaries = [
				workday,
				new Date(+workday + 86400000),
				...versions.flatMap((v) => [
					localDate(v.gecerli_baslangic),
					...(v.gecerli_bitis ? [localDate(v.gecerli_bitis)] : []),
				]),
			]
				.filter((d) => d >= workday && d <= new Date(+workday + 86400000))
				.sort((a, b) => +a - +b);
			// A midday effective change clips the old and new patterns at its actual instant.
			for (let i = 0; i < boundaries.length - 1; i++) {
				const from = boundaries[i],
					to = boundaries[i + 1];
				if (to <= from) continue;
				const version = versions
					.filter(
						(v) =>
							localDate(v.gecerli_baslangic) <= from &&
							(!v.gecerli_bitis || localDate(v.gecerli_bitis) > from),
					)
					.at(-1);
				if (!version) continue;
				const exception = exceptions
					.filter((e) => e.baslangic <= date && e.bitis >= date)
					.at(-1);
				let spans: { start: string; end: string; name?: string }[] = [];
				const ids =
					exception?.vardiyalar ?? version.haftalik.days?.[workday.getDay()];
				for (const id of ids ?? []) {
					const current = data.shifts.find((s) => s.id === id);
					const h = data.history
						.filter(
							(h) =>
								h.vardiya_id === id &&
								new Date(h.gecerli_baslangic) <= workday &&
								(!h.gecerli_bitis || new Date(h.gecerli_bitis) > workday),
						)
						.sort(
							(a, b) =>
								+new Date(a.gecerli_baslangic) - +new Date(b.gecerli_baslangic),
						)
						.at(-1);
					const modelShift=data.models?.find(m=>m.id===version.haftalik.modelVersionId)?.vardiyalar.find(s=>s.id===id);
                    const s = modelShift?{ad:modelShift.ad,baslangic_saati:modelShift.start,bitis_saati:modelShift.end,is_active:modelShift.active?1:0}:h??current;
					if (s && s.is_active === 1)
						spans.push({ start: s.baslangic_saati, end: s.bitis_saati, name: s.ad });
				}
				if (exception) spans.push(...exception.saatler);
				else if (!version.haftalik.days) {
					const weekend = weekends.get(date);
					const open =
						workday.getDay() % 6 !== 0 ||
						(!!weekend && (weekend.has(machine) || weekend.has("*")));
					if (open) {
						const w = version.haftalik;
						if (w.legacy24) spans = [{ start: "00:00", end: "00:00" }];
						else if (w.legacyStart && w.legacyEnd)
							spans = [{ start: w.legacyStart, end: w.legacyEnd }];
					}
				}
				for (const s of spans) {
					const rawStart=localDate(date + "T" + s.start + ":00");
                    const a=new Date(rawStart),b=localDate(date + "T" + s.end + ":00");
                    if(version.haftalik.workdayStart && s.start<version.haftalik.workdayStart){a.setDate(a.getDate()+1);b.setDate(b.getDate()+1);}
					if (b <= a) b.setDate(b.getDate() + 1);
					// Retain the tail of a night shift unless an effective change interrupts it.
					const nextChange = versions
						.flatMap((v) => [
							localDate(v.gecerli_baslangic),
							...(v.gecerli_bitis ? [localDate(v.gecerli_bitis)] : []),
						])
						.filter((d) => d > from && d < b)
						.sort((a, b) => +a - +b)[0];
					const end = nextChange ?? b;
					if (b > from && rawStart < to)
						requested.push({
							workday: date,
							name: s.name,
							start: new Date(Math.max(+a, +from, +midnight)),
							end: new Date(Math.min(+end, +tomorrow)),
						});
				}
			}
		}
		return requested.flatMap(({ start, end, workday, name }) =>
			subtractWindows([{ start, end }], effectiveClosures)
				.filter((interval) => interval.start < interval.end)
				.map((interval) => ({ ...interval, workday, name })),
		);
	};
	const intervals = (day: Date): Window[] => {
		const key = dayKey(day);
		const cached = cache.get(key);
		if (cached) return cached;
		const result = mergeWindows(plannedIntervals(day).map(({ start, end }) => ({ start, end })));
		cache.set(key, result);
		return result;
	};
	const next = (date: Date): Date | null => {
		for (let i = 0; i < 3660; i++) {
			const day = new Date(
				date.getFullYear(),
				date.getMonth(),
				date.getDate() + i,
			);
			for (const w of intervals(day)) {
				if (w.end > date) return new Date(Math.max(+date, +w.start));
			}
		}
		return null;
	};
	const advance = (date: Date, minutes: number): Date | null => {
		if (!Number.isFinite(minutes) || minutes < 0) return null;
		let cursor = next(date),
			left = minutes * 60000;
		for (let i = 0; cursor && i < 36600; i++) {
			const w = intervals(cursor).find(
				(w) => w.start <= cursor! && w.end > cursor!,
			);
			if (!w) return null;
			const available = +w.end - +cursor;
			if (left <= available) return new Date(+cursor + left);
			left -= available;
			cursor = next(w.end);
		}
		return null;
	};
	return { intervals, plannedIntervals, next, advance };
}

/** Hard closures always win over exceptions, including overnight tails. */
export async function loadCalendarClosures(
	machine: string,
	conn: TxOrDb = db,
): Promise<Window[]> {
	const [holidays, maintenance] = await Promise.all([
		conn.execute(
			sql`select t.tarih,t.baslangic_saati,t.bitis_saati from tatiller t where t.iptal_at IS NULL AND (not exists(select 1 from tatil_makineler tm where tm.tatil_id=t.id) or exists(select 1 from tatil_makineler tm where tm.tatil_id=t.id and tm.makine_id=${machine}))`,
		),
		conn.execute(
			sql`select baslangic_tarih,bitis_tarih from makine_kapali_araliklar where makine_id=${machine} AND iptal_at IS NULL`,
		),
	]);
	const out: Window[] = [];
	for (const h of holidays[0] as unknown as any[]) {
		const a = localDate(h.tarih + "T" + h.baslangic_saati + ":00"),
			b = localDate(h.tarih + "T" + h.bitis_saati + ":00");
		if (b <= a) b.setDate(b.getDate() + 1);
		out.push({ start: a, end: b });
	}
	for (const c of maintenance[0] as unknown as any[])
		out.push({
			start: localDate(c.baslangic_tarih + "T00:00:00"),
			end: new Date(+localDate(c.bitis_tarih + "T00:00:00") + 86400000),
		});
	return mergeWindows(out);
}
