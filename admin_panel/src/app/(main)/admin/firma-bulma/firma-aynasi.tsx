'use client';

import { useState, type FormEvent } from 'react';
import { Building2, Check, Loader2, Plus, Search, X } from 'lucide-react';
import { useFirmaAynaQuery, useFirmaAynaTaraMutation, type FirmaAynaAlici } from '@/integrations/endpoints/admin/erp/firma_bulma.endpoints';
import CustomsCompanyDrawer from './customs-company-drawer';
import style from './firma-bulma.module.css';

const number = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 });
const shortDate = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeZone: 'UTC' });
const regions = new Intl.DisplayNames(['tr'], { type: 'region' });
const date = (value: string | null) => value ? shortDate.format(new Date(value)) : '—';
const money = (value: number, currency: string | null) => currency ? number.format(value) : '—';
const currencyLabel = (currency: string | null) => currency ? ` (${currency === 'USD' ? '$' : currency})` : '';

function countryInfo(country: string | null) {
  if (!country) return { flag: '', label: 'Ülke belirtilmemiş' };
  const code = country.toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return { flag: '', label: country };
  return {
    flag: String.fromCodePoint(...Array.from(code, (letter) => letter.charCodeAt(0) + 127397)),
    label: regions.of(code) ?? country,
  };
}

export default function FirmaAynasi() {
  const query = useFirmaAynaQuery(undefined, { refetchOnMountOrArgChange: true });
  const [scan, scanState] = useFirmaAynaTaraMutation();
  const data = scanState.data ?? query.currentData;
  const [draft, setDraft] = useState<string[] | null>(null);
  const [entry, setEntry] = useState('');
  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState<FirmaAynaAlici | null>(null);
  const names = draft ?? data?.names ?? [];
  const busy = scanState.isLoading || query.isFetching && !data;

  function addName() {
    const name = entry.trim();
    if (name.length < 2) {
      setMessage('En az iki karakter içeren bir firma unvanı yazın.');
      return null;
    }
    const duplicate = names.some((item) => item.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr'));
    if (!duplicate && names.length >= 10) {
      setMessage('Bir taramada en fazla 10 firma unvanı kullanabilirsiniz.');
      return null;
    }
    const next = duplicate ? names : [...names, name];
    setDraft(next);
    setEntry('');
    setMessage('');
    return next;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = entry.trim() ? addName() : names;
    if (!next?.length) return;
    setMessage('');
    try {
      const result = await scan(next).unwrap();
      setDraft(result.names);
    } catch (error) {
      const apiError = error as { data?: { error?: { message?: string } } };
      setMessage(apiError.data?.error?.message || 'Firma kayıtları okunamadı. Tekrar deneyin.');
    }
  }

  return (
    <div className={style.mirror} aria-busy={busy}>
      <section className={`${style.panel} ${style.formPanel}`} aria-labelledby="firma-aynasi-basligi">
        <h2 id="firma-aynasi-basligi">Firma Aynası</h2>
        <p>Kendi firmanızın gümrük kayıtlarındaki ihracat izini, alıcılarını ve ürünlerini gösterir.</p>
        <form onSubmit={submit}>
          <div className={style.names}>
            {names.map((name) => (
              <span className={style.chip} key={name}>
                {name}
                <button type="button" disabled={busy} aria-label={`${name} adını kaldır`}
                  onClick={() => { setDraft(names.filter((item) => item !== name)); setMessage(''); }}>
                  <X size={9} aria-hidden />
                </button>
              </span>
            ))}
            <div className={style.entry}>
              <input
                aria-label="Diğer firma yazımı"
                placeholder="Diğer firma yazımı"
                value={entry}
                maxLength={200}
                disabled={busy}
                onChange={(event) => { setEntry(event.target.value); setMessage(''); }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') { event.preventDefault(); addName(); }
                }}
              />
              <button type="button" className={style.add} aria-label="Firma unvanı ekle" disabled={busy || !entry.trim()} onClick={addName}>
                <span className={style.icon}><Plus size={10} aria-hidden /></span>
              </button>
            </div>
          </div>
          <button type="submit" className={style.scan} disabled={busy || (!names.length && !entry.trim())}>
            <span className={style.icon}>
              {busy ? <Loader2 className="animate-spin" size={11} aria-hidden /> : <Search size={11} aria-hidden />}
            </span>
            {busy ? 'Taranıyor…' : 'İzimi tara'}
          </button>
        </form>
        {message && <p className={style.problem} role="alert">{message}</p>}
        {query.isError && !data && <p className={style.problem} role="alert">Firma kayıtları okunamadı. <button type="button" onClick={query.refetch}>Yeniden dene</button></p>}
      </section>

      {busy && !data && <p className={`${style.panel} ${style.empty}`} role="status">Firma izi hazırlanıyor…</p>}

      {data?.totals && (
        <>
          <dl className={style.metrics} aria-label="Firma Aynası özeti">
            {([
              ['Sevkiyat', number.format(data.totals.shipments)],
              ['Alıcı firma', number.format(data.totals.buyers)],
              ['Pazar', number.format(data.totals.markets)],
              [`Toplam değer${currencyLabel(data.totals.valueCurrency)}`, money(data.totals.totalValue, data.totals.valueCurrency)],
            ] as const).map(([label, value]) => (
              <div className={`${style.panel} ${style.metric}`} key={label}>
                <dt>{label}</dt><dd>{value}</dd>
              </div>
            ))}
          </dl>

          <section className={`${style.panel} ${style.buyers}`} aria-labelledby="ayna-alicilar">
            <div className={style.tableHeading}>
              <h3 id="ayna-alicilar">Sizden alan firmalar</h3>
              {!!data.buyers.length && <p>Firma adına tıklayın, ayrıntıları sağda açılır.</p>}
            </div>
            {data.buyers.length ? (
              <table className={style.buyerTable} aria-label="Sizden alan firmalar">
                <thead><tr>{['Alıcı', 'Ülke', 'Web', 'E-posta', 'Sevkiyat', `Değer${currencyLabel(data.totals.valueCurrency)}`, 'İlk', 'Son'].map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
                <tbody>
                  {data.buyers.map((buyer) => {
                    const { flag, label } = countryInfo(buyer.country);
                    const rowCurrency = buyer.valueCurrency === data.totals?.valueCurrency ? buyer.valueCurrency : null;
                    return (
                      <tr key={JSON.stringify([buyer.name, buyer.country])}
                        onClick={() => setSelected(buyer)} className={style.buyerRow}>
                        <td data-label="Alıcı">
                          <button type="button" className={style.buyerButton}
                            onClick={(event) => { event.stopPropagation(); setSelected(buyer); }}>
                            <span className={style.avatar}><Building2 size={15} aria-hidden /></span>
                            <span>{buyer.name}</span>
                          </button>
                        </td>
                        <td data-label="Ülke"><strong>{flag && <span aria-hidden>{flag} </span>}{label}</strong></td>
                        <td data-label="Web">{buyer.contact?.domain || buyer.contact?.website || '—'}</td>
                        <td data-label="E-posta">{buyer.contact?.emails.length ? <Check size={16} aria-label="E-posta var" className={style.email} /> : '—'}</td>
                        <td data-label="Sevkiyat"><strong>{number.format(buyer.shipments)}</strong></td>
                        <td data-label={`Değer${currencyLabel(data.totals?.valueCurrency ?? null)}`}>{money(buyer.totalValue, rowCurrency)}</td>
                        <td data-label="İlk">{date(buyer.firstDate)}</td>
                        <td data-label="Son">{date(buyer.lastDate)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : <p className={style.empty} role="status">Bu unvanlar için alıcı kaydı bulunmadı.</p>}
          </section>

          <section className={`${style.panel} ${style.products}`} aria-labelledby="ayna-urunler">
            <h3 id="ayna-urunler">Kayıtlardaki ürünleriniz</h3>
            {data.products.length ? (
              <table className={style.productTable} aria-label="Kayıtlardaki ürünleriniz">
                <thead><tr><th scope="col">HS Code</th><th scope="col">Ürün</th><th scope="col">Sevkiyat</th></tr></thead>
                <tbody>{data.products.map((product) => (
                  <tr key={product.hsCode}><td>{product.hsCode}</td><td>{product.description || '—'}</td><td>{number.format(product.shipments)}</td></tr>
                ))}</tbody>
              </table>
            ) : <p className={style.empty}>Bu unvanlar için ürün kaydı bulunmadı.</p>}
          </section>
        </>
      )}

      {selected && <CustomsCompanyDrawer company={{ name: selected.name, country: selected.country, role: 'alici' }} onClose={() => setSelected(null)} />}
    </div>
  );
}
