'use client';

import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { usePathname } from 'next/navigation';

import { useStatusQuery } from '@/integrations/hooks';
import { normalizeMeFromStatus } from '@/integrations/shared';
import {
  compilePanelTheme, createPanelCatalog, parsePanelCatalog, resolvePanelTheme,
  type PanelDefinition, type PanelPreference,
} from '@panel-theme/admin-theme';
import { PANEL_SHELL_DEFAULTS } from '@panel-theme/panel-shell';
import { PANEL_FONT_VARIABLES, panelDesignValue } from '@panel-theme/admin-theme-design';
import { panelThemeApi } from './api';

const builtins = createPanelCatalog();

function usePanelState() {
  const { currentData: status } = useStatusQuery();
  const identity = normalizeMeFromStatus(status);
  const account = identity?.id ?? '';
  const query = panelThemeApi.usePanelCatalogQuery(account, {
    skip: !account, pollingInterval: 30_000, refetchOnFocus: true, refetchOnReconnect: true,
  });
  const personal = panelThemeApi.usePanelPreferenceQuery(account, {
    skip: !account, refetchOnFocus: true, refetchOnReconnect: true,
  });
  const [persist, saving] = panelThemeApi.useSavePanelPreferenceMutation();
  const catalog = useMemo(() => parsePanelCatalog(query.currentData?.catalog) ?? builtins, [query.currentData]);
  const defaultTheme = catalog.themes[catalog.defaultThemeId];
  const preference = personal.currentData?.preference ?? {
    version: 2, themeId: defaultTheme.id, followDefault: true,
    mode: defaultTheme.defaultMode,
  } satisfies PanelPreference;
  const [preview, setPreview] = useState<{ theme: PanelDefinition; mode: 'light' | 'dark' } | null>(null);
  const [systemDark, setSystemDark] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const sync = () => setSystemDark(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  const firmaBulmaPrism = usePathname() === '/admin/firma-bulma';
  const accountTheme = resolvePanelTheme(catalog, preference, systemDark);
  const prism = builtins.themes['reference-prism'];
  const resolved = firmaBulmaPrism ? { theme: prism, mode: 'light' as const } : preview ? resolvePanelTheme(catalog, { ...preference, mode: preview.mode }, systemDark, preview.theme) : accountTheme;
  const loading = query.isLoading || personal.isLoading;
  const error = query.isError || personal.isError;
  const activeTheme = resolved.theme;
  const mode = resolved.mode;
  const font = (!firmaBulmaPrism && !preview && preference.font && preference.font !== 'inherit' ? preference.font : activeTheme.typography.font);
  const legacyLayout = activeTheme.id === builtins.defaultThemeId;
  const shell = activeTheme.shell ?? PANEL_SHELL_DEFAULTS;

  useLayoutEffect(() => {
    if (loading) return;
    const root = document.documentElement;
    const vars = compilePanelTheme(activeTheme, mode);
    const dark = root.classList.contains('dark');
    const dataset: Record<string, string> = {
      'data-panel-theme': activeTheme.id,
      'data-firma-bulma-prism': String(firmaBulmaPrism),
      'data-panel-template': activeTheme.template,
      'data-panel-sidebar-side': shell.sidebarSide,
      'data-panel-header-alignment': shell.headerAlignment,
      'data-panel-icon-presentation': activeTheme.icons.presentation,
      'data-panel-motion': panelDesignValue(activeTheme.design, 'motion.enabled', mode) && Number(panelDesignValue(activeTheme.design, 'motion.scale', mode)) > 0 ? 'on' : 'off',
      'data-panel-preview': String(!!preview),
      'data-panel-custom-layout': legacyLayout || firmaBulmaPrism ? 'off' : 'on',
      'data-panel-row-size': String(activeTheme.layout.rowHeight > 0),
      'data-panel-control-size': String(activeTheme.layout.controlHeight > 0),
      'data-font': font === 'inherit' ? 'inter' : font,
      'data-theme-preset': 'central',
      'data-navbar-style': activeTheme.layout.stickyHeader ? 'sticky' : 'scroll',
    };
    vars['--font-sans'] = 'var(' + (PANEL_FONT_VARIABLES[font] ?? PANEL_FONT_VARIABLES.inter) + ')';
    vars['--panel-menu-icon-stroke'] = String(activeTheme.icons.stroke);
    const oldStyle = Object.keys(vars).map((key) => [key, root.style.getPropertyValue(key)] as const);
    const oldAttributes = Object.keys(dataset).map((key) => [key, root.getAttribute(key)] as const);
    root.classList.toggle('dark', mode === 'dark');
    for (const [key, value] of Object.entries(dataset)) root.setAttribute(key, value);
    for (const [key, value] of Object.entries(vars)) root.style.setProperty(key, value);
    return () => {
      root.classList.toggle('dark', dark);
      for (const [key, value] of oldStyle) {
        if (value) root.style.setProperty(key, value);
        else root.style.removeProperty(key);
      }
      for (const [key, value] of oldAttributes) {
        if (value === null) root.removeAttribute(key);
        else root.setAttribute(key, value);
      }
    };
  }, [activeTheme, firmaBulmaPrism, font, legacyLayout, loading, mode, preview, shell]);

  async function select(next: PanelPreference) {
    try {
      await persist(next).unwrap();
      setPreview(null);
      await personal.refetch();
    } catch {
      toast.error('Tema tercihi kaydedilemedi.');
    }
  }

  function selectTheme(themeId: string | null) {
    const theme = catalog.themes[themeId ?? catalog.defaultThemeId];
    if (!theme || theme.archived) return;
    return select({ ...preference, themeId: theme.id, followDefault: themeId === null, mode: theme.defaultMode });
  }

  return { account, firmaBulmaPrism, shell, canManage: identity?.isAdmin === true, accountTheme, catalog, preference, resolved, preview, setPreview, loading, error, select, selectTheme, saving: saving.isLoading, refresh: query.refetch };
}

const Context = createContext<ReturnType<typeof usePanelState> | null>(null);

export function PanelThemeProvider({ children }: { children: ReactNode }) {
  const state = usePanelState();
  return <Context.Provider value={state}>{state.loading ? null : children}</Context.Provider>;
}

export function usePanelTheme() {
  const state = useContext(Context);
  if (!state) throw new Error('PanelThemeProvider gerekli');
  return state;
}
