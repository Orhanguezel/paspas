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
  it("requires explicit contact and field approval and rejects stale company state", async () => {
    const customerId=randomUUID(), other=randomUUID();
    await pool.execute("INSERT INTO musteriler(id,tur,kod,ad,email) VALUES (?,'musteri','TEST-C1','Example One','info@example.invalid'),(?,'musteri','TEST-C2','Example Two',NULL)",[customerId,other]);
    const call=async(scope:string,name:string,args:object)=>{
      const r=await rpc(scope,"tools/call",{name,arguments:args});
      const result=r.body.result;
      if (!result || result.isError) return null;
      return JSON.parse(result.content[0].text);
    };
    const prepare=(contacts:object[],approvals:object[]=[])=>call("research","crm_yetkilileri_onizle",{contacts,approvals});
    const apply=(job:any,overwrite=false,scope="research")=>call(scope,"crm_onizlemeyi_uygula",{
      jobId:job.id,revision:job.revision,confirm:true,overwrite,
      proposalIds:job.items.flatMap((i:any)=>i.contactProposals.map((p:any)=>p.id))
    });
    try {
      const row={customerId,name:"Test Yetkili",title:"Satış",email:"test.one@example.invalid",whatsapp:"+905551111111",linkedin:"https://www.linkedin.com/in/example-one/"};
      const preview=await prepare([row,row,{...row,customerId:other},{customerId,name:"Test İki",phone:"1234567890"}]);
      expect(preview?.summary.contacts).toBe(3);
      expect(await apply(preview,false,"import")).toBeNull();
      expect((await apply(preview))?.created).toBe(3);
      expect((await apply(preview))?.alreadyApplied).toBe(true);
      const [[person]]=await pool.execute<any[]>("SELECT id,title,whatsapp_enabled FROM crm_company_contacts WHERE customer_id=? AND name=?",[customerId,row.name]);
      expect(person.whatsapp_enabled).toBe(1);
      const change={customerId,contactId:person.id,title:"Satın alma"};
      const held=await prepare([change]);
      expect(held.summary.contacts).toBe(0);
      const approved=await prepare([change],[held.review[0].confirmation]);
      expect(await apply(approved)).toBeNull();
      expect((await apply(approved,true)).fields).toBe(1);
      const stale=await prepare([{customerId,contactId:person.id,note:"Test verisi"}]);
      await pool.execute("UPDATE crm_company_contacts SET title='Güncel' WHERE id=?",[person.id]);
      expect(await apply(stale)).toBeNull();
      const [[unchanged]]=await pool.execute<any[]>("SELECT m.email,c.note,c.title FROM musteriler m JOIN crm_company_contacts c ON c.customer_id=m.id WHERE c.id=?",[person.id]);
      expect(unchanged).toMatchObject({email:"info@example.invalid",title:"Güncel",note:null});
    } finally {
      await pool.execute("DELETE FROM crm_company_contacts WHERE customer_id IN (?,?)",[customerId,other]);
      await pool.execute("DELETE FROM musteriler WHERE id IN (?,?)",[customerId,other]);
    }
  });
  it("previews a 20-company selection, preserves the selected scope and blocks duplicate research",async()=>{
    const {selectedJob}=await import("../selected-jobs");
    const selected=Array.from({length:20},(_,i)=>({id:randomUUID(),code:"STAGE1-"+i}));
    let jobId:string|undefined;
    try {
      await pool.query("INSERT INTO musteriler(id,tur,kod,ad,email) VALUES ?",[selected.map((r,i)=>[r.id,"musteri",r.code,"Sample "+i,i===0?"known@example.invalid":null])]);
      const request={selected,mode:"company" as const,fields:["email" as const],strategy:"missing" as const,web:false};
      const plan=await selectedJob(user,request);
      expect(plan.preview.length).toBe(19);
      expect(plan.preview.some(p=>p.customerId===selected[0].id)).toBe(false);
      const start=await selectedJob(user,{...request,revision:plan.revision});
      expect("jobId" in start).toBe(true);
      jobId="jobId" in start ? start.jobId:undefined;
      const second=await selectedJob(user,request);
      expect(second.preview.length).toBe(0);
      expect(second.busy.length).toBe(19);
      await expect(selectedJob(user,{...request,revision:plan.revision})).rejects.toThrow();
    } finally {
      if(jobId) await pool.execute("DELETE FROM crm_research_jobs WHERE id=? AND actor_id=?",[jobId,user]);
      await pool.query("DELETE FROM musteriler WHERE id IN (?)",[selected.map(row=>row.id)]);
    }
  });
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
      "crm_firma_alanlari_oku",
      "crm_firma_calismasi_oku",
      "crm_firma_oku",
      "crm_firmalari_ara",
      "crm_is_durumu_oku",
      "crm_kaynak_celiskileri_oku",
      "crm_kelime_gtip_bankasi_oku",
      "crm_yakinlik_bankasi_oku",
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
  it("applies only the selected evidence to an existing firm and treats duplicates as no change", async () => {
    const companyId = randomUUID();
    const otherCompanyId = randomUUID();
    await pool.execute(`INSERT INTO musteriler(id,tur,kod,ad,website_url)
      VALUES (?,'musteri','FIND-1','Research fixture','https://main.example'),(?,'musteri','FIND-2','Other fixture',NULL)`, [companyId, otherCompanyId]);
    try {
      const source = { sourceUrl: "https://research.example/evidence", sourceLabel: "Source fixture" };
      const companies = [
        { customerId: companyId, findings: [
          { ...source, kind: "research", value: "Product evidence for the existing firm" },
          { ...source, kind: "secondary_website", value: "https://alternate.example" },
          { ...source, kind: "whatsapp", value: "+40 771 734 135" },
        ] },
        { customerId: otherCompanyId, findings: [
          { ...source, kind: "research", value: "Do not apply this unselected finding" },
        ] },
      ];
      const call = async (scope: string, name: string, args: object) => {
        const result = await rpc(scope, "tools/call", { name, arguments: args });
        return { error: result.body.result.isError === true, data: JSON.parse(result.body.result.content[0].text) };
      };
      const preview = await call("research", "crm_mevcut_firma_bulgulari_onizle", { companies });
      expect(preview.error).toBe(false);
      expect(preview.data.items[0].companyFindings[1].before).toBe("https://main.example/");
      const applyArgs = {
        jobId: preview.data.id, revision: preview.data.revision, confirm: true,
        proposalIds: preview.data.items[0].companyFindings.map(({ id }: { id: string }) => id),
      };
      expect((await call("import", "crm_onizlemeyi_uygula", applyArgs)).error).toBe(true);
      const applied = await call("research", "crm_onizlemeyi_uygula", applyArgs);
      expect(applied.data.changed).toBe(true);
      expect(applied.data.companyResults[0].added).toHaveLength(3);
      expect(applied.data.companyResults[0].updated).toHaveLength(1);
      expect((await call("research", "crm_onizlemeyi_uygula", applyArgs)).data.alreadyApplied).toBe(true);

      const repeated = (await call("research", "crm_mevcut_firma_bulgulari_onizle", { companies })).data;
      const noChange = (await call("research", "crm_onizlemeyi_uygula", { ...applyArgs, jobId: repeated.id, revision: repeated.revision })).data;
      expect(noChange.changed).toBe(false);
      expect(noChange.companyResults[0].skipped).toHaveLength(3);
      const [[company]] = await pool.execute<any[]>(
        `SELECT m.website_url,p.whatsapp_phone,(SELECT COUNT(*) FROM crm_company_research WHERE customer_id=m.id) findings
         FROM musteriler m JOIN crm_company_profiles p ON p.customer_id=m.id WHERE m.id=?`,
        [companyId],
      );
      expect(company.website_url).toBe("https://main.example");
      expect(company.whatsapp_phone).toBe("+40771734135");
      expect(Number(company.findings)).toBe(3);
      const [[other]] = await pool.execute<any[]>("SELECT COUNT(*) findings FROM crm_company_research WHERE customer_id=?", [otherCompanyId]);
      expect(Number(other.findings)).toBe(0);
    } finally {
      await pool.execute("DELETE FROM crm_company_research WHERE customer_id IN (?,?)", [companyId, otherCompanyId]);
      await pool.execute("DELETE FROM crm_company_profiles WHERE customer_id IN (?,?)", [companyId, otherCompanyId]);
      await pool.execute("DELETE FROM musteriler WHERE id IN (?,?)", [companyId, otherCompanyId]);
    }
  });
  it("writes selected ERP profile fields atomically and queues the same firm's customs lookup", async () => {
    const companyId = randomUUID();
    await pool.execute(`INSERT INTO musteriler(id,tur,kod,ad) VALUES (?,'musteri','PROFILE-1','Firm Profile fixture')`, [companyId]);
    const invoke = async (name: string, args: object) => {
      const { body } = await rpc("research", "tools/call", { name, arguments: args });
      expect(body.result.isError).not.toBe(true);
      return JSON.parse(body.result.content[0].text);
    };
    try {
      const preview = await invoke("crm_firma_alanlari_onizle", { customerId: companyId,
        fields: { country: "Romanya", source: "Fixture", priority: 85, turkeyImport: "yes" }, sourceNote: "Controlled test" });
      const proposalIds = preview.items[0].companyFields
        .filter((entry: { field: string }) => entry.field !== "turkeyImport")
        .map((entry: { id: string }) => entry.id);
      const result = await invoke("crm_onizlemeyi_uygula", { jobId: preview.id, revision: preview.revision, proposalIds, confirm: true });
      expect(result.profileChanges.code).toBe("PROFILE-1");
      expect(result.fields).toBe(3);
      const readback = await invoke("crm_firma_alanlari_oku", { customerId: companyId });
      expect(readback.fields).toMatchObject({ country: "RO", source: "Fixture", priority: 85 });
      expect(readback.fields.turkeyImport).toBeUndefined();
      const [[queue]] = await pool.execute<any[]>(
        `SELECT status FROM crm_research_jobs
         WHERE kind='customs_company_search' AND JSON_CONTAINS(input_json, JSON_QUOTE(?), '$.ids')`, [companyId]);
      expect(queue.status).toBe("queued");
    } finally {
      await pool.execute("DELETE FROM crm_company_profiles WHERE customer_id=?", [companyId]);
      await pool.execute("DELETE FROM crm_company_identity WHERE customer_id=?", [companyId]);
      await pool.execute("DELETE FROM musteriler WHERE id=?", [companyId]);
    }
  });
});
