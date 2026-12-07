function sourceJson(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function fields(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

function label(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function normalized(value: unknown) {
  return label(value).toLocaleLowerCase('tr');
}

const matScopes: Record<string, string> = {
  universal: 'Universal',
  'araca özel': 'Araca özel',
  'her ikisi': 'Her ikisi',
  'universal ve araca özel': 'Her ikisi',
  'universal / araca özel': 'Her ikisi',
};

export function crmProductRange(value: unknown) {
  const range = fields(sourceJson(value));
  const coverage = label(range.coverage);
  const scope = normalized(coverage);
  const knownCoverage = Object.hasOwn(matScopes, scope) ? matScopes[scope] : null;
  const sale = normalized(range.sale);
  const matSale = sale === 'hayır' || scope === 'hayır' || scope === 'paspas satmıyor'
    ? 'no'
    : sale === 'evet' || knownCoverage
      ? 'yes' : null;
  const productGroups = (Array.isArray(range.groups) ? range.groups : [range.groups])
    .flatMap(group => label(group).split(/[,;\r\n]+/).map(part => part.trim()).filter(Boolean));
  return {
    matSale,
    matCoverage: matSale === 'no' || scope === 'evet' ? null : knownCoverage ?? (coverage || null),
    productGroups: [...new Set(productGroups)],
  };
}

export function crmVerifiedMarketplaces(value: unknown) {
  const records = sourceJson(value);
  if (!Array.isArray(records)) return [];
  const channels = new Map<string, { name: string; url: string }>();
  for (const record of records) {
    const { type, status, name, url } = fields(record);
    if (!['pazaryeri', 'pazar yeri', 'marketplace'].includes(normalized(type)) ||
      !['doğrulandı', 'doğrulanmış', 'verified'].includes(normalized(status))) continue;
    const platform = label(name);
    const link = label(url);
    if (platform && /^https?:\/\/[^\s<>]+$/i.test(link) && URL.canParse(link) && !channels.has(link)) {
      channels.set(link, { name: platform, url: link });
    }
  }
  return [...channels.values()];
}
