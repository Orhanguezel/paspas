'use client';
import { FormField as UiFormField, Input as UiInput, Button as UiButton, Select as UiSelect, SectionPanel as UiSectionPanel, Table as UiTable } from "./ui/Controls";

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Filter, Loader2, RefreshCw, RotateCcw, Search } from './ui/icons';
import {
  useFirmaBulma,
  RADAR_TRADE_FILTER_KEYS,
  type RadarTradeFilters,
  type RadarTradeResponse,
  type RadarTradeResult,
  type FirmaGtipKaynaklari,
} from './firma-bulma-api';
import { RadarOneriInput } from './RadarOneriInput';
import { RadarFirmaDetayDrawer } from './RadarFirmaDetayDrawer';
import Link from 'next/link';

const nf = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 });
const EMPTY_FILTERS = (): RadarTradeFilters => Object.fromEntries(RADAR_TRADE_FILTER_KEYS.map((key) => [key, ''])) as RadarTradeFilters;
const COUNTRY: Record<string, [string, string]> = {
  USA: ['🇺🇸','ABD'], 'UNITED STATES': ['🇺🇸','ABD'], US: ['🇺🇸','ABD'],
  CHINA: ['🇨🇳','Çin'], CN: ['🇨🇳','Çin'], TURKEY: ['🇹🇷','Türkiye'], TURKIYE: ['🇹🇷','Türkiye'], TR: ['🇹🇷','Türkiye'],
  RUSSIA: ['🇷🇺','Rusya'], RU: ['🇷🇺','Rusya'], UKRAINE: ['🇺🇦','Ukrayna'], UA: ['🇺🇦','Ukrayna'],
  GERMANY: ['🇩🇪','Almanya'], DE: ['🇩🇪','Almanya'], ITALY: ['🇮🇹','İtalya'], IT: ['🇮🇹','İtalya'],
  FRANCE: ['🇫🇷','Fransa'], FR: ['🇫🇷','Fransa'], SPAIN: ['🇪🇸','İspanya'], ES: ['🇪🇸','İspanya'],
  INDIA: ['🇮🇳','Hindistan'], IN: ['🇮🇳','Hindistan'], 'UNITED KINGDOM': ['🇬🇧','Birleşik Krallık'], GB: ['🇬🇧','Birleşik Krallık'],
};
function country(value?: string | null) { if (!value) return '—'; const hit = COUNTRY[value.trim().toUpperCase()]; return hit ? `${hit[0]} ${hit[1]}` : value; }
function tradeNumber(value?: number | null) { return value == null || !Number.isFinite(value) ? '—' : nf.format(value); }
function tradeDate(value?: string | null, period?: string | null) { if (value && /^\d{4}-\d{2}-\d{2}/.test(value)) { const [y,m,d] = value.slice(0,10).split('-'); return `${d}.${m}.${y}`; } return period || '—'; }

export function RadarTradeWorkspace() {
  const firmaBulma = useFirmaBulma();
  const [query, setQuery] = useState('');
  const [productCodes, setProductCodes] = useState<Array<{ code: string; products: string[]; ownShipments: number; observedCodes: string[]; descriptions: string[] }>>([]);
  const [observedCodes, setObservedCodes] = useState<FirmaGtipKaynaklari['observed']>([]);
  const [productQuery, setProductQuery] = useState('');
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [completedQuery, setCompletedQuery] = useState('');
  const [filters, setFilters] = useState<RadarTradeFilters>(EMPTY_FILTERS);
  const [result, setResult] = useState<RadarTradeResponse | null>(null);
  const [selected, setSelected] = useState<RadarTradeResult | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    firmaBulma.gtipKaynaklari().then((sources) => {
      if (!active) return;
      setProductCodes(sources.codes.map((item) => ({ code: item.code, products: item.productNames, ownShipments: item.ownShipments, observedCodes: item.observedCodes, descriptions: item.descriptions })));
      setObservedCodes(sources.observed ?? []);
    }).catch((reason) => setError(reason instanceof Error ? reason.message : 'Ürün GTİP’leri yüklenemedi.'));
    return () => { active = false; };
  }, []);

  const search = useCallback(async (value: string, offset = 0, role: 'all'|'alici'|'tedarikci' = 'all', criteria = filters, codes = selectedCodes) => {
    const clean = (codes[0] || value).trim();
    if (/^[\d.\s]+$/.test(clean) ? clean.replace(/\D/g, '').length < 6 : clean.length < 3) { setError('HS Code için en az 6 hane, firma adı için en az 3 karakter girin.'); return; }
    controller.current?.abort(); const current = new AbortController(); controller.current = current;
    setSearching(true); setError(''); setSelected(null);
    try {
      const response = await firmaBulma.ticaretAra(clean, offset, role, criteria, current.signal, codes);
      if (!current.signal.aborted) { setResult(response); setCompletedQuery(clean); setFilters(response.filters ?? criteria); setSavedAt(new Date().toISOString()); }
    } catch (reason) { if (!current.signal.aborted) setError(reason instanceof Error ? reason.message : 'Arama yapılamadı.'); }
    finally { if (!current.signal.aborted) setSearching(false); }
  }, [filters, firmaBulma, selectedCodes]);
  useEffect(() => () => controller.current?.abort(), []);
  const submit = (event: FormEvent) => { event.preventDefault(); void search(query, 0, result?.role ?? 'all'); };
  function toggleCode(code: string) {
    setSelectedCodes((current) => {
      if (current.includes(code)) return current.filter((item) => item !== code);
      const family = code.slice(0, 6);
      const withoutOverlap = current.filter((item) => !(item.slice(0, 6) === family && (item.length === 6 || code.length === 6)));
      if (withoutOverlap.length >= 20) { setError('Bir aramada en fazla 20 GTİP seçebilirsiniz.'); return current; }
      setError('');
      return [...withoutOverlap, code];
    });
    setQuery('');
  }

  return <div className="space-y-5">
    <section className="rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface p-5 shadow-sunplex-card">
      <h2 className="text-lg font-black text-sunplex-content">Hızlı arama</h2>
      <p className="mt-1 text-sm text-sunplex-muted-content">Firma adını veya GTİP kodunu arayın. Kurulumdaki ürün kodlarını seçerek birlikte tarayabilirsiniz.</p>
      <div className="mt-4 rounded-sunplex-panel border border-sunplex-line bg-sunplex-muted p-4"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-bold text-sunplex-content">Ürün ve satış GTİP’leri {selectedCodes.length ? `· ${selectedCodes.length} seçili` : ''}</span><Link href="/admin/firma-kurulumu#urunler" className="text-xs font-bold text-sunplex-info-ink hover:underline">Firma kurulumunda kaynakları gör</Link></div>{productCodes.length ? <><label className="mt-3 block"><span className="sr-only">GTİP için ürün ara</span><UiInput value={productQuery} onChange={(event) => setProductQuery(event.target.value)} placeholder="Ürün adı, GTİP veya stok grubuyla ara" className="h-10 w-full rounded-sunplex-control border border-sunplex-line bg-sunplex-surface px-3 text-sm outline-none focus:border-sunplex-info" /></label><div className="mt-3 flex flex-wrap gap-2">{productCodes.filter(({ code, products, observedCodes, descriptions }) => { const q = productQuery.trim().toLocaleLowerCase('tr'); return !q || code.includes(q) || [...products, ...observedCodes, ...descriptions].some((name) => name.toLocaleLowerCase('tr').includes(q)); }).map(({ code, products, ownShipments, observedCodes, descriptions }) => <label key={code} title={[...observedCodes, ...products.slice(0, 5)].join(', ')} className={`inline-flex cursor-pointer items-center gap-2 rounded-sunplex-control border px-3 py-2 text-xs font-bold ${selectedCodes.includes(code) ? 'border-sunplex-info-line bg-sunplex-info-soft text-sunplex-info-ink' : 'border-sunplex-line bg-sunplex-surface text-sunplex-secondary'}`}><UiInput type="checkbox" checked={selectedCodes.includes(code)} onChange={() => toggleCode(code)}/>{code}<span className="max-w-[170px] truncate font-medium text-sunplex-muted-content">{products[0] || descriptions[0] || 'Satış kaydı'}{products.length > 1 ? ` +${products.length - 1}` : ''}{ownShipments ? ` · ${ownShipments} sevkiyat` : ''}</span></label>)}</div></> : <p className="mt-2 text-xs text-sunplex-muted-content">Ürün kartı veya firma satış kaydı için GTİP bulunamadı. Firma kurulumunu kontrol edin veya aşağıya bir kod yazın.</p>}</div>
      {observedCodes.length ? <div className="mt-3 rounded-sunplex-panel border border-sunplex-info-line bg-sunplex-info-soft/40 p-4"><p className="text-sm font-bold text-sunplex-content">Satış kayıtlarındaki özgün HS kodları</p><p className="mt-1 text-xs text-sunplex-secondary">Bu kodlar kendi sevkiyatlarınızda görülmüş alt kodlardır. Üstteki 6 haneli aile seçimi tüm alt kodları kapsar.</p><div className="mt-3 flex flex-wrap gap-2">{observedCodes.filter((row) => /^\d{6,12}$/.test(row.hsCode)).map((row) => <label key={row.hsCode} title={row.description ?? ''} className={`inline-flex cursor-pointer items-center gap-2 rounded-sunplex-control border px-3 py-2 text-xs font-bold ${selectedCodes.includes(row.hsCode) ? 'border-sunplex-info-line bg-sunplex-surface text-sunplex-info-ink' : 'border-sunplex-line bg-sunplex-surface text-sunplex-secondary'}`}><UiInput type="checkbox" checked={selectedCodes.includes(row.hsCode)} onChange={() => toggleCode(row.hsCode)}/>{row.hsCode}<span className="font-medium text-sunplex-muted-content">{row.shipments} sevkiyat</span></label>)}</div></div> : null}
      <form onSubmit={submit} role="search" className="mt-5 flex flex-col gap-3 sm:flex-row"><div className="min-w-0 flex-1"><RadarOneriInput value={query} onChange={(value) => { controller.current?.abort(); setQuery(value); setSelectedCodes([]); setSelected(null); setError(''); setSearching(false); }} /></div><UiButton type="submit" disabled={searching || (!query.trim() && !selectedCodes.length)} className="relative z-10 inline-flex h-14 shrink-0 scroll-mb-24 items-center justify-center gap-2 rounded-sunplex-panel bg-sunplex-action px-6 text-sm font-black text-sunplex-on-action disabled:opacity-50">{searching ? <Loader2 size={18} className="animate-spin"/> : <Search size={18}/>} {searching ? 'Aranıyor…' : 'Hızlı ara'}</UiButton></form>
      <div className="mt-3 text-xs text-sunplex-muted-content">GTİP: en az 6 hane · Firma: en az 3 karakter</div>
    </section>

    <TradeFilters value={filters} result={result} disabled={searching || (!query.trim() && !selectedCodes.length)} onChange={setFilters} onApply={() => void search(query, 0, result?.role ?? 'all')} onReset={() => { const empty=EMPTY_FILTERS(); setFilters(empty); void search(query,0,result?.role??'all',empty); }}/>
    {error ? <p role="alert" className="rounded-sunplex-panel bg-sunplex-danger-soft p-4 text-sm font-bold text-sunplex-danger-ink">{error}</p> : null}
    {searching ? <p role="status" className="flex items-center gap-2 text-sm font-bold text-sunplex-muted-content"><Loader2 size={16} className="animate-spin"/> Gümrük kayıtlarında aranıyor…</p> : null}
    {result ? <TradeResults result={result} savedAt={savedAt} searching={searching} onRefresh={() => void search(completedQuery,result.offset??0,result.role??'all',result.filters??filters)} onRole={(role) => void search(completedQuery,0,role,result.filters??filters)} onSelect={setSelected}/> : null}
    {result && ((result.offset??0)>0 || result.nextOffset != null) ? <nav className="flex items-center justify-between"><UiButton disabled={searching || !result.offset} onClick={() => void search(completedQuery,Math.max(0,(result.offset??0)-result.sinir),result.role??'all',result.filters??filters)} className="rounded-sunplex-panel border bg-sunplex-surface px-4 py-2 text-sm font-bold disabled:opacity-40">Önceki sayfa</UiButton><span className="text-sm text-sunplex-muted-content">Sayfa {Math.floor((result.offset??0)/result.sinir)+1}</span><UiButton disabled={searching || result.nextOffset==null} onClick={() => result.nextOffset!=null && void search(completedQuery,result.nextOffset,result.role??'all',result.filters??filters)} className="rounded-sunplex-panel border bg-sunplex-surface px-4 py-2 text-sm font-bold disabled:opacity-40">Sonraki sayfa</UiButton></nav> : null}
    {selected ? <RadarFirmaDetayDrawer company={selected} onClose={() => setSelected(null)}/> : null}
  </div>;
}

function TradeFilters({ value, result, disabled, onChange, onApply, onReset }: { value:RadarTradeFilters; result:RadarTradeResponse|null; disabled:boolean; onChange:(v:RadarTradeFilters)=>void; onApply:()=>void; onReset:()=>void }) {
  const input='h-9 w-full rounded-sunplex-control border border-sunplex-line bg-sunplex-surface px-2.5 text-xs font-medium outline-none focus:border-sunplex-action disabled:opacity-50';
  const label='grid min-w-0 gap-1.5 text-[10px] font-bold uppercase tracking-wide text-sunplex-secondary';
  const set=(key:keyof RadarTradeFilters,v:string)=>onChange({...value,[key]:v});
  const field=(key:keyof RadarTradeFilters,title:string,type='text',placeholder='')=><UiFormField label={title} className={label}><UiInput aria-label={title} type={type} step={type==='number'?'any':undefined} min={type==='number'?'0':undefined} placeholder={placeholder} value={value[key]} onChange={(e)=>set(key,e.target.value)} disabled={disabled} className={input}/></UiFormField>;
  const select=(key:'origin'|'destination',title:string,items:string[])=><UiFormField label={title} className={label}><UiSelect aria-label={title} value={value[key]} onChange={(e)=>set(key,e.target.value)} disabled={disabled} className={input}><option value="">Tüm ülkeler</option><option value="__unknown__">Belirtilmemiş</option>{[...new Set(items)].map((item)=><option key={item} value={item}>{country(item)}</option>)}</UiSelect></UiFormField>;
  return <form aria-label="Sevkiyat filtreleri" onSubmit={(e)=>{e.preventDefault();onApply();}} className="rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface p-4 shadow-sunplex-card"><div className="mb-3 flex items-center gap-2 text-xs font-black"><Filter size={15}/>Sevkiyat filtreleri</div><div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
    <label className={label}>HS Code<UiInput aria-label="HS Code" list="radar-hs-options" inputMode="numeric" placeholder="Tüm alt HS kodları" value={value.hsCode} onChange={(e)=>set('hsCode',e.target.value.replace(/\D/g,'').slice(0,12))} disabled={disabled} className={input}/><datalist id="radar-hs-options">{result?.facets?.hsCodes.map((item)=><option key={item.code} value={item.code}>{item.description??item.sector??''} · {nf.format(item.count)} kayıt</option>)}</datalist></label>
    {field('exporter','İhracatçı firma','text','Firma adı içerir')}{field('buyer','Alıcı firma','text','Firma adı içerir')}{select('origin','Çıkış / menşe ülkesi',result?.facets?.origins??[])}{select('destination','Varış ülkesi',result?.facets?.destinations??[])}{field('dateFrom','Başlangıç tarihi','date')}{field('dateTo','Bitiş tarihi','date')}{field('quantityMin','En az miktar','number')}{field('quantityMax','En çok miktar','number')}{field('quantityUnit','Miktar birimi','text','Tümü · örn. kg, pcs')}{field('weightMin','En az net kg','number')}{field('weightMax','En çok net kg','number')}
    <div className="flex items-end gap-2"><UiButton type="submit" disabled={disabled} className="h-9 flex-1 rounded-sunplex-control bg-sunplex-action text-xs font-bold text-sunplex-on-action disabled:opacity-50">Filtrele</UiButton><UiButton type="button" aria-label="Filtreleri temizle" onClick={onReset} disabled={disabled} className="grid h-9 w-9 place-items-center rounded-sunplex-control border border-sunplex-line"><RotateCcw size={15}/></UiButton></div>
  </div><p className="mt-3 text-[11px] text-sunplex-muted-content">HS Code, ürünleri uluslararası ticarette sınıflandıran Harmonized System kodudur. Aramadaki 6 haneli kodun devamını yazarak alt kodları ve ürün adlarını süzebilirsiniz.</p></form>;
}

function TradeResults({result,savedAt,searching,onRefresh,onRole,onSelect}:{result:RadarTradeResponse;savedAt:string|null;searching:boolean;onRefresh:()=>void;onRole:(v:'all'|'alici'|'tedarikci')=>void;onSelect:(v:RadarTradeResult)=>void}) {
  const role=result.role??'all'; const rows=result.sonuclar;
  const rolAciklamasi = {
    all: 'Alıcı, ürünü alan; satıcı, ürünü satan firmadır. Aynı firma farklı işlemlerde iki rolde de yer alabilir. Her firmanın filtrelerle eşleşen son kaynak kaydı gösterilir.',
    alici: 'Bu ürünü ithal eden firmalar — müşteri adaylarınız. İhracatçı ve menşe alanları yalnız kaynak kayıtta bulunduğunda gösterilir.',
    tedarikci: 'Bu ürünü ihraç eden satıcı firmalar — rakipleriniz veya tedarik kaynağınız. Alıcı sütunu son eşleşen kayıtta kime sattığını gösterir.',
  }[role];
  const sayacBasligi = role==='alici'?'Alıcının sevkiyat kaydı':role==='tedarikci'?'Satıcının sevkiyat kaydı':'Firmanın sevkiyat kaydı';
  return <section className="space-y-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-sm font-black">“{result.sorgu}” için sonuçlar</h2><p className="mt-1 text-xs text-sunplex-muted-content">{nf.format(result.total??result.summary?.total??rows.length)} firma bulundu · {savedAt?`Son arama: ${new Date(savedAt).toLocaleString('tr-TR')}`:'Gümrük kayıtları'}</p></div><UiButton onClick={onRefresh} disabled={searching} className="inline-flex items-center gap-2 rounded-sunplex-panel border bg-sunplex-surface px-4 py-2 text-xs font-bold"><RefreshCw size={14}/>Sonuçları yenile</UiButton></div>
    {result.destinationCoverage?.unknownRecords ? <p className="text-xs text-sunplex-secondary">Aramayla eşleşen {nf.format(result.destinationCoverage.totalRecords)} kaydın {nf.format(result.destinationCoverage.knownRecords)} tanesinde varış ülkesi biliniyor; {nf.format(result.destinationCoverage.unknownRecords)} tanesinde belirtilmemiş.</p> : null}
    <div className="flex gap-2">{([['all','Tümü',undefined],['alici','Alıcılar',result.summary?.buyers],['tedarikci','Satıcılar',result.summary?.suppliers]] as const).map(([key,title,count])=><UiButton key={key} onClick={()=>onRole(key)} aria-pressed={role===key} className={`rounded-sunplex-panel px-4 py-2 text-xs font-black ${role===key?'bg-sunplex-emphasis text-sunplex-on-emphasis':'border bg-sunplex-surface text-sunplex-secondary'}`}>{title}{count!=null?` (${nf.format(count)})`:''}</UiButton>)}</div>
    <p className="text-xs leading-5 text-sunplex-secondary">{rolAciklamasi}</p>
    <UiSectionPanel className="overflow-x-auto rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface"><UiTable className="w-full min-w-[1400px] border-collapse text-left text-xs"><thead className="bg-sunplex-muted"><tr>{['#','Satıcı firma (ihracatçı) →','Çıkış / menşe ülkesi','Alıcı firma','Varış ülkesi','HS Code','Sevkiyat miktarı','Birim','Net ağırlık (kg)','Son sevkiyat tarihi',sayacBasligi].map((h)=><th key={h} scope="col" className="border-b border-r border-sunplex-line px-3 py-3 text-[10px] font-bold uppercase last:border-r-0">{h}</th>)}</tr></thead><tbody>{rows.map((row,index)=>{const s=row.lastShipment;const cell='border-b border-r border-sunplex-line px-3 py-2 last:border-r-0';const company=(r:'alici'|'tedarikci',name?:string|null,c?:string|null)=>name?<UiButton onClick={()=>onSelect(r===row.rol?row:{...row,rol:r,ad:name,ulke:c??null})} className={`min-w-[210px] text-left hover:text-sunplex-action-ink hover:underline ${row.rol===r?'font-extrabold':'font-medium'}`}>{name}</UiButton>:<span className="text-sunplex-muted-content">Kaynakta belirtilmemiş</span>;return <tr key={`${row.rol}-${row.ad}-${row.ulke}-${index}`} className="odd:bg-sunplex-surface even:bg-sunplex-muted/60 hover:bg-sunplex-action-soft/50"><td className={cell}>{(result.offset??0)+index+1}</td><td className={`${cell}${row.rol==='tedarikci'?' bg-sunplex-action-soft shadow-sunplex-card':''}`}>{company('tedarikci',s?.exporter??(row.rol==='tedarikci'?row.ad:null),s?.originCountry)}</td><td className={cell} title={s?.departureCountry?`Yükleme limanı: ${s.loadingPort||'—'}. Menşe: ${country(s.originCountry)}`:undefined}>{s?.departureCountry||s?.originCountry?country(s?.departureCountry||s?.originCountry):<span className="text-sunplex-muted-content">Kaynakta belirtilmemiş</span>}{s?.departureCountry?<span className="mt-1 block text-[10px] text-sunplex-muted-content">Yükleme ülkesi</span>:null}</td><td className={`${cell}${row.rol==='alici'?' bg-sunplex-action-soft shadow-sunplex-card':''}`}>{company('alici',s?.buyer??(row.rol==='alici'?row.ad:null),s?.buyerCountry)}</td><td className={cell}>{s?.buyerCountry?country(s.buyerCountry):'Other'}</td><td className={cell}>{s?.hsCode??'—'}</td><td className={`${cell} text-right`}>{tradeNumber(s?.quantity)}</td><td className={cell}>{s?.quantityUnit??'—'}</td><td className={`${cell} text-right`}>{tradeNumber(s?.netWeight)}</td><td className={cell}>{tradeDate(s?.date,s?.period)}</td><td className={`${cell} text-right font-bold`}>{nf.format(row.sevkiyat)}</td></tr>;})}</tbody></UiTable>{!rows.length?<p className="p-6 text-sm text-sunplex-muted-content">Bu arama ve filtrelerle eşleşen firma bulunamadı.</p>:null}</UiSectionPanel>
    <p className="text-xs leading-5 text-sunplex-muted-content">Her satır bir firmadır; işaretli sütun o firmanın alıcı mı satıcı mı olduğunu gösterir. Sevkiyat alanları filtrelerle eşleşen son kaynak kayda aittir. Yükleme ülkesi çıkış limanının ülkesidir; ürünün menşei veya firmanın merkezi olmayabilir. Yükleme bilgisi yoksa kayıttaki menşe gösterilir.</p>
  </section>;
}
