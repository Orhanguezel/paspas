import { redirect } from 'next/navigation';

import { isWebSetting, settingsQuery, WEB_SETTINGS_PATH, type SettingsSearchParams } from '@/navigation/settings-routes';
import SiteSettingsDetailClient from '../_components/admin-site_settings-detail-client';

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SettingsSearchParams>;
}) {
  const { id } = await params;
  if (isWebSetting(id)) {
    const query = settingsQuery(await searchParams).toString();
    redirect(`${WEB_SETTINGS_PATH}/${encodeURIComponent(id)}${query ? `?${query}` : ''}`);
  }
  return <SiteSettingsDetailClient id={id} scope="panel" />;
}
