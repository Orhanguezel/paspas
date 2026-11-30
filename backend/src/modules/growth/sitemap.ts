export const publicOrigin = () => "https://promats.com.tr";

export async function sitemapPaths(origin: string) {
  const response = await fetch(new URL('/sitemap.xml', origin), {
    signal: AbortSignal.timeout(12_000),
    redirect: 'error',
  }).catch(() => null);
  if (!response?.ok) throw new Error('Sitemap okunamadı');
  const xml = await response.text();
  if (!/<urlset[\s>]/.test(xml)) throw new Error('Sitemap okunamadı');
  const paths = new Set<string>();
  for (const match of xml.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/g)) {
    const url = URL.parse(match[1].trim().replaceAll('&amp;', '&'));
    if (url?.origin === origin) paths.add(url.pathname + url.search);
  }
  if (!paths.size) throw new Error('Sitemap okunamadı');
  return [...paths];
}
