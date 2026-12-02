import { beforeAll, afterAll, describe, it, expect } from "bun:test";
import Fastify from "fastify";
import { randomUUID } from "node:crypto";
import { pool } from "@/db/client";
import { registerPromatsMcp } from "@/modules/promats_mcp/mcp";
import { jetonOlustur } from "@/modules/promats_mcp/jeton";
import { createJob } from "../repository";
const suite = process.env.RUN_DB_INTEGRATION === "1" ? describe : describe.skip;
suite("Real MCP CRM scope and file contract", () => {
  let app: ReturnType<typeof Fastify>, origin: string;
  const user = "27100000-0000-4000-8000-000000000099";
  const tokens: Record<string, string> = {};
  beforeAll(async () => {
    if (
      process.env.DB_NAME !== "paspas_crm_enrichment_test" ||
      process.env.DB_PORT !== "33079"
    )
      throw Error("Requires isolated CRM DB");
    await pool.execute(
      "INSERT IGNORE INTO users(id,email,password_hash,full_name,is_active) VALUES (?,'crm-mcp-test@example.invalid','test-only','CRM test',1)",
      [user],
    );
    await pool.execute(
      "INSERT IGNORE INTO user_roles(id,user_id,role) VALUES (?,?,'admin')",
      [randomUUID(), user],
    );
    for (const [key, scopes] of Object.entries({
      old: ["okuma", "not"],
      read: ["crm_okuma"],
      research: ["crm_okuma", "crm_arastirma"],
      import: ["crm_okuma", "crm_aktarim"],
    }))
      tokens[key] = (
        await jetonOlustur(user, "Local scope test", scopes as any, 30)
      ).jeton;
    app = Fastify();
    await app.register(registerPromatsMcp, { prefix: "/api" });
    origin = await app.listen({ host: "127.0.0.1", port: 0 });
  });
  afterAll(async () => {
    await app.close();
    await pool.execute("DELETE FROM promats_mcp_jeton WHERE user_id=?", [user]);
    await pool.execute("DELETE FROM user_roles WHERE user_id=?", [user]);
    await pool.execute("DELETE FROM users WHERE id=?", [user]);
  });
  const rpc = async (scope: string, method: string, params: unknown = {}) => {
    const r = await fetch(origin + "/api/mcp", {
      method: "POST",
      headers: {
        authorization: "Bearer " + tokens[scope],
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    return { status: r.status, body: (await r.json()) as any };
  };
  it("existing scopes expose no new CRM tool; read access exposes no CRM writer", async () => {
    const old = await rpc("old", "tools/list");
    expect(old.status).toBe(200);
    expect(old.body.result.tools).toHaveLength(9);
    expect(old.body.result.tools.some((tool: any) => tool.name === 'baglanti_testi')).toBe(true);
    expect(
      old.body.result.tools.some((t: any) => t.name.startsWith("crm_")),
    ).toBe(false);
    const read = await rpc("read", "tools/list");
    expect(read.body.result.tools.map((t: any) => t.name).sort()).toEqual([
      "baglanti_testi",
      "crm_adaylari_listele",
      "crm_firma_calismasi_oku",
      "crm_firma_oku",
      "crm_firmalari_ara",
      "crm_is_durumu_oku",
      "crm_kaynak_celiskileri_oku",
    ]);
  });
  it("advertises the actual ChatGPT file-parameter schema and separates import from research", async () => {
    const list = await rpc("import", "tools/list");
    const file = list.body.result.tools.find(
      (t: any) => t.name === "crm_excel_onizle",
    );
    expect(file._meta["openai/fileParams"]).toEqual(["file"]);
    expect(
      Object.keys(file.inputSchema.properties.file.properties).sort(),
    ).toEqual(["download_url", "file_id", "file_name", "mime_type"]);
    expect(file.inputSchema.properties.file.required.sort()).toEqual([
      "download_url",
      "file_id",
    ]);
    expect(
      list.body.result.tools.some(
        (t: any) => t.name === "crm_bilgileri_doldur_onizle",
      ),
    ).toBe(false);
  });
  it("cannot import via a research-only grant even if a job id is known", async () => {
    const job = await createJob(
      user,
      "import",
      "no write",
      {},
      { rows: [], summary: {} },
    );
    const result = await rpc("research", "tools/call", {
      name: "crm_onizlemeyi_uygula",
      arguments: {
        jobId: job.id,
        revision: job.revision,
        rows: [2],
        proposalIds: [],
        overwrite: false,
        confirm: true,
      },
    });
    expect(result.body.result.isError).toBe(true);
    expect(result.body.result.content[0].text).toContain("kapsamı yok");
  });
  it("rejects private file URLs and leaves company rows untouched", async () => {
    const [before] = await pool.query<any[]>(
      "SELECT COUNT(*) n FROM musteriler",
    );
    const r = await rpc("import", "tools/call", {
      name: "crm_excel_onizle",
      arguments: {
        file: {
          file_id: "file-test",
          download_url: "https://127.0.0.1/secret",
          file_name: "test.xlsx",
        },
      },
    });
    expect(r.body.result.isError).toBe(true);
    const [after] = await pool.query<any[]>(
      "SELECT COUNT(*) n FROM musteriler",
    );
    expect(after[0].n).toBe(before[0].n);
  });
});
