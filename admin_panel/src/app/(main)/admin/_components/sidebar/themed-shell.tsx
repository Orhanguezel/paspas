'use client';

import Link from 'next/link';
import { Palette } from 'lucide-react';
import { MenuSymbol } from '@/lib/panel-theme/icons/menu-symbol';
import { PrismMenuSearch, PrismTopNavigation } from './panel-navigation';
import type { ReactNode } from 'react';
import { Separator } from '@/components/ui/separator';
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';
import { resolveMediaUrl } from '@/lib/media-url';
import { usePanelTheme } from '@/lib/panel-theme/provider';
import { AdminNotificationsLive } from '../admin-notifications-live';
import { useAdminSettings } from '../admin-settings-provider';
import { AdminBrandTitle } from './admin-brand-title';
import { useAdminMenuIdentity } from './app-sidebar';
import { LayoutControls } from './layout-controls';
import { NavUser } from './nav-user';
import { ThemeSwitcher } from './theme-switcher';

export function ThemeSidebarProvider({ children }: { children: ReactNode }) {
  const { shell } = usePanelTheme();
  return <SidebarProvider defaultOpen={shell.sidebarInitiallyOpen} data-admin-shell>{children}</SidebarProvider>;
}

export function ThemeSidebarInset({ children }: { children: ReactNode }) {
  const { resolved } = usePanelTheme();
  const className = resolved.theme.template === 'desktop' ? 'min-w-0'
    : 'min-w-0 [html[data-content-layout=centered]_&]:mx-auto! [html[data-content-layout=centered]_&]:max-w-screen-2xl! max-[113rem]:peer-data-[variant=inset]:mr-2! min-[101rem]:peer-data-[variant=inset]:peer-data-[state=collapsed]:peer-data-[state=collapsed]:mr-auto!';
  return <SidebarInset className={className}>{children}</SidebarInset>;
}

export function ThemeHeader() {
  const { resolved, shell, firmaBulmaPrism } = usePanelTheme();
  const { user } = useAdminMenuIdentity();
  const { branding, companyInfo } = useAdminSettings();

  if (resolved.theme.template === 'desktop') {
    const icon = firmaBulmaPrism ? branding?.logo_url || branding?.apple_touch_icon : branding?.apple_touch_icon || branding?.logo_url;
    return (
      <header data-slot="admin-topbar" className="panel-prism-header">
        <div className="panel-prism-brand">
          <SidebarTrigger aria-label="Menüyü aç veya kapat" className="md:hidden" />
          {shell.showHeaderBrand && (
            <Link href="/admin/masaustu" className="flex min-w-0 items-center gap-2" prefetch={false}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {icon && <img src={resolveMediaUrl(icon)} alt="" className={firmaBulmaPrism ? "h-9 w-[108px] shrink-0 object-contain object-left" : "size-8 shrink-0 object-contain"} />}
              {(!firmaBulmaPrism || !icon) && <span className="grid min-w-0">
                <span className="truncate font-semibold tracking-tight">{companyInfo.sidebarTitle || 'Promats'}</span>
                <span className="hidden truncate text-xs font-semibold uppercase tracking-widest text-muted-foreground sm:block">Yönetim paneli</span>
              </span>}
            </Link>
          )}
          {firmaBulmaPrism && <PrismMenuSearch />}
        </div>
        {firmaBulmaPrism ? <PrismTopNavigation inHeader /> : <div className="hidden min-w-0 md:flex"><ThemeSwitcher compact /></div>}
        <div className="panel-prism-header-actions">
          {shell.showNotifications && !firmaBulmaPrism && <AdminNotificationsLive />}
          {firmaBulmaPrism ? (
            <Link href="/admin/tema" className="firma-prism-theme" aria-label="Prizma Masaüstü tema yönetimi">
              <MenuSymbol icon={Palette} menuKey="theme-picker" size={15} /> Prizma Masaüstü
            </Link>
          ) : <div className="md:hidden"><ThemeSwitcher /></div>}
          {shell.showNotifications && firmaBulmaPrism && <AdminNotificationsLive />}
          <NavUser user={user} compact />
        </div>
      </header>
    );
  }

  return (
    <header data-slot="admin-topbar"
      className="flex h-12 shrink-0 items-center gap-2 border-b transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12 [html[data-navbar-style=sticky]_&]:sticky [html[data-navbar-style=sticky]_&]:top-0 [html[data-navbar-style=sticky]_&]:z-50 [html[data-navbar-style=sticky]_&]:overflow-hidden [html[data-navbar-style=sticky]_&]:rounded-t-[inherit] [html[data-navbar-style=sticky]_&]:bg-background/[var(--panel-appearance-color-opacity-28fdae8de)] [html[data-navbar-style=sticky]_&]:backdrop-blur-md">
      <div className="flex w-full min-w-0 items-center justify-between gap-2 px-4 lg:px-6">
        <div data-slot="admin-topbar-identity" className="flex min-w-0 items-center gap-1 lg:gap-2">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mx-2 data-[orientation=vertical]:h-4" />
          <AdminBrandTitle />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {shell.showNotifications && <AdminNotificationsLive />}
          <LayoutControls />
          <ThemeSwitcher />
        </div>
      </div>
    </header>
  );
}
