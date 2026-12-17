'use client';

import { useState } from 'react';
import { ExternalLink, FlaskConical, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { promatsMcpApi } from '@/integrations/endpoints/admin/promats_mcp.endpoints';

export default function OfficePage() {
  const access = promatsMcpApi.useOfficeAccessQuery(undefined, { refetchOnMountOrArgChange: true });
  const [open, { isLoading, error }] = promatsMcpApi.useStartOfficeMutation();
  const [frame, setFrame] = useState({src: '', version: 0});
  const {src} = frame;
  const target = access.data?.panelUrl;
  const otherHost = target && typeof window !== 'undefined' && new URL(target).origin !== window.location.origin;
  const ready = access.data?.allowed && access.data.configured && !otherHost && !access.isError;
  async function enter(sandbox: boolean) {
    if (!ready || isLoading) return;
    const result = await open();
    setFrame(prev => ({
      src: result.data?.ready ? '/paspas-lola' + (sandbox ? '?view=sandbox' : '') : '',
      version: prev.version + 1,
    }));
  }
  return <section className="space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold">Paspas Ajan Ofisi</h1>
        <p className="text-sm text-muted-foreground">Üretim, satış ve sevkiyat ekiplerinin görevlerini yönetin.</p>
      </div>
      {ready && <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={isLoading} onClick={() => enter(false)}><Users />Ofisi aç</Button>
        <Button type="button" variant="outline" disabled={isLoading} onClick={() => enter(true)}><FlaskConical />Sandbox</Button>
        {src && <Button asChild variant="outline"><a href={src} target="_blank" rel="noopener noreferrer"><ExternalLink />Tam ekran</a></Button>}
      </div>}
    </header>
    {!ready && (access.isFetching ? <p role="status">Ofis erişimi kontrol ediliyor…</p> :
      otherHost ? <Button asChild><a href={target}>Ana panelde Ajan Ofisi’ni aç</a></Button> :
      <div className="space-y-3 rounded-lg border p-5">
        <p role="alert">{access.isError ? 'Ofis erişimi doğrulanamadı. Panel oturumunuzu kontrol edin.' :
          !access.data?.allowed ? 'Bu hesapla Ajan Ofisi ve Sandbox açılamıyor. Ofis yöneticinizden erişim isteyin.' :
          'Ofis bağlantısı henüz yapılandırılmadı.'}</p>
        <Button type="button" variant="outline" onClick={() => access.refetch()}>Tekrar kontrol et</Button>
      </div>)}
    {error && <p role="alert" className="text-sm text-destructive">
      {'status' in error && error.status === 403 ? 'Bu hesap için ofis erişimi kapalı.' : 'Ofis açılamadı. Panel oturumunuzu kontrol edip tekrar deneyin.'}
    </p>}
    {ready && (isLoading ? <p role="status">Ofis açılıyor…</p> : src ?
      <iframe key={frame.version} title="Paspas Ajan Ofisi" src={src} className="h-[78dvh] w-full rounded-lg border" /> :
      <p className="max-w-2xl rounded-lg border p-5 text-sm text-muted-foreground">
        Ofiste ajanlara görev verebilir, sonuçları inceleyip onaylayabilirsiniz. Sandbox’ta örnek verilerle çalışırsınız. Denemeler canlı görevlere yansımaz.
      </p>)}
    {ready && src && <p className="text-xs text-muted-foreground">Oturum 15 dakika sonra sona erer. Devam etmek için ofisi veya Sandbox’ı yeniden açın.</p>}
  </section>;
}
