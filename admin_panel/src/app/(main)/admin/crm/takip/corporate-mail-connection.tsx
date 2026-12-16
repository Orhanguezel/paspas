'use client';

import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { baseApi } from '@/integrations/baseApi';
import { tokenStore } from '@/integrations/core/token';

const route = '/admin/crm/eposta/kurumsal';
const api = baseApi.injectEndpoints({
  endpoints: build => ({
    corporateMailbox: build.query<{
      available: boolean; host: string; domain: string; email: string | null; checkedAt: string | null; readReplies: boolean;
    }, void>({ query: () => route }),
  }),
});

export const useCorporateMailboxQuery = api.useCorporateMailboxQuery;

async function updateConnection(method: 'PUT' | 'POST' | 'DELETE', body?: object) {
  const token = tokenStore.get();
  const response = await fetch('/api' + route + (method === 'POST' ? '/test' : ''), {
    method,
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error?.message || 'İşlem tamamlanamadı. Oturumunuzu ve bağlantınızı kontrol edin.');
  }
}

export function CorporateMailConnection({ compact = false }: { compact?: boolean }) {
  const { currentData, refetch } = useCorporateMailboxQuery();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  if (!currentData?.available) return null;

  async function run(method: 'PUT' | 'POST' | 'DELETE', form?: HTMLFormElement) {
    const fields = form ? new FormData(form) : null;
    setBusy(true);
    setNotice(null);
    try {
      await updateConnection(method, fields ? {
        email: String(fields.get('email') ?? ''),
        password: String(fields.get('password') ?? ''),
        readReplies: fields.has('readReplies'),
      } : undefined);
      if (form) form.reset();
      await refetch();
      setConfirmRemoval(false);
      if (method !== 'POST') setOpen(false);
      setNotice({ text: method === 'POST' ? 'Bağlantı doğrulandı.'
        : method === 'DELETE' ? 'Kurumsal e-posta bağlantısı kaldırıldı.' : 'Kurumsal e-posta hesabı bağlandı.', error: false });
    } catch (error) {
      if (form) {
        const input = form.elements.namedItem('password');
        if (input instanceof HTMLInputElement) {
          input.value = '';
          input.focus();
        }
      }
      setNotice({ text: error instanceof Error ? error.message : 'Bağlantı kurulamadı.', error: true });
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run('PUT', event.currentTarget);
  }

  const connect = <Dialog open={open} onOpenChange={value => {
    if (busy) return;
    setOpen(value);
    setNotice(null);
    setConfirmRemoval(false);
  }}>
    <DialogTrigger asChild><Button type="button" size="sm" variant="outline">
      {currentData.email ? 'Kurumsal hesabı yönet' : 'Kurumsal e-postayı bağla'}
    </Button></DialogTrigger>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Kurumsal e-postayı bağla</DialogTitle>
        <DialogDescription>Kurumsal posta adresiniz ve posta parolanızla bağlantı kurun. Bağlantı testi sırasında e-posta gönderilmez.</DialogDescription>
      </DialogHeader>
      <form className="space-y-4" onSubmit={submit}>
        <label className="block space-y-1 text-sm font-medium">
          <span>Kurumsal e-posta adresi</span>
          <Input name="email" type="email" autoComplete="username" required maxLength={254}
            defaultValue={currentData.email ?? ''} placeholder={'ad@' + currentData.domain} disabled={busy} />
        </label>
        <label className="block space-y-1 text-sm font-medium">
          <span>Posta parolası</span>
          <Input name="password" type="password" autoComplete="current-password" required maxLength={1024} disabled={busy} />
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" name="readReplies" defaultChecked={currentData.readReplies} disabled={busy} />
          CRM’den gönderdiğim e-postaların yanıtlarını da kontrol edebilmek istiyorum
        </label>
        <details className="space-y-2 rounded-md border p-3 text-sm">
          <summary className="cursor-pointer font-medium">Sunucu ayarları ve kurulum yardımı</summary>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt>Sunucu</dt><dd className="break-all">{currentData.host}</dd>
            <dt>Gönderim</dt><dd>SMTP 465, SSL/TLS</dd>
            <dt>Yanıt kontrolü</dt><dd>IMAP 993, SSL/TLS</dd>
          </dl>
          <p>Kurumsal posta adresinizi kullanıcı adı olarak girin. Parola için kurumsal webmail veya Outlook’ta kullandığınız posta parolasını kullanın.</p>
          <p>Bağlandıktan sonra taslağın <strong>Kimden</strong> alanında kurumsal hesabınızı seçin. Alıcıyı ve içeriği kontrol edip gönderimi onaylayın.</p>
        </details>
        {notice && <p role={notice.error ? 'alert' : 'status'} className="text-sm">{notice.text}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy}>{busy ? 'Kontrol ediliyor…' : 'Bağlan ve doğrula'}</Button>
          {currentData.email && <Button type="button" variant="outline" disabled={busy} onClick={() => void run('POST')}>Bağlantıyı test et</Button>}
        </div>
      </form>
      {currentData.email && (confirmRemoval ? <div className="flex flex-wrap items-center gap-2">
        <p className="w-full text-sm">Kurumsal posta hesabının bağlantısı kesilecek.</p>
        <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => void run('DELETE')}>Bağlantıyı kaldır</Button>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmRemoval(false)}>Vazgeç</Button>
      </div> : <Button type="button" size="sm" variant="ghost" className="w-fit" disabled={busy}
        onClick={() => setConfirmRemoval(true)}>Bağlantıyı kes</Button>)}
    </DialogContent>
  </Dialog>;
  if (compact) return connect;

  return <section className="space-y-2 rounded-lg border bg-card p-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 text-sm">
        <h2 className="font-semibold">Kurumsal e-posta</h2>
        {currentData.email && <p className="break-all text-muted-foreground">
          {currentData.email} · {currentData.readReplies ? 'Gönderim ve yanıt kontrolü' : 'Gönderim'}
        </p>}
      </div>
      {connect}
    </div>
    {!open && notice && <p role="status" className="text-sm">{notice.text}</p>}
  </section>;
}
