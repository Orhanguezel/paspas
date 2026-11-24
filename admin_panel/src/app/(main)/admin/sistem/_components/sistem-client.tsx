"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";

const UsersListClient = dynamic(() => import("@/app/(main)/admin/(admin)/users/_components/users-list-client"));
const GirisAyarlariClient = dynamic(() => import("@/app/(main)/admin/giris-ayarlari/_components/giris-ayarlari-client"));
const AdminStorageClient = dynamic(() => import("@/app/(main)/admin/(admin)/storage/_components/admin-storage-client"));
const AdminSiteSettingsClient = dynamic(() => import("@/app/(main)/admin/(admin)/site-settings/_components/admin-site_settings-client"));
const AdminDbClient = dynamic(() => import("@/app/(main)/admin/(admin)/db/_components/admin-db-client").then((m) => ({ default: m.AdminDbClient })));
const AuditLogsClient = dynamic(() => import("@/app/(main)/admin/audit-logs/_components/audit-logs-client"));

export default function SistemClient() {
  const tab = useSearchParams().get("tab");

  switch (tab) {
    case "giris-ayarlari":
      return <GirisAyarlariClient />;
    case "site-ayarlari":
      return <AdminSiteSettingsClient />;
    case "medyalar":
      return <AdminStorageClient />;
    case "veritabani":
      return <AdminDbClient />;
    case "audit-logs":
      return <AuditLogsClient />;
    default:
      return <UsersListClient />;
  }
}
