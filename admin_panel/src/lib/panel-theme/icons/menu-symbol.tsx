'use client';

import { Circle, type LucideIcon } from 'lucide-react';
import { createElement, type CSSProperties } from 'react';

import { PASPAS_CURRENT_THEME, PRISM_MENU_ICON_SIZE, type PanelDefinition } from '@panel-theme/admin-theme';
import { panelDesignValue } from '@panel-theme/admin-theme-design';
import { usePanelTheme } from '../provider';
import { FolioArtwork } from './folio-artwork';
import { PANEL_LUCIDE_ICONS } from './lucide-registry';
import { PANEL_TABLER_ASSETS } from './tabler-assets';

type IconNode = readonly [tag: string, attributes: Record<string, string>];
const iconAssets = PANEL_TABLER_ASSETS as unknown as Record<string, { nodes: readonly IconNode[] }>;

const generatedPrismIcons: Record<string, string> = {
  Grid2X2: 'apps', Grid3x3: 'apps', LayoutGrid: 'apps', LayoutDashboard: 'apps',
  ContactRound: 'contacts', Users: 'contacts', UsersRound: 'contacts',
  Factory: 'factory', Truck: 'truck', Package: 'package', Box: 'package', Boxes: 'package',
  ShoppingCart: 'cart', Calendar: 'calendar', CalendarDays: 'calendar',
  BarChart: 'chart', BarChart3: 'chart', ChartColumn: 'chart',
  ClipboardList: 'clipboard', ClipboardCheck: 'clipboard', Handshake: 'handshake',
  Settings: 'settings', Settings2: 'settings', Cog: 'settings',
  Bell: 'bell', BellRing: 'bell', Inbox: 'mail', Mail: 'mail', Search: 'search', SearchIcon: 'search',
  FileText: 'document', FileSignature: 'document', Palette: 'palette',
};

export function PanelIconGlyph({ name, icons, size, fallback: Fallback = Circle }: {
  name: string;
  icons: Pick<PanelDefinition['icons'], 'family' | 'stroke' | 'presentation'>;
  size: number;
  fallback?: LucideIcon;
}) {
  const { family, stroke, presentation } = icons;
  const style = { width: size, height: size } as CSSProperties;
  const attributes = { 'aria-hidden': true as const, 'data-panel-menu-symbol': family, 'data-panel-symbol-presentation': presentation, style };
  const image = family === 'prism' && Object.hasOwn(generatedPrismIcons, name) ? generatedPrismIcons[name] : null;
  if (image) {
    const weight = stroke === 2 ? '' : stroke + '/';
    return <span {...attributes} data-panel-icon-source="imagegen" className="panel-prism-generated-icon"
      style={{ ...style, '--panel-generated-mask': `url("/panel-themes/prism/icons/${weight}${image}.png")` } as CSSProperties} />;
  }

  const asset = Object.hasOwn(iconAssets, name) ? iconAssets[name] : undefined;
  const Lucide = Object.hasOwn(PANEL_LUCIDE_ICONS, name) ? PANEL_LUCIDE_ICONS[name] : Fallback;
  if (family === 'lucide' || (!asset && family !== 'prism')) return <Lucide {...attributes} strokeWidth={stroke} />;

  const nodes = asset?.nodes.map(([tag, attrs], index) => createElement(tag, { ...attrs, key: index }));
  return (
    <svg {...attributes} viewBox={family === 'prism' ? '-3 -3 30 30' : '0 0 24 24'} fill="none"
      stroke={family === 'prism' ? 'var(--primary-foreground)' : 'currentColor'} strokeWidth={stroke}
      strokeLinecap="round" strokeLinejoin="round">
      {family === 'prism' && <rect x={-3} y={-3} width={30} height={30} rx={2} fill="var(--primary)" stroke="none" />}
      {family === 'folio' ? <FolioArtwork name={name} fallback={nodes ?? []} />
        : nodes ?? <Lucide width={24} height={24} stroke="currentColor" color="var(--primary-foreground)" strokeWidth={stroke} />}
    </svg>
  );
}

export function MenuSymbol({ icon: Icon = Circle, menuKey, size }: { icon?: LucideIcon; menuKey: string; size?: number }) {
  const { resolved } = usePanelTheme();
  const icons = resolved.theme.icons;
  if (resolved.theme.id === PASPAS_CURRENT_THEME && size === undefined) return <Icon aria-hidden />;
  const name = icons.menu[menuKey] ?? Icon.displayName ?? 'Circle';
  const scale = Number(panelDesignValue(resolved.theme.design, 'icon.scale', resolved.mode));
  const referenceSize = resolved.theme.template === 'desktop' ? PRISM_MENU_ICON_SIZE : 16;
  const actualSize = size === undefined ? icons.menuSize : size * icons.menuSize / referenceSize;
  return <PanelIconGlyph name={name} icons={icons} size={actualSize * scale} fallback={Icon} />;
}
