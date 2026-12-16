import { PANEL_SHELL_DEFAULTS, parsePanelShell, type PanelShell } from './panel-shell';
import { appearanceVariables, panelAppearanceDefaults, parseAppearance, type Appearance } from './appearance';
import { emptyPanelDesign, parsePanelDesign, compilePanelDesign, panelDesignValue, type PanelDesign } from './admin-theme-design';
import { panelColorValid } from './admin-theme-colors';
export { panelColorValid } from './admin-theme-colors';
import { compilePanelChatPalette, compilePanelContrast, panelColorRgba, panelContrast } from './admin-theme-contrast';
import { PANEL_DECORATION_DEFAULTS, panelDecorationRoles } from './admin-theme-decorations';
import { LEGACY_PANEL_PRESETS } from './admin-theme-presets';
import { createFolioTheme } from './admin-theme-folio';
import paspasPalette from './paspas-current-palette.json';
import sourcePalettes from './admin-theme-source-palettes.json';

/** Panel-only contract. Never reads/writes public ThemeConfig or site_settings. */
export const INITIAL_PANEL_REVISION = '00000000-0000-4000-8000-000000000001';
export const PASPAS_CURRENT_THEME = 'paspas-mevcut';
export const PANEL_COLOR_KEYS = [...Object.keys(LEGACY_PANEL_PRESETS.default.modes.light.colors), ...Object.keys(PANEL_DECORATION_DEFAULTS)] as (keyof typeof LEGACY_PANEL_PRESETS.default.modes.light.colors | keyof typeof PANEL_DECORATION_DEFAULTS)[];
export type PanelColorKey = typeof PANEL_COLOR_KEYS[number];
export const PANEL_FONT_IDS = ['inherit', 'inter', 'roboto', 'poppins', 'geist', 'geistMono', 'jakarta', 'nunito', 'gabriela', 'outfit', 'manrope', 'dmSans', 'greatVibes'] as const;
export const PRISM_MENU_ICON_SIZE = 28;
export const PANEL_ICON_FAMILIES = ['lucide', 'tabler', 'prism', 'folio'] as const;
export type PanelIconFamily = typeof PANEL_ICON_FAMILIES[number];
export type PanelMode = 'light' | 'dark' | 'system';
export type PanelTokens = { colors: Record<PanelColorKey, string>; shadows: Record<string, string>; radius: number };
export type PanelDefinition = {
  design: PanelDesign;
  appearance?: { light: Appearance; dark: Appearance };
  id: string; name: string; sourcePresetId: string;
  defaultMode: PanelMode; archived: boolean;
  modes: { light: PanelTokens; dark?: PanelTokens };
  shell?: PanelShell;
  template: 'standard' | 'top' | 'desktop';
  typography: { font: typeof PANEL_FONT_IDS[number]; bodySize: number; headingSize: number; lineHeight: number };
  layout: { sidebarWidth: number; topbarHeight: number; rowHeight: number; controlHeight: number; panelRadius: number; contentWidth: number; padding: number; stickyHeader: boolean; mobileShortcuts: boolean };
  icons: { family: PanelIconFamily; presentation: 'line' | 'soft' | 'framed'; stroke: number; menuSize: number; menu: Record<string, string> };
  desktop: { wallpaper: 'prism' | 'none'; glassOpacity: number };
};
export type PanelCatalog = { version: 3; revision: string; defaultThemeId: string; themes: Record<string, PanelDefinition> };
export type PanelPreference = { version: 2; themeId: string; followDefault: boolean; mode: PanelMode; font?: typeof PANEL_FONT_IDS[number] };
export const panelIdValid = (v: unknown): v is string => typeof v === 'string' && /^[a-z][a-z0-9_-]{0,63}$/.test(v) && !['constructor', 'prototype', '__proto__'].includes(v);
const own = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const keys = (v: Record<string, unknown>, expected: readonly string[]) => Object.keys(v).every(k => expected.includes(k)) && expected.every(k => Object.hasOwn(v, k));
const integer = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const member = <T extends string>(v: unknown, values: readonly T[]): v is T => typeof v === 'string' && (values as readonly string[]).includes(v);
// Deliberately excludes var(), url(), named functions and arbitrary CSS expressions.

function tokensValid(v: unknown): v is PanelTokens {
  if (!own(v) || !keys(v, ['colors', 'shadows', 'radius']) || !own(v.colors) || !keys(v.colors, PANEL_COLOR_KEYS) || !Object.values(v.colors).every(panelColorValid) || !integer(v.radius, 0, 32) || !own(v.shadows)) return false;
  return Object.keys(v.shadows).length <= 9 && Object.entries(v.shadows).every(([key, value]) => ['2xs', 'xs', 'sm', 'default', 'md', 'lg', 'xl', '2xl'].includes(key) && typeof value === 'string' && value.length < 400 && /^(?:none|[\d.\s,%()\-/a-z]+)$/.test(value) && !/url|var|expression|import|javascript/i.test(value));
}
export function parsePanelPreference(raw: unknown): PanelPreference | null {
  if (!own(raw) || Object.keys(raw).some(k=>!['version','themeId','followDefault','mode','font'].includes(k)) || !['version','themeId','followDefault','mode'].every(k=>Object.hasOwn(raw,k)) || raw.version !== 2 || !panelIdValid(raw.themeId) || typeof raw.followDefault !== 'boolean' || !member(raw.mode, ['light', 'dark', 'system'])) return null;
  if(raw.font!==undefined&&!member(raw.font,PANEL_FONT_IDS))return null;
  return { version: 2, themeId: raw.themeId, followDefault: raw.followDefault, mode: raw.mode, ...(raw.font!==undefined?{font:raw.font as typeof PANEL_FONT_IDS[number]}:{}) };
}
export function parsePanelDefinition(raw: unknown): PanelDefinition | null {
  if (!own(raw)) return null;
  const design = raw.design === undefined ? emptyPanelDesign() : parsePanelDesign(raw.design);
  const appearance = raw.appearance;
  if (appearance !== undefined && (!own(appearance) || !keys(appearance, ['light', 'dark']))) return null;
  const light = parseAppearance(own(appearance) ? appearance.light : undefined, panelAppearanceDefaults);
  const dark = parseAppearance(own(appearance) ? appearance.dark : undefined, panelAppearanceDefaults);
  const shell = parsePanelShell(raw.shell);
  if (!design || !light || !dark || !shell) return null;
  raw = { ...raw, design, shell, appearance: { light, dark } };
  if (!own(raw) || !keys(raw, ['design', 'appearance', 'id', 'name', 'sourcePresetId', 'defaultMode', 'archived', 'modes', 'shell', 'template', 'typography', 'layout', 'icons', 'desktop'])) return null;
  if (!panelIdValid(raw.id) || typeof raw.name !== 'string' || !raw.name.trim() || raw.name.trim().length > 60 || typeof raw.sourcePresetId !== 'string' || raw.sourcePresetId.length > 64 || typeof raw.archived !== 'boolean') return null;
  if (!own(raw.modes) || !Object.hasOwn(raw.modes, 'light') || Object.keys(raw.modes).some(k => k !== 'light' && k !== 'dark') || !tokensValid(raw.modes.light) || (raw.modes.dark !== undefined && !tokensValid(raw.modes.dark))) return null;
  if (!member(raw.defaultMode, ["light", "dark", "system"]) || (raw.defaultMode !== "light" && !raw.modes.dark)) return null;
  if (!member(raw.template, ['standard', 'top', 'desktop'])) return null;
  const t = raw.typography, l = raw.layout, i = raw.icons, d = raw.desktop;
  if (!own(t) || !keys(t, ['font', 'bodySize', 'headingSize', 'lineHeight']) || !member(t.font, PANEL_FONT_IDS) || !integer(t.bodySize, 12, 20) || !integer(t.headingSize, 0, 40) || typeof t.lineHeight !== 'number' || t.lineHeight < 1.2 || t.lineHeight > 2) return null;
  if (!own(l) || !keys(l, ['sidebarWidth', 'topbarHeight', 'rowHeight', 'controlHeight', 'panelRadius', 'contentWidth', 'padding', 'stickyHeader', 'mobileShortcuts']) || !integer(l.sidebarWidth, 200, 360) || !integer(l.topbarHeight, 48, 96) || !integer(l.rowHeight, 0, 64) || !integer(l.controlHeight, 0, 56) || !integer(l.panelRadius, 0, 32) || !integer(l.contentWidth, 0, 2400) || !integer(l.padding, 8, 32) || typeof l.stickyHeader !== 'boolean' || typeof l.mobileShortcuts !== 'boolean') return null;
  if ((l.rowHeight !== 0 && l.rowHeight < 28) || (l.controlHeight !== 0 && l.controlHeight < 32)) return null;
  if (!own(i) || !keys(i, ['family', 'presentation', 'stroke', 'menuSize', 'menu']) || !member(i.family, PANEL_ICON_FAMILIES) || !member(i.presentation, ['line', 'soft', 'framed']) || ![1, 1.5, 2, 2.5, 3].includes(i.stroke as number) || !integer(i.menuSize, 16, 32) || !own(i.menu) || Object.keys(i.menu).length > 120 || Object.entries(i.menu).some(([k, v]) => !panelIdValid(k) || typeof v !== 'string' || !/^[A-Z][A-Za-z0-9]{0,60}$/.test(v))) return null;
  if (!own(d) || !keys(d, ['wallpaper', 'glassOpacity']) || !member(d.wallpaper, ['prism', 'none']) || !integer(d.glassOpacity, 10, 100)) return null;
  return JSON.parse(JSON.stringify({ ...raw, design, name: raw.name.trim() })) as PanelDefinition;
}
export function parsePanelCatalog(raw: unknown): PanelCatalog | null {
  if (!own(raw) || !keys(raw, ['version', 'revision', 'defaultThemeId', 'themes']) || ![2,3].includes(raw.version as number) || typeof raw.revision !== 'string' || raw.revision.length > 64 || !panelIdValid(raw.defaultThemeId) || !own(raw.themes)) return null;
  const entries = Object.entries(raw.themes);
  if (entries.length < 1 || entries.length > 30 || JSON.stringify(raw).length > 600_000) return null;
  const themes: Record<string, PanelDefinition> = {};
  for (const [id, v] of entries) { const theme = parsePanelDefinition(v); if (!theme || theme.id !== id) return null; themes[id] = theme; }
  if (!themes[PASPAS_CURRENT_THEME] || themes[PASPAS_CURRENT_THEME].archived || !themes[raw.defaultThemeId] || themes[raw.defaultThemeId].archived) return null;
  const names = Object.values(themes).filter(t => !t.archived).map(t => t.name.toLocaleLowerCase('tr'));
  if (new Set(names).size !== names.length) return null;
  return { version: 3, revision: raw.revision, defaultThemeId: raw.defaultThemeId, themes };
}
export function stablePanelJson(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(stablePanelJson).join(',') + ']';
  if (own(value)) return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + stablePanelJson(value[k])).join(',') + '}';
  return JSON.stringify(value);
}
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
export function createPanelCatalog(): PanelCatalog {
  const themes: Record<string, PanelDefinition> = {};
  for (const [id, preset] of Object.entries(LEGACY_PANEL_PRESETS)) {
    const modes = clone(preset.modes) as unknown as PanelDefinition['modes'];
    modes.light.colors = { ...modes.light.colors, ...PANEL_DECORATION_DEFAULTS };
    if (modes.dark) modes.dark.colors = { ...modes.dark.colors, ...panelDecorationRoles(modes.dark.colors) };
    themes[id] = { design: emptyPanelDesign(), id, name: preset.name, sourcePresetId: id,
      defaultMode: "light", archived: false, modes, template: 'standard',
      typography: { font: 'inherit', bodySize: 16, headingSize: 0, lineHeight: 1.5 },
      layout: { sidebarWidth: 300, topbarHeight: 56, rowHeight: 0, controlHeight: 0, panelRadius: 8, contentWidth: 1680, padding: 16, stickyHeader: true, mobileShortcuts: false },
      icons: { family: 'lucide', presentation: 'line', stroke: 2, menuSize: 16, menu: {} }, desktop: { wallpaper: 'none', glassOpacity: 22 } };
  }
  for (const source of sourcePalettes) {
    const id = 'reference-' + source.id;
    const c = source.colors;
    const dark = source.mode === 'dark';
    const colors = clone(themes.default.modes[dark ? 'dark' : 'light']!.colors);
    Object.assign(colors, { background: source.id === 'prism' ? c.surface : c.canvas, foreground: c.text, card: c.surface, 'card-foreground': c.text, popover: c.surface, 'popover-foreground': c.text, primary: c.action, 'primary-foreground': '#FFFFFF', secondary: c.surfaceMuted, 'secondary-foreground': c.textSecondary, muted: c.surfaceMuted, 'muted-foreground': c.textMuted, accent: c.actionSoft, 'accent-foreground': c.actionHover, destructive: c.danger, border: c.border, input: c.border, ring: c.action, sidebar: c.surface, 'sidebar-foreground': c.text, 'sidebar-primary': c.action, 'sidebar-primary-foreground': '#FFFFFF', 'sidebar-accent': c.actionSoft, 'sidebar-accent-foreground': c.text, 'sidebar-border': c.border, 'sidebar-ring': c.action, 'brand-gold': c.action, 'brand-gold-strong': c.actionHover, 'brand-gold-soft': c.actionSoft, 'brand-gold-border': c.border, 'brand-on-gold': '#FFFFFF', 'brand-ink': c.text, 'brand-cream': c.surfaceMuted, 'state-success': c.success, 'state-warning': c.warning, 'state-danger': c.danger, 'state-info': c.action });
    for (const [n, hex] of [c.action, c.success, c.warning, c.danger, c.textSecondary].entries()) colors[`chart-${n + 1}` as PanelColorKey] = hex;
    // A wallpaper canvas is not an input/button surface. Keep source artwork separate;
    // adapt the five imported palettes' status ink without altering legacy presets.
    for (const [ink, surface] of [['state-on-warning','state-warning'],['state-on-danger','state-danger'],['state-on-success','state-success'],['state-on-info','state-info']] as const) {
      if ((panelContrast(colors[ink], colors[surface], colors.background) ?? 0) < 4.5) {
        colors[ink] = (panelContrast('#FFFFFF', colors[surface], colors.background) ?? 0) >= (panelContrast('#111827', colors[surface], colors.background) ?? 0) ? '#FFFFFF' : '#111827';
      }
    }
    Object.assign(colors, panelDecorationRoles(colors));
    const definition = clone(themes.default);
    definition.id = id; definition.name = source.id === 'prism' ? source.name : 'Referans · ' + source.name;
    definition.sourcePresetId = id;
    definition.defaultMode = dark ? "dark" : "light";
    definition.modes = { light: { colors, shadows: {}, radius: source.id === 'prism' ? 8 : 12 } };
    if (dark) { definition.modes.dark = clone(definition.modes.light); }
    if (source.id === 'prism') { definition.template = 'desktop'; definition.shell = { ...PANEL_SHELL_DEFAULTS, desktopNavigation: 'launcher' }; definition.icons.family = 'prism'; definition.icons.menuSize = PRISM_MENU_ICON_SIZE; definition.desktop.wallpaper = 'prism'; definition.layout.topbarHeight = 60; definition.layout.panelRadius = 16; }
    themes[id] = definition;
  }
  themes['folio'] = createFolioTheme(themes.default);
  const current = clone(themes.default);
  current.id = current.sourcePresetId = PASPAS_CURRENT_THEME;
  current.name = 'Paspas Mevcut';
  current.typography.font = 'inter';
  current.layout.sidebarWidth = 256;
  current.layout.topbarHeight = 48;
  current.layout.contentWidth = 0;
  current.layout.panelRadius = 10;
  for (const mode of ['light', 'dark'] as const) {
    const colors = { ...current.modes[mode]!.colors, ...paspasPalette[mode] };
    current.modes[mode] = { colors: { ...colors, ...panelDecorationRoles(colors) }, radius: 10, shadows: {} };
  }
  return { version: 3, revision: INITIAL_PANEL_REVISION, defaultThemeId: PASPAS_CURRENT_THEME, themes: { [PASPAS_CURRENT_THEME]: current, ...themes } };
}
/** Explicit account preference wins. Archived/missing choices resolve visibly to default. */
export function resolvePanelTheme(catalog: PanelCatalog, preference: PanelPreference, systemDark: boolean, preview: PanelDefinition | null = null) {
  const requested = preference.followDefault ? catalog.defaultThemeId : preference.themeId;
  const unavailable = !catalog.themes[requested] || catalog.themes[requested].archived;
  const theme = preview ?? catalog.themes[unavailable ? catalog.defaultThemeId : requested];
  const wanted = preference.mode === 'system' ? (systemDark ? 'dark' : 'light') : preference.mode;
  const mode = wanted === 'dark' && theme.modes.dark ? 'dark' : 'light';
  return { theme, mode: mode as 'light' | 'dark', tokens: theme.modes[mode]!, unavailable, unsupportedMode: wanted !== mode };
}
export function compilePanelTheme(theme: PanelDefinition, mode: 'light' | 'dark'): Record<string, string> {
  const tokens = theme.modes[mode] ?? theme.modes.light;
  const vars = Object.fromEntries(PANEL_COLOR_KEYS.map(k => ['--' + k, tokens.colors[k]]));
  Object.assign(vars, compilePanelContrast(tokens.colors, mode), compilePanelChatPalette(tokens.colors, mode));
  for (const [key, role] of Object.entries({
    canvas: 'background', surface: 'card', ink: 'foreground', muted: 'muted-foreground',
    border: 'border', tint: 'accent', accent: 'primary', 'on-accent': 'primary-foreground',
  })) vars['--panel-workspace-' + key] = vars['--' + role];
  const appearance = {
    ...appearanceVariables('panel', theme.appearance?.light),
    ...(mode === 'dark' ? appearanceVariables('panel', theme.appearance?.dark) : {}),
  };
  if (theme.id !== 'default' || mode === 'dark') vars['--panel-text-dim'] = vars['--muted-foreground'];
  for (const [key, value] of Object.entries(tokens.shadows)) vars[key === 'default' ? '--shadow' : '--shadow-' + key] = value;
  vars['--panel-wallpaper'] = theme.desktop.wallpaper === 'prism' ? 'url("/panel-themes/prism/wallpaper.webp")' : 'none';
  const card = panelColorRgba(tokens.colors.card)!, action = panelColorRgba(tokens.colors.primary)!, opacity = theme.desktop.glassOpacity / 100;
  const glass = '#' + [0,1,2].map(i=>Math.round((card[i]*opacity+action[i]*(1-opacity))*255).toString(16).padStart(2,'0')).join('');
  const candidates = [tokens.colors['primary-foreground'], tokens.colors.foreground, '#FFFFFF', '#000000'];
  vars['--panel-desktop-reading-surface'] = glass;
  vars['--panel-desktop-reading-ink'] = candidates.find(c=>(panelContrast(c,glass,glass)??0)>=4.5) ?? '#000000';
  if (tokens.shadows.sm !== undefined) vars['--panel-card-shadow'] = tokens.shadows.sm;
  const l = theme.layout, t = theme.typography;
  Object.assign(vars, { '--radius': tokens.radius + 'px', '--panel-sidebar-width': l.sidebarWidth + 'px', '--panel-topbar-height': l.topbarHeight + 'px', '--panel-row-height': l.rowHeight ? l.rowHeight + 'px' : 'auto', '--panel-control-height': l.controlHeight ? l.controlHeight + 'px' : 'auto', '--panel-panel-radius': l.panelRadius + 'px', '--panel-content-width': l.contentWidth ? l.contentWidth + 'px' : 'none', '--panel-content-padding': l.padding + 'px', '--panel-body-size': t.bodySize + 'px', '--panel-heading-size': t.headingSize ? t.headingSize + 'px' : 'inherit', '--panel-line-height': String(t.lineHeight), '--panel-glass-opacity': theme.desktop.glassOpacity + '%', '--panel-menu-icon-size': theme.icons.menuSize + 'px' });
  Object.assign(vars, compilePanelDesign(theme.design ?? emptyPanelDesign(), mode, t.bodySize));
  const motionScale = Number(panelDesignValue(theme.design, 'motion.scale', mode));
  const typeScale = t.bodySize / 16;
  for (const [key, fallback] of Object.entries(panelAppearanceDefaults)) {
    const name = '--panel-appearance-' + key;
    const value = appearance[name] ?? fallback;
    if (/^(?:duration|delay|(?:animation|transition)-(?:duration|delay))-/.test(key) && motionScale !== 1 && /^\d*\.?\d+m?s$/.test(value)) {
      appearance[name] = 'calc(' + value + ' * ' + motionScale + ')';
    }
    if (/^(?:font-size|text)-/.test(key) && typeScale !== 1 && /^\d*\.?\d+(?:px|rem|em)$/.test(value)) {
      appearance[name] = 'calc(' + value + ' * ' + typeScale + ')';
    }
  }
  Object.assign(vars, appearance);
  const sidebar = panelColorRgba(vars['--sidebar'])!;
  const sidebarAccent = panelColorRgba(vars['--sidebar-accent'])!;
  const configuredOpacity = appearance['--panel-appearance-color-opacity-f35864389'] ?? panelAppearanceDefaults['color-opacity-f35864389'];
  const numericOpacity = Number.parseFloat(configuredOpacity) / (configuredOpacity.endsWith('%') ? 100 : 1);
  const groupOpacity = Number.isFinite(numericOpacity) ? Math.min(1, Math.max(0, numericOpacity)) : 1;
  const groupSurface = '#' + sidebar.slice(0, 3).map((channel, i) =>
    Math.round((channel + (sidebarAccent[i] - channel) * groupOpacity * sidebarAccent[3]) * 255).toString(16).padStart(2, '0'),
  ).join('');
  vars['--panel-sidebar-group-ink'] = [vars['--sidebar-foreground'], vars['--sidebar-accent-foreground'], '#000000', '#ffffff']
    .find(color => (panelContrast(color, groupSurface, groupSurface) ?? 0) >= 4.55) ?? '#000000';
  vars['--panel-effective-h1'] = t.headingSize ? t.headingSize + 'px' : vars['--panel-type-h1'];
  vars['--panel-effective-row'] = (l.rowHeight || 44) + 'px';
  vars['--panel-effective-control'] = l.controlHeight ? l.controlHeight + 'px' : 'auto';
  const cellPadding = Number(panelDesignValue(theme.design,'table.paddingY',mode));
  vars['--panel-table-effective-control'] = l.rowHeight && l.controlHeight ? Math.min(l.controlHeight,Math.max(20,l.rowHeight-2*cellPadding))+'px' : vars['--panel-effective-control'];
  return vars;
}
/** Editing an action/foreground surface updates historical gm aliases in one place. */
export function updatePanelColor(tokens: PanelTokens, key: PanelColorKey, value: string): PanelTokens {
  const colors = { ...tokens.colors, [key]: value };
  const aliases: Partial<Record<PanelColorKey, PanelColorKey[]>> = { primary: ['brand-gold', 'sidebar-primary', 'ring'], 'primary-foreground': ['brand-on-gold'], foreground: ['brand-ink', 'card-foreground', 'popover-foreground'], muted: ['brand-cream'], border: ['brand-gold-border', 'input'], accent: ['brand-gold-soft'], 'accent-foreground': ['brand-gold-strong'] };
  for (const alias of aliases[key] ?? []) colors[alias] = value;
  const linked = panelDecorationRoles(colors);
  for (const field of Object.keys(linked) as (keyof typeof linked)[]) {
    const before = panelDecorationRoles(tokens.colors)[field];
    if (tokens.colors[field] === before) colors[field] = linked[field];
  }
  return { ...tokens, colors };
}

/** Legacy readers keep the previous exact shape; stored history is never rewritten. */
export function legacyPanelCatalog(catalog: PanelCatalog) { return { ...catalog, version: 2, themes: Object.fromEntries(Object.entries(catalog.themes).map(([id, theme]) => { const { design, appearance, shell, ...legacy } = theme; return [id, legacy]; })) }; }
