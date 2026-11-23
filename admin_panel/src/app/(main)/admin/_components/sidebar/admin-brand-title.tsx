'use client';

import { useAdminSettings } from '../admin-settings-provider';

export function AdminBrandTitle() {
  const { companyInfo } = useAdminSettings();
  return (
    <h2 className="hidden min-w-0 truncate text-sm font-semibold tracking-tight sm:block">
      {companyInfo.headerTitle}
    </h2>
  );
}
