import { describe, expect, it } from "bun:test";

import { listGantt, updateGanttItem } from "../controller";
import { isListedInRange } from "../repository";
import { listQuerySchema, patchSchema } from "../validation";

type FakeReply = {
  statusCode?: number;
  payload?: unknown;
  code: (statusCode: number) => FakeReply;
  send: (payload: unknown) => unknown;
};

function createFakeReply(): FakeReply {
  return {
    code(statusCode: number) {
      this.statusCode = statusCode;
      return this;
    },
    send(payload: unknown) {
      this.payload = payload;
      return payload;
    },
  };
}

describe("gantt validation", () => {
  it("applies default list query values", () => {
    const parsed = listQuerySchema.parse({});

    expect(parsed.limit).toBe(300);
    expect(parsed.offset).toBe(0);
  });

  it("rejects invalid list query values", () => {
    expect(listQuerySchema.safeParse({ limit: 0 }).success).toBe(false);
    expect(listQuerySchema.safeParse({ offset: -1 }).success).toBe(false);
    expect(listQuerySchema.safeParse({ dateFrom: "04-03-2026" }).success).toBe(false);
    expect(listQuerySchema.safeParse({ dateTo: "2026/03/04" }).success).toBe(false);
  });

  it("accepts nullable patch dates", () => {
    expect(patchSchema.safeParse({ baslangicTarihi: null }).success).toBe(true);
    expect(patchSchema.safeParse({ bitisTarihi: null }).success).toBe(true);
  });

  it("rejects empty patch body", () => {
    const parsed = patchSchema.safeParse({});

    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues.some((issue) => issue.message === "en_az_bir_alan_gonderilmeli")).toBe(true);
    }
  });
});

describe("gantt aralığı", () => {
  const from = new Date("2026-12-24T00:00:00Z");
  const to = new Date("2026-12-26T23:59:59Z");
  const item = { bitti: false, baslangicTarihi: "2026-12-30T08:33:00Z", bitisTarihi: "2026-12-31T06:00:00Z" };

  it("açık iş aralığın dışında olsa da listelenir", () => {
    for (const durum of ["bekliyor", "calisiyor", "duraklatildi"]) {
      expect(isListedInRange({ ...item, durum }, from, to)).toBe(true);
      expect(isListedInRange({ durum, bitti: false, baslangicTarihi: null, bitisTarihi: null }, from, new Date("2020-01-01"))).toBe(true);
    }
  });

  it("biten iş yalnız aralığa değiyorsa listelenir", () => {
    const done = { ...item, durum: "tamamlandi", bitti: true };
    expect(isListedInRange(done, from, to)).toBe(false);
    expect(isListedInRange({ ...done, baslangicTarihi: "2026-12-20T00:00:00Z", bitisTarihi: "2026-12-24T05:00:00Z" }, from, to)).toBe(true);
    expect(isListedInRange({ ...done, baslangicTarihi: "2026-12-20T00:00:00Z", bitisTarihi: "2026-12-23T05:00:00Z" }, from, to)).toBe(false);
  });
});

describe("gantt controller", () => {
  it("returns 400 on invalid list query", async () => {
    const req = {
      query: { limit: 0 },
      log: { error: () => {} },
    } as any;
    const reply = createFakeReply() as any;

    await listGantt(req, reply);

    expect(reply.statusCode).toBe(400);
    expect(reply.payload).toMatchObject({
      error: { message: "gecersiz_sorgu_parametreleri" },
    });
  });

  it("returns 400 on empty patch body", async () => {
    const req = {
      params: { id: "test-id" },
      body: {},
      log: { error: () => {} },
    } as any;
    const reply = createFakeReply() as any;

    await updateGanttItem(req, reply);

    expect(reply.statusCode).toBe(400);
    expect(reply.payload).toMatchObject({
      error: { message: "gecersiz_istek_govdesi" },
    });
  });
});
