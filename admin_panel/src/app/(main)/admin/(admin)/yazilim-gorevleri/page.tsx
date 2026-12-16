import { Suspense } from 'react';
import YazilimGorevleriClient from './_components/yazilim-gorevleri-client';

export default function Page() {
  return <Suspense fallback={<p role="status" className="p-4 text-sm">Notlar yükleniyor…</p>}><YazilimGorevleriClient /></Suspense>;
}
