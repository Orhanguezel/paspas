'use client';

import { Moon, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePanelTheme } from '@/lib/panel-theme/provider';

export function ThemeSwitcher() {
  const { preference, resolved, select, saving, error } = usePanelTheme();
  if (!resolved.theme.modes.dark) return null;
  const mode = resolved.mode === 'dark' ? 'light' : 'dark';
  const label = mode === 'dark' ? 'Koyu moda geç' : 'Açık moda geç';

  return (
    <Button
      size="icon"
      aria-label={label}
      title={label}
      disabled={saving || error}
      onClick={() => void select({ ...preference, mode })}
    >
      {mode === 'light' ? <Sun /> : <Moon />}
    </Button>
  );
}
