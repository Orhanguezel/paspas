import { createHash, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { siteSettings } from "@/modules/siteSettings/schema";
import { websiteUrl } from "./identity";

export const serperPanelPath = "/admin/firma-bulma?sekme=web";
export const serperAccountPath = "https://serper.dev/api-keys";
const settingKey = "serper_api_key";

const messages = {
  missing: "Serper API anahtarı eksik. Firma Bulma → Web Araştırması bölümüne anahtar ekleyin.",
  configured: "Serper anahtarı kayıtlı. Bağlantıyı test edebilirsiniz.",
  ready: "Serper bağlantısı çalışıyor.",
  invalid: "Serper API anahtarı kabul edilmedi. Serper hesabından geçerli bir anahtar alıp panelde güncelleyin.",
  quota: "Serper hesabında sorgu kotası kalmadı. Serper hesabınızdan kotayı kontrol edin.",
  rate_limited: "Serper arama hız sınırına ulaştı. Bir süre sonra tekrar deneyin.",
  unavailable: "Serper şu anda yanıt vermiyor. Bağlantıyı tekrar test edin.",
} as const;

export type SerperCode = keyof typeof messages;
type SerperErrorCode = Extract<SerperCode, "invalid" | "quota" | "rate_limited" | "unavailable">;

export class SerperError extends Error {
  constructor(public readonly code: SerperErrorCode) {
    super(messages[code]);
  }
}

export function serperNotice(code: SerperCode) {
  return { code, message: messages[code], settingsPath: serperPanelPath, accountUrl: serperAccountPath };
}

const keyHash = (key: string) => createHash("sha256").update(key).digest("hex");
let lastCheck: { hash: string; code: SerperCode; at: number } | undefined;

export async function getSerperApiKey(): Promise<string> {
  const [row] = await db.select({ value: siteSettings.value }).from(siteSettings)
    .where(eq(siteSettings.key, settingKey)).limit(1);
  if (!row) return process.env.SERPER_API_KEY?.trim() ?? "";
  let value: unknown = row.value;
  try { value = JSON.parse(row.value); } catch { /* Legacy plain text setting. */ }
  return typeof value === "string" ? value.trim() : "";
}

export async function getSerperStatus() {
  const key = await getSerperApiKey();
  const cached = key && lastCheck?.hash === keyHash(key) && Date.now() - lastCheck.at < 15 * 60_000
    ? lastCheck : undefined;
  return { ...serperNotice(key ? cached?.code ?? "configured" : "missing"), checkedAt: cached ? new Date(cached.at).toISOString() : null };
}

export async function saveSerperKey(key: string) {
  // A rejected replacement must leave the working key and its status intact.
  await serperLinks("Promats official website", key, fetch, false);
  const value = JSON.stringify(key);
  await db.insert(siteSettings).values({ id: randomUUID(), key: settingKey, value })
    .onDuplicateKeyUpdate({ set: { value, updated_at: new Date() } });
  lastCheck = { hash: keyHash(key), code: "ready", at: Date.now() };
  return getSerperStatus();
}

export async function testSerperKey() {
  const key = await getSerperApiKey();
  if (key) await serperLinks("Promats official website", key).catch(error => {
    if (!(error instanceof SerperError)) throw error;
  });
  return getSerperStatus();
}

export async function serperLinks(query: string, apiKey: string, request: typeof fetch = fetch, record = true): Promise<string[]> {
  const remember = (code: SerperCode) => {
    if (record) lastCheck = { hash: keyHash(apiKey), code, at: Date.now() };
  };
  const errorWith = (code: SerperErrorCode) => {
    remember(code);
    return new SerperError(code);
  };
  let response: Response;
  try {
    response = await request("https://google.serper.dev/search", {
      method: "POST",
      headers: { "X-API-KEY": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ q: query, num: 10 }),
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw errorWith("unavailable");
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null) as { message?: unknown; error?: unknown } | null;
    const message = [data?.message, data?.error].filter((value): value is string => typeof value === "string").join(" ");
    if (response.status === 402 || /credits?|quota|balance/i.test(message)) throw errorWith("quota");
    if (response.status === 429) throw errorWith("rate_limited");
    if (response.status === 401 || response.status === 403 || /api.?key|unauthorized/i.test(message)) throw errorWith("invalid");
    throw errorWith("unavailable");
  }
  const data = await response.json().catch(() => null) as { organic?: { link?: unknown }[] } | null;
  if (!Array.isArray(data?.organic)) throw errorWith("unavailable");
  remember("ready");
  return [...new Set(data.organic.map(r => typeof r?.link === "string" ? websiteUrl(r.link) : null)
    .filter((url): url is string => !!url && url.startsWith("https://")))].slice(0, 10);
}
