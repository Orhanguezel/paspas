'use client';

import { useState } from 'react';
import { ExternalLink, FlaskConical, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { promatsMcpApi } from '@/integrations/endpoints/admin/promats_mcp.endpoints';

export default function OfficePage() {
  const [open, { isLoading, error }] = promatsMcpApi.useStartOfficeMutation();
  const [src, setSrc] = useState('');
  async function enter(sandbox: boolean) {
    if (isLoading) return;
    const result = await open();
    setSrc(result.data?.ready ? '/paspas-lola' + (sandbox ? '?view=sandbox' : '') : '');
  }
  return <section className="space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold">Paspas Ajan Ofisi</h1>
        <p className="text-sm text-muted-foreground">Üretim, satış ve sevkiyat ekiplerinin görevlerini yönetin.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button disabled={isLoading} onClick={() => enter(false)}><Users />Ofisi aç</Button>
        <Button variant="outline" disabled={isLoading} onClick={() => enter(true)}><FlaskConical />Sandbox</Button>
        {src && <Button asChild variant="outline"><a href={src} target="_blank" rel="noopener noreferrer"><ExternalLink />Tam ekran</a></Button>}
      </div>
    </header>
    {error && <p role="alert" className="text-sm text-destructive">
      {'status' in error && error.status === 403 ? 'Bu hesap için ofis erişimi kapalı.' : 'Ofis açılamadı. Panel oturumunuzu kontrol edip tekrar deneyin.'}
    </p>}
    {isLoading ? <p role="status">Ofis açılıyor…</p> : src ?
      <iframe title="Paspas Ajan Ofisi" src={src} className="h-[78dvh] w-full rounded-lg border" /> :
      <p className="max-w-2xl rounded-lg border p-5 text-sm text-muted-foreground">
        Ofiste ajanlara görev verebilir, sonuçları inceleyip onaylayabilirsiniz. Sandbox’ta örnek verilerle çalışırsınız. Denemeler canlı görevlere yansımaz.
      </p>}
    {src && <p className="text-xs text-muted-foreground">Oturum 15 dakika sonra sona erer. Devam etmek için ofisi veya Sandbox’ı yeniden açın.</p>}
  </section>;
}
