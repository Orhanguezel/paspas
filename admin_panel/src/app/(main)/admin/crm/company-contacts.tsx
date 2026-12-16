'use client';

import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  useAddCompanyContactMutation,
  useEditCompanyContactMutation,
  useSaveCompanyWhatsappMutation,
  type CompanyContact,
  type WhatsappDetails,
} from '@/integrations/endpoints/admin/erp/crm_company_desk.endpoints';

function whatsappLink(phone: string | null | undefined, details?: WhatsappDetails | null) {
  if (details?.whatsapp_enabled !== 1) return null;
  const selected = (details.whatsapp_phone || phone)?.trim();
  if (!selected || !/^(?:\+|00)[0-9 .()-]+$/.test(selected)) return null;
  const normalized = selected.replace(/[ .()-]/g, '').replace(/^00/, '+');
  return /^\+[1-9]\d{6,14}$/.test(normalized) ? 'https://wa.me/' + normalized.slice(1) : null;
}

export function phoneLink(phone: string | null) {
  if (!phone) return null;
  const trimmed = phone.trim();
  const digits = trimmed.replace(/[ .()-]/g, '');
  return /^\+?\d{5,15}$/.test(digits) ? <a className="underline" href={'tel:' + digits}>{phone}</a> : phone;
}

function linkedinLink(url: string | null) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password &&
      /(^|\.)linkedin\.com$/i.test(parsed.hostname) && /^\/(in|pub)\//i.test(parsed.pathname)
      ? <a className="underline" href={parsed.href} target="_blank" rel="noreferrer">LinkedIn profili</a> : null;
  } catch { return null; }
}

function WhatsappLink({ phone, details }: { phone: string | null; details?: WhatsappDetails | null }) {
  const href = whatsappLink(phone, details);
  return href ? <a href={href} target="_blank" rel="noreferrer" className="font-medium text-green-700 underline dark:text-green-300">WhatsApp</a>
    : <span className="text-muted-foreground" aria-label="WhatsApp etkin değil">WhatsApp</span>;
}

function WhatsappFields({ enabled, onChange, number }: {
  enabled: boolean | null; onChange: (next: boolean) => void; number?: string | null;
}) {
  return (
    <>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enabled === true} onChange={(event) => onChange(event.target.checked)} />
        Bu numarada WhatsApp var
      </label>
      <label className="block space-y-1 text-sm">
        Farklı WhatsApp numarası
        <Input name="whatsappPhone" type="tel" defaultValue={number ?? ''} placeholder="+90 …" />
      </label>
    </>
  );
}

function showError(error: unknown) {
  const code = (error as { data?: { error?: { message?: string } } })?.data?.error?.message;
  toast.error(code === 'gecersiz_whatsapp_numarasi'
    ? 'WhatsApp için + ülke koduyla başlayan tek bir geçerli telefon numarası girin.'
    : 'Bilgiler kaydedilemedi. E-posta ve LinkedIn profil adresini kontrol edin.');
}

export function CompanyWhatsapp({ id, phone, details, profile }: {
  id: string; phone: string | null; details?: WhatsappDetails | null; profile?: boolean;
}) {
  const [edit, setEdit] = useState(false);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [save, state] = useSaveCompanyWhatsappMutation();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await save({ id, body: { whatsappEnabled: enabled, whatsappPhone: String(form.get('whatsappPhone') ?? '').trim() || null } }).unwrap();
      setEdit(false);
      toast.success('Şirket WhatsApp ayarı kaydedildi.');
    } catch (error) { showError(error); }
  }
  return (
    <div className="mt-3 space-y-2 border-t pt-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {(!profile || whatsappLink(phone, details)) && <WhatsappLink phone={phone} details={details} />}
        {!edit && <Button size="sm" variant="outline" onClick={() => {
          setEnabled(details?.whatsapp_enabled == null ? null : details.whatsapp_enabled === 1);
          setEdit(true);
        }}>WhatsApp ayarını düzenle</Button>}
      </div>
      {edit && <form onSubmit={submit} className="space-y-2">
        <WhatsappFields enabled={enabled} onChange={setEnabled} number={details?.whatsapp_phone} />
        <div className="flex gap-2">
          <Button size="sm" type="submit" disabled={state.isLoading}>Kaydet</Button>
          <Button size="sm" type="button" variant="outline" onClick={() => setEdit(false)}>Vazgeç</Button>
        </div>
      </form>}
    </div>
  );
}

function ContactForm({ id, contact, onClose }: { id: string; contact: CompanyContact | null; onClose: () => void }) {
  const [enabled, setEnabled] = useState<boolean | null>(contact?.whatsapp_enabled == null ? null : contact.whatsapp_enabled === 1);
  const [create, createState] = useAddCompanyContactMutation();
  const [edit, editState] = useEditCompanyContactMutation();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    const linkedin = text('linkedinUrl') || null;
    const body = {
      name: text('name'), title: text('title') || null, email: text('email') || null, phone: text('phone') || null,
      ...(linkedin === (contact?.linkedin_url ?? null) ? {} : { linkedinUrl: linkedin }),
      whatsappEnabled: enabled, whatsappPhone: text('whatsappPhone') || null,
    };
    try {
      if (contact) await edit({ id, contactId: contact.id, body }).unwrap();
      else await create({ id, body }).unwrap();
      toast.success(contact ? 'Yetkili güncellendi.' : 'Yetkili eklendi.');
      onClose();
    } catch (error) { showError(error); }
  }

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
      <label className="space-y-1 text-sm">Ad soyad<Input name="name" required defaultValue={contact?.name ?? ''} /></label>
      <label className="space-y-1 text-sm">Görev<Input name="title" defaultValue={contact?.title ?? ''} /></label>
      <label className="space-y-1 text-sm">E-posta<Input name="email" type="email" defaultValue={contact?.email ?? ''} /></label>
      <label className="space-y-1 text-sm">Telefon<Input name="phone" type="tel" defaultValue={contact?.phone ?? ''} /></label>
      <label className="space-y-1 text-sm sm:col-span-2">LinkedIn profili<Input name="linkedinUrl" type="url" defaultValue={contact?.linkedin_url ?? ''} /></label>
      <WhatsappFields enabled={enabled} onChange={setEnabled} number={contact?.whatsapp_phone} />
      <div className="flex gap-2 sm:col-span-2">
        <Button size="sm" type="submit" disabled={createState.isLoading || editState.isLoading}>Kaydet</Button>
        <Button size="sm" type="button" variant="outline" onClick={onClose}>Vazgeç</Button>
      </div>
    </form>
  );
}

export default function CompanyContacts({ id, contacts, primaryContactId, profile }: {
  id: string;
  contacts: CompanyContact[];
  primaryContactId?: string;
  profile?: boolean;
}) {
  const [editing, setEditing] = useState<CompanyContact | null | undefined>(undefined);
  return (
    <Card className={profile ? 'gap-3 rounded-lg py-4' : undefined}>
      <CardHeader className={profile ? 'flex flex-row flex-wrap items-center justify-between gap-2 px-4' : 'flex flex-row flex-wrap items-center justify-between gap-2'}>
        {profile ? <h2 className="text-lg font-semibold">Yetkililer</h2> : <CardTitle className="text-sm">Yetkililer</CardTitle>}
        <Button size="sm" variant="outline" onClick={() => setEditing(null)}>Kişi ekle</Button>
      </CardHeader>
      <CardContent className={profile ? 'space-y-3 px-4 text-[15px] leading-5' : 'space-y-3'}>
        {profile && contacts.length === 0 && <p className="text-muted-foreground">Kayıtlı yetkili yok.</p>}
        {contacts.map((contact) => (
          <section key={contact.id} className={'flex flex-wrap items-start justify-between gap-2 rounded-lg border p-3' + (profile ? '' : ' text-sm')}>
            <div className="min-w-0">
              <strong className="break-words">{contact.name}</strong>
              {primaryContactId === contact.id && <Badge className="ml-2" variant="outline">Ana yetkili</Badge>}
              {contact.title && <p className="text-muted-foreground">{contact.title}</p>}
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 break-all">
                {phoneLink(contact.phone)}
                {contact.email && <a className="underline" href={'mailto:' + contact.email}>{contact.email}</a>}
                {linkedinLink(contact.linkedin_url)}
                {whatsappLink(contact.phone, contact) && <WhatsappLink phone={contact.phone} details={contact} />}
              </div>
            </div>
            <Button size="sm" variant="ghost" aria-label={contact.name + ' düzenle'} onClick={() => setEditing(contact)}>Düzenle</Button>
          </section>
        ))}
        {editing !== undefined && <ContactForm key={editing?.id ?? 'new'} id={id} contact={editing} onClose={() => setEditing(undefined)} />}
      </CardContent>
    </Card>
  );
}
