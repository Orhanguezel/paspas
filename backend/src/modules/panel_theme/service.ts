import {
  createPanelCatalog, parsePanelCatalog, PASPAS_CURRENT_THEME, stablePanelJson,
} from '@/common/panel-theme/admin-theme';

const baseline = parsePanelCatalog(createPanelCatalog())!.themes[PASPAS_CURRENT_THEME];

export function validatePanelCatalogWrite(raw: unknown) {
  const catalog = (raw as { version?: unknown } | null)?.version === 3 ? parsePanelCatalog(raw) : null;
  if (!catalog) throw Object.assign(new Error('panel_theme_invalid'), { statusCode: 400 });
  if (stablePanelJson(catalog.themes[PASPAS_CURRENT_THEME]) !== stablePanelJson(baseline)) {
    throw Object.assign(new Error('panel_theme_baseline_locked'), { statusCode: 400 });
  }
  return catalog;
}
