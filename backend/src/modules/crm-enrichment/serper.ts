import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { siteSettings } from "@/modules/siteSettings/schema";
import { websiteUrl } from "./identity";

export async function getSerperApiKey(): Promise<string> {
  const [row] = await db.select({ value: siteSettings.value }).from(siteSettings)
    .where(eq(siteSettings.key, "serper_api_key")).limit(1);
  if (!row) return process.env.SERPER_API_KEY?.trim() ?? "";
  let value: unknown = row.value;
  try { value = JSON.parse(row.value); } catch { /* Legacy plain text setting. */ }
  return typeof value === "string" ? value.trim() : "";
}

export async function serperLinks(query: string, apiKey: string, request: typeof fetch = fetch): Promise<string[]> {
  const response = await request("https://google.serper.dev/search", {
    method: "POST",
    headers: { "X-API-KEY": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ q: query, num: 10 }),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw Error("Serper arama API HTTP " + response.status);
  const data = await response.json() as { organic?: { link?: unknown }[] };
  if (!Array.isArray(data.organic)) throw Error("Serper arama yanıtı beklenen biçimde değil.");
  return [...new Set(data.organic.map(r => typeof r.link === "string" ? websiteUrl(r.link) : null)
    .filter((url): url is string => !!url && url.startsWith("https://")))].slice(0, 10);
}
