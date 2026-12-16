import { panelColorValid } from './admin-theme-colors';
import type { PanelDefinition, PanelTokens } from './admin-theme';
type Rgba = [number, number, number, number];
const clamp = (n: number) => Math.max(0, Math.min(1, n));
/** CSS colour subset shared by the validator. No DOM/canvas/browser dependency. */
export function panelColorRgba(color: string): Rgba | null {
  if (!panelColorValid(color)) return null;
  if (color[0] === '#') return [parseInt(color.slice(1, 3), 16) / 255, parseInt(color.slice(3, 5), 16) / 255, parseInt(color.slice(5, 7), 16) / 255, color.length === 9 ? parseInt(color.slice(7, 9), 16) / 255 : 1];
  const name = color.slice(0, color.indexOf('('));
  const raw = color.slice(color.indexOf('(') + 1, -1).split('/');
  const parts = raw[0].replaceAll(',', ' ').trim().split(/\s+/);
  let alpha: string | undefined = raw[1]?.trim();
  if (parts.length === 4 && !alpha) alpha = parts.pop();
  const opacity = alpha ? Number.parseFloat(alpha) / (alpha.endsWith('%') ? 100 : 1) : 1;
  if (name.startsWith('rgb')) return [...parts.map(v => Number.parseFloat(v) / (v.endsWith('%') ? 100 : 255)), opacity] as Rgba;
  const [x, y, z] = parts.map(Number.parseFloat);
  if (name.startsWith('hsl')) {
    const hue = ((x % 360) + 360) % 360 / 360, saturation = y / 100, light = z / 100;
    const component = (n: number) => { const k = (n + hue * 12) % 12; return light - saturation * Math.min(light, 1 - light) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
    return [component(0), component(8), component(4), opacity];
  }
  const L = x / (parts[0].endsWith('%') ? 100 : 1), a = y * Math.cos(z * Math.PI / 180), b = y * Math.sin(z * Math.PI / 180);
  const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  const srgb = (v: number) => { v = clamp(v); return v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055; };
  return [srgb(4.0767416621 * l - 3.3077115913 * m + .2309699292 * s), srgb(-1.2684380046 * l + 2.6097574011 * m - .3413193965 * s), srgb(-.0041960863 * l - .7034186147 * m + 1.707614701 * s), opacity];
}
const over = (fg: Rgba, bg: Rgba): Rgba => [fg[0] * fg[3] + bg[0] * (1 - fg[3]), fg[1] * fg[3] + bg[1] * (1 - fg[3]), fg[2] * fg[3] + bg[2] * (1 - fg[3]), 1];
export function panelContrast(fg: string, bg: string, canvas: string): number | null {
  const a = panelColorRgba(fg), b = panelColorRgba(bg), c = panelColorRgba(canvas);
  if (!a || !b || !c || c[3] !== 1) return null;
  const surface = over(b, c), ink = over(a, surface);
  const luminance = (v: Rgba) => v.slice(0, 3).map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4).reduce((sum, n, i) => sum + n * [.2126, .7152, .0722][i], 0);
  const l1 = luminance(ink), l2 = luminance(surface);
  return (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05);
}
const toHex = (channels: number[]) => '#' + channels.slice(0, 3).map(channel => Math.round(channel * 255).toString(16).padStart(2, '0')).join('');

function readableInk(ink: string, surfaces: string[], minimum = 4.55) {
  const meets = (ink: string, surfaces: string[]) => surfaces.every(bg => (panelContrast(ink, bg, bg) ?? 0) >= minimum);
  if (meets(ink, surfaces)) return ink;
  const rgb = panelColorRgba(ink)!;
  const target = meets('#000000', surfaces) ? 0
    : meets('#ffffff', surfaces) ? 1 : null;
  if (target === null) {
    if (surfaces.length > 1) return readableInk(ink, surfaces.slice(0, 1), minimum);
    return (panelContrast('#000000', surfaces[0], surfaces[0]) ?? 0) >= (panelContrast('#ffffff', surfaces[0], surfaces[0]) ?? 0) ? '#000000' : '#ffffff';
  }
  let low = 0, high = 1;
  for (let iteration = 0; iteration < 10; iteration++) {
    const amount = (low + high) / 2;
    const candidate = toHex(rgb.map(channel => channel + (target - channel) * amount));
    if (meets(candidate, surfaces)) high = amount;
    else low = amount;
  }
  return toHex(rgb.map(channel => channel + (target - channel) * high));
}

export const PANEL_CONTRAST_PAIRS = [
  ['foreground', 'background'], ['card-foreground', 'card'], ['popover-foreground', 'popover'],
  ['primary-foreground', 'primary'], ['secondary-foreground', 'secondary'], ['accent-foreground', 'accent'],
  ['muted-foreground', 'muted'], ['sidebar-foreground', 'sidebar'], ['sidebar-primary-foreground', 'sidebar-primary'],
  ['sidebar-accent-foreground', 'sidebar-accent'], ['brand-on-gold', 'brand-gold'], ['brand-ink', 'brand-cream'],
  ['state-on-warning', 'state-warning'], ['state-on-danger', 'state-danger'],
  ['state-on-success', 'state-success'], ['state-on-info', 'state-info'],
  ['dashboard-on-action', 'dashboard-action'], ['dashboard-on-quick', 'dashboard-quick'],
  ['dashboard-on-safety', 'dashboard-safety'], ['dashboard-error-ink', 'dashboard-error-soft'],
  ['dashboard-company-ink', 'dashboard-company-soft'], ['dashboard-employee-ink', 'dashboard-employee-soft'],
  ['dashboard-success-ink', 'dashboard-success-soft'], ['dashboard-finance-ink', 'dashboard-finance-soft'],
  ['dashboard-date-ink', 'dashboard-date-soft'], ['dashboard-status-ink', 'dashboard-status-soft'],
] as const;

export function compilePanelContrast(colors: PanelTokens['colors'], mode: 'light' | 'dark') {
  const canvas = toHex(over(panelColorRgba(colors.background)!, mode === 'dark' ? [0, 0, 0, 1] : [1, 1, 1, 1]));
  const surface = (name: keyof typeof colors, backdrop = canvas) => toHex(over(panelColorRgba(colors[name])!, panelColorRgba(backdrop)!));
  const mainSurfaces = [canvas, surface('card'), surface('popover')];
  const rgb = panelColorRgba(colors.primary)!;
  const tints = mainSurfaces.map(bg => toHex(over([rgb[0], rgb[1], rgb[2], rgb[3] * 0.15], panelColorRgba(bg)!)));

  const vars: Record<string, string> = {};
  for (const [ink, bg] of PANEL_CONTRAST_PAIRS) {
    const surfaces = ink === 'muted-foreground' ? [surface(bg), ...mainSurfaces, surface('sidebar')] : [surface(bg)];
    vars['--' + ink] = readableInk(colors[ink], surfaces);
  }
  vars['--panel-primary-ink'] = readableInk(colors.primary, [...mainSurfaces, ...tints]);
  vars['--panel-danger-ink'] = readableInk(colors.destructive, mainSurfaces);
  vars['--panel-on-destructive'] = readableInk(colors['state-on-danger'], [surface('destructive')]);
  vars['--panel-control-border'] = readableInk(colors.input, mainSurfaces, 3.05);
  vars['--panel-focus-ring'] = readableInk(colors.ring, mainSurfaces, 3.05);
  vars['--panel-sidebar-focus-ring'] = readableInk(colors['sidebar-ring'], [surface('sidebar')], 3.05);
  for (const key of ['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5'] as const) {
    vars[`--${key}`] = readableInk(colors[key], mainSurfaces, 3.05);
  }

  for (const role of ['success', 'danger', 'warning', 'info'] as const) {
    const ink = colors[`state-${role}`];
    vars[`--panel-${role}-ink`] = readableInk(ink, mainSurfaces);
    // Soft status fills can be translucent and also appear inside cards and dialogs.
    vars[`--panel-${role}-soft-ink`] = readableInk(ink, mainSurfaces.map(bg => surface(`state-${role}-soft`, bg)));
  }
  return vars;
}

export function compilePanelChatPalette(colors: PanelTokens['colors'], mode: 'light' | 'dark') {
  const flatten = (color: string, base: string) => {
    const surface = over(panelColorRgba(color)!, panelColorRgba(base)!);
    return '#' + surface.slice(0, 3).map(channel => Math.round(channel * 255).toString(16).padStart(2, '0')).join('');
  };
  const canvas = flatten(colors.background, mode === 'dark' ? '#000000' : '#ffffff');
  const surfaces = [
    ['canvas', 'background', 'foreground'],
    ['card', 'brand-cream', 'card-foreground'],
    ['sidebar', 'sidebar', 'sidebar-foreground'],
    ['sidebar-accent', 'sidebar-accent', 'sidebar-accent-foreground'],
    ['accent', 'accent', 'accent-foreground'],
    ['primary', 'primary', 'primary-foreground'],
    ['danger', 'state-danger', 'state-on-danger'],
  ] as const;
  const vars: Record<string, string> = {};
  for (const [role, surface, text] of surfaces) {
    const bg = role === 'canvas' ? canvas : flatten(colors[surface], canvas);
    // Roundoff in browser colour conversion can affect a pair close to the AA threshold.
    const readable = (color: string) => (panelContrast(color, bg, bg) ?? 0) >= 4.55;
    const fallback = readable('#ffffff') ? '#ffffff' : '#000000';
    const ink = [colors[text], colors.foreground, fallback].find(readable) ?? fallback;
    vars[`--panel-chat-${role}-bg`] = bg;
    vars[`--panel-chat-${role}-ink`] = ink;
    vars[`--panel-chat-${role}-secondary`] = readable(colors['muted-foreground']) ? colors['muted-foreground'] : ink;
  }
  return vars;
}
export function panelContrastWarnings(theme: PanelDefinition) {
  const warnings: { mode: string; foreground: string; background: string; ratio: number | null }[] = [];
  for (const [mode, tokens] of Object.entries(theme.modes)) {
    const backdrop = mode === 'dark' ? [0, 0, 0, 1] as Rgba : [1, 1, 1, 1] as Rgba;
    const canvas = panelColorRgba(tokens.colors.background);
    for (const [fg, bg] of PANEL_CONTRAST_PAIRS) {
      const ratio = canvas && panelContrast(tokens.colors[fg], tokens.colors[bg], toHex(over(canvas, backdrop)));
      if (ratio === null || ratio < 4.5) warnings.push({ mode, foreground: fg, background: bg, ratio });
    }
  }
  return warnings;
}
