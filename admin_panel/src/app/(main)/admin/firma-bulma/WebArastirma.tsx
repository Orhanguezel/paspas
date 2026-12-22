'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Button, Input, SectionPanel } from './ui/Controls';
import { HealthBanner } from './ui/HealthBanner';
import { useFirmaBulma, type CompanyWebInput, type CompanyWebResult, type SerperStatus } from './firma-bulma-api';

import { OrtakIletisimEditor } from './OrtakIletisimEditor';

const labels: Record<string, string> = { website_url: 'Web sitesi', email: 'E-posta', telefon: 'Telefon', adres: 'Adres', ilgili_kisi: 'Yetkili' };
type Operation = 'search' | 'test' | 'save' | 'apify-test' | 'apify-save';

export default function WebArastirma({ initial = { name: '' } }: { initial?: CompanyWebInput }) {
  const api = useFirmaBulma();
  const [name, setName] = useState(initial.name);
  const [country, setCountry] = useState(initial.country ?? '');
  const [website, setWebsite] = useState(initial.website ?? '');
  const [key, setKey] = useState('');
  const [status, setStatus] = useState<SerperStatus>();
  const [apifyKey, setApifyKey] = useState('');
  const [apifyStatus, setApifyStatus] = useState<SerperStatus>();
  const [apifyError, setApifyError] = useState('');
  const [apifyOpen, setApifyOpen] = useState(false);
  const [result, setResult] = useState<CompanyWebResult>();
  const [busy, setBusy] = useState<Operation>();
  const [error, setError] = useState('');
  const [settingsError, setSettingsError] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    let active = true;
    api.webStatus().then(value => {
      if (active) setStatus(value);
    }).catch(() => {
      if (active) setSettingsError('Web araştırması bağlantısının durumu alınamadı.');
    });
    api.apifyStatus().then(value => {
      if (active) setApifyStatus(value);
    }).catch(() => {
      if (active) setApifyError('Apify bağlantısının durumu alınamadı.');
    });
    return () => { active = false; };
  }, [api]);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy('search');
    setError('');
    setResult(undefined);
    try {
      setResult(await api.webSearch({ name: name.trim(), country: country.trim() || undefined, website: website.trim() || undefined }));
      setStatus(await api.webStatus());
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Web araştırması tamamlanamadı.');
    } finally { setBusy(undefined); }
  }

  async function configure(action: 'test' | 'save') {
    setSettingsError('');
    setBusy(action);
    try {
      const updated = action === 'save' ? await api.serperSave(key.trim()) : await api.serperTest();
      setStatus({ ...updated, canManage: true });
      if (action === 'save') { setKey(''); setSettingsOpen(false); }
    } catch (failure) {
      setSettingsError(failure instanceof Error ? failure.message : 'Serper bağlantısı tamamlanamadı.');
    } finally { setBusy(undefined); }
  }

  async function configureApify(action: 'test' | 'save') {
    setApifyError('');
    setBusy(action === 'save' ? 'apify-save' : 'apify-test');
    try {
      const updated = action === 'save' ? await api.apifySave(apifyKey.trim()) : await api.apifyTest();
      setApifyStatus({ ...updated, canManage: true });
      if (action === 'save') { setApifyKey(''); setApifyOpen(false); }
    } catch (failure) {
      setApifyError(failure instanceof Error ? failure.message : 'Apify bağlantısı tamamlanamadı.');
    } finally { setBusy(undefined); }
  }

  return <div className="space-y-4">
    {status && <HealthBanner tone={status.code === 'ready' ? 'good' : 'attention'} title="Web araştırması bağlantısı"
      description={status.message}
      action={status.canManage && <Button type="button" className="border border-sunplex-line bg-sunplex-surface px-3 py-2 text-sm text-sunplex-content"
        aria-expanded={settingsOpen} aria-controls="serper-ayarlar" onClick={() => setSettingsOpen(open => !open)}>
        {status.code === 'missing' ? 'Serper anahtarı ekle' : 'Serper ayarları'}
      </Button>} />}
    {settingsError && <p role="alert" className="rounded-sunplex-panel bg-sunplex-warning-soft p-3 text-sm text-sunplex-warning-ink">{settingsError}</p>}
    {settingsOpen && status?.canManage && <SectionPanel id="serper-ayarlar" className="space-y-3 rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface p-4">
      <form className="space-y-3" onSubmit={event => { event.preventDefault(); void configure('save'); }}>
        <label className="block text-sm font-bold text-sunplex-content">Yeni Serper API anahtarı
          <Input type="password" autoComplete="new-password" spellCheck={false} minLength={12} maxLength={256}
            value={key} onChange={event => setKey(event.currentTarget.value)}
            className="mt-1 w-full rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface p-2" />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" className="rounded-md bg-sunplex-emphasis px-3 py-2 text-sm font-bold text-sunplex-on-emphasis" disabled={!!busy || key.trim().length < 12}>
            {busy === 'save' ? 'Anahtar doğrulanıyor…' : 'Doğrula ve kaydet'}
          </Button>
          {status.code !== 'missing' && <Button type="button" className="border border-sunplex-line px-3 py-2 text-sm" disabled={!!busy} onClick={() => void configure('test')}>
            {busy === 'test' ? 'Bağlantı deneniyor…' : 'Bağlantıyı test et'}
          </Button>}
          <a className="px-2 text-sm font-medium underline" href={status.accountUrl} target="_blank" rel="noreferrer">Serper hesabını aç</a>
        </div>
      </form>
    </SectionPanel>}
    {apifyStatus && <HealthBanner tone={apifyStatus.code === 'ready' ? 'good' : 'attention'} title="Apify sayfa okuyucu bağlantısı"
      description={apifyStatus.message}
      action={apifyStatus.canManage && <Button type="button" className="border border-sunplex-line bg-sunplex-surface px-3 py-2 text-sm text-sunplex-content"
        aria-expanded={apifyOpen} aria-controls="apify-ayarlar" onClick={() => setApifyOpen(open => !open)}>
        {apifyStatus.code === 'missing' ? 'Apify anahtarı ekle' : 'Apify ayarları'}
      </Button>} />}
    {apifyError && <p role="alert" className="rounded-sunplex-panel bg-sunplex-warning-soft p-3 text-sm text-sunplex-warning-ink">{apifyError}</p>}
    {apifyOpen && apifyStatus?.canManage && <SectionPanel id="apify-ayarlar" className="space-y-3 rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface p-4">
      <form className="space-y-3" onSubmit={event => { event.preventDefault(); void configureApify('save'); }}>
        <label className="block text-sm font-bold text-sunplex-content">Yeni Apify API anahtarı (sonradan kendi hesabınızla değiştirebilirsiniz)
          <Input type="password" autoComplete="new-password" spellCheck={false} minLength={12} maxLength={256}
            value={apifyKey} onChange={event => setApifyKey(event.currentTarget.value)}
            className="mt-1 w-full rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface p-2" />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" className="rounded-md bg-sunplex-emphasis px-3 py-2 text-sm font-bold text-sunplex-on-emphasis" disabled={!!busy || apifyKey.trim().length < 12}>
            {busy === 'apify-save' ? 'Anahtar doğrulanıyor…' : 'Doğrula ve kaydet'}
          </Button>
          {apifyStatus.code !== 'missing' && <Button type="button" className="border border-sunplex-line px-3 py-2 text-sm" disabled={!!busy} onClick={() => void configureApify('test')}>
            {busy === 'apify-test' ? 'Bağlantı deneniyor…' : 'Bağlantıyı test et'}
          </Button>}
          <a className="px-2 text-sm font-medium underline" href={apifyStatus.accountUrl} target="_blank" rel="noreferrer">Apify hesabını aç</a>
        </div>
      </form>
    </SectionPanel>}
    <SectionPanel className="space-y-3 rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface p-4">
      <h2 className="font-black text-sunplex-content">Web’de firma araştır</h2>
      <p className="text-sm text-sunplex-muted-content">Firma sitesini ve iletişim bilgilerini kaynak bağlantılarıyla inceleyin. Site adresi biliniyorsa doğrudan tarayabilirsiniz.</p>
      <form onSubmit={search} className="space-y-3">
        <div className="grid gap-3 md:grid-cols-3">
          <label className="text-sm font-bold text-sunplex-content">Firma unvanı
            <Input required minLength={3} maxLength={160} value={name} onChange={event => setName(event.currentTarget.value)}
              className="mt-1 w-full rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface p-2" />
          </label>
          <label className="text-sm font-bold text-sunplex-content">Ülke
            <Input maxLength={80} value={country} onChange={event => setCountry(event.currentTarget.value)}
              placeholder="Örn. Türkiye veya TR" className="mt-1 w-full rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface p-2" />
          </label>
          <label className="text-sm font-bold text-sunplex-content">Bilinen web adresi
            <Input type="url" maxLength={300} value={website} onChange={event => setWebsite(event.currentTarget.value)}
              placeholder="https://…" className="mt-1 w-full rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface p-2" />
          </label>
        </div>
        <Button type="submit" disabled={!!busy || name.trim().length < 3}
          className="rounded-md bg-sunplex-emphasis px-4 py-2 text-sm font-bold text-sunplex-on-emphasis">
          {busy === 'search' ? 'Kaynaklar taranıyor…' : 'Web’de araştır'}
        </Button>
      </form>
      {error && <p role="alert" className="text-sm text-sunplex-danger-ink">{error}</p>}
    </SectionPanel>
    {result && <SectionPanel className="space-y-3 rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface p-4">
      <h2 className="break-words font-black text-sunplex-content">{result.companyName}</h2>
      <p role={result.unavailable ? 'alert' : 'status'} className="text-sm text-sunplex-muted-content">{result.note}</p>
      {result.warning && result.warning.message !== status?.message && !result.note.includes(result.warning.message) &&
        <p role="alert" className="text-sm text-sunplex-warning-ink">{result.warning.message}</p>}
      {result.facts.length > 0 && <ul className="divide-y divide-sunplex-line">
        {result.facts.map(fact => <li key={fact.field + fact.value + fact.source.url} className="space-y-1 py-2 text-sm">
          <p className="break-words"><span className="font-bold">{labels[fact.field] ?? fact.field}</span> · {fact.value}</p>
          <a className="break-all text-sunplex-secondary underline" href={fact.source.url} target="_blank" rel="noreferrer"
            title={fact.source.label}>Kaynağı aç</a>
        </li>)}
      </ul>}
      {result.facts.length > 0 && (result.country
        ? <OrtakIletisimEditor company={{ name: result.companyName, country: result.country }} findings={result} />
        : <p className="text-sm text-sunplex-secondary">Ortak havuza eklemek için firmanın ülkesini girerek aramayı yenileyin.</p>)}
    </SectionPanel>}
  </div>;
}
