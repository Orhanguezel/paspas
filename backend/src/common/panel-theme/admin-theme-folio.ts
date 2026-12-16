import type { PanelDefinition } from './admin-theme';
import { panelDecorationRoles } from './admin-theme-decorations';

/** Reference-inspired, independently editable preset. Never changes installation defaults. */
export function createFolioTheme(base: PanelDefinition): PanelDefinition {
  const theme = structuredClone(base);
  Object.assign(theme, { id: 'folio', name: 'Folio · Sarı Doküman', sourcePresetId: 'folio', defaultMode: 'light' });
  theme.typography = { font: 'inter', bodySize: 16, headingSize: 32, lineHeight: 1.5 };
  theme.layout = { ...theme.layout, sidebarWidth: 208, topbarHeight: 60, rowHeight: 50, controlHeight: 40, panelRadius: 14, padding: 24 };
  theme.icons = { family: 'folio', presentation: 'line', stroke: 1.5, menuSize: 22, menu: {} };
  Object.assign(theme.design.values, { 'control.radius': 12, 'shape.dialog': 16, 'shape.sheet': 16, 'shape.popover': 12, 'table.paddingY': 10, 'type.tableCell': 14, 'type.tableHead': 13, 'type.headingWeight': 700, 'shadow.sidebar': 'none' });
  for (const mode of ['light', 'dark'] as const) {
    const dark = mode === 'dark', tokens = theme.modes[mode]!;
    const canvas = dark ? '#101321' : '#FDFCFE', surface = dark ? '#191E30' : '#FFFFFF';
    const ink = dark ? '#F2F4FF' : '#10132B', muted = dark ? '#B3BCD5' : '#606783';
    const border = dark ? '#323B54' : '#E7E9F0', soft = dark ? '#302B1C' : '#FFF3CC';
    Object.assign(tokens.colors, {
      background: canvas, foreground: ink, card: surface, 'card-foreground': ink,
      popover: surface, 'popover-foreground': ink, primary: '#FFC400', 'primary-foreground': '#171B30',
      secondary: dark ? '#252B41' : '#F1F2F6', 'secondary-foreground': ink,
      muted: dark ? '#252B41' : '#F1F2F6', 'muted-foreground': muted,
      accent: soft, 'accent-foreground': ink, border, input: border, ring: dark ? '#85ADFF' : '#1559E8',
      sidebar: surface, 'sidebar-foreground': ink, 'sidebar-primary': '#FFC400', 'sidebar-primary-foreground': '#171B30',
      'sidebar-accent': soft, 'sidebar-accent-foreground': ink, 'sidebar-border': border, 'sidebar-ring': '#1559E8',
      'brand-gold': '#FFC400', 'brand-gold-strong': dark ? '#FFDB66' : '#A66B00', 'brand-gold-soft': soft,
      'brand-gold-border': dark ? '#76602E' : '#F2D886', 'brand-on-gold': '#171B30', 'brand-ink': ink, 'brand-cream': surface,
      'state-info': dark ? '#85ADFF' : '#1255DD', 'state-on-info': dark ? '#101321' : '#FFFFFF',
      'state-info-soft': dark ? '#202F50' : '#EDF3FF', 'state-info-border': dark ? '#405B8C' : '#C9DAFF',
      'chart-1': '#1559E8', 'chart-2': '#D69C00', 'chart-3': '#12A36C', 'chart-4': '#8560CE', 'chart-5': '#E14C60',
    });
    Object.assign(tokens.colors, panelDecorationRoles(tokens.colors));
    Object.assign(tokens.colors, { 'dashboard-hero-start': soft, 'dashboard-hero-middle': soft, 'dashboard-hero-end': surface });
    tokens.radius = 12;
    tokens.shadows = { sm: dark ? '0 2px 8px rgb(0 0 0 / .16)' : '0 2px 8px rgb(16 19 43 / .04)' };
  }
  return theme;
}

/** Use actual MIME when present. Names only disambiguate missing/generic MIME. */
export function panelFileKind(mime?: string | null, name?: string | null): 'pdf' | 'word' | 'sheet' | 'file' {
  const type = mime?.split(';')[0].trim().toLowerCase();
  if (type && type !== 'application/octet-stream') {
    if (type === 'application/pdf') return 'pdf';
    if (['application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'].includes(type)) return 'word';
    if (['application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv'].includes(type)) return 'sheet';
    return 'file';
  }
  const extension = name?.split('.').pop()?.toLowerCase();
  return extension === 'pdf' ? 'pdf' : ['doc', 'docx'].includes(extension ?? '') ? 'word' : ['xls', 'xlsx', 'csv'].includes(extension ?? '') ? 'sheet' : 'file';
}
