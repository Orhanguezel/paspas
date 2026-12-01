import { countryCode } from "@/modules/crm-enrichment/identity";

const english = new Intl.DisplayNames(["en"], { type: "region" });

export function marketCountries(values: string[]) {
  const unknown = values.find((value) => !countryCode(value));
  if (unknown) throw Error(`Ülke tanınmadı: ${unknown}. Ülke adı veya iki harfli kod girin.`);
  const codes = [...new Set(values.map((value) => countryCode(value)!))];
  const query = codes.flatMap((code) => [code, english.of(code)?.toUpperCase() ?? code,
    ...(code === "TR" ? ["TURKEY"] : []), ...(code === "RU" ? ["RUSSIAN FEDERATION"] : [])]);
  return { codes, query: [...new Set(query)] };
}
