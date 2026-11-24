import { notFound } from 'next/navigation';

import { contentTab, WEB_SECTIONS } from '../_lib/routes';

export function generateStaticParams() {
  return Object.keys(WEB_SECTIONS).map((section) => ({ section }));
}

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!contentTab(section)) notFound();
  return null;
}
