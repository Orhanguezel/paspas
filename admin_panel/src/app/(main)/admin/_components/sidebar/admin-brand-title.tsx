'use client';

import { usePanelTheme } from '@/lib/panel-theme/provider';
import { useAdminSettings } from '../admin-settings-provider';

export function AdminBrandTitle() {
  const { companyInfo } = useAdminSettings();
  const { shell } = usePanelTheme();
  if (!shell.showHeaderBrand) return null;
  return (
    <h2 className="hidden min-w-0 truncate text-sm font-semibold tracking-tight sm:block">
      {companyInfo.headerTitle}
    </h2>
  );
}
