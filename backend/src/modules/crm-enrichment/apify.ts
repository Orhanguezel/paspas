import { createHash, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { siteSettings } from "@/modules/siteSettings/schema";
import { websiteUrl } from "./identity";

export const apifyPanelPath = "/admin/firma-bulma?sekme=web";
export const apifyAccountPath = "https://console.apify.com/settings/integrations";
const settingKey = "apify_api_token";

const messages = {
  missing: "Apify API anahtarı eksik. Firma Bulma → Web Araştırması bölümünden kendi Apify anahtarınızı ekleyebilirsiniz.",
  configured: "Apify anahtarı kayıtlı. Bağlantıyı test edebilirsiniz.",
  ready: "Apify bağlantısı çalışıyor.",
  invalid: "Apify API anahtarı kabul edilmedi. Apify hesabından geçerli bir token alıp panelde güncelleyin.",
  quota: "Apify hesabında kullanım kotası kalmadı. Apify hesabınızdan kotayı kontrol edin.",
  rate_limited: "Apify hız sınırına ulaştı. Bir süre sonra tekrar deneyin.",
  unavailable: "Apify şu anda yanıt vermiyor. Bağlantıyı tekrar test edin.",
} as const;

export type ApifyCode = keyof typeof messages;
type ApifyErrorCode = Extract<ApifyCode, "invalid" | "quota" | "rate_limited" | "unavailable">;

export class ApifyError extends Error {
  constructor(public readonly code: ApifyErrorCode) {
    super(messages[code]);
  }
}

export function apifyNotice(code: ApifyCode) {
  return { code, message: messages[code], settingsPath: apifyPanelPath, accountUrl: apifyAccountPath };
}

const keyHash = (key: string) => createHash("sha256").update(key).digest("hex");
let lastCheck: { hash: string; code: ApifyCode; at: number } | undefined;

export async function getApifyApiToken(): Promise<string> {
  const [row] = await db.select({ value: siteSettings.value }).from(siteSettings)
    .where(eq(siteSettings.key, settingKey)).limit(1);
  if (!row) return process.env.APIFY_API_TOKEN?.trim() ?? "";
  let value: unknown = row.value;
  try { value = JSON.parse(row.value); } catch { /* Legacy plain text setting. */ }
  return typeof value === "string" ? value.trim() : "";
}

export async function getApifyStatus() {
  const key = await getApifyApiToken();
  const cached = key && lastCheck?.hash === keyHash(key) && Date.now() - lastCheck.at < 15 * 60_000
    ? lastCheck : undefined;
  return { ...apifyNotice(key ? cached?.code ?? "configured" : "missing"), checkedAt: cached ? new Date(cached.at).toISOString() : null };
}

export async function verifyApifyToken(token: string, request: typeof fetch = fetch, record = true): Promise<void> {
  const remember = (code: ApifyCode) => {
    if (record) lastCheck = { hash: keyHash(token), code, at: Date.now() };
  };
  const fail = (code: ApifyErrorCode) => {
    remember(code);
    return new ApifyError(code);
  };
  let response: Response;
  try {
    response = await request("https://api.apify.com/v2/users/me", {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw fail("unavailable");
  }
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw fail("invalid");
    if (response.status === 402) throw fail("quota");
    if (response.status === 429) throw fail("rate_limited");
    throw fail("unavailable");
  }
  const data = await response.json().catch(() => null) as { data?: { id?: unknown } } | null;
  if (!data?.data?.id) throw fail("unavailable");
  remember("ready");
}

export async function saveApifyToken(token: string) {
  await verifyApifyToken(token, fetch, false);
  const value = JSON.stringify(token);
  await db.insert(siteSettings).values({ id: randomUUID(), key: settingKey, value })
    .onDuplicateKeyUpdate({ set: { value, updated_at: new Date() } });
  lastCheck = { hash: keyHash(token), code: "ready", at: Date.now() };
  return getApifyStatus();
}

export async function testApifyToken() {
  const key = await getApifyApiToken();
  if (key) {
    await verifyApifyToken(key).catch((error) => {
      if (!(error instanceof ApifyError)) throw error;
    });
  }
  return getApifyStatus();
}

export async function apifyFetchPage(
  targetUrl: string,
  token: string,
  maxBytes = 1280 * 1024,
  request: typeof fetch = fetch,
): Promise<{ body: Buffer; url: string; contentType: string }> {
  const response = await request(
    "https://api.apify.com/v2/acts/apify~rag-web-browser/run-sync-get-dataset-items?timeout=25&memory=1024",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query: targetUrl,
        maxResults: 1,
        outputFormats: ["html", "markdown"],
      }),
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    },
  );
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new ApifyError("invalid");
    if (response.status === 402) throw new ApifyError("quota");
    if (response.status === 429) throw new ApifyError("rate_limited");
    throw new ApifyError("unavailable");
  }
  const items = await response.json().catch(() => null) as Array<{
    metadata?: { url?: string; title?: string };
    html?: string;
    markdown?: string;
    text?: string;
  }> | null;
  const first = Array.isArray(items) ? items[0] : null;
  const content = first?.html || first?.markdown || first?.text || "";
  if (!content.trim()) throw new Error("Apify sayfa içeriğini döndürmedi.");
  const finalUrl = websiteUrl(first?.metadata?.url) ?? targetUrl;
  const body = Buffer.from(content, "utf8");
  if (body.length > maxBytes) {
    return { body: body.subarray(0, maxBytes), url: finalUrl, contentType: first?.html ? "text/html" : "text/plain" };
  }
  return { body, url: finalUrl, contentType: first?.html ? "text/html" : "text/plain" };
}
