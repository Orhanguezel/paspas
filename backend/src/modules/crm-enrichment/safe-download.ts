import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { request } from "node:https";
import type { ClientRequest } from "node:http";

// Some runtimes/transports close a destroyed request without emitting error.
// Settle the download promise ourselves so one site cannot block the queue.
export function armDownloadTimeout(
  req: Pick<ClientRequest, "destroy" | "setTimeout">,
  reject: (error: Error) => void,
  totalMs = 25000,
  idleMs = 20000,
) {
  const fail = () => {
    clearTimeout(deadline);
    const error = Error("Kaynak zaman aşımı.");
    reject(error);
    req.destroy(error);
  };
  const deadline = setTimeout(fail, totalMs);
  req.setTimeout(idleMs, fail);
  return () => clearTimeout(deadline);
}
export function isPublicAddress(ip: string): boolean {
  if (ip.includes(":")) {
    const v = ip.toLowerCase();
    return /^2[0-9a-f]{3}:/.test(v) && !v.startsWith("2001:db8:");
  }
  if (isIP(ip) !== 4) return false;
  const [a, b] = ip.split(".").map(Number);
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0)) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && (b === 18 || b === 19 || b === 51)) ||
    (a === 203 && b === 0)
  );
}
export async function downloadPublic(
  url: string,
  maxBytes = 5 * 1024 * 1024,
  onlyOpenAi = false,
  redirects = 0,
  beforeRedirect?: (url: URL) => Promise<void>,
): Promise<{ body: Buffer; url: string; contentType: string }> {
  if (redirects > 3) throw Error("Çok fazla yönlendirme.");
  const u = new URL(url);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    (u.port && u.port !== "443") ||
    isIP(u.hostname) ||
    !u.hostname.includes(".")
  )
    throw Error("Yalnız herkese açık HTTPS kaynağı kullanılabilir.");
  if (
    onlyOpenAi &&
    !["oaiusercontent.com", "openai.com"].some(
      (d) => u.hostname === d || u.hostname.endsWith("." + d),
    )
  )
    throw Error("Dosya ChatGPT dosya kaynağından gelmeli.");
  const addresses = await Promise.race([
    lookup(u.hostname, { all: true }),
    new Promise<never>((_resolve, reject) => {
      const t = setTimeout(() => reject(Error("DNS zaman aşımı.")), 10000);
      t.unref();
    }),
  ]);
  if (!addresses.length || addresses.some((a) => !isPublicAddress(a.address)))
    throw Error("Özel ağ adresine erişim engellendi.");
  const pinned = addresses.find((a) => a.family === 4) ?? addresses[0];
  let cancelDeadline = () => {};
  return new Promise<{ body: Buffer; url: string; contentType: string }>((resolve, reject) => {
    const req = request(
      u,
      {
        servername: u.hostname,
        headers: {
          "User-Agent": "PromatsResearch/1.0",
          "Accept-Encoding": "identity",
        },
        lookup: ((_host: any, opts: any, cb: any) =>
          opts?.all
            ? cb(null, [pinned])
            : cb(null, pinned.address, pinned.family)) as any,
      },
      (res) => {
        if (
          [301, 302, 303, 307, 308].includes(res.statusCode ?? 0) &&
          res.headers.location
        ) {
          res.resume();
          const location = res.headers.location;
          Promise.resolve().then(async () => {
            const next = new URL(location, u);
            await beforeRedirect?.(next);
            return downloadPublic(next.href, maxBytes, onlyOpenAi, redirects + 1, beforeRedirect);
          })
            .then(resolve, reject);
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(Error("Kaynak HTTP " + res.statusCode));
          return;
        }
        if (Number(res.headers["content-length"] ?? 0) > maxBytes) {
          res.destroy();
          reject(Error("Dosya boyutu sınırı aşıldı."));
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) {
            res.destroy();
            reject(Error("Dosya boyutu sınırı aşıldı."));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () =>
          resolve({
            body: Buffer.concat(chunks),
            url: u.href,
            contentType: String(res.headers["content-type"] ?? ""),
          }),
        );
        res.on("error", reject);
        res.on("aborted", () => reject(Error("Kaynak yanıtı tamamlanmadan kesildi.")));
      },
    );
    req.on("error", reject);
    cancelDeadline = armDownloadTimeout(req, reject);
    req.end();
  }).finally(() => cancelDeadline());
}
