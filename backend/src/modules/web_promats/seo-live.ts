import { publicOrigin } from '@/modules/growth/sitemap';

export type IndexPermission = 'allowed' | 'blocked' | 'redirect' | 'unknown';
type PermissionResult = { permission: IndexPermission; detail?: string };

export function googlebotAllows(robots: string, path: string) {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let group: (typeof groups)[number] | undefined;
  for (const line of robots.split(/\r?\n/)) {
    const match = line.replace(/#.*/, '').match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/);
    if (!match) continue;
    const directive = match[1].toLowerCase();
    if (directive === 'user-agent') {
      if (!group || group.rules.length) {
        group = { agents: [], rules: [] };
        groups.push(group);
      }
      group.agents.push(match[2].toLowerCase());
    } else if (group && (directive === 'allow' || directive === 'disallow')) {
      group.rules.push({ allow: directive === 'allow', path: match[2] });
    }
  }

  const specific = groups.filter(item => item.agents.includes('googlebot'));
  const applicable = specific.length ? specific : groups.filter(item => item.agents.includes('*'));
  let longest = -1;
  let allowed = true;
  for (const rule of applicable.flatMap(item => item.rules)) {
    if (!rule.path) continue;
    const anchored = rule.path.endsWith('$');
    const value = anchored ? rule.path.slice(0, -1) : rule.path;
    const escaped = value.split('*').map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*');
    if (!new RegExp('^' + escaped + (anchored ? '$' : '')).test(path)) continue;
    if (rule.path.length > longest || (rule.path.length === longest && rule.allow)) {
      longest = rule.path.length;
      allowed = rule.allow;
    }
  }
  return allowed;
}

const forbidsIndex = (value: string) => /(?:^|[\s,])(?:noindex|none)(?=$|[\s,])/i.test(value);

export function hasNoindexHeader(header: string) {
  let applies = true;
  return header.split(',').some(part => {
    const match = part.match(/^\s*([\w-]+)\s*:\s*(.*)$/);
    if (!match) return applies && forbidsIndex(part);
    // These are parameterized directives, not user-agent prefixes.
    if (/^(?:unavailable_after|max-snippet|max-image-preview|max-video-preview)$/i.test(match[1])) return false;
    applies = match[1].toLowerCase() === 'googlebot';
    return applies && forbidsIndex(match[2]);
  });
}

export function hasNoindexMeta(html: string) {
  const markup = html.replace(/<!--[\s\S]*?-->|<(script|style|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  for (const tag of markup.matchAll(/<meta\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi)) {
    const attributes = new Map<string, string>();
    for (const attr of tag[0].slice(5).matchAll(/([^\s=<>/]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
      const name = attr[1].toLowerCase();
      if (!attributes.has(name)) attributes.set(name, attr[2] ?? attr[3] ?? attr[4]);
    }
    if (/^(robots|googlebot)$/i.test(attributes.get('name')?.trim() ?? '') && forbidsIndex(attributes.get('content') ?? '')) return true;
  }
  return false;
}

export async function readPromatsRobots() {
  const response = await fetch(new URL('/robots.txt', publicOrigin()), { redirect: 'error', signal: AbortSignal.timeout(8_000) });
  if (response.status >= 400 && response.status < 500 && response.status !== 429) return '';
  if (!response.ok) throw new Error('robots.txt okunamadı');
  return response.text();
}

export async function checkIndexPermission(url: URL, robots: string | null): Promise<PermissionResult> {
  if (robots !== null && !googlebotAllows(robots, url.pathname + url.search)) {
    return { permission: 'blocked', detail: 'robots.txt Googlebot erişimini kısıtlıyor.' };
  }

  try {
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10_000) });
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      return { permission: 'redirect', detail: `HTTP ${response.status} yönlendirmesi` };
    }
    if (!response.ok) {
      await response.body?.cancel();
      return { permission: 'unknown', detail: `Sayfa HTTP ${response.status} yanıtı verdi.` };
    }
    if (hasNoindexHeader(response.headers.get('x-robots-tag') ?? '')) {
      await response.body?.cancel();
      return { permission: 'blocked', detail: 'HTTP başlığında noindex var.' };
    }
    if (response.headers.get('content-type')?.includes('text/html') && hasNoindexMeta(await response.text())) {
      return { permission: 'blocked', detail: 'Sayfa meta etiketinde noindex var.' };
    }
    if (robots === null) return { permission: 'unknown', detail: 'robots.txt okunamadı.' };
    return { permission: 'allowed' };
  } catch {
    return { permission: 'unknown', detail: 'Canlı sayfa kontrolü tamamlanamadı.' };
  }
}
