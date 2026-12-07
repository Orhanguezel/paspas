import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomBytes, randomUUID } from "node:crypto";
import jwt from "@fastify/jwt";
import multipart from "@fastify/multipart";
import Fastify from "fastify";
import * as XLSX from "xlsx";
import { env } from "@/core/env";
import { pool } from "@/db/client";
import { registerCrmEnrichment } from "../routes";
import type { Row } from "../repository";

const isolated = env.NODE_ENV === "test" && process.env.RUN_DB_INTEGRATION === "1" &&
  env.DB.host === "127.0.0.1" && env.DB.name === "paspas_cdfc8ec0_test";
const suite = isolated ? describe : describe.skip;

suite("Excel eşleştirme sağlayıcısı", () => {
  const app = Fastify();
  const actor = randomUUID();
  const base = "/admin/crm/veri-tamamlama";
  const providerUrl = "https://excel-provider.invalid/v1/responses";
  const realFetch = globalThis.fetch;
  const providerCalls: string[] = [];
  const savedProviderEnv = { key: process.env.OPENAI_API_KEY, base: process.env.OPENAI_API_BASE };
  let authorization: string;

  beforeAll(async () => {
    process.env.OPENAI_API_KEY = "local-excel-provider-fixture";
    process.env.OPENAI_API_BASE = new URL(".", providerUrl).href;
    globalThis.fetch = Object.assign(async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      expect(String(input)).toBe(providerUrl);
      expect(init?.method).toBe("POST");
      providerCalls.push(String(init?.body));
      return Response.json({ status: "completed", output: [{ content: [{ type: "output_text",
        text: JSON.stringify({ name: 2, country: 1 }) }] }] });
    }, { preconnect: realFetch.preconnect });
    await app.register(jwt, { secret: randomBytes(32).toString("hex") });
    await app.register(multipart);
    await app.register(registerCrmEnrichment, { prefix: "/admin" });
    await app.ready();
    authorization = "Bearer " + app.jwt.sign({ sub: actor, role: "admin" });
  });

  afterAll(async () => {
    globalThis.fetch = realFetch;
    if (savedProviderEnv.key === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = savedProviderEnv.key;
    if (savedProviderEnv.base === undefined) delete process.env.OPENAI_API_BASE;
    else process.env.OPENAI_API_BASE = savedProviderEnv.base;
    await pool.execute("DELETE FROM crm_research_jobs WHERE actor_id=?", [actor]);
    await app.close();
  });

  it("Pazar önerisini verir, seçilen firmayı önizlemede korur ve eski revizyonu çağrı yapmadan reddeder", async () => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
      ["Firma adı", "Pazar", "Alternatif Unvan", "Manuel Unvan"],
      ["Kurgusal Standart A", "Almanya", "Kurgusal Alternatif A", "Kurgusal Manuel A"],
      ["Kurgusal Standart B", "Fransa", "Kurgusal Alternatif B", "Kurgusal Manuel B"],
    ]), "Kurgusal Adaylar");
    const bytes = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(bytes)]), "kurgusal-adaylar.xlsx");
    form.append("mapping", JSON.stringify({ name: "Manuel Unvan" }));
    const request = new Request("http://fixture.invalid", { method: "POST", body: form });
    const upload = await app.inject({ method: "POST", url: base + "/excel-onizle",
      headers: { authorization, "content-type": request.headers.get("content-type")! },
      payload: Buffer.from(await request.arrayBuffer()) });
    expect(upload.statusCode).toBe(200);
    const initial = upload.json();
    expect(initial.result.mapping).toMatchObject({ name: "Manuel Unvan", country: "" });
    const job = base + "/isler/" + initial.id;
    const post = (path: string, payload: Record<string, unknown>) =>
      app.inject({ method: "POST", url: job + path, headers: { authorization }, payload });
    const suggestion = await post("/excel-esleme-oneri", { revision: initial.revision });
    expect(suggestion.statusCode).toBe(200);
    expect(suggestion.json().mapping).toEqual({ name: "Alternatif Unvan", country: "Pazar" });
    expect(providerCalls).toHaveLength(1);
    expect(providerCalls[0]).toContain("ülke adı veya kodu");
    expect(providerCalls[0]).not.toMatch(/Almanya|Fransa|Kurgusal Manuel/);

    const refresh = await post("/excel-esleme", { revision: initial.revision,
      mapping: { ...initial.result.mapping, country: suggestion.json().mapping.country } });
    expect(refresh.statusCode).toBe(200);
    const updated = refresh.json();
    expect(updated.id).toBe(initial.id);
    expect(updated.revision).not.toBe(initial.revision);
    expect(updated.result.mapping).toMatchObject({ name: "Manuel Unvan", country: "Pazar" });
    expect(updated.result.rows.map(({ values }: { values: Record<string, string> }) => [values.name, values.country]))
      .toEqual([["Kurgusal Manuel A", "Almanya"], ["Kurgusal Manuel B", "Fransa"]]);
    const persisted = await app.inject({ method: "GET", url: job, headers: { authorization } });
    expect(persisted.json().revision).toBe(updated.revision);
    const stale = await post("/excel-esleme-oneri", { revision: initial.revision });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().error.message).toMatch(/Güncel Excel önizlemesini açın/);
    expect(providerCalls).toHaveLength(1);
    const [[count]] = await pool.query<Row[]>("SELECT COUNT(*) AS n FROM musteriler");
    expect(Number(count.n)).toBe(0);
  });
});
