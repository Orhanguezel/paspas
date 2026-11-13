import { describe, it, expect } from "bun:test";
import { calendarEngine, localDate, type Calendars } from "../makine-takvim";
const d = (s: string) => localDate(s);
const shifts = [
	{
		id: "day",
		ad: "Gündüz",
		baslangic_saati: "07:30",
		bitis_saati: "19:30",
		is_active: 1,
	},
	{
		id: "night",
		ad: "Gece",
		baslangic_saati: "19:30",
		bitis_saati: "07:30",
		is_active: 1,
	},
	{
		id: "a",
		ad: "A",
		baslangic_saati: "08:00",
		bitis_saati: "16:00",
		is_active: 1,
	},
	{
		id: "b",
		ad: "B",
		baslangic_saati: "16:00",
		bitis_saati: "00:00",
		is_active: 1,
	},
	{
		id: "c",
		ad: "C",
		baslangic_saati: "00:00",
		bitis_saati: "08:00",
		is_active: 1,
	},
];
const weekly = (ids: string[], weekend: string[] = []) =>
	Array.from({ length: 7 }, (_, i) => (i % 6 === 0 ? weekend : ids));
function data(days = weekly(["day"])): Calendars {
	return {
		versions: [
			{
				id: "v1",
				makine_id: "m",
				gecerli_baslangic: "2026-01-01 00:00:00",
				gecerli_bitis: null,
				haftalik: { days },
				kaynak: "yonetici",
				created_at: "2026-01-01",
			},
		],
		exceptions: [],
		shifts,
		history: [],
	} as unknown as Calendars;
}
const engine = (c = data(), closed: { start: Date; end: Date }[] = []) =>
	calendarEngine("m", c, new Map(), closed);
const at = (s: string) => d("2026-" + s);
describe("Machine calendar intervals and effective history", () => {
	it("Friday 18:30 plus 3 net hours ends Monday 09:30, next job same instant", () => {
		const e = engine();
		const end = e.advance(at("11-13T18:30:00"), 180);
		expect(end).toEqual(at("11-16T09:30:00"));
		expect(e.next(end!)).toEqual(end);
	});
	it("keeps different machine day/day+night patterns distinct", () => {
		expect(engine().advance(at("11-13T18:30:00"), 180)).toEqual(
			at("11-16T09:30:00"),
		);
		expect(
			engine(data(weekly(["day", "night"]))).advance(at("11-13T18:30:00"), 180),
		).toEqual(at("11-13T21:30:00"));
	});
	it("supports two versus three arbitrary common shifts", () => {
		const start = at("11-16T08:00:00");
		expect(engine(data(weekly(["a", "b"]))).advance(start, 1080)).toEqual(
			at("11-17T10:00:00"),
		);
		expect(engine(data(weekly(["a", "b", "c"]))).advance(start, 1080)).toEqual(
			at("11-17T02:00:00"),
		);
	});
	it("supports weekday3/weekend1", () => {
		const e = engine(data(weekly(["a", "b", "c"], ["a"])));
		expect(
			e
				.intervals(at("11-14T00:00:00"))
				.reduce((s, w) => s + (+w.end - +w.start) / 3600000, 0),
		).toBe(8);
	});
	it("adds Saturday overtime then returns to normal week", () => {
		const c = data();
		c.exceptions.push({
			id: "e",
			makine_id: "m",
			baslangic: "2026-11-14",
			bitis: "2026-11-14",
			vardiyalar: ["day"],
			saatler: [],
			aciklama: "",
		});
		const e = engine(c);
		expect(e.advance(at("11-13T18:30:00"), 180)).toEqual(at("11-14T09:30:00"));
		expect(e.intervals(at("11-21T00:00:00"))).toEqual([]);
	});
	it("closes Sunday in a 7 day calendar", () => {
		const c = data(weekly(["day"], ["day"]));
		c.exceptions.push({
			id: "e",
			makine_id: "m",
			baslangic: "2026-11-15",
			bitis: "2026-11-15",
			vardiyalar: [],
			saatler: [],
			aciklama: "",
		});
		expect(engine(c).intervals(at("11-15T00:00:00"))).toEqual([]);
	});
	it("custom overnight exception belongs to starting day", () => {
		const c = data();
		c.exceptions.push({
			id: "e",
			makine_id: "m",
			baslangic: "2026-11-14",
			bitis: "2026-11-14",
			vardiyalar: [],
			saatler: [{ start: "22:00", end: "02:00" }],
			aciklama: "",
		});
		expect(engine(c).advance(at("11-14T23:00:00"), 120)).toEqual(
			at("11-15T01:00:00"),
		);
	});
	it("hard closures subtract overnight spill even on closed workday", () => {
		const c = data(weekly(["night"]));
		const e = engine(c, [
			{ start: at("11-14T00:00:00"), end: at("11-14T08:00:00") },
		]);
		expect(e.intervals(at("11-14T00:00:00"))).toEqual([]);
	});
	it("temporary calendar restores prior version at exact boundary", () => {
		const c = data();
		c.versions.push({
			...c.versions[0],
			id: "v2",
			gecerli_baslangic: "2026-11-16 10:00:00",
			gecerli_bitis: "2026-11-17 12:00:00",
			haftalik: { days: weekly([]) },
		});
		const e = engine(c);
		expect(e.advance(at("11-16T09:00:00"), 120)).toEqual(at("11-17T13:00:00"));
	});
	it("empty/undefined calendar cannot invent finish", () => {
		const c = data(weekly([]));
		expect(engine(c).advance(at("11-16T09:00:00"), 120)).toBeNull();
		c.versions = [];
		expect(engine(c).next(at("11-16T09:00:00"))).toBeNull();
	});
	it("retains exact seconds from accepted 6055sets x2press x32sec test", () => {
		expect(
			engine().advance(at("11-13T07:30:00"), (6055 * 2 * 32) / 60),
		).toEqual(at("11-25T19:08:40"));
	});
	it("uses dated common shift definition instead of hardcoded day/night", () => {
		const c = data();
		c.history.push({
			id: "h",
			vardiya_id: "day",
			ad: "Old",
			baslangic_saati: "10:00",
			bitis_saati: "12:00",
			is_active: 1,
			gecerli_baslangic: d("2026-01-01T00:00:00"),
			gecerli_bitis: d("2026-11-16T00:00:00"),
		} as any);
		expect(engine(c).next(at("11-13T08:00:00"))).toEqual(at("11-13T10:00:00"));
		expect(engine(c).next(at("11-16T07:00:00"))).toEqual(at("11-16T07:30:00"));
	});
});
