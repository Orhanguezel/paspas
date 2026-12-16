import { beforeEach, afterEach, describe, it, expect } from "bun:test";
import { webResearch, resetWebResearchCircuit } from "../web-research";
const suite = process.env.RUN_DB_INTEGRATION === "1" ? describe : describe.skip;
suite("CRM sourced web research protocol", () => {
  const realFetch = globalThis.fetch,
    oldKey = process.env.OPENAI_API_KEY;
  beforeEach(() => {
    if (process.env.DB_NAME !== "paspas_crm_enrichment_test")
      throw Error("Requires isolated DB");
    process.env.OPENAI_API_KEY = "local-provider-test";
    resetWebResearchCircuit();
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    if (oldKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = oldKey;
  });
  const output = (value: unknown, search = true) => ({
    status: "completed",
    output: [
      ...(search ? [{ type: "web_search_call", action: { sources: [] } }] : []),
      {
        type: "message",
        content: [
          { type: "output_text", text: JSON.stringify(value), annotations: [] },
        ],
      },
    ],
  });
  it("uses Responses live web search rather than treating a plain model answer as research", async () => {
    let body: any;
    globalThis.fetch = (async (_url: any, args: any) => {
      body = JSON.parse(args.body);
      return Response.json(
        output({
          companyName: "Test Company",
          country: "DE",
          website: "https://company.example",
          facts: [],
          note: "Firma kaynağı yok.",
        }),
      );
    }) as any;
    const result = await webResearch("Test Company", "DE", null);
    expect(body.tools[0].type).toBe("web_search");
    expect(body.tool_choice).toBe("required");
    expect(body.store).toBe(false);
    expect(body.input).not.toContain("local-provider-test");
    expect(result.facts).toHaveLength(0);
  });
  it("rejects a reply without a web-search call and surfaces a provider failure", async () => {
    globalThis.fetch = (async () => Response.json(output({}, false))) as any;
    await expect(
      webResearch("Test Company", "DE", null, async (_n, _c, _d, reason) => {
        throw Error(reason);
      }),
    ).rejects.toThrow("tamamlanamadı");
    globalThis.fetch = (async () => new Response("", { status: 429 })) as any;
    await expect(
      webResearch("Test Company", "DE", null, async (_n, _c, _d, reason) => {
        throw Error(reason);
      }),
    ).rejects.toThrow("HTTP 429");
  });
  it("never accepts an unrelated domain or country even when a model provides plausible contact values", async () => {
    globalThis.fetch = (async () =>
      Response.json(
        output({
          companyName: "Test Company",
          country: "DE",
          website: "https://company.example",
          facts: [
            {
              field: "email",
              value: "invented@company.example",
              sourceUrl: "https://unrelated.example/contact",
              quote: "invented@company.example",
            },
          ],
          note: "Untrusted model output",
        }),
      )) as any;
    expect((await webResearch("Test Company", "DE", null)).facts).toHaveLength(
      0,
    );
    globalThis.fetch = (async () =>
      Response.json(
        output({
          companyName: "Test Company",
          country: "US",
          website: "https://company.example",
          facts: [],
          note: "Untrusted model output",
        }),
      )) as any;
    expect((await webResearch("Test Company", "DE", null)).note).toContain(
      "ülkesi",
    );
  });
  it("falls back on exhausted API credits and avoids repeating the failed paid call for every firm", async () => {
    let calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      return Response.json(
        {
          error: {
            code: "credit_balance_exhausted",
            type: "insufficient_quota",
          },
        },
        { status: 429 },
      );
    }) as any;
    const fallback = async () => ({
      companyName: "Test Company",
      country: "DE",
      website: null,
      facts: [],
      note: "Public source fallback",
    });
    expect((await webResearch("Test Company", "DE", null, fallback)).note).toBe(
      "Public source fallback",
    );
    await webResearch("Test Company", "DE", null, fallback);
    expect(calls).toBe(1);
  });
});
