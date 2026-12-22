import {
  countryCode,
  domainOf,
  emailValue,
  normalizeName,
  websiteUrl,
} from "./identity";
import { downloadPublic } from "./safe-download";
import { htmlText, folded } from "./web-text";
import type { WebFindings } from "./web-research";
import type { Evidence, Field } from "./types";
import { SerperError, serperLinks, serperNotice } from "./serper";
const maxWebPageBytes = 1280 * 1024;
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
const GENERIC_TOKENS = new Set([
  "GLOBAL", "INTERNATIONAL", "AUTO", "AUTOMOTIVE", "PARTS", "COMPANY",
  "ACCESSORIES", "AUTOPARTS", "CARACCESSORIES", "STORAGE", "SERVICES",
  "SERVICE", "LOGISTICS", "TRADING", "TRADE", "IMPORT", "EXPORT",
  "DISTRIBUTION", "GROUP", "HOLDING", "CORP", "CORPORATION", "FOREIGN",
]);

const coreName = (name: string) =>
  name
    .replace(/\s+[-–—/]\s+.*$/, "")
    .replace(/\([^)]*\)/g, "")
    .replace(/\./g, "")
    .replace(/\b(gmbh|spa|sa|ltd|limited|llc|inc|ek|srl|sarl|corp|as|sti)\b/gi, "")
    .replace(/\s+[a-zA-Z]$/, "")
    .trim();

function brandCandidates(name: string): string[] {
  const cleaned = coreName(name);
  const full = normalizeName(cleaned);
  const tokens = cleaned
    .split(/\s+/)
    .map((t) => normalizeName(t))
    .filter(Boolean);
  const trimmed = [...tokens];
  while (trimmed.length > 1 && GENERIC_TOKENS.has(trimmed[trimmed.length - 1])) {
    trimmed.pop();
  }
  const stem = trimmed.join("");
  const firstTwo = tokens.length >= 2 ? tokens.slice(0, 2).join("") : "";
  return [...new Set([full, stem, firstTwo])].filter(
    (c) => c.length >= 5 && !GENERIC_TOKENS.has(c),
  );
}

export function pageMatchesCompany(raw: string, name: string, known = false) {
  return companyTextMatches(htmlText(raw), name, known);
}
function companyTextMatches(text: string, name: string, known: boolean) {
  const target = normalizeName(coreName(name));
  if (
    (target.length < 5 && !known) ||
    GENERIC_TOKENS.has(target)
  )
    return false;
  const hay = normalizeName(text);
  return brandCandidates(name).some((candidate) => hay.includes(candidate));
}
export function domainMatchesCompany(url: string, name: string) {
  const domain = normalizeName(domainOf(url) ?? "");
  const first = normalizeName(coreName(name).split(/\s+/)[0] ?? "");
  return (
    brandCandidates(name).some((candidate) => domain.includes(candidate)) ||
    (first.length >= 4 &&
      !GENERIC_TOKENS.has(first) &&
      domain.includes(first))
  );
}
export function countryMentioned(raw: string, country: string | null) {
  return hasCountry(raw, htmlText(raw), country);
}
function hasCountry(raw: string, pageText: string, country: string | null) {
  const code = countryCode(country);
  if (!code) return false;
  const text = normalizeName(pageText);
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
  return extractContactText(htmlText(raw), url);
}
function extractContactText(text: string, url: string): WebFindings["facts"] {
  const facts: WebFindings["facts"] = [];
  const seen = new Set<string>();
  const add = (field: Field, value: string, index: number) => {
    if (seen.has(field + value))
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
    if (facts.length >= 2) break;
    const email = emailValue(m[0]);
    if (
      email &&
      (email.split("@")[1] === domainOf(url) ||
        email.split("@")[1].endsWith("." + domainOf(url))) &&
      !/\.(png|jpg|webp|svg)$/i.test(email)
    )
      add("email", email, m.index ?? 0);
  }
  const phoneMatches = [
    text.matchAll(/\+\s*\d[\d ().-]{6,25}\d/g),
    text.matchAll(
      /(?:telefon|phone|telephone|telefono|tel\.?)\s*[:.]?\s*(\d[\d ().-]{6,25}\d)/gi,
    ),
  ];
  const phoneDigits = new Set<string>();
  for (const matches of phoneMatches) for (const m of matches) {
    if (phoneDigits.size >= 2) break;
    const value = (m[1] ?? m[0]).trim(),
      digits = value.replace(/\D/g, "");
    if (
      digits.length < 7 ||
      digits.length > 16 ||
      value.length > 32 ||
      phoneDigits.has(digits)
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
        const page = await fetchPage(query.href, maxWebPageBytes);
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
  let countryReview = false;
  let sourceFailed = false;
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
      const page = await fetchPage(root, maxWebPageBytes);
      if (!/html|text/i.test(page.contentType) || domainOf(page.url) !== domain) continue;
      const raw = page.body.toString();
      const pageText = htmlText(raw);
      const isChallenge = /captcha|verify.{0,12}human|just a moment|access denied|attention required/i.test(pageText.slice(0, 600));
      if (isChallenge) continue;
      if (!companyTextMatches(pageText, name, Boolean(knownDomain)) && !(knownDomain && pageText.length >= 120)) continue;
      const pages = [{ url: page.url, raw, text: pageText }];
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
      for (const url of urls) {
        try {
          const contact = await fetchPage(url, maxWebPageBytes);
          if (domainOf(contact.url) !== domain || !/html|text/i.test(contact.contentType)) continue;
          const contactRaw = contact.body.toString();
          pages.push({ url: contact.url, raw: contactRaw, text: htmlText(contactRaw) });
        } catch { /* The other pages remain usable. */ }
      }
      const countryPage = !knownDomain && country ? pages.find(candidate =>
        companyTextMatches(candidate.text, name, false) && hasCountry(candidate.raw, candidate.text, country),
      ) : undefined;
      if (!knownDomain && country && !countryPage) {
        countryReview = true;
        continue;
      }
      matchedWebsite = page.url;
      const identitySource: Evidence = {
        kind: "web",
        label: knownDomain
          ? "Mevcut alan adı · resmî sayfa kontrolü"
          : "Web sitesi adayı · kimlik incelemesi gerekli",
        url: countryPage?.url ?? page.url,
        observedAt: new Date().toISOString(),
        note: (countryPage?.text ?? pageText).slice(0, 250),
      };
      facts.push({
        field: "website_url",
        value: "https://" + domain + "/",
        source: identitySource,
      });
      for (const p of pages)
        if (
          (knownDomain && p.text.length >= 40) ||
          (companyTextMatches(p.text, name, Boolean(knownDomain)) &&
            (knownDomain || hasCountry(p.raw, p.text, country)))
        )
          for (const f of extractContactText(p.text, p.url)) {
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
      sourceFailed = true;
    }
  }
  const directFailed = provider === "direct" && !matchedWebsite;
  const sourceUnavailable = !matchedWebsite && sourceFailed;
  let note = "Açık web aramasında doğrulanabilir resmî sayfa bulunamadı. Firma kimliği/web adresi inceleme bekliyor.";
  if (searchFailed) {
    note = [searchError, warning?.message, reason, "Resmî web adresini girerek doğrudan kontrol edebilirsiniz."].filter(Boolean).join(" ");
  } else if (directFailed) {
    note = "Girilen web sitesi açılamadı veya sayfada firma unvanı doğrulanamadı.";
  } else if (matchedWebsite) {
    note = knownDomain
      ? "Açık web kaynakları ve resmî sayfalar okundu. Mevcut alan adı kullanıldı."
      : "Açık web kaynakları ve resmî sayfalar okundu. Unvan benzerliği ve ülke/şirket kimliği onay öncesinde incelenmeli.";
  } else if (sourceUnavailable) {
    note = "Aday firma sayfalarına erişilemedi. Kaynak kontrolü tamamlanamadı.";
  } else if (countryReview) {
    note = "Benzer unvanlı sayfaların hedef ülke bağlantısı inceleme bekliyor.";
  }
  return {
    companyName: name,
    country,
    website: matchedWebsite,
    facts: facts.filter(fact => fields.includes(fact.field)),
    provider,
    warning,
    unavailable: searchFailed || directFailed || sourceUnavailable,
    note,
  };
}
