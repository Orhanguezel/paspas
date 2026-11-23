import type { PanelCatalog, PanelDefinition } from '@panel-theme/admin-theme';

export const themeModeLabels = { light: 'Açık', dark: 'Koyu', system: 'Cihaz tercihi' } as const;

export function availablePanelThemes(catalog: PanelCatalog) {
  return Object.values(catalog.themes).filter((theme) => !theme.archived);
}

export function initialPreviewMode(theme: PanelDefinition) {
  return theme.defaultMode === 'dark' && theme.modes.dark ? 'dark' : 'light';
}
