import { z } from "zod";
import { getApifyApiToken } from "@/modules/crm-enrichment/apify";
import { makeCompanyReader } from "@/modules/crm-enrichment/cron-reader";
import { countryCode } from "@/modules/crm-enrichment/identity";
import { publicWebResearch } from "@/modules/crm-enrichment/public-web";
import { getSerperApiKey } from "@/modules/crm-enrichment/serper";

export const firmaWebSchema = z.object({
  name: z.string().trim().min(3).max(160),
  country: z.string().trim().max(80).refine(value => !value || Boolean(countryCode(value)), "Geçerli bir ülke adı veya kodu girin.").optional(),
  website: z.string().trim().max(300).url().refine(value => {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash && (!url.port || url.port === "443");
  }, "Herkese açık HTTPS web adresini girin.").optional(),
});

let activeSearches = 0;

export async function searchCompanyWeb(input: z.infer<typeof firmaWebSchema>) {
  if (activeSearches >= 2) {
    throw Object.assign(new Error("Web araştırması meşgul. Biraz sonra tekrar deneyin."), { statusCode: 429 });
  }
  activeSearches++;
  try {
    const [key, apifyToken] = await Promise.all([getSerperApiKey(), getApifyApiToken()]);
    const reader = makeCompanyReader(() => {}, apifyToken);
    return await publicWebResearch(input.name, countryCode(input.country), input.website ?? null, "", reader, key);
  } finally {
    activeSearches--;
  }
}
