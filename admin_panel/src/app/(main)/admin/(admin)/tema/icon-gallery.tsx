'use client';

import { useState, type CSSProperties } from 'react';

import { Input } from '@/components/ui/input';
import { PanelIconGlyph } from '@/lib/panel-theme/icons/menu-symbol';
import { ADMIN_ICON_IDS } from '@panel-theme/admin-icon-ids';
import type { PanelDefinition, PanelTokens } from '@panel-theme/admin-theme';

export function IconGallery({ icons, colors }: { icons: PanelDefinition['icons']; colors: PanelTokens['colors'] }) {
  const [query, setQuery] = useState('');
  const search = query.trim().toLowerCase();
  const visible = ADMIN_ICON_IDS.filter((name) => name.toLowerCase().includes(search));
  const style = { '--primary': colors.primary, '--primary-foreground': colors['primary-foreground'] } as CSSProperties;
  return (
    <div className="grid min-w-0 gap-4">
      <label className="grid gap-2 text-sm">
        İkon ara
        <Input value={query} onChange={(event) => setQuery(event.target.value)} type="search" />
      </label>
      <ul aria-label="İkon galerisi" className="grid max-h-96 grid-cols-2 content-start gap-3 overflow-y-auto sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8" style={style}>
        {visible.map((name) => (
          <li key={name} className="flex min-w-0 flex-col items-center justify-center gap-2 rounded-lg border bg-background p-3 text-center text-xs">
            <PanelIconGlyph name={name} size={24 * icons.menuSize / 16} icons={icons} />
            <span className="w-full truncate" title={name}>{name}</span>
          </li>
        ))}
      </ul>
      <p aria-live="polite" className="text-sm text-muted-foreground">
        {visible.length}/{ADMIN_ICON_IDS.length} sembol.
        {icons.family === 'prism' && ' Prizma ailesi 16 ImageGen simgesi ve kayıtlı vektörler içerir.'}
      </p>
    </div>
  );
}
