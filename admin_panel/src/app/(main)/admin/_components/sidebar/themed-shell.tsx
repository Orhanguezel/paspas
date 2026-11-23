'use client';

import type { ReactNode } from 'react';
import { SidebarProvider } from '@/components/ui/sidebar';
import { usePanelTheme } from '@/lib/panel-theme/provider';
import { AdminNotificationsLive } from '../admin-notifications-live';

export function ThemeSidebarProvider({ children }: { children: ReactNode }) {
  const { shell } = usePanelTheme();
  return <SidebarProvider defaultOpen={shell.sidebarInitiallyOpen}>{children}</SidebarProvider>;
}

export function ThemeHeaderNotifications() {
  const { shell } = usePanelTheme();
  return shell.showNotifications ? <AdminNotificationsLive /> : null;
}
