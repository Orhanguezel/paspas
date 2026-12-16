import { createHash } from "node:crypto";
export const hash = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
export const normalizeName = (v: string) =>
  v
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
const groups = [
  "TR|TUR|TURKEY|TURKIYE|TÜRKİYE",
  "DE|DEU|GERMANY|ALMANYA",
  "IT|ITA|ITALY|ITALIA|İTALYA",
  "GR|GRC|GREECE|YUNANISTAN",
  "GB|GBR|UK|UNITED KINGDOM|ENGLAND|İNGİLTERE|BİRLEŞİK KRALLIK",
  "US|USA|UNITED STATES|UNITED STATES OF AMERICA|ABD|AMERİKA",
  "PL|POL|POLAND|POLONYA",
  "PT|PRT|PORTUGAL|PORTEKIZ",
  "FR|FRA|FRANCE|FRANSA",
  "ES|ESP|SPAIN|İSPANYA",
  "NL|NLD|NETHERLANDS|HOLLANDA",
  "BE|BEL|BELGIUM|BELÇİKA",
  "LU|LUX|LUXEMBOURG|LÜKSEMBURG",
  "AT|AUT|AUSTRIA|AVUSTURYA",
  "CH|CHE|SWITZERLAND|İSVİÇRE",
  "SE|SWE|SWEDEN|İSVEÇ",
  "NO|NOR|NORWAY|NORVEÇ",
  "FI|FIN|FINLAND|FİNLANDİYA",
  "DK|DNK|DENMARK|DANİMARKA",
  "RO|ROU|ROMANIA|ROMANYA",
  "BG|BGR|BULGARIA|BULGARISTAN",
  "AL|ALB|ALBANIA|ARNAVUTLUK",
  "RS|SRB|SERBIA|SIRBISTAN",
  "BA|BIH|BOSNIA AND HERZEGOVINA|BOSNA HERSEK",
  "XK|XKX|KOSOVO|KOSOVA",
  "SI|SVN|SLOVENIA|SLOVENYA",
  "LT|LTU|LITHUANIA|LİTVANYA",
  "LV|LVA|LATVIA|LETONYA",
  "EE|EST|ESTONIA|ESTONYA",
  "BY|BLR|BELARUS",
  "MT|MLT|MALTA",
  "CZ|CZE|CZECHIA|CZECH REPUBLIC|ÇEKYA",
  "SK|SVK|SLOVAKIA|SLOVAKYA",
  "HU|HUN|HUNGARY|MACARİSTAN",
  "HR|HRV|CROATIA|HIRVATİSTAN",
  "ME|MNE|MONTENEGRO|KARADAĞ",
  "MK|MKD|NORTH MACEDONIA|MAKEDONYA",
  "IE|IRL|IRELAND|İRLANDA",
  "RU|RUS|RUSSIA|RUSSIA FEDERATION|RUSSIAN FEDERATION|RUSYA",
  "UA|UKR|UKRAINE|UKRAYNA",
  "MD|MDA|MOLDOVA",
  "MA|MAR|MOROCCO|FAS",
  "EG|EGY|EGYPT|MISIR",
  "NG|NGA|NIGERIA|NİJERYA",
  "KE|KEN|KENYA",
  "GH|GHA|GHANA|GANA",
  "ZA|ZAF|SOUTH AFRICA|GÜNEY AFRİKA",
  "TN|TUN|TUNISIA|TUNUS",
  "DZ|DZA|ALGERIA|CEZAYİR",
  "LY|LBY|LIBYA|LİBYA",
  "QA|QAT|QATAR|KATAR",
  "BH|BHR|BAHRAIN|BAHREYN",
  "KW|KWT|KUWAIT|KUVEYT",
  "IQ|IRQ|IRAQ|IRAK|ERBİL / IRAK",
  "IL|ISR|ISRAEL|İSRAİL",
  "AE|ARE|UAE|UNITED ARAB EMIRATES|BAE",
  "SA|SAU|SAUDI ARABIA|SUUDİ ARABİSTAN",
  "OM|OMN|OMAN|UMMAN",
  "JO|JOR|JORDAN|ÜRDÜN",
  "LB|LBN|LEBANON|LÜBNAN",
  "IR|IRN|IRAN|İRAN",
  "SY|SYR|SYRIA|SURİYE",
  "IN|IND|INDIA|HİNDİSTAN",
  "CN|CHN|CHINA|ÇİN",
  "JP|JPN|JAPAN|JAPONYA",
  "KR|KOR|SOUTH KOREA|GÜNEY KORE",
  "TH|THA|THAILAND|TAYLAND",
  "VN|VNM|VIETNAM|VİETNAM|VIET NAM",
  "MY|MYS|MALAYSIA|MALEZYA",
  "ID|IDN|INDONESIA|ENDONEZYA",
  "PK|PAK|PAKISTAN|PAKİSTAN",
  "BD|BGD|BANGLADESH|BANGLADEŞ",
  "SG|SGP|SINGAPORE|SİNGAPUR",
  "AU|AUS|AUSTRALIA|AVUSTRALYA",
  "NZ|NZL|NEW ZEALAND|YENİ ZELANDA",
  "CA|CAN|CANADA|KANADA",
  "MX|MEX|MEXICO|MEKSİKA",
  "PA|PAN|PANAMA",
  "GT|GTM|GUATEMALA",
  "HN|HND|HONDURAS",
  "CR|CRI|COSTA RICA|KOSTA RİKA",
  "EC|ECU|ECUADOR|EKVADOR",
  "CL|CHL|CHILE|ŞİLİ",
  "AR|ARG|ARGENTINA|ARJANTİN",
  "BR|BRA|BRAZIL|BREZİLYA",
  "CO|COL|COLOMBIA|KOLOMBİYA",
  "PE|PER|PERU",
  "GE|GEO|GEORGIA|GÜRCİSTAN",
  "AZ|AZE|AZERBAIJAN|AZERBAYCAN",
  "AM|ARM|ARMENIA|ERMENİSTAN",
  "KZ|KAZ|KAZAKHSTAN|KAZAKİSTAN",
];
const aliases = new Map(
  groups.flatMap((g) => {
    const [code, ...names] = g.split("|");
    return [code, ...names].map((n) => [normalizeName(n), code] as const);
  }),
);
const englishRegions = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
const turkishRegions = new Intl.DisplayNames(["tr"], { type: "region", fallback: "none" });
const nonCountryCodes = new Set(["AC", "CP", "DG", "EA", "EU", "EZ", "IC", "QO", "TA", "UN", "ZZ"]);
for (const first of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
  for (const second of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
    const code = first + second;
    if (nonCountryCodes.has(code)) continue;
    const english = englishRegions.of(code);
    if (!english) continue;
    for (const label of [code, english, turkishRegions.of(code)]) {
      if (!label) continue;
      const key = normalizeName(label);
      if (!aliases.has(key)) aliases.set(key, code);
    }
  }
}

export function countryCode(value: unknown): string | null {
  return typeof value === "string" ? aliases.get(normalizeName(value)) ?? null : null;
}
export function countryFromNote(note: string | null) {
  return /Lead Desk kaynak listesi:\s*(.*?)\s*·/.exec(note ?? "")?.[1] ?? null;
}
export function websiteUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const u = new URL(
      /^https?:\/\//i.test(value.trim())
        ? value.trim()
        : "https://" + value.trim(),
    );
    if (
      !["https:", "http:"].includes(u.protocol) ||
      u.username ||
      u.password ||
      !u.hostname.includes(".")
    )
      return null;
    return u.href;
  } catch {
    return null;
  }
}
export const domainOf = (value: unknown) => {
  const u = websiteUrl(value);
  return u ? new URL(u).hostname.toLowerCase().replace(/^www\./, "") : null;
};
export const emailValue = (value: unknown) =>
  typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
    ? value.trim().toLowerCase()
    : null;
export const textValue = (v: unknown) => (v == null ? "" : String(v).trim());
export const parseJson = <T>(v: unknown, fallback: T): T => {
  try {
    return typeof v === "string"
      ? JSON.parse(v)
      : v == null
        ? fallback
        : (v as T);
  } catch {
    return fallback;
  }
};
