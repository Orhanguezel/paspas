import {
  beforeAll,
  beforeEach,
  afterAll,
  describe,
  it,
  expect,
} from "bun:test";
import { randomUUID } from "node:crypto";
import * as XLSX from "xlsx";
import Fastify from "fastify";
import jwt from "@fastify/jwt";
import multipart from "@fastify/multipart";
import { pool } from "@/db/client";
import { createJob, getJob, snapshot, type Row } from "../repository";
import { previewImport } from "../import-file";
import { applyJob, applySchema } from "../apply";
import {
  inspectCompany,
  addProposal,
  processNextResearch,
  type ResearchSources,
} from "../research";
import { registerCrmEnrichment } from "../routes";
import { hash } from "../identity";
import { previewIdentity } from "../preview";
import type { CompanyItem, Evidence } from "../types";
const suite = process.env.RUN_DB_INTEGRATION === "1" ? describe : describe.skip;
const actor = "crm-test-owner",
  firm = "27100000-0000-4000-8000-000000000001";
const file = (rows: unknown[][]) => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Adaylar");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
};
const applyInput = (job: any, extra: Record<string, unknown> = {}) =>
  applySchema.parse({
    revision: job.revision,
    confirm: true,
    rows:
      job.result?.rows
        ?.filter((r: any) => !["invalid", "conflict"].includes(r.action))
        .map((r: any) => r.row) ?? [],
    ...extra,
  });
suite("CRM research and import transactions", () => {
  let app: ReturnType<typeof Fastify>, origin: string, token: string;
  beforeAll(async () => {
    if (
      process.env.DB_NAME !== "paspas_crm_enrichment_test" ||
      process.env.DB_PORT !== "33079"
    )
      throw Error("Requires isolated CRM DB");
    app = Fastify();
    await app.register(jwt, { secret: "crm-isolated" });
    await app.register(multipart);
    await app.register(registerCrmEnrichment, { prefix: "/admin" });
    origin = await app.listen({ host: "127.0.0.1", port: 0 });
    token = app.jwt.sign({ sub: actor, role: "admin", roles: ["admin"] });
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    const c = await pool.getConnection();
    try {
      await c.query("SET FOREIGN_KEY_CHECKS=0");
      for (const table of [
        "crm_company_identity",
        "crm_research_jobs",
        "crm_company_field_evidence",
        "crm_company_contacts",
        "crm_company_profiles",
        "crm_company_research",
        "crm_company_product_interest",
        "musteriler",
        "admin_audit_logs",
      ])
        await c.query("TRUNCATE TABLE " + table);
    } finally {
      await c.query("SET FOREIGN_KEY_CHECKS=1");
      c.release();
    }
  });
  const seed = async () => {
    await pool.execute(
      "INSERT INTO musteriler(id,kod,ad,tur,musteri_durumu,email) VALUES (?, 'PRM-TEST','Test Company','musteri','aday',NULL)",
      [firm],
    );
    await pool.execute(
      "INSERT INTO crm_company_profiles(customer_id,company_note) VALUES (?, 'Lead Desk kaynak listesi: Almanya · test')",
      [firm],
    );
  };
  const count = async (table: string) =>
    Number(
      (await pool.query<Row[]>("SELECT COUNT(*) n FROM " + table))[0][0].n,
    );
  it("real HTTP requires CRM admin permission and isolates job ownership", async () => {
    const r = await fetch(origin + "/admin/crm/veri-tamamlama/adaylar");
    expect(r.status).toBe(401);
    const op = app.jwt.sign({
      sub: "op",
      role: "operator",
      roles: ["operator"],
    });
    expect(
      (
        await fetch(origin + "/admin/crm/veri-tamamlama/adaylar", {
          headers: { authorization: "Bearer " + op },
        })
      ).status,
    ).toBe(403);
    const job = await createJob(
      actor,
      "identity",
      "test",
      {},
      { items: [], summary: {} },
    );
    await expect(getJob(job.id, "someone-else")).rejects.toThrow("ait değil");
    expect(
      (
        await fetch(origin + "/admin/crm/veri-tamamlama/isler/" + job.id, {
          headers: { authorization: "Bearer " + token },
        })
      ).status,
    ).toBe(200);
  });
  it("imports real Excel as candidates with structured country, contacts and traceable evidence; repeats do not duplicate", async () => {
    const bytes = file([
      ["Firma adı", "Ülke", "E-posta", "Telefon", "İlgili kişi"],
      ["New Company", "DEU", "info@example.invalid", "+49 001234567", "Alice"],
    ]);
    const j = await previewImport(actor, bytes, "leads.xlsx");
    expect(await count("musteriler")).toBe(0);
    const r = await applyJob(j.id, actor, applyInput(j));
    expect(r.created).toBe(1);
    expect(r.fields).toBeGreaterThan(3);
    const [m] = await pool.query<Row[]>("SELECT * FROM musteriler");
    expect(m[0].musteri_durumu).toBe("aday");
    expect(m[0].telefon).toBe("+49 001234567");
    expect(await count("crm_company_contacts")).toBe(1);
    expect(await count("crm_company_field_evidence")).toBeGreaterThan(3);
    expect((await applyJob(j.id, actor, applyInput(j))).alreadyApplied).toBe(
      true,
    );
    const again = await previewImport(actor, bytes, "leads.xlsx");
    expect(again.result?.summary.create).toBe(0);
    await applyJob(again.id, actor, applyInput(again));
    expect(await count("musteriler")).toBe(1);
    expect(await count("crm_company_contacts")).toBe(1);
  });
  it("saves people from a combined cell only after confirming the preview, without creating another company", async () => {
    const bytes = file([
      ["Firma adı", "Ülke", "İlgili kişi"],
      ["Örnek Firma", "DE", "Örnek Kaya | Satış | Not: Fuar görüşmesi\nDeneme Eren <deneme@example.invalid>"],
    ]);
    const initial = await previewImport(actor, bytes, "ornek.xlsx");
    await applyJob(initial.id, actor, applyInput(initial));
    expect(await count("crm_company_contacts")).toBe(0);

    const review = await previewImport(actor, bytes, "ornek.xlsx");
    const applied = await applyJob(review.id, actor, applyInput(review, { contactRows: [2] }));
    expect(applied.created).toBe(0);
    expect(await count("musteriler")).toBe(1);
    const [people] = await pool.query<Row[]>("SELECT name, title, email, note FROM crm_company_contacts ORDER BY name");
    expect(people).toEqual([
      { name: "Deneme Eren", title: null, email: "deneme@example.invalid", note: "ornek.xlsx" },
      { name: "Örnek Kaya", title: "Satış", email: null, note: "Fuar görüşmesi" },
    ]);
    expect((await applyJob(review.id, actor, applyInput(review, { contactRows: [2] }))).alreadyApplied).toBe(true);
    expect(await count("crm_company_contacts")).toBe(2);
  });
  it("preserves existing active status and filled values while adding missing fields and multiple contacts", async () => {
    await seed();
    await pool.execute(
      "UPDATE musteriler SET musteri_durumu='aktif',email='kept@example.invalid' WHERE id=?",
      [firm],
    );
    const j = await previewImport(
      actor,
      file([
        ["Company", "Country", "Email", "Phone", "Contact"],
        [
          "Test Company",
          "Germany",
          "alice@example.invalid",
          "+49 11111111",
          "Alice",
        ],
        ["Test Company", "DE", "bob@example.invalid", "+49 22222222", "Bob"],
      ]),
      "people.xlsx",
    );
    expect(j.result?.rows?.[1].duplicateOf).toBe(2);
    const r = await applyJob(j.id, actor, applyInput(j));
    expect(r.created).toBe(0);
    const s = await snapshot(firm);
    expect(s.company.email).toBe("kept@example.invalid");
    expect(s.company.musteri_durumu).toBe("aktif");
    expect(s.contacts).toHaveLength(2);
    expect(s.company.telefon).toBe("+49 11111111");
  });
  it("two previews of the same new firm cannot create two records concurrently", async () => {
    const bytes = file([
      ["Company", "Country"],
      ["Concurrent Firm", "TR"],
    ]);
    const a = await previewImport(actor, bytes, "a.xlsx"),
      b = await previewImport(actor, bytes, "b.xlsx");
    const r = await Promise.allSettled([
      applyJob(a.id, actor, applyInput(a)),
      applyJob(b.id, actor, applyInput(b)),
    ]);
    expect(r.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await count("musteriler")).toBe(1);
  });
  it("does not merge same names with different countries and does not apply invalid rows", async () => {
    await seed();
    const j = await previewImport(
      actor,
      file([
        ["Company", "Country", "Email"],
        ["Test Company", "IT", "valid@example.invalid"],
        ["Bad", "TR", "invalid"],
      ]),
      "mixed.xlsx",
    );
    expect(j.result?.rows?.map((r) => r.action)).toEqual([
      "conflict",
      "invalid",
    ]);
    await expect(
      applyJob(j.id, actor, applyInput(j, { rows: [2, 3] })),
    ).rejects.toThrow("Hatalı");
    expect(await count("musteriler")).toBe(1);
  });
  it("stale snapshots and an incorrect preview revision roll back all field writes", async () => {
    await seed();
    const j = await previewIdentity(actor, {
      customerId: firm,
      legalName: "Test Company",
      country: "DE",
      sourceNote: "test source",
    });
    await expect(
      applyJob(
        j.id,
        actor,
        applyInput(j, {
          revision: "0".repeat(64),
          proposalIds: j.result!.items![0].proposals.map((p) => p.id),
        }),
      ),
    ).rejects.toThrow("Önizleme");
    await pool.execute(
      "UPDATE musteriler SET telefon='+49 33333333' WHERE id=?",
      [firm],
    );
    await expect(
      applyJob(
        j.id,
        actor,
        applyInput(j, {
          proposalIds: j.result!.items![0].proposals.map((p) => p.id),
        }),
      ),
    ).rejects.toThrow("sonra değişti");
    expect(await count("crm_company_identity")).toBe(0);
    expect(await count("crm_company_field_evidence")).toBe(0);
  });
  it("executes GTIP then contacts then web, and a source failure never silently skips the prerequisite", async () => {
    await seed();
    const calls: string[] = [];
    const sources: ResearchSources = {
      customs: async () => {
        calls.push("customs");
        return { prefix: "Test", matches: [], hasMore: false };
      },
      contacts: async () => {
        calls.push("contacts");
        return [];
      },
      web: async () => {
        calls.push("web");
        return {
          companyName: "Test Company",
          country: "DE",
          website: null,
          facts: [],
          note: "none",
        };
      },
    };
    const i = await inspectCompany(firm, true, undefined, sources);
    expect(calls).toEqual(["customs", "contacts", "web"]);
    expect(i.steps.map((s) => s.name)).toEqual([
      "customs",
      "contact_pool",
      "web",
    ]);
    calls.length = 0;
    sources.customs = async () => {
      calls.push("customs");
      throw Error("offline");
    };
    const failed = await inspectCompany(firm, true, undefined, sources);
    expect(calls).toEqual(["customs"]);
    expect(failed.steps[0].status).toBe("error");
  });
  it("a broad customs name match never becomes a data-fill proposal", async () => {
    await seed();
    const i = await inspectCompany(firm, false, undefined, {
      customs: async () => ({
        prefix: "Test",
        hasMore: false,
        matches: [
          {
            name: "TEST OTHER INC",
            role: "alici",
            country: "US",
            recordCount: 1,
            lastShipment: null,
            matchType: "first_four",
          },
        ],
      }),
      contacts: async () => [],
      web: async () => {
        throw Error("must not call");
      },
    });
    expect(i.identityStatus).toBe("unresolved");
    expect(
      i.proposals.every((p) =>
        ["country_code", "country_label"].includes(p.field),
      ),
    ).toBe(true);
  });
  it("requires separate overwrite consent, rejects two alternatives for one field and audits a successful update", async () => {
    await seed();
    await pool.execute(
      "UPDATE musteriler SET email='old@example.invalid' WHERE id=?",
      [firm],
    );
    const s = await snapshot(firm),
      item: CompanyItem = {
        customerId: firm,
        code: s.company.kod,
        name: s.company.ad,
        revision: s.revision,
        country: "DE",
        identityStatus: "review",
        proposals: [],
        candidates: [],
        steps: [],
      };
    const source: Evidence = {
      kind: "manual",
      label: "Source",
      observedAt: new Date().toISOString(),
    };
    addProposal(item, "email", "new@example.invalid", s.company.email, source);
    addProposal(
      item,
      "email",
      "other@example.invalid",
      s.company.email,
      source,
    );
    const j = await createJob(
      actor,
      "finding",
      "test",
      {},
      { items: [item], summary: {} },
    );
    await expect(
      applyJob(
        j.id,
        actor,
        applyInput(j, { proposalIds: [item.proposals[0].id] }),
      ),
    ).rejects.toThrow("ayrıca onay");
    await expect(
      applyJob(
        j.id,
        actor,
        applyInput(j, {
          proposalIds: item.proposals.map((p) => p.id),
          overwrite: true,
        }),
      ),
    ).rejects.toThrow("tek öneri");
    const done = await applyJob(
      j.id,
      actor,
      applyInput(j, { proposalIds: [item.proposals[0].id], overwrite: true }),
    );
    expect(done.fields).toBe(1);
    expect((await snapshot(firm)).company.email).toBe("new@example.invalid");
    expect(await count("admin_audit_logs")).toBe(1);
  });
  it("multipart HTTP preview and direct service parsing produce the same rows without writes", async () => {
    const bytes = file([
      ["Company", "Country"],
      ["HTTP Firm", "TR"],
    ]);
    const form = new FormData();
    form.append("file", new Blob([bytes]), "http.xlsx");
    const r = await fetch(origin + "/admin/crm/veri-tamamlama/excel-onizle", {
      method: "POST",
      headers: { authorization: "Bearer " + token },
      body: form,
    });
    expect(r.status).toBe(200);
    const http = (await r.json()) as any;
    const direct = await previewImport(actor, bytes, "http.xlsx");
    expect(http.result.rows).toEqual(direct.result?.rows);
    expect(await count("musteriler")).toBe(0);
  });
  it("resumes a large leased research job without sorting its JSON or rerunning recorded companies", async () => {
    await seed();
    const second = "27100000-0000-4000-8000-000000000002";
    await pool.execute(
      "INSERT INTO musteriler(id,kod,ad,tur,musteri_durumu) VALUES (?,'PRM-SECOND','Second Company','musteri','aday')",
      [second],
    );
    const completed: CompanyItem = {
      customerId: firm,
      code: "PRM-TEST",
      name: "Test Company",
      revision: (await snapshot(firm)).revision,
      country: "DE",
      identityStatus: "unresolved",
      proposals: [],
      candidates: [],
      steps: [{name:"customs", status:"done", detail:"source evidence ".repeat(60000)}],
    };
    const j = await createJob(actor, "research", "resume", {
      ids: [firm, second],
      web: false,
    });
    await pool.execute(
      "UPDATE crm_research_jobs SET status='running',attempts=1,lease_until=DATE_SUB(NOW(),INTERVAL 1 MINUTE),result_json=? WHERE id=?",
      [JSON.stringify({ items: [completed], summary: { firms: 1 } }), j.id],
    );
    const called: string[] = [];
    await processNextResearch(async (id) => {
      called.push(id);
      return { ...completed, customerId: id, name: "Second Company" };
    });
    expect(called).toEqual([second]);
    const done = await getJob(j.id, actor);
    expect(done.status).toBe("review");
    expect(done.result?.items).toHaveLength(2);
  });
  it("finishes every firm database pass before any internet pass", async () => {
    await seed();
    const second = "27100000-0000-4000-8000-000000000002";
    await pool.execute(
      "INSERT INTO musteriler(id,kod,ad,tur,musteri_durumu) VALUES (?,'PRM-SECOND','Second Company','musteri','aday')",
      [second],
    );
    const calls: string[] = [];
    const j = await createJob(actor, "research", "phases", {
      ids: [firm, second],
      web: true,
    });
    await processNextResearch(async (id, web) => {
      calls.push(id + ":" + web);
      return {
        customerId: id,
        code: "TEST",
        name: "Test",
        revision: (await snapshot(id)).revision,
        country: "DE",
        identityStatus: "unresolved",
        proposals: [],
        candidates: [],
        steps: [],
      };
    });
    expect(calls).toEqual([
      firm + ":false",
      second + ":false",
      firm + ":true",
      second + ":true",
    ]);
    expect((await getJob(j.id, actor)).result?.summary.webChecked).toBe(2);
  });

  it("stores an approved primary person without inventing private contact details or duplicating an existing contact", async () => {
    await seed();
    await pool.execute(
      "INSERT INTO crm_company_contacts(id,customer_id,name,email) VALUES (?,?,'Known Person','known@example.invalid')",
      [randomUUID(), firm],
    );
    const preview = async (name: string) => {
      const s = await snapshot(firm);
      const i: CompanyItem = {
        customerId: firm,
        code: "TEST",
        name: "Test Company",
        revision: s.revision,
        country: "DE",
        identityStatus: "review",
        proposals: [],
        candidates: [],
        steps: [],
      };
      addProposal(i, "ilgili_kisi", name, s.company.ilgili_kisi, {
        kind: "manual",
        label: "Reviewed public source",
        observedAt: new Date().toISOString(),
      });
      return createJob(
        actor,
        "finding",
        "primary",
        {},
        { items: [i], summary: {} },
      );
    };
    const first = await preview("Known Person");
    await applyJob(
      first.id,
      actor,
      applyInput(first, {
        proposalIds: first.result!.items![0].proposals.map((p) => p.id),
      }),
    );
    expect((await snapshot(firm)).contacts).toHaveLength(1);
    const next = await preview("Second Person");
    await applyJob(
      next.id,
      actor,
      applyInput(next, {
        proposalIds: next.result!.items![0].proposals.map((p) => p.id),
        overwrite: true,
      }),
    );
    const contacts = (await snapshot(firm)).contacts;
    expect(contacts).toHaveLength(2);
    expect(contacts.find((c) => c.name === "Second Person")?.email).toBeNull();
  });
});
