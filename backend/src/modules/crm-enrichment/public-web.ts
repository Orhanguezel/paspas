import {
  countryCode,
  domainOf,
  emailValue,
  normalizeName,
  websiteUrl,
} from "./identity";
import { downloadPublic } from "./safe-download";
import { htmlText, folded, valueOnPage } from "./web-text";
import type { WebFindings } from "./web-research";
import type { Evidence, Field } from "./types";
import { SerperError, serperLinks, serperNotice } from "./serper";
let searchPausedUntil = 0;
export function resetPublicSearchCircuit() {
  searchPausedUntil = 0;
}
export function searchLinks(raw: string) {
  const title = htmlText(
    /<title[^>]*>([\s\S]*?)<\/title>/i.exec(raw)?.[1] ?? "",
  );
  if (/captcha|verify.{0,12}human|verification required/i.test(title))
    throw Error("Arama kaynağı insan doğrulaması istiyor.");
  const urls = [...raw.matchAll(/href=["']([^"']+)["']/gi)].map((m) =>
    m[1].replace(/&amp;/g, "&"),
  );
  const excluded =
    /(^|\.)(brave\.com|google\.com|bing\.com|facebook\.com|instagram\.com|linkedin\.com|youtube\.com|wikipedia\.org|zoominfo\.com|kompass\.com|europages\.[a-z.]+|pinterest\.com|dnb\.com)$/i;
  return [
    ...new Set(
      urls
        .filter((u) => u.startsWith("https://"))
        .map(websiteUrl)
        .filter((u): u is string => !!u && !excluded.test(new URL(u).hostname)),
    ),
  ].slice(0, 15);
}
const coreName = (name: string) =>
  name
    .replace(/\([^)]*\)/g, "")
    .replace(/\./g, "")
    .replace(/\b(gmbh|spa|sa|ltd|limited|llc|inc|ek)\b/gi, "")
    .trim();
export function pageMatchesCompany(raw: string, name: string, known = false) {
  const target = normalizeName(coreName(name));
  if (
    (target.length < 5 && !known) ||
    ["ACCESSORIES", "AUTOPARTS", "CARACCESSORIES", "COMPANY"].includes(target)
  )
    return false;
  return normalizeName(htmlText(raw)).includes(target);
}
export function domainMatchesCompany(url: string, name: string) {
  const domain = normalizeName(domainOf(url) ?? "");
  const core = normalizeName(coreName(name));
  const first = normalizeName(coreName(name).split(/\s+/)[0] ?? "");
  return (
    (core.length >= 5 && domain.includes(core)) ||
    (first.length >= 4 &&
      ![
        "GLOBAL",
        "INTERNATIONAL",
        "AUTO",
        "PARTS",
        "COMPANY",
        "ACCESSORIES",
      ].includes(first) &&
      domain.includes(first))
  );
}
export function countryMentioned(raw: string, country: string | null) {
  const code = countryCode(country);
  if (!code) return false;
  const text = normalizeName(htmlText(raw));
  return (
    ["en", "tr", "de", "it", "pl", "fr", "es", "pt", "nl"].some((locale) => {
      const term =
        new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? "";
      return term.length >= 4 && text.includes(normalizeName(term));
    }) || new RegExp('"addressCountry"\\s*:\\s*"' + code + '"', "i").test(raw)
  );
}
export function extractPublicFacts(
  raw: string,
  url: string,
): WebFindings["facts"] {
  const text = htmlText(raw),
    facts: WebFindings["facts"] = [];
  const seen = new Set<string>();
  const add = (field: Field, value: string, index: number) => {
    if (!valueOnPage(field, value, text, url) || seen.has(field + value))
      return;
    seen.add(field + value);
    facts.push({
      field,
      value,
      source: {
        kind: "web",
        label: "Resmî web sayfası · doğrudan kontrol",
        url,
        observedAt: new Date().toISOString(),
        note: text.slice(
          Math.max(0, index - 60),
          Math.min(text.length, index + value.length + 80),
        ),
      },
    });
  };
  for (const m of text.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)) {
    const email = emailValue(m[0]);
    if (
      email &&
      (email.split("@")[1] === domainOf(url) ||
        email.split("@")[1].endsWith("." + domainOf(url))) &&
      !/\.(png|jpg|webp|svg)$/i.test(email) &&
      facts.filter((f) => f.field === "email").length < 2
    )
      add("email", email, m.index ?? 0);
  }
  const phoneMatches = [
    ...text.matchAll(/\+\s*\d[\d ().-]{6,25}\d/g),
    ...text.matchAll(
      /(?:telefon|phone|telephone|telefono|tel\.?)\s*[:.]?\s*(\d[\d ().-]{6,25}\d)/gi,
    ),
  ];
  const phoneDigits = new Set<string>();
  for (const m of phoneMatches) {
    const value = (m[1] ?? m[0]).trim(),
      digits = value.replace(/\D/g, "");
    if (
      digits.length < 7 ||
      digits.length > 16 ||
      value.length > 32 ||
      phoneDigits.has(digits) ||
      phoneDigits.size >= 2
    )
      continue;
    phoneDigits.add(digits);
    add("telefon", value, m.index ?? 0);
  }
  return facts;
}
export async function publicWebResearch(
  name: string,
  country: string | null,
  knownDomain: string | null,
  reason = "",
  fetchPage: typeof downloadPublic = downloadPublic,
  serperKey = "",
  fields: readonly string[] = ["email", "telefon", "website_url", "adres", "ilgili_kisi"],
): Promise<WebFindings> {
  const roots: string[] = [];
  let searchFailed = false;
  let searchError = "";
  let provider: WebFindings["provider"] = "direct";
  let warning: WebFindings["warning"];
  if (knownDomain) {
    const u = websiteUrl(knownDomain);
    if (u) roots.push(u);
  }
  if (!roots.length) {
    const query = new URL("https://search.brave.com/search");
    const label = country
      ? new Intl.DisplayNames(["en"], { type: "region" }).of(
          countryCode(country) ?? country,
        )
      : "";
    query.searchParams.set(
      "q",
      coreName(name) + " " + label + (fields.every(field => field === "ilgili_kisi") ? " official company contact person" : " official contact"),
    );
    if (serperKey) {
      try {
        roots.push(...await serperLinks(query.searchParams.get("q")!, serperKey));
        provider = "serper";
      } catch (error) {
        warning = serperNotice(error instanceof SerperError ? error.code : "unavailable");
      }
    } else {
      warning = serperNotice("missing");
    }
    if (provider !== "serper") {
      provider = "public_web";
      try {
        if (Date.now() < searchPausedUntil) throw Error("Genel arama kaynağında 15 dakikalık bekleme etkin.");
        const page = await fetchPage(query.href, 2 * 1024 * 1024);
        roots.push(...searchLinks(page.body.toString()).slice(0, 5));
      } catch (error) {
        searchFailed = true;
        const reason = error instanceof Error ? error.message : "";
        const status = /HTTP (429|403)/.exec(reason)?.[0];
        searchError = status ? `Genel arama kaynağına erişilemedi (${status}).`
          : reason.includes("15 dakikalık") ? "Genel arama kaynağında 15 dakikalık bekleme etkin."
          : "Genel arama kaynağına erişilemedi.";
        if (status || reason.includes("insan doğrulaması")) {
          searchPausedUntil = Date.now() + 15 * 60 * 1000;
        }
      }
    }
  }
  let matchedWebsite: string | null = null;
  const facts: WebFindings["facts"] = [];
  const tried = new Set<string>();
  for (const root of roots) {
    const domain = domainOf(root);
    if (
      !domain ||
      tried.has(domain) ||
      (!knownDomain && !domainMatchesCompany(root, name))
    )
      continue;
    tried.add(domain);
    if (tried.size > 3) break;
    try {
      const page = await fetchPage(root, 2 * 1024 * 1024);
      const raw = page.body.toString();
      if (
        !/html|text/i.test(page.contentType) ||
        !pageMatchesCompany(raw, name, Boolean(knownDomain)) ||
        domainOf(page.url) !== domain
      )
        continue;
      matchedWebsite = page.url;
      const pages = [{ url: page.url, raw }];
      const contactLinks = [...raw.matchAll(/href=["']([^"']+)["']/gi)]
        .map((m) => {
          try {
            return new URL(m[1].replace(/&amp;/g, "&"), page.url).href;
          } catch {
            return "";
          }
        })
        .filter(
          (u) =>
            domainOf(u) === domain &&
            /contact|contatt|impressum|iletisim|kontakt/i.test(
              new URL(u).pathname,
            ) &&
            !/\.(css|js|png|jpg|svg|pdf|ico|webp)(?:$|\?)/i.test(u),
        );
      const urls = [...new Set(contactLinks)].filter(url => url !== page.url).slice(0, 2);
      const contacts = await Promise.allSettled(urls.map(url => fetchPage(url, 2 * 1024 * 1024)));
      for (const contact of contacts) {
        if (contact.status === "fulfilled" && domainOf(contact.value.url) === domain && /html|text/i.test(contact.value.contentType)) {
          pages.push({ url: contact.value.url, raw: contact.value.body.toString() });
        }
      }
      const identitySource: Evidence = {
        kind: "web",
        label: knownDomain
          ? "Mevcut alan adı · resmî sayfa kontrolü"
          : "Web sitesi adayı · kimlik incelemesi gerekli",
        url: page.url,
        observedAt: new Date().toISOString(),
        note: htmlText(raw).slice(0, 250),
      };
      facts.push({
        field: "website_url",
        value: "https://" + domain + "/",
        source: identitySource,
      });
      for (const p of pages)
        if (
          pageMatchesCompany(p.raw, name, Boolean(knownDomain)) &&
          (knownDomain || countryMentioned(p.raw, country))
        )
          for (const f of extractPublicFacts(p.raw, p.url)) {
            if (
              !facts.some(
                (x) =>
                  x.field === f.field && folded(x.value) === folded(f.value),
              )
            )
              facts.push(f);
          }
      break;
    } catch {
      /* Unreachable sites remain unknown, never fabricated. */
    }
  }
  const directFailed = provider === "direct" && !matchedWebsite;
  return {
    companyName: name,
    country,
    website: matchedWebsite,
    facts: facts.filter(fact => fields.includes(fact.field)),
    provider,
    warning,
    unavailable: searchFailed || directFailed,
    note: searchFailed
      ? [searchError, warning?.message, reason, "Resmî web adresini girerek doğrudan kontrol edebilirsiniz."].filter(Boolean).join(" ")
      : directFailed
        ? "Girilen web sitesi açılamadı veya sayfada firma unvanı doğrulanamadı."
      : matchedWebsite
        ? `Açık web kaynakları ve resmî sayfalar okundu. ${knownDomain ? "Mevcut alan adı kullanıldı." : "Unvan benzerliği ve ülke/şirket kimliği onay öncesinde incelenmeli."}`
        : "Açık web aramasında doğrulanabilir resmî sayfa bulunamadı. Firma kimliği/web adresi inceleme bekliyor.",
  };
}
