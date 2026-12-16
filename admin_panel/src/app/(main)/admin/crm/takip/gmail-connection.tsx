'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { baseApi } from '@/integrations/baseApi';

const gmailApi = baseApi.injectEndpoints({ endpoints: build => ({
  crmGmailStatus: build.query<{ available: boolean; email: string | null; checkedAt: string | null }, void>({
    query: () => '/admin/crm/eposta/durum',
  }),
  checkCrmGmail: build.mutation<{ ok: boolean; email: string }, void>({
    query: () => ({ url: '/admin/crm/eposta/test', method: 'POST' }),
  }),
}) });

export const useCrmGmailStatusQuery = gmailApi.useCrmGmailStatusQuery;

export function GmailConnection() {
  const params = useSearchParams();
  const { currentData, refetch } = useCrmGmailStatusQuery();
  const [check, { isLoading }] = gmailApi.useCheckCrmGmailMutation();
  const [notice, setNotice] = useState('');
  if (!currentData?.available) return null;

  const result = params.get('posta');
  const status = notice || (result === 'baglandi' ? 'Gmail hesabı bağlandı.' : result === 'izin'
    ? 'Gönderim ve yanıt kontrolü için Gmail izinlerinin ikisini de onaylayın.' : result ? 'Gmail bağlantısı tamamlanamadı. Yeniden deneyebilirsiniz.' : '');

  async function verify() {
    try {
      await check().unwrap();
      setNotice('Gmail hesabına erişim doğrulandı.');
      void refetch();
    } catch {
      setNotice('Gmail bağlantısı doğrulanamadı. Hesabı yeniden bağlayabilirsiniz.');
    }
  }

  return <section className="space-y-2 rounded-lg border bg-card p-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 text-sm">
        <h2 className="font-semibold">Kişisel Gmail bağlantısı</h2>
        {currentData.email && <p className="break-all text-muted-foreground">{currentData.email}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {currentData.email && <Button variant="outline" size="sm" disabled={isLoading} onClick={() => void verify()}>{isLoading ? 'Kontrol ediliyor…' : 'Bağlantıyı test et'}</Button>}
        <Button asChild size="sm" variant={currentData.email ? 'outline' : 'default'}>
          <a href="/api/admin/crm/eposta/google/baslat">{currentData.email ? 'Yeniden bağla' : 'Gmail hesabını bağla'}</a>
        </Button>
      </div>
    </div>
    {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
  </section>;
}
