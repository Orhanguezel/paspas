'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { countryDisplay } from './countries';
import { useFirmaBulma, type CompanyWebResult, type FirmaBulmaIletisim, type SharedCompanyIdentity } from './firma-bulma-api';
import { Button, FormField, Input, SectionPanel, Textarea } from './ui/Controls';

const inputClass = 'w-full rounded-sunplex-control border border-sunplex-line bg-sunplex-surface p-2';
const actionClass = 'border border-sunplex-line px-3 py-2 text-sm font-bold';
const emptyForm = { website: '', address: '', emails: '', phones: '', sourceUrl: '' };
type Field = keyof typeof emptyForm;
const suggestionFields: Record<string, Field> = { website_url: 'website', email: 'emails', telefon: 'phones', adres: 'address' };
const suggestionLabels: Record<string, string> = { website_url: 'Web sitesi', email: 'E-posta', telefon: 'Telefon', adres: 'Adres' };
const lines = (text: string) => text.split(/[\n,;]+/).map(entry => entry.trim()).filter(Boolean);

export function OrtakIletisimEditor({ company, findings, onSaved }: {
  company: SharedCompanyIdentity;
  findings?: CompanyWebResult;
  onSaved?: (contact: FirmaBulmaIletisim | null) => void;
}) {
  const api = useFirmaBulma();
  const [canSave, setCanSave] = useState(false);
  const [open, setOpen] = useState(false);
  const [contact, setContact] = useState<FirmaBulmaIletisim | null>();
  const [form, setForm] = useState(emptyForm);
  const [suggestions, setSuggestions] = useState(findings);
  const [busy, setBusy] = useState<'load' | 'search' | 'save'>();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api.ortakIletisimYetki().then(value => {
      if (active) setCanSave(value.canSave);
    }).catch(() => { if (active) setCanSave(false); });
    return () => { active = false; };
  }, [api]);

  function change(field: Field, value: string) {
    setForm(previous => ({ ...previous, [field]: value }));
  }

  async function load() {
    setOpen(true);
    setBusy('load');
    setError('');
    setMessage('');
    setContact(undefined);
    try {
      const result = await api.firmaBilgileri(company.name, company.country);
      const current = result.items[company.name] ?? null;
      setContact(current);
      onSaved?.(current);
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(undefined); }
  }

  async function search() {
    setBusy('search');
    setError('');
    try {
      const website = contact?.website?.startsWith('https://') ? contact.website : undefined;
      setSuggestions(await api.webSearch({ name: company.name, country: company.country, website }));
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(undefined); }
  }

  function applySuggestion(fact: CompanyWebResult['facts'][number]) {
    const field = suggestionFields[fact.field];
    setForm(previous => {
      const sameSource = !previous.sourceUrl || previous.sourceUrl === fact.source.url;
      const base = sameSource ? previous : emptyForm;
      const value = field === 'emails' || field === 'phones'
        ? [...new Set([...lines(base[field]), fact.value])].join('\n') : fact.value;
      return { ...base, [field]: value, sourceUrl: fact.source.url };
    });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (contact === undefined) return;
    setBusy('save');
    setError('');
    setMessage('');
    try {
      const result = await api.ortakIletisimKaydet({
        ...company, revision: contact?.sharedRevision ?? 0, sourceUrl: form.sourceUrl.trim(),
        website: form.website.trim() || undefined, address: form.address.trim() || undefined,
        emails: lines(form.emails), phones: lines(form.phones),
      });
      setContact(result.contact);
      setForm(emptyForm);
      onSaved?.(result.contact);
      setMessage(result.changed ? 'Ortak havuza kaydedildi. Bu firma yeni bilgileriyle görünür.' : 'Bu bilgiler ortak havuzda zaten var.');
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(undefined); }
  }

  if (!canSave) return null;
  if (!open) return <Button type="button" className={actionClass} onClick={() => void load()}>Bilgileri zenginleştir</Button>;

  const facts = suggestions?.facts.filter(fact => Object.hasOwn(suggestionFields, fact.field)) ?? [];
  const editable = contact !== undefined;
  const hasChanges = Boolean(form.website.trim() || form.address.trim() || lines(form.emails).length || lines(form.phones).length);
  return <SectionPanel className="space-y-4 rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface p-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h3 className="font-black">Ortak firma bilgileri</h3>
        <p className="mt-1 break-words text-sm text-sunplex-secondary">{company.name} · {countryDisplay(company.country)}</p>
      </div>
      <Button type="button" className={actionClass} disabled={!!busy} onClick={() => setOpen(false)}>Kapat</Button>
    </div>
    {editable && <dl className="grid gap-3 rounded-sunplex-control bg-sunplex-muted p-3 text-xs sm:grid-cols-2">
      {[
        ['Web sitesi', contact?.website], ['E-posta', contact?.emails?.join(', ')],
        ['Telefon', contact?.phones?.join(', ')], ['Adres', contact?.address],
      ].map(([label, value]) => <div key={label} className="min-w-0">
        <dt className="font-bold">{label}</dt><dd className="mt-1 break-words">{value || 'Kayıt yok'}</dd>
      </div>)}
    </dl>}
    <div className="flex flex-wrap gap-2">
      <Button type="button" className={actionClass} disabled={!!busy} onClick={() => void load()}>{busy === 'load' ? 'Yükleniyor…' : 'Güncel bilgileri yükle'}</Button>
      <Button type="button" className={actionClass} disabled={!!busy} onClick={() => void search()}>{busy === 'search' ? 'Kaynaklar taranıyor…' : 'Web’den öneri getir'}</Button>
    </div>
    {suggestions?.note && <p className="text-xs text-sunplex-secondary">{suggestions.note}</p>}
    {facts.length > 0 && <div>
      <p className="mb-2 text-xs text-sunplex-secondary">Her kayıtta tek bir kaynak kullanın. Başka kaynaktan öneri seçmek formu o kaynağa göre yeniler.</p>
      <ul className="divide-y divide-sunplex-line">
        {facts.map(fact => <li key={JSON.stringify([fact.field, fact.value, fact.source.url])} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
          <span className="min-w-0 break-all"><strong>{suggestionLabels[fact.field]}</strong> · {fact.value} ·{' '}
            <a href={fact.source.url} className="underline" target="_blank" rel="noreferrer">Kaynağı aç</a></span>
          <Button type="button" className={actionClass} disabled={!!busy} onClick={() => applySuggestion(fact)}>Forma ekle</Button>
        </li>)}
      </ul>
    </div>}
    {editable && <form className="space-y-3" onSubmit={save}>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="Yeni e-posta adresleri" hint="Her satıra bir e-posta.">
          <Textarea rows={2} className={inputClass} value={form.emails} onChange={event => change('emails', event.target.value)} />
        </FormField>
        <FormField label="Yeni telefon numaraları" hint="Her satıra bir numara.">
          <Textarea rows={2} className={inputClass} value={form.phones} onChange={event => change('phones', event.target.value)} />
        </FormField>
        <FormField label="Güncel web sitesi">
          <Input type="url" maxLength={1000} className={inputClass} value={form.website} onChange={event => change('website', event.target.value)} />
        </FormField>
        <FormField label="Güncel adres">
          <Input maxLength={1000} className={inputClass} value={form.address} onChange={event => change('address', event.target.value)} />
        </FormField>
      </div>
      <FormField label="Kaynak bağlantısı" hint="Bilginin yayımlandığı herkese açık sayfayı girin.">
        <Input type="url" required maxLength={1000} className={inputClass} value={form.sourceUrl} onChange={event => change('sourceUrl', event.target.value)} />
      </FormField>
      <Button type="submit" className="bg-sunplex-emphasis px-4 py-2 text-sm font-bold text-sunplex-on-emphasis" disabled={!!busy || !hasChanges}>
        {busy === 'save' ? 'Kaydediliyor…' : 'Ortak havuza kaydet'}
      </Button>
    </form>}
    {message && <p role="status" className="text-sm font-bold text-sunplex-success-ink">{message}</p>}
    {error && <p role="alert" className="text-sm text-sunplex-danger-ink">{error}</p>}
  </SectionPanel>;
}
