import { notFound, redirect } from 'next/navigation';

import { contentTab, WEB_SECTIONS, WEB_SETTINGS_PATH } from '../_lib/routes';

export function generateStaticParams() {
  return [...Object.keys(WEB_SECTIONS), 'ayarlar'].map((section) => ({ section }));
}

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (section === 'ayarlar') redirect(WEB_SETTINGS_PATH);
  if (!contentTab(section)) notFound();
  return null;
}
