export const PANEL_SHELL_OPTIONS = {
  sidebarSide: { left: 'Sol', right: 'Sağ' },
  sidebarVariant: { inset: 'İç çerçeve', sidebar: 'Kenar menüsü', floating: 'Yüzen menü' },
  sidebarCollapse: { icon: 'Simgelere daralt', offcanvas: 'Ekran dışında gizle' },
  headerAlignment: { left: 'Sol', center: 'Orta', right: 'Sağ' },
  desktopNavigation: { rail: 'Bölüm şeridi', launcher: 'Uygulama başlatıcısı ve bölüm şeridi' },
} as const;

export type PanelShell = {
  [K in keyof typeof PANEL_SHELL_OPTIONS]: keyof typeof PANEL_SHELL_OPTIONS[K];
} & {
  sidebarInitiallyOpen: boolean;
  showSidebarBrand: boolean;
  showHeaderBrand: boolean;
  showNotifications: boolean;
};

export const PANEL_SHELL_DEFAULTS: PanelShell = {
  sidebarSide: 'left',
  sidebarVariant: 'inset',
  sidebarCollapse: 'icon',
  headerAlignment: 'left',
  desktopNavigation: 'rail',
  sidebarInitiallyOpen: true,
  showSidebarBrand: true,
  showHeaderBrand: true,
  showNotifications: true,
};

export function parsePanelShell(raw: unknown): PanelShell | null {
  if (raw === undefined) return { ...PANEL_SHELL_DEFAULTS };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  for (const [key, value] of Object.entries(raw)) {
    if (!Object.hasOwn(PANEL_SHELL_DEFAULTS, key)) return null;
    const options = PANEL_SHELL_OPTIONS[key as keyof typeof PANEL_SHELL_OPTIONS];
    if (options ? typeof value !== 'string' || !Object.hasOwn(options, value) : typeof value !== 'boolean') return null;
  }
  return { ...PANEL_SHELL_DEFAULTS, ...raw };
}
