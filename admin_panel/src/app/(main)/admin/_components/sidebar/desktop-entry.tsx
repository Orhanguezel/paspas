'use client';

import dynamic from 'next/dynamic';
import { usePanelTheme } from '@/lib/panel-theme/provider';
import { PanelDesktop } from './panel-navigation';

const AdminDashboard = dynamic(() => import('../admin-dashboard-client'));

export function DesktopEntry() {
  const { resolved, shell, preview } = usePanelTheme();
  return resolved.theme.template === 'desktop' && shell.desktopNavigation === 'launcher' && !preview
    ? <PanelDesktop /> : <AdminDashboard />;
}
