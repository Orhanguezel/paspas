'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';

import { contentTab, WEB_ADMIN_PATH } from './_lib/routes';
import WebSayfasiClient from './web-sayfasi-client';

export default function WebSayfasiLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname().replace(/\/$/, '');
  const landing = pathname === WEB_ADMIN_PATH;
  const tab = landing ? 'products' : contentTab(pathname.slice(WEB_ADMIN_PATH.length + 1));

  return (
    <>
      {tab && <WebSayfasiClient tab={tab} landing={landing} />}
      {children}
    </>
  );
}
