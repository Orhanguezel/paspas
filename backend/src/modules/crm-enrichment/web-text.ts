import { domainOf } from "./identity";
import type { Field } from "./types";
export function htmlText(raw: string) {
  return raw
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(
      /&([a-zA-Z]+);/g,
      (all, key) =>
        (
          ({
            quot: '\"',
            apos: "'",
            auml: "ä",
            ouml: "ö",
            uuml: "ü",
            Auml: "Ä",
            Ouml: "Ö",
            Uuml: "Ü",
            szlig: "ß",
            eacute: "é",
            agrave: "à",
          }) as Record<string, string>
        )[key] ?? all,
    )
    .replace(/&#x([a-fA-F0-9]{1,6});/g, (_, n) =>
      String.fromCodePoint(Math.min(parseInt(n, 16), 1114111)),
    )
    .replace(/&amp;/g, "&")
    .replace(/&#64;|&commat;/g, "@")
    .replace(/&#(\d{1,6});/g, (_, n) =>
      String.fromCodePoint(Math.min(Number(n), 1114111)),
    )
    .replace(/\s+/g, " ")
    .trim();
}
export const folded = (v: string) =>
  v
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}@]/gu, "");
export function valueOnPage(
  field: Field,
  value: string,
  page: string,
  url: string,
) {
  if (field === "website_url") return domainOf(value) === domainOf(url);
  if (field === "telefon")
    return (
      value.replace(/\D/g, "").length >= 7 &&
      page.replace(/\D/g, "").includes(value.replace(/\D/g, ""))
    );
  return folded(page).includes(folded(value));
}
