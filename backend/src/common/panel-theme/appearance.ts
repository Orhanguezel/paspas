import adminValues from './admin_panel-style-values.json';
import webValues from './frontend-style-values.json';

export type Appearance = Record<string, string>;
export const panelAppearanceDefaults: Appearance = adminValues;
export const webAppearanceDefaults: Appearance = webValues;

export function parseAppearance(raw: unknown, defaults: Appearance): Appearance | null {
  if (raw === undefined) return {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const entries = Object.entries(raw);
  if (entries.length > Object.keys(defaults).length) return null;
  for (const [key, value] of entries) {
    if (!Object.hasOwn(defaults, key) || typeof value !== 'string' || value.length > 400 || !/^[a-z\d\s#.,%+_()*:'"\/\-]+$/i.test(value) || /\/\*|\*\/|(?:url|image-set|expression|attr|env|var|paint)\s*\(/i.test(value)) return null;
  }
  return Object.fromEntries(entries);
}

export function appearanceVariables(scope: 'panel' | 'web', raw: unknown): Appearance {
  const appearance = parseAppearance(raw, scope === 'panel' ? panelAppearanceDefaults : webAppearanceDefaults) ?? {};
  return Object.fromEntries(Object.entries(appearance).map(([key, value]) => ['--' + scope + '-appearance-' + key, value]));
}
