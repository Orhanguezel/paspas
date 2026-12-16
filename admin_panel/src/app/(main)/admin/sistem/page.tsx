import { redirect } from 'next/navigation';

import { isWebOnlyTab, PANEL_SETTINGS_PATH, settingsQuery, WEB_SETTINGS_PATH, type SettingsSearchParams } from '@/navigation/settings-routes';
import SistemClient from './_components/sistem-client';

export default async function Page({ searchParams }: { searchParams: Promise<SettingsSearchParams> }) {
  const query = settingsQuery(await searchParams);
  if (query.get('tab') === 'site-ayarlari') {
    query.delete('tab');
    const tab = query.get('ayar');
    const path = !tab || isWebOnlyTab(tab) ? WEB_SETTINGS_PATH : PANEL_SETTINGS_PATH;
    redirect(`${path}${query.size ? `?${query}` : ''}`);
  }
  return <SistemClient />;
}
