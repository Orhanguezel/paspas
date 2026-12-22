import { describe, it, expect, afterEach } from "bun:test";
import { webResearch } from "../web-research";
import {
  extractPublicFacts,
  pageMatchesCompany,
  publicWebResearch,
  searchLinks,
  resetPublicSearchCircuit,
  domainMatchesCompany,
} from "../public-web";
describe("Public web fallback without an API credit dependency", () => {
  it("checks known company sites without accessing provider settings or model APIs", async () => {
    let calls = 0;
    const result = await webResearch("Example Company", "DE", "company.example", async (name, country, domain) => {
      calls++;
      expect([name, country, domain]).toEqual(["Example Company", "DE", "company.example"]);
      return {companyName:name, country, website:"https://company.example/", facts:[], note:"Official page checked"};
    });
    expect(result.note).toBe("Official page checked");
    expect(calls).toBe(1);
  });
  it("reads public encoded contact emails while retaining the corporate-domain check", () => {
    const encoded = (email: string) => Buffer.from([42, ...Buffer.from(email)].map((byte, index) => index ? byte ^ 42 : byte)).toString("hex");
    const html = `<h1>Example Company</h1><a data-cfemail="${encoded("info@company.example")}">[email protected]</a><span data-cfemail="${encoded("design@unrelated.example")}">[email protected]</span>`;
    const facts = extractPublicFacts(html, "https://company.example/contact");
    expect(facts.map(f => f.value)).toEqual(["info@company.example"]);
  });
  afterEach(resetPublicSearchCircuit);
  it("reports rate limits and pauses search while keeping known official sites available", async () => {
    let calls = 0;
    const failed = async () => { calls++; throw Error("Kaynak HTTP 429"); };
    const first = await publicWebResearch("Example Company", "DE", null, "API kredisi tükenmiş", failed);
    expect(first.unavailable).toBe(true);
    expect(first.note).toContain("HTTP 429");
    expect(first.note).toContain("API kredisi tükenmiş");
    const second = await publicWebResearch("Another Company", "DE", null, "", failed);
    expect(second.unavailable).toBe(true);
    expect(second.note).toContain("15 dakikalık");
    expect(calls).toBe(1);
    const known = await publicWebResearch("Example Company", "DE", "company.example", "", async url => ({url,body:Buffer.from("Example Company info@company.example"),contentType:"text/html"}));
    expect(known.unavailable).toBe(false);
    expect(known.facts.some(f => f.value === "info@company.example")).toBe(true);
  });
  it("filters search navigation/social links and refuses a real challenge page", () => {
    expect(
      searchLinks(
        '<title>Results</title><a href="https://cdn.search.brave.com/a">a</a><a href="https://hromtech.com/impressum">b</a><a href="https://linkedin.com/company/a">c</a>',
      ),
    ).toEqual(["https://hromtech.com/impressum"]);
    expect(() => searchLinks("<title>Verify you are human</title>")).toThrow(
      "insan doğrulaması",
    );
  });
  it("checks company names and extracts only actual corporate-domain emails and public phone values", () => {
    const html =
      "<title>HromTech GmbH</title><p>Hromtech GmbH Germany</p><p>Telefon: +4917629220190 E-Mail: office@hromtech.com</p><footer>Design: support@unrelated.example</footer>";
    expect(pageMatchesCompany(html, "HROMTECH GmbH")).toBe(true);
    expect(pageMatchesCompany(html, "Different Ltd")).toBe(false);
    expect(pageMatchesCompany(html, "Accessories")).toBe(false);
    expect(
      domainMatchesCompany(
        "https://registry.example/hromtech",
        "HROMTECH GmbH",
      ),
    ).toBe(false);
    expect(domainMatchesCompany("https://hromtech.com", "HROMTECH GmbH")).toBe(
      true,
    );
    expect(
      domainMatchesCompany("https://www.lcwaikiki.com/", "LC WAIKIKI STORAGE SERVICES T"),
    ).toBe(true);
    expect(
      pageMatchesCompany("<html><body>LC Waikiki Kurumsal İletişim</body></html>", "LC WAIKIKI STORAGE SERVICES T"),
    ).toBe(true);
    expect(
      domainMatchesCompany("https://unrelated-storage.com/", "LC WAIKIKI STORAGE SERVICES T"),
    ).toBe(false);
    expect(
      pageMatchesCompany("<html><body>E-PARTS24 Auto Parts Shop</body></html>", "E-PARTS24 - NURA ÖZMEN"),
    ).toBe(true);
    expect(
      domainMatchesCompany("https://e-parts24.de/", "E-PARTS24 - NURA ÖZMEN"),
    ).toBe(true);
    const facts = extractPublicFacts(html, "https://hromtech.com/impressum");
    expect(facts.map((f) => f.value)).toContain("office@hromtech.com");
    expect(facts.map((f) => f.value)).not.toContain(
      "support@unrelated.example",
    );
    expect(facts.map((f) => f.value)).toContain("+4917629220190");
  });
  it("uses known official pages and follows bounded same-domain contact links without any model call", async () => {
    const requests: string[] = [];
    const fake = async (url: string) => {
      requests.push(url);
      return {
        url,
        body: Buffer.from(
          url.includes("contact")
            ? "<h1>Example Company</h1><p>Contact: info@company.example</p>"
            : '<h1>Example Company</h1><a href="/contact">Contact</a>',
        ),
        contentType: "text/html",
      };
    };
    const result = await publicWebResearch(
      "Example Company",
      "DE",
      "company.example",
      "API quota",
      fake,
    );
    expect(result.facts.some((f) => f.value === "info@company.example")).toBe(
      true,
    );
    expect(requests).toEqual([
      "https://company.example/",
      "https://company.example/contact",
    ]);
  });
  it("withholds a discovered site when the requested country has no source evidence", async () => {
    const fake = async (url: string) => ({
      url,
      body: Buffer.from(url.includes("search.brave")
        ? '<title>Search</title><a href="https://targetcompany.example/">Target Company</a>'
        : "<h1>Target Company</h1><p>France · sales@targetcompany.example</p>"),
      contentType: "text/html",
    });
    const result = await publicWebResearch("Target Company", "DE", null, "", fake);
    expect(result.website).toBeNull();
    expect(result.facts).toEqual([]);
    expect(result.unavailable).toBe(false);
    expect(result.note).toContain("hedef ülke bağlantısı");
  });

  it("checks the next discovered site and attributes a match to its country-bearing source", async () => {
    const fake = async (url: string) => ({
      url,
      body: Buffer.from(url.includes("search.brave")
        ? '<a href="https://targetcompany.example/">First</a><a href="https://targetcompany-market.example/">Second</a>'
        : url.endsWith("/contact")
          ? '<h1>Target Company</h1><p>Germany · sales@targetcompany-market.example</p>'
          : url.includes("-market")
            ? '<h1>Target Company</h1><a href="/contact">Contact</a>'
            : '<h1>Target Company</h1>'),
      contentType: "text/html",
    });
    const result = await publicWebResearch("Target Company", "DE", null, "", fake);
    expect(result.website).toBe("https://targetcompany-market.example/");
    expect(result.facts.find(fact => fact.field === "website_url")?.source.url)
      .toBe("https://targetcompany-market.example/contact");
  });
  it("distinguishes an unreachable candidate source from a completed empty search", async () => {
    const empty = await publicWebResearch("Target Company", "DE", null, "", async url => ({
      url, body: Buffer.from("<title>Search</title>"), contentType: "text/html",
    }));
    const failed = await publicWebResearch("Target Company", "DE", null, "", async url => {
      if (!url.includes("search.brave")) throw Error("Fixture site unavailable");
      return {url, body: Buffer.from('<a href="https://targetcompany.example/">Target</a>'), contentType: "text/html"};
    });
    expect(empty.unavailable).toBe(false);
    expect(empty.facts).toEqual([]);
    expect(failed.unavailable).toBe(true);
    expect(failed.note).toContain("Kaynak kontrolü tamamlanamadı.");
  });
  it("does not turn an unrelated search result into company contact details", async () => {
    const fake = async (url: string) => ({
      url,
      body: Buffer.from(
        url.includes("search.brave")
          ? '<title>Search</title><a href="https://wrong.example/">Different company</a>'
          : "<h1>Different Company</h1><p>sales@wrong.example</p>",
      ),
      contentType: "text/html",
    });
    const r = await publicWebResearch("Target Company", "DE", null, "", fake);
    expect(r.facts).toHaveLength(0);
  });
});
