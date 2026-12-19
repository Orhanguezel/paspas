'use client';

import { useEffect, useRef, useState } from 'react';
import { ExternalLink, FlaskConical, RefreshCw, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { promatsMcpApi } from '@/integrations/endpoints/admin/promats_mcp.endpoints';

export default function OfficePage() {
  const access = promatsMcpApi.useOfficeAccessQuery(undefined, { refetchOnMountOrArgChange: true });
  const [open, session] = promatsMcpApi.useStartOfficeMutation();
  const started = useRef(false);
  const [sandbox, setSandbox] = useState(false);
  const target = access.currentData?.panelUrl;
  const panel = target && URL.canParse(target) ? new URL(target) : null;
  const allowed = access.isSuccess && !access.isFetching && !access.isError && access.currentData?.allowed;
  const configured = allowed && access.currentData?.configured && panel?.protocol === 'https:' && panel.pathname === '/admin/ajan-ofisi';
  const otherHost = configured && typeof window !== 'undefined' && panel.origin !== window.location.origin;
  const ready = configured && !otherHost;
  const src = session.data?.ready ? '/paspas-lola' + (sandbox ? '?view=sandbox' : '') : '';

  useEffect(() => {
    // Bekleyen veya önbellekteki erişim bilgisiyle oturum açma. StrictMode'da da tek istek gönder.
    if (!ready || started.current) return;
    started.current = true;
    void open();
  }, [ready, open]);

  function enter(nextSandbox: boolean) {
    if (!ready || session.isLoading) return;
    setSandbox(nextSandbox);
    void open();
  }
  return <section className="space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold">Paspas Ajan Ofisi</h1>
        <p className="text-sm text-muted-foreground">Üretim, satış ve sevkiyat ekiplerinin görevlerini yönetin.</p>
      </div>
      {ready && src && <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={session.isLoading} onClick={() => enter(sandbox)}><RefreshCw />Oturumu yenile</Button>
        <Button type="button" variant="outline" disabled={session.isLoading} onClick={() => enter(!sandbox)}>
          {sandbox ? <><Users />Ofise dön</> : <><FlaskConical />Sandbox</>}
        </Button>
        <Button asChild variant="outline"><a href={src} target="_blank" rel="noopener noreferrer"><ExternalLink />Tam ekran</a></Button>
      </div>}
    </header>
    {!ready && (access.isFetching ? <p role="status">Ofis erişimi kontrol ediliyor…</p> :
      otherHost ? <Button asChild><a href={target}>Ana panelde Ajan Ofisi’ni aç</a></Button> :
      <div className="space-y-3 rounded-lg border p-5">
        <p role="alert">{access.isError ? 'Ofis erişimi doğrulanamadı. Panel oturumunuzu kontrol edin.' :
          !access.data?.allowed ? 'Ajan Ofisi ve Sandbox için etkin bir yönetici hesabı gerekir.' :
          'Ofis bağlantısı henüz yapılandırılmadı.'}</p>
        <Button type="button" variant="outline" onClick={() => access.refetch()}>Tekrar kontrol et</Button>
      </div>)}
    {ready && (session.isLoading || session.isUninitialized ? <p role="status">Ofis açılıyor…</p> : src ?
      <iframe key={session.requestId} title="Paspas Ajan Ofisi" src={src} className="h-[78dvh] w-full rounded-lg border" /> :
      <div className="space-y-3 rounded-lg border p-5">
        <p role="alert" className="text-sm text-destructive">
          {session.error && 'status' in session.error && session.error.status === 403 ?
            'Ofise erişmek için etkin bir yönetici hesabı gerekir.' : 'Ofis açılamadı. Panel oturumunuzu kontrol edip tekrar deneyin.'}
        </p>
        <Button type="button" variant="outline" onClick={() => enter(sandbox)}>Tekrar dene</Button>
      </div>)}
    {ready && src && <p className="text-xs text-muted-foreground">Oturum 15 dakika sonra sona erer. Devam etmek için oturumu yenileyin.</p>}
  </section>;
}
