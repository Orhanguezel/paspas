import { Suspense } from 'react';
import SandboxClient from './_components/sandbox-client';

export const metadata = { title: 'Sandbox' };

export default function SandboxPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground" role="status">Test senaryoları yükleniyor…</p>}>
      <SandboxClient />
    </Suspense>
  );
}
