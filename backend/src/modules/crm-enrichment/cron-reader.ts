import { lookup } from 'node:dns/promises';
import { domainOf, websiteUrl } from './identity';
import { downloadPublic, isPublicAddress } from './safe-download';
import { apifyFetchPage } from './apify';

const agent = 'PromatsResearch';
function scraperUrl() {
  const value = websiteUrl(process.env.PASPAS_COMPANY_SCRAPER_URL);
  return value && (value.startsWith('https://') || value === 'http://127.0.0.1:8894/') ? value : null;
}
const scraperKey = () => process.env.PASPAS_COMPANY_SCRAPER_KEY?.trim();

export function companyScraperConfigured() {
  return Boolean(scraperUrl() && scraperKey());
}

export function robotsAllows(body: string, url: URL) {
  const groups: { agents: string[]; rules: { allowed: boolean; pattern: string }[] }[] = [];
  let group = { agents: [] as string[], rules: [] as (typeof groups)[number]['rules'] };
  let directives = false;
  for (const raw of body.split('\n')) {
    const [, name, value] = /^\s*([^:#]+):\s*([^#]*?)\s*(?:#.*)?$/.exec(raw) ?? [];
    if (!name || !value) continue;
    const field = name.trim().toLowerCase();
    if (field === 'user-agent') {
      if (directives) {
        groups.push(group);
        group = { agents: [], rules: [] };
        directives = false;
      }
      group.agents.push(value.toLowerCase());
    } else if (group.agents.length && ['allow', 'disallow'].includes(field)) {
      directives = true;
      if (value.startsWith('/') && value.length <= 512) group.rules.push({ allowed: field === 'allow', pattern: value });
    }
  }
  groups.push(group);
  const own = groups.filter(entry => entry.agents.includes(agent.toLowerCase()));
  const selected = own.length ? own : groups.filter(entry => entry.agents.includes('*'));
  const path = url.pathname + url.search;
  let length = -1;
  let allowed = true;
  for (const rule of selected.flatMap(entry => entry.rules)) {
    const end = rule.pattern.endsWith('$');
    const pattern = end ? rule.pattern.slice(0, -1) : rule.pattern;
    const [prefix, ...parts] = pattern.split('*');
    if (!path.startsWith(prefix)) continue;
    const suffix = end && parts.length ? parts.pop() ?? null : null;
    if (suffix !== null && !path.endsWith(suffix)) continue;
    const boundary = suffix === null ? path.length : path.length - suffix.length;
    let position = prefix.length;
    for (const part of parts) {
      const index = path.indexOf(part, position);
      position = index < 0 ? boundary + 1 : index + part.length;
      if (position > boundary) break;
    }
    if (position > boundary || (end && suffix === null && position !== boundary)) continue;
    const size = pattern.replaceAll('*', '').length;
    if (size > length || (size === length && rule.allowed)) {
      length = size;
      allowed = rule.allowed;
    }
  }
  return allowed;
}

type Page = Awaited<ReturnType<typeof downloadPublic>>;
type ReaderKind = 'shared' | 'direct' | 'apify';

export function makeCompanyReader(onPage: (url: string, provider: ReaderKind) => void, apifyToken?: string) {
  const robots = new Map<string, Promise<string>>();
  const allowed = async (target: URL) => {
    if (!websiteUrl(target.href) || target.protocol !== 'https:' || target.port) {
      throw Error('Yalnız herkese açık HTTPS firma sayfaları okunabilir.');
    }
    if (!robots.has(target.origin)) {
      robots.set(target.origin, downloadPublic(new URL('/robots.txt', target).href, 512 * 1024)
        .then(result => result.body.toString())
        .catch((error: unknown) => {
          if (error instanceof Error && /HTTP (404|410)\b/.test(error.message)) return '';
          throw Error('robots.txt okunamadı.');
        }));
    }
    if (!robotsAllows(await robots.get(target.origin)!, target)) {
      throw Error('Firma sitesi bu yolun otomatik okunmasını kısıtlıyor.');
    }
  };
  return async (url: string, maxBytes?: number): Promise<Page> => {
    const target = new URL(url);
    const originDomain = domainOf(target.href);
    const verify = async (destination: URL) => {
      if (domainOf(destination.href) !== originDomain) throw Error('Başka firma alan adına yönlendirme.');
      await allowed(destination);
    };
    await verify(target);
    const base = scraperUrl();
    const key = scraperKey();
    if (base && key && target.hostname !== 'search.brave.com') {
      const addresses = await lookup(target.hostname, { all: true });
      if (!addresses.length || addresses.some(address => !isPublicAddress(address.address))) {
        throw Error('Özel ağ adresine erişim engellendi.');
      }
      const response = await fetch(new URL('/api/v1/scrape', base), {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(18000),
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: target.href, mode: 'fast', return_html: true,
          options: { timeout: 12, solve_cloudflare: false, stealthy_headers: false, retries: 0 },
        }),
      }).catch(() => null);
      if (response?.ok) {
        const parsed = await response.json() as { success?: boolean; status_code?: number; final_url?: string; html?: string };
        if (!parsed.success || parsed.status_code !== 200 || typeof parsed.html !== 'string') {
          throw Error('Merkezî scraper firma sayfasını okuyamadı.');
        }
        const final = new URL(parsed.final_url ?? url);
        await verify(final);
        const body = Buffer.from(parsed.html);
        if (body.length > (maxBytes ?? 1280 * 1024)) throw Error('Firma sayfası boyut sınırını aştı.');
        onPage(final.href, 'shared');
        return { body, url: final.href, contentType: 'text/html' };
      }
      if (response && [403, 429].includes(response.status)) throw Error('Merkezî scraper erişimi kısıtladı.');
    }
    try {
      const result = await downloadPublic(url, maxBytes, false, 0, verify);
      onPage(result.url, 'direct');
      return result;
    } catch (directError) {
      if (!apifyToken || target.hostname === 'search.brave.com') throw directError;
      const apifyResult = await apifyFetchPage(target.href, apifyToken, maxBytes);
      const finalUrl = new URL(apifyResult.url);
      await verify(finalUrl);
      onPage(finalUrl.href, 'apify');
      return apifyResult;
    }
  };
}
