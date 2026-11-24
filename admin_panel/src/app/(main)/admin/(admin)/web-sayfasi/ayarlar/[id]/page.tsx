import { redirect } from 'next/navigation';

import { isWebSetting, PANEL_SETTINGS_PATH, settingsQuery, type SettingsSearchParams } from '@/navigation/settings-routes';
import SiteSettingsDetailClient from '../../../site-settings/_components/admin-site_settings-detail-client';

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SettingsSearchParams>;
}) {
  const { id } = await params;
  if (!isWebSetting(id)) {
    const query = settingsQuery(await searchParams).toString();
    redirect(`${PANEL_SETTINGS_PATH}/${encodeURIComponent(id)}${query ? `?${query}` : ''}`);
  }
  return <SiteSettingsDetailClient id={id} scope="web" />;
}
