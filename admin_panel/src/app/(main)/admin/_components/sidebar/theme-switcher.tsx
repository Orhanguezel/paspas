'use client';

import Link from 'next/link';
import { ChevronDown, Moon, Palette, Sun } from 'lucide-react';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MenuSymbol } from '@/lib/panel-theme/icons/menu-symbol';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { availablePanelThemes, initialPreviewMode, themeModeLabels } from '@/lib/panel-theme/picker';
import { usePanelTheme } from '@/lib/panel-theme/provider';
import type { PanelMode } from '@panel-theme/admin-theme';

export function ThemeSwitcher({ compact = false }: { compact?: boolean }) {
  const { accountTheme, canManage, catalog, preference, select, selectTheme, saving, error } = usePanelTheme();
  const theme = accountTheme.theme;
  const disabled = saving || error;
  const modes: PanelMode[] = theme.modes.dark ? ['light', 'dark', 'system'] : ['light'];

  if (compact) return (
    <div className="panel-prism-switcher">
      <Select value={preference.followDefault ? 'workspace' : theme.id} disabled={disabled} onValueChange={(id) => void selectTheme(id === 'workspace' ? null : id)}>
        <SelectTrigger aria-label="Panel teması" className="w-36"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="workspace">Panel varsayılanı</SelectItem>
          {availablePanelThemes(catalog).map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}
        </SelectContent>
      </Select>
      <Button type="button" variant="ghost" size="icon" disabled={disabled || !theme.modes.dark}
        aria-label={accountTheme.mode === 'dark' ? 'Açık temaya geç' : 'Koyu temaya geç'}
        onClick={() => void select({ ...preference, mode: accountTheme.mode === 'dark' ? 'light' : 'dark' })}>
        <MenuSymbol icon={accountTheme.mode === 'dark' ? Sun : Moon} menuKey="theme-mode" size={16} />
      </Button>
      {canManage && <Button asChild variant="ghost" size="icon"><Link href="/admin/tema" aria-label="Tema yönetimi"><MenuSymbol icon={Palette} menuKey="theme-picker" size={16} /></Link></Button>}
    </div>
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="max-w-full shrink-0 gap-2 px-2 sm:px-3" aria-label="Tema seç" title={theme.name}>
          <Palette aria-hidden />
          <span>Tema</span>
          <ChevronDown className="hidden sm:inline" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 max-w-full" aria-label="Hesap görünümü">
        <DropdownMenuLabel className="min-w-0">
          <span className="block">Hesap görünümü</span>
          <span className="block truncate text-xs font-normal text-muted-foreground">{theme.name}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value={preference.followDefault ? '' : theme.id} onValueChange={(value) => void selectTheme(value || null)}>
          <DropdownMenuRadioItem value="" disabled={disabled}>Panel varsayılanı</DropdownMenuRadioItem>
          {availablePanelThemes(catalog).map((item) => {
            const colors = (item.modes[initialPreviewMode(item)] ?? item.modes.light).colors;
            return (
              <DropdownMenuRadioItem key={item.id} value={item.id} disabled={disabled}>
                <span className="size-3 shrink-0 rounded-full border" style={{ backgroundColor: colors.primary }} aria-hidden />
                <span className="truncate">{item.name}</span>
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Renk modu</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={theme.modes.dark ? preference.mode : 'light'} onValueChange={(mode) => void select({ ...preference, mode: mode as PanelMode })}>
          {modes.map((mode) => <DropdownMenuRadioItem key={mode} value={mode} disabled={disabled}>{themeModeLabels[mode]}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
        {canManage && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild><Link href="/admin/tema">Tema yönetimini aç</Link></DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
