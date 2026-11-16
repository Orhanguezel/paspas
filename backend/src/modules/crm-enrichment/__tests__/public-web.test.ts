import { describe, it, expect } from "bun:test";
import {
  extractPublicFacts,
  pageMatchesCompany,
  publicWebResearch,
  searchLinks,
  domainMatchesCompany,
} from "../public-web";
describe("Public web fallback without an API credit dependency", () => {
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
