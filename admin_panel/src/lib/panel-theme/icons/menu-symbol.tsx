'use client';

import { Circle, type LucideIcon } from 'lucide-react';
import { createElement } from 'react';

import { usePanelTheme } from '../provider';
import { FolioArtwork } from './folio-artwork';
import { PANEL_TABLER_ASSETS } from './tabler-assets';

type IconNode = readonly [tag: string, attributes: Record<string, string>];
const iconAssets = PANEL_TABLER_ASSETS as unknown as Record<string, { nodes: readonly IconNode[] }>;

export function MenuSymbol({ icon: Icon = Circle, menuKey }: { icon?: LucideIcon; menuKey: string }) {
  const { resolved } = usePanelTheme();
  const { family, menu, stroke, menuSize } = resolved.theme.icons;
  const name = menu[menuKey] ?? Icon.displayName ?? 'Circle';
  const asset = Object.hasOwn(iconAssets, name) ? iconAssets[name] : undefined;
  if (family === 'lucide' || !asset) return <Icon aria-hidden size={menuSize} strokeWidth={stroke} />;
  const nodes = asset.nodes.map(([tag, attrs], index) => createElement(tag, { ...attrs, key: index }));
  return (
    <svg aria-hidden data-panel-menu-symbol={family} width={menuSize} height={menuSize}
      viewBox={family === 'prism' ? '-3 -3 30 30' : '0 0 24 24'} fill="none"
      stroke={family === 'prism' ? 'var(--primary-foreground)' : 'currentColor'} strokeWidth={stroke}
      strokeLinecap="round" strokeLinejoin="round">
      {family === 'prism' && <rect x={-3} y={-3} width={30} height={30} rx={2} fill="var(--primary)" stroke="none" />}
      {family === 'folio' ? <FolioArtwork name={name} fallback={nodes} /> : nodes}
    </svg>
  );
}
