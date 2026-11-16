import { afterEach, describe, expect, it } from "bun:test";
import Fastify from "fastify";
import jwt from "@fastify/jwt";
import { pool } from "@/db/client";
import { registerSiteSettings } from "@/modules/siteSettings/router";
import { registerSiteSettingsAdmin } from "@/modules/siteSettings/admin.routes";
import { getSerperApiKey, serperLinks } from "../serper";
import { webResearch } from "../web-research";
import { publicWebResearch } from "../public-web";

const suite = process.env.RUN_DB_INTEGRATION === "1" ? describe : describe.skip;
suite("Serper settings and source-backed research", () => {
  const realFetch = globalThis.fetch;
  const key = "isolated-serper-fixture";
  const guard = () => {
    if (process.env.DB_NAME !== "paspas_crm_enrichment_test" || process.env.DB_PORT !== "33079")
      throw Error("Requires isolated CRM DB");
  };
  afterEach(async () => {
    globalThis.fetch = realFetch;
    guard();
    await pool.execute("DELETE FROM site_settings WHERE `key`='serper_api_key'");
  });
  it("saves and loads the key through the existing admin API while hiding it on all public reads", async () => {
    guard();
    const app = Fastify();
    await app.register(jwt, {secret:"isolated-settings"});
    await app.register(registerSiteSettings);
    await app.register(registerSiteSettingsAdmin, {prefix:"/admin"});
    const headers = {authorization:"Bearer "+app.jwt.sign({sub:"settings-owner",role:"admin",roles:["admin"]})};
    try {
      expect((await app.inject({method:"PUT",url:"/admin/site_settings/serper_api_key",payload:{value:key}})).statusCode).toBe(401);
      const saved = await app.inject({method:"PUT",url:"/admin/site_settings/serper_api_key",headers,payload:{value:key}});
      expect(saved.statusCode).toBe(200);
      expect(await getSerperApiKey()).toBe(key);
      const loaded = await app.inject({url:"/admin/site_settings/list?keys=serper_api_key",headers});
      expect(loaded.json()[0].value).toBe(key);
      for (const url of ["/site_settings","/site_settings?keys=serper_api_key","/site_settings?key=serper_api_key","/site_settings?prefix=serper_"]) {
        const response = await app.inject({url});
        expect(response.statusCode).toBe(200);
        expect(response.body).not.toContain(key);
        expect(response.json().some((r: any) => r.key === "serper_api_key")).toBe(false);
      }
      expect((await app.inject({url:"/site_settings/serper_api_key"})).statusCode).toBe(404);
      expect((await app.inject({url:"/site_settings/SERPER_API_KEY"})).statusCode).toBe(404);
      expect((await app.inject({url:"/site_settings/serper_api_key%20"})).statusCode).toBe(404);
      await app.inject({method:"PUT",url:"/admin/site_settings/serper_api_key",headers,payload:{value:""}});
      expect(await getSerperApiKey()).toBe("");
    } finally { await app.close(); }
  });
  it("uses the saved Serper key before OpenAI or Brave and verifies actual official-page facts", async () => {
    guard();
    await pool.execute("INSERT INTO site_settings(id,`key`,value) VALUES (UUID(),'serper_api_key',?) ON DUPLICATE KEY UPDATE value=VALUES(value)",[JSON.stringify(key)]);
    const requests: string[] = [];
    globalThis.fetch = (async (url: any, args: any) => {
      requests.push(String(url));
      expect(args.headers["X-API-KEY"]).toBe(key);
      expect(JSON.parse(args.body).q).toContain("Example Company");
      return Response.json({organic:[{link:"https://company.example/contact"},{link:"https://unrelated.example"}]});
    }) as any;
    const page = async (url: string) => ({url,contentType:"text/html",body:Buffer.from("Example Company Germany info@company.example Telefon: +49 123 456789")});
    const result = await webResearch("Example Company","DE",null,(n,c,d,r,_fetch,apiKey) => publicWebResearch(n,c,d,r,page,apiKey));
    expect(requests).toEqual(["https://google.serper.dev/search"]);
    expect(result.facts.some(f => f.value === "info@company.example")).toBe(true);
    expect(result.unavailable).toBe(false);
  });
  it("deduplicates HTTPS results and exposes provider failures without leaking the API key", async () => {
    guard();
    const links = await serperLinks("Example",key,(async () => Response.json({organic:[{link:"https://company.example/"},{link:"https://company.example/"},{link:"http://insecure.example"},{link:"javascript:alert(1)"},{link:42}]})) as any);
    expect(links).toEqual(["https://company.example/"]);
    await expect(serperLinks("Example",key,(async () => new Response("secret body",{status:403})) as any)).rejects.toThrow("Serper arama API HTTP 403");
    await expect(serperLinks("Example",key,(async () => Response.json({message:"Invalid"})) as any)).rejects.toThrow("beklenen biçimde");
  });
});
