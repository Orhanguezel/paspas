'use client';

import { useSyncExternalStore } from 'react';
import { PASPAS_CURRENT_THEME } from '@panel-theme/admin-theme';
import { panelDesignValue } from '@panel-theme/admin-theme-design';
import { usePanelTheme } from './provider';

const reducedMotionQuery = '(prefers-reduced-motion: reduce)';
function subscribe(listener: () => void) {
  const query = matchMedia(reducedMotionQuery);
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}
function snapshot() { return matchMedia(reducedMotionQuery).matches; }
function serverSnapshot() { return false; }

export function usePanelChartStyle() {
  const { resolved } = usePanelTheme();
  const reducedMotion = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const { theme, mode } = resolved;
  const custom = theme.id !== PASPAS_CURRENT_THEME;
  const scale = Number(panelDesignValue(theme.design, 'motion.scale', mode));
  const active = !reducedMotion && !!panelDesignValue(theme.design, 'motion.enabled', mode) && scale > 0;

  return {
    custom,
    motion: {
      isAnimationActive: active,
      animationDuration: custom ? Number(panelDesignValue(theme.design, 'motion.chart', mode)) * scale : undefined,
    },
    radius: Number(panelDesignValue(theme.design, 'chart.radius', mode)),
    stroke: Number(panelDesignValue(theme.design, 'chart.stroke', mode)),
  };
}
