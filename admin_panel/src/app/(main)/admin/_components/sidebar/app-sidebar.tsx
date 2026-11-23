'use client';

// =============================================================
// FILE: src/app/(main)/admin/_components/sidebar/app-sidebar.tsx
// FINAL — RTK/Redux uyumlu (zustand yok)
// - NavMain: NavGroup[] alır (senin nav-main.tsx böyle)
// =============================================================

import Link from 'next/link';
import { useMemo } from 'react';

import { LayoutDashboard } from 'lucide-react';

import { useAdminT } from '@/app/(main)/admin/_components/common/useAdminT';
import { useAdminUiCopy } from '@/app/(main)/admin/_components/common/useAdminUiCopy';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
} from '@/components/ui/sidebar';
import type { TranslateFn } from '@/i18n';
import { useGetMyProfileQuery, useStatusQuery } from '@/integrations/hooks';
import { normalizeMeFromStatus } from '@/integrations/shared';
import { resolveMediaUrl } from '@/lib/media-url';
import { usePanelTheme } from '@/lib/panel-theme/provider';
import { cn } from '@/lib/utils';
import { ROLE_HOME, type PanelRole } from '@/navigation/permissions';
import { buildAdminSidebarItems } from '@/navigation/sidebar/sidebar-items';
import type { NavGroup } from '@/navigation/sidebar/sidebar-items';

import { useAdminSettings } from '../admin-settings-provider';
import { PersonalMenuControls } from './personal-menu-controls';
import { NavUser } from './nav-user';

const VALID_ROLES = new Set<string>(['admin', 'operator', 'satin_almaci', 'nakliyeci']);
const DB_TO_PANEL: Record<string, string> = { sevkiyatci: 'nakliyeci' };

type SidebarMe = {
  id: string;
  name: string;
  email: string;
  role: string;
  avatar: string;
};

function SidebarCompanyFooter({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  return (
    <div className="mx-3 mb-3 border-t border-sidebar-border/[var(--panel-appearance-color-opacity-f35864389)] px-1 pt-3 group-data-[collapsible=icon]:hidden">
      <div className="truncate text-sm font-semibold text-sidebar-foreground">{title}</div>
      <div className="mt-1 line-clamp-2 text-[length:var(--panel-appearance-text-6d3b65a0d)] leading-4 text-muted-foreground">{subtitle}</div>
    </div>
  );
}

function SidebarBrandBlock({
  title,
  subtitle,
  logoUrl,
  iconUrl,
}: {
  title: string;
  subtitle: string;
  logoUrl: string;
  iconUrl?: string;
}) {
  return (
    <div className="w-full transition-all duration-[var(--panel-appearance-duration-13a634fef)] group-data-[collapsible=icon]:w-auto">
      {/* Brand Icon/Logo Box */}
      <div 
        className={cn(
          "w-full overflow-hidden rounded-2xl transition-all duration-[var(--panel-appearance-duration-13a634fef)] shadow-sm ring-[length:var(--panel-appearance-ring-93e20626b)] ring-sidebar-border/[var(--panel-appearance-color-opacity-f35864389)]",
          "bg-white/[var(--panel-appearance-color-opacity-f39dda099)] px-4 py-4 group-data-[collapsible=icon]:bg-primary group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:py-0 group-data-[collapsible=icon]:rounded-xl",
          "group-data-[collapsible=icon]:flex group-data-[collapsible=icon]:size-9 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:mx-auto"
        )}
      >
        {logoUrl ? (
          <>
            {/* Full Logo (Expanded) */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={logoUrl}
              alt={title}
              width={180}
              height={72}
              className="h-16 w-auto max-w-full object-contain group-data-[collapsible=icon]:hidden"
            />
            {/* Minimal Icon (Collapsed) */}
            <div className="hidden group-data-[collapsible=icon]:block">
              {iconUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={iconUrl} alt={title} className="size-6 object-contain" />
              ) : (
                <LayoutDashboard className="size-5 text-primary-foreground" />
              )}
            </div>
          </>
        ) : (
          <LayoutDashboard className="size-7 text-primary group-data-[collapsible=icon]:text-primary-foreground group-data-[collapsible=icon]:size-5" />
        )}
      </div>
 
      <div className="mt-4 flex flex-col gap-1 leading-none group-data-[collapsible=icon]:hidden">
        <span className="text-[length:var(--panel-appearance-text-0c0025b88)] font-semibold tracking-tight text-foreground">{title}</span>
        <span className="max-w-[var(--panel-appearance-max-w-2f2f4a6cf)] text-xs leading-4 text-muted-foreground">{subtitle}</span>
      </div>
    </div>
  );
}

export function AppSidebar({
  me,
  appName,
  variant,
  collapsible,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  me: SidebarMe;
  appName?: string;
}) {
  const { copy } = useAdminUiCopy();
  const t = useAdminT();
  const { shell } = usePanelTheme();

  // Admin settings override for page titles
  const { pageMeta, branding, companyInfo } = useAdminSettings();
  const baseName = (
    companyInfo.sidebarTitle ||
    copy.app_name ||
    branding?.app_name ||
    appName ||
    ''
  ).trim();

  // ✅ Get real user data
  const { data: statusData } = useStatusQuery();
  const { data: profileData } = useGetMyProfileQuery();

  const currentUser = useMemo(() => {
    const s = statusData?.user;
    const statusMe = normalizeMeFromStatus(statusData as any);
    const statusRole = statusMe?.isAdmin ? 'admin' : (statusMe?.role || s?.role);
    return {
      id: s?.id || me?.id || 'me',
      name: profileData?.full_name || s?.email?.split('@')[0] || me?.name || 'Admin',
      email: s?.email || me?.email || 'admin',
      role: statusRole || me?.role || 'admin',
      avatar: profileData?.avatar_url || me?.avatar || '',
    };
  }, [statusData, profileData, me]);

  const wrappedT: TranslateFn = (key, params, fallback) => {
    // Check pageMeta override for sidebar items: admin.dashboard.items.{key}
    if (typeof key === 'string' && key.startsWith('admin.dashboard.items.')) {
      const itemKey = key.replace('admin.dashboard.items.', '');
      // Check if pageMeta has this key and a title
      if (pageMeta?.[itemKey]?.title) {
        return pageMeta[itemKey].title;
      }
    }
    return t(key, params, fallback);
  };

  const mappedRole = DB_TO_PANEL[currentUser.role] ?? currentUser.role;
  const resolvedRole: PanelRole = VALID_ROLES.has(mappedRole)
    ? (mappedRole as PanelRole)
    : 'admin';
  const effectiveRoles = statusData?.user?.roles?.map((role) => DB_TO_PANEL[role] ?? role)
    .filter((role): role is PanelRole => VALID_ROLES.has(role)) ?? [resolvedRole];
  const groupsForMe: NavGroup[] = buildAdminSidebarItems(copy.nav, wrappedT, effectiveRoles);
  const homeHref = ROLE_HOME[resolvedRole] ?? '/admin/dashboard';
  const panelLabel = baseName || 'ERP';
  const panelSub = companyInfo.sidebarSubtitle || 'Uretim Yonetim Sistemi';

  const logoUrl = branding?.logo_url ? resolveMediaUrl(branding.logo_url) : '';
  const iconUrl = branding?.apple_touch_icon ? resolveMediaUrl(branding.apple_touch_icon) : '';

  return (
    <Sidebar {...props} side={shell.sidebarSide} variant={variant ?? shell.sidebarVariant} collapsible={collapsible ?? shell.sidebarCollapse}>
      {shell.showSidebarBrand && <SidebarHeader>
        <Link
          prefetch={false}
          href={homeHref}
          className="block px-4 py-5 transition-colors hover:bg-sidebar-accent/[var(--panel-appearance-color-opacity-b322f5a71)] group-data-[collapsible=icon]:px-2"
        >
          <SidebarBrandBlock
            title={panelLabel || 'Admin Panel'}
            subtitle={panelSub}
            logoUrl={logoUrl}
            iconUrl={iconUrl}
          />
        </Link>
      </SidebarHeader>}

      <SidebarContent>
        {/* ✅ NavMain NavGroup[] bekliyor */}
        <PersonalMenuControls groups={groupsForMe} userId={currentUser.id} />
      </SidebarContent>

      <SidebarFooter>
        <SidebarCompanyFooter
          title={companyInfo.sidebarTitle || panelLabel}
          subtitle={companyInfo.sidebarSubtitle || panelSub}
        />
        <NavUser user={currentUser} />
      </SidebarFooter>
    </Sidebar>
  );
}
