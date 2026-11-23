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
export const PANEL_CONTRAST_PAIRS = [['foreground', 'background'], ['card-foreground', 'card'], ['popover-foreground', 'popover'], ['primary-foreground', 'primary'], ['sidebar-foreground', 'sidebar'], ['state-on-warning','state-warning'], ['state-on-danger','state-danger'], ['state-on-success','state-success'], ['state-on-info','state-info']] as const;
export function panelContrastWarnings(theme: PanelDefinition) {
  const warnings: { mode: string; foreground: string; background: string; ratio: number | null }[] = [];
  for (const [mode, tokens] of Object.entries(theme.modes)) {
    for (const [fg, bg] of PANEL_CONTRAST_PAIRS) {
      const ratio = panelContrast(tokens.colors[fg], tokens.colors[bg], tokens.colors.background);
      if (ratio === null || ratio < 4.5) warnings.push({ mode, foreground: fg, background: bg, ratio });
    }
  }
  return warnings;
}
