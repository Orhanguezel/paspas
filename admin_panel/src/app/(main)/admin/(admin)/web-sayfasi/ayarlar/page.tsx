import AdminSiteSettingsClient from '../../site-settings/_components/admin-site_settings-client';

export const metadata = { title: 'Web Ayarları | Paspas Admin' };

export default function Page() {
  return <AdminSiteSettingsClient scope="web" />;
}
