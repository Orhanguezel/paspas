'use client';

import { useRef, useState } from 'react';
import { ChevronRight, Inbox, Search } from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { useListContactsAdminQuery, useUpdateContactAdminMutation } from '@/integrations/endpoints/admin/contacts_admin.endpoints';
import type { ContactDto, ContactStatus } from '@/integrations/shared';

const STATUS: Record<ContactStatus, string> = { new: 'Yeni', in_progress: 'İşlemde', closed: 'Kapalı' };
const STATUS_STYLE: Record<ContactStatus, string> = {
  new: 'border-[var(--state-info-border)] bg-[var(--state-info-soft)] text-[color:var(--panel-info-soft-ink)]',
  in_progress: 'border-[var(--state-warning-border)] bg-[var(--state-warning-soft)] text-[color:var(--panel-warning-soft-ink)]',
  closed: 'bg-muted text-muted-foreground',
};

function StatusBadge({ status }: { status: ContactStatus }) {
  return <Badge variant="outline" className={STATUS_STYLE[status]}>{STATUS[status]}</Badge>;
}

function ContactMessage({ contact }: { contact: ContactDto }) {
  const [record, setRecord] = useState(contact);
  const [note, setNote] = useState(contact.admin_note ?? '');
  const [update, { isLoading }] = useUpdateContactAdminMutation();

  async function save(status: ContactStatus) {
    try {
      const updated = await update({
        id: record.id,
        patch: { status, is_resolved: status === 'closed', admin_note: note || null },
      }).unwrap();
      setRecord(updated);
      setNote(updated.admin_note ?? '');
      toast.success('İletişim mesajı güncellendi.');
    } catch {
      toast.error('İletişim mesajı güncellenemedi.');
    }
  }

  return (
    <>
      <SheetHeader className="shrink-0 border-b pe-12">
        <SheetTitle tabIndex={-1} className="flex flex-wrap items-center gap-2 text-lg outline-none">
          Mesaj detayı <StatusBadge status={record.status} />
        </SheetTitle>
        <SheetDescription>{record.name} · {new Date(record.created_at).toLocaleString('tr-TR')}</SheetDescription>
      </SheetHeader>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-4">
        <dl className="grid gap-3 rounded-lg border bg-muted p-3 text-sm sm:grid-cols-2">
          <div className="min-w-0">
            <dt className="text-muted-foreground">Telefon</dt>
            <dd className="break-words font-medium">{record.phone || '—'}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-muted-foreground">E-posta</dt>
            <dd className="break-words font-medium">{record.email || '—'}</dd>
          </div>
        </dl>
        <section className="space-y-2">
          <h2 className="break-words font-semibold">{record.subject || 'Konu belirtilmedi'}</h2>
          <p className="whitespace-pre-wrap break-words text-sm">{record.message || 'Mesaj yok'}</p>
        </section>
        <div className="space-y-2">
          <Label htmlFor="contact-admin-note">Yönetici notu</Label>
          <Textarea id="contact-admin-note" value={note} onChange={(event) => setNote(event.target.value)} rows={5} disabled={isLoading} />
        </div>
      </div>

      <SheetFooter className="shrink-0 border-t sm:flex-row sm:justify-end">
        <Button type="button" disabled={isLoading} variant="outline" onClick={() => void save('in_progress')}>İşleme al</Button>
        <Button type="button" disabled={isLoading} onClick={() => void save('closed')}>Kapat</Button>
      </SheetFooter>
    </>
  );
}

export default function ContactsClient() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<ContactStatus | 'all'>('all');
  const [selected, setSelected] = useState<ContactDto>();
  const [detailOpen, setDetailOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const { currentData: contacts, isFetching, isError, refetch } = useListContactsAdminQuery({
    search: search.trim() || undefined,
    status: status === 'all' ? undefined : status,
    limit: 100,
  });

  return (
    <div className="space-y-5">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-semibold"><Inbox className="size-6" aria-hidden="true" /> İletişim Mesajları</h1>
        <p className="mt-1 text-sm text-muted-foreground">Web sitesinden gelen genel iletişim kayıtları.</p>
      </header>
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input ref={searchRef} className="ps-9" aria-label="İletişim mesajı ara" placeholder="Ad, telefon, konu veya mesaj ara" value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
          <Select value={status} onValueChange={(value) => setStatus(value as ContactStatus | 'all')}>
            <SelectTrigger aria-label="Duruma göre filtrele" className="w-full sm:w-auto">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tüm durumlar</SelectItem>
              {Object.entries(STATUS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
            </SelectContent>
          </Select>
        </CardHeader>
        <CardContent>
          {isError ? (
            <div className="flex flex-wrap items-center gap-3 text-sm" role="status">
              Mesajlar yüklenemedi. <Button type="button" variant="outline" onClick={() => void refetch()}>Tekrar dene</Button>
            </div>
          ) : !contacts && isFetching ? (
            <p className="text-sm text-muted-foreground" role="status">Yükleniyor…</p>
          ) : !contacts?.length ? (
            <p className="py-8 text-center text-sm text-muted-foreground" role="status">Kayıt bulunamadı.</p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {contacts.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    className="flex w-full items-center gap-3 rounded-md p-3 text-start hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:p-4"
                    onClick={(event) => {
                      triggerRef.current = event.currentTarget;
                      setSelected(item);
                      setDetailOpen(true);
                    }}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block break-words font-semibold">{item.subject || 'Konu belirtilmedi'}</span>
                      <span className="block break-words text-sm">{item.name}</span>
                      <span className="block break-words text-xs">{[item.phone, item.email].filter(Boolean).join(' · ')}</span>
                      <time className="mt-1 block text-xs">{new Date(item.created_at).toLocaleString('tr-TR')}</time>
                    </span>
                    <StatusBadge status={item.status} />
                    <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Sheet open={detailOpen} onOpenChange={setDetailOpen}>
        <SheetContent
          side="right"
          className="w-full bg-card text-card-foreground sm:max-w-xl"
          onOpenAutoFocus={(event) => {
            const title = event.target instanceof HTMLElement
              ? event.target.querySelector<HTMLElement>('[data-slot="sheet-title"]')
              : null;
            if (!title) return;
            event.preventDefault();
            title.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            (triggerRef.current?.isConnected ? triggerRef.current : searchRef.current)?.focus();
          }}
        >
          {selected && <ContactMessage key={selected.id} contact={selected} />}
        </SheetContent>
      </Sheet>
    </div>
  );
}
