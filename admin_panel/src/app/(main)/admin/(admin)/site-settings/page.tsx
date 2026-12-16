import { redirect } from 'next/navigation';

import { isWebOnlyTab, settingsQuery, WEB_SETTINGS_PATH, type SettingsSearchParams } from '@/navigation/settings-routes';
import AdminSiteSettingsClient from './_components/admin-site_settings-client';

export const metadata = { title: 'Panel Ayarları | Paspas Admin' };

export default async function Page({ searchParams }: { searchParams: Promise<SettingsSearchParams> }) {
  const query = settingsQuery(await searchParams);
  if (isWebOnlyTab(query.get('ayar'))) redirect(`${WEB_SETTINGS_PATH}?${query}`);
  return <AdminSiteSettingsClient scope="panel" />;
}
