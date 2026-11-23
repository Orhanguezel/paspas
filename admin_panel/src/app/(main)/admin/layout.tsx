import type { ReactNode } from 'react';
import { PanelThemeProvider } from '@/lib/panel-theme/provider';
import AdminAuthGate from './_components/admin-auth-gate';
import { AdminSettingsProvider } from './_components/admin-settings-provider';
import MobileOperationalMode from './_components/mobile-operational-mode';
import { PageFeedbackWidget } from './_components/page-feedback/page-feedback-widget';
import { AdminFooter } from './_components/sidebar/admin-footer';
import { AdminMenuProvider, AppSidebar } from './_components/sidebar/app-sidebar';
import { PrismRail, PrismTopNavigation } from './_components/sidebar/panel-navigation';
import { ThemeHeader, ThemeSidebarInset, ThemeSidebarProvider } from './_components/sidebar/themed-shell';

export default function Layout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <AdminAuthGate>
      <AdminSettingsProvider>
        <PanelThemeProvider>
          <MobileOperationalMode />
          <ThemeSidebarProvider>
            <AdminMenuProvider>
              <AppSidebar />
              <PrismRail />
              <ThemeSidebarInset>
                <ThemeHeader />
                <PrismTopNavigation />
                <div className="flex flex-1 flex-col overflow-hidden">
                  <div data-slot="admin-content" className="min-w-0 flex-1 overflow-auto p-4 md:p-6">
                    <div data-admin-frame>{children}</div>
                  </div>
                  <AdminFooter />
                </div>
                <PageFeedbackWidget />
              </ThemeSidebarInset>
            </AdminMenuProvider>
          </ThemeSidebarProvider>
        </PanelThemeProvider>
      </AdminSettingsProvider>
    </AdminAuthGate>
  );
}
