export const PANEL_SETTINGS_PATH = '/admin/site-settings';
export const WEB_SETTINGS_PATH = '/admin/web-sayfasi/ayarlar';
export const PROMATS_WEB_SETTINGS_PREFIX = 'web.promats.frontend.';

export const WEB_SETTINGS_TABS = ['general', 'brand_media', 'seo', 'analytics', 'list', 'global_list'] as const;
export const PANEL_SETTINGS_TABS = ['general', 'branding', 'api', 'mcp', 'smtp', 'cloudinary', 'locales', 'global_list'] as const;
export type SettingsTab = typeof WEB_SETTINGS_TABS[number] | typeof PANEL_SETTINGS_TABS[number];
export type SettingsScope = 'panel' | 'web';

export function isWebOnlyTab(tab: string | null | undefined) {
  return tab === 'brand_media' || tab === 'seo' || tab === 'analytics';
}

export function isWebSetting(key: string) {
  return key.startsWith('web.promats.') ||
    /^(?:socials$|social_|businessHours$|ui_header(?:_|$)|ui_footer(?:_|$)|cookie_consent$|ga4_|gtm_|facebook_pixel_id$|google_site_verification$|seo(?:_|$)|site_(?:seo|meta|logo|favicon|apple_touch_icon|app_icon|og_default_image|description|name|url)(?:_|$))/.test(key);
}

export function settingsPath(scope: SettingsScope) {
  return scope === 'web' ? WEB_SETTINGS_PATH : PANEL_SETTINGS_PATH;
}

export function settingDetailPath(key: string, locale: string, tab?: SettingsTab) {
  const scope = isWebSetting(key) ? 'web' : 'panel';
  const query = new URLSearchParams({ locale });
  if (tab) query.set('ayar', tab);
  return `${settingsPath(scope)}/${encodeURIComponent(key)}?${query}`;
}

export type SettingsSearchParams = Record<string, string | string[] | undefined>;

export function settingsQuery(params: SettingsSearchParams) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
      query.append(key, item);
    }
  }
  return query;
}
