import type { CSSProperties } from 'react';

import { panelDesignValue } from '@panel-theme/admin-theme-design';
import { cn } from '@/lib/utils';
import type { PanelDefinition } from '@panel-theme/admin-theme';

export function ThemePreview({ theme, mode, large }: { theme: PanelDefinition; mode: 'light' | 'dark'; large?: boolean }) {
  const { colors } = theme.modes[mode] ?? theme.modes.light;
  const chartRadius = Number(panelDesignValue(theme.design, 'chart.radius', mode));
  const style = {
    '--preview-canvas': colors.background,
    '--preview-sidebar': colors.sidebar,
    '--preview-surface': colors.card,
    '--preview-stroke': colors.border,
    '--preview-ink': colors.foreground,
    '--preview-text': colors['muted-foreground'],
    '--preview-line': colors.muted,
    '--preview-accent': colors.primary,
    '--preview-chart-1': colors['chart-1'],
    '--preview-chart-2': colors['chart-2'],
    '--preview-chart-radius': (Number.isFinite(chartRadius) ? chartRadius : 0) + 'px',
  } as CSSProperties;

  return (
    <div aria-hidden style={style} className={cn(
      'flex aspect-video overflow-hidden rounded-lg border border-border bg-(--preview-canvas)',
      large ? 'p-3' : 'p-2',
      theme.template === 'top' && 'flex-col',
    )}>
      <div className={cn(
        'flex shrink-0 gap-1 rounded-md bg-(--preview-sidebar) p-2',
        theme.template === 'top' ? 'items-center' : 'w-1/4 min-w-0 flex-col',
        theme.template !== 'top' && theme.shell?.sidebarSide === 'right' && 'order-1',
      )}>
        <div className="size-2 shrink-0 rounded-sm bg-(--preview-accent)" />
        <div className="h-1 w-1/2 rounded-full bg-(--preview-text)" />
        <div className="h-1 w-3/4 rounded-full bg-(--preview-line)" />
        <div className="h-1 w-3/4 rounded-full bg-(--preview-line)" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-2">
        <div className="flex items-center justify-between gap-2">
          <div className="h-1.5 w-1/3 rounded-full bg-(--preview-ink)" />
          <div className="h-2 w-1/5 rounded-sm bg-(--preview-accent)" />
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-3 gap-1">
          <div className="col-span-2 flex min-w-0 flex-col gap-1 rounded-md border border-(--preview-stroke) bg-(--preview-surface) p-1.5">
            <div className="h-1 w-1/2 shrink-0 rounded-full bg-(--preview-text)" />
            <div className="grid min-h-0 flex-1 grid-cols-5 items-end gap-1">
              <div className="h-1/3 rounded-t-sm bg-(--preview-line)" />
              <div className="h-2/3 rounded-t-(--preview-chart-radius) bg-(--preview-chart-1)" />
              <div className="h-1/2 rounded-t-sm bg-(--preview-line)" />
              <div className="h-3/4 rounded-t-(--preview-chart-radius) bg-(--preview-chart-2)" />
              <div className="h-full rounded-t-(--preview-chart-radius) bg-(--preview-chart-1)" />
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-1 rounded-md border border-(--preview-stroke) bg-(--preview-surface) p-1.5">
            <div className="h-1 w-3/4 rounded-full bg-(--preview-text)" />
            <div className="h-1 w-full rounded-full bg-(--preview-line)" />
            <div className="h-1 w-2/3 rounded-full bg-(--preview-line)" />
          </div>
        </div>
      </div>
    </div>
  );
}
