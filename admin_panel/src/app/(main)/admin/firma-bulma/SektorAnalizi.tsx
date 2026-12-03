"use client";
import { Select as UiSelect, Input as UiInput, Button as UiButton, Table as UiTable } from "./ui/Controls";

import { useEffect, useMemo, useState } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, BarChart3, Building2, ChevronRight, Download, Info, Loader2, RefreshCw, Target, TrendingUp } from "./ui/icons";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { SidePanel } from "./ui/SidePanel";
import { useFirmaBulma, type SektorAnaliziSonucu, type SektorPazari } from "./firma-bulma-api";
import { countryDisplay, countryLabel, countryOptions } from "./countries";
import { MarketMap } from "./sector/MarketMap";
import { OpportunityMap } from "./sector/OpportunityMap";

const nf = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });
const compact = new Intl.NumberFormat("tr-TR", { notation: "compact", maximumFractionDigits: 1 });
const pressure = { high: "Yoğun", medium: "Orta", low: "Daha düşük" };
const formatDate = (value?: string | null) => value ? new Date(value).toLocaleDateString("tr-TR") : "—";

function Change({ market }: { market: SektorPazari }) {
  if (market.change === null) return <span className="text-sunplex-muted-content" title="Dönemler karşılaştırılabilir değil">Karşılaştırma yok</span>;
  return <span className={`inline-flex items-center gap-1 ${market.change >= 0 ? "text-sunplex-success-ink" : "text-sunplex-danger-ink"}`}>{market.change >= 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}%{nf.format(Math.abs(market.change))}</span>;
}

function readAnalysisSelection(): { hsCode?: string; origin?: string } {
  try { return JSON.parse(sessionStorage.getItem("paspas-sector-selection") || "{}"); }
  catch { return {}; }
}

export function SektorAnalizi({ onOpenProfile }: { onOpenProfile: () => void }) {
  const firmaBulma = useFirmaBulma();
  const [hs, setHs] = useState("");
  const [hsSuggestions, setHsSuggestions] = useState<Array<{ hsCode: string; description: string | null; recordCount: number }>>([]);
  const [profileMissing, setProfileMissing] = useState(false);
  const [origin, setOrigin] = useState("TURKEY");
  const [data, setData] = useState<SektorAnaliziSonucu | null>(null);
  const [selected, setSelected] = useState<SektorPazari | null>(null);
  const [filter, setFilter] = useState("all");
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(nextHs = hs, nextOrigin = origin) {
    const cleanHs = nextHs.replace(/\D/g, "").slice(0, 12);
    if (cleanHs.length < 6 || !nextOrigin) return;
    setBusy(true); setError(""); setSelected(null);
    try {
      const result = await firmaBulma.sektorAnalizi(cleanHs, nextOrigin);
      setData(result);
      try { sessionStorage.setItem("paspas-sector-selection", JSON.stringify({ hsCode: result.hsCode, origin: result.origin })); } catch {}
      setHs(result.hsCode);
      setOrigin(result.origin);
    } catch (reason) {
      setError((reason as Error).message || "Sektör analizi tamamlanamadı.");
    } finally { setBusy(false); }
  }

  useEffect(() => {
    let active = true;
    firmaBulma.profil().then(profile => {
      const last = readAnalysisSelection();
      if (!active) return;
      const initialHs = last.hsCode || profile.hsKodlari[0]?.replace(/\D/g, "") || "";
      const initialOrigin = last.origin || "TURKEY";
      setProfileMissing(profile.hsKodlari.length === 0);
      setHs(initialHs);
      setOrigin(initialOrigin);
      if (initialHs.length >= 6) void run(initialHs, initialOrigin);
    }).catch((reason) => active && setError((reason as Error).message));
    return () => { active = false; };
    // Firma profili yalnız ilk açılışta okunur.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const query = hs.replace(/\D/g, "");
    if (query.length < 3) { setHsSuggestions([]); return; }
    let active = true;
    const timer = setTimeout(() => {
      firmaBulma.hsAra(query).then((result) => {
        if (active) setHsSuggestions(result.items.filter((item) => /^\d{6,12}$/.test(item.hsCode)).slice(0, 12));
      }).catch(() => { if (active) setHsSuggestions([]); });
    }, 180);
    return () => { active = false; clearTimeout(timer); };
  }, [hs]);

  const markets = data?.markets ?? [];
  const eligible = markets.filter((market) => market.eligible);
  const opportunity = eligible.find((market) => !market.ownCurrent);
  const intense = eligible.find((market) => market.competition === "high");
  const visible = markets.filter((market) => filter === "existing" ? market.ownCurrent > 0 || market.declared : filter === "competition" ? market.competition === "high" && market.eligible : filter === "opportunity" ? market.eligible && market.ownCurrent === 0 : true);
  const missingTargets = data?.profile.targets.filter((code) => !markets.some((market) => market.countryCode === code && market.current > 0)) ?? [];
  const flows = selected ? (data?.flows ?? []).filter((flow) => flow.destinationCode === selected.countryCode || flow.destination === selected.country).slice(0, 6) : [];
  const trend = useMemo(() => {
    if (!data?.period) return [];
    return Array.from({ length: 24 }, (_, index) => {
      const cursor = new Date(`${data.period!.previousStart}T00:00:00Z`);
      cursor.setUTCMonth(cursor.getUTCMonth() + index);
      const month = cursor.toISOString().slice(0, 7);
      return { month, shipments: null as number | null, originShipments: null as number | null, ownShipments: null as number | null, ...data.monthly.find((item) => item.month === month) };
    });
  }, [data]);

  function exportCsv() {
    if (!data) return;
    const rows: Array<Array<string | number | null | undefined>> = [["Ülke", "HS Code", "Analiz menşei", "Dönem başlangıcı", "Dönem bitişi (hariç)", "Kayıt", "Önceki kayıt", "Alıcı", "İhracatçı", "Firma adı eşleşmesi", "Öncelik puanı"], ...markets.map((market) => [countryLabel(market.country), data.hsCode, countryLabel(data.origin), data.period?.start, data.period?.end, market.current, market.previous, market.buyers, market.exporters, market.ownCurrent, market.score])];
    const csv = "\ufeff" + rows.map((row) => row.map((value) => `"${String(value ?? "").replace(/^[=+@-]/, "'").replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a"); link.href = url; link.download = `sektor-${data.hsCode}-${data.origin}.csv`; link.click(); URL.revokeObjectURL(url);
  }

  return <div className="space-y-6">
    <section className="rounded-sunplex-panel border bg-sunplex-surface p-5 shadow-sunplex-card">
      <h2 className="flex items-center gap-2 font-black"><BarChart3 size={18} /> Sektör Analizi</h2>
      <p className="mt-1 text-sm text-sunplex-secondary">Ürününüzün ticaret hareketlerini, pazar fırsatlarını, rekabet yapısını ve yatırım ön incelemesini aynı dosyada görün.</p>
      <form onSubmit={(event) => { event.preventDefault(); void run(hs, origin); }} className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        <label className="text-xs font-black text-sunplex-secondary">Analiz menşei<UiSelect aria-label="Analiz menşei" value={origin} onChange={(event) => { setOrigin(event.target.value); setData(null); }} className="mt-1 block min-h-11 w-full rounded-sunplex-panel border bg-sunplex-surface px-3 text-sm sm:w-56">{countryOptions().map((country) => <option key={country.iso} value={country.value}>{country.label}</option>)}</UiSelect></label>
        <label className="text-xs font-black text-sunplex-secondary">Ürün HS Code<UiInput aria-label="Sektör analizi HS Code" list="sektor-hs-onerileri" value={hs} onChange={(event) => { setHs(event.target.value.replace(/\D/g, "").slice(0, 12)); setData(null); }} className="mt-1 block min-h-11 w-full rounded-sunplex-panel border px-3 text-sm sm:w-48" placeholder="6–12 haneli HS Code" inputMode="numeric" /><datalist id="sektor-hs-onerileri">{hsSuggestions.map((item) => <option key={item.hsCode} value={item.hsCode}>{item.description || "Ürün açıklaması yok"} · {nf.format(item.recordCount)} kayıt</option>)}</datalist></label>
        <UiButton type="submit" disabled={busy || hs.length < 6} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-sunplex-panel bg-sunplex-emphasis px-5 text-sm font-black text-sunplex-on-emphasis disabled:opacity-50">{busy ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}{busy ? "Analiz hazırlanıyor…" : data ? "Analizi yenile" : "Analizi başlat"}</UiButton>
        {data && !busy ? <UiButton type="button" onClick={exportCsv} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-sunplex-panel border bg-sunplex-surface px-4 text-sm font-black text-sunplex-secondary sm:ml-auto"><Download size={16} /> CSV indir</UiButton> : null}
      </form>
    </section>

    {!data && !busy && profileMissing ? <div className="rounded-sunplex-panel border border-sunplex-warning-line bg-sunplex-warning-soft p-5 text-sm leading-6 text-sunplex-warning-ink"><p className="font-black">Ürünlerinizde henüz HS Code kayıtlı değil.</p><p className="mt-1">Analiz için 6–12 haneli kodu yukarıya girin. İlk üç rakamı yazınca mevcut gümrük kodlarından öneriler görünür. Seçtiğiniz kod daha sonraki ziyaretler için saklanır.</p><UiButton type="button" onClick={onOpenProfile} className="mt-3 font-bold underline">Firma bulma profiline git</UiButton></div> : null}

    {error ? <div role="alert" className="rounded-sunplex-panel border border-sunplex-danger-line bg-sunplex-danger-soft p-4 text-sm font-bold text-sunplex-danger-ink">{error} <UiButton type="button" onClick={() => void run()} className="underline">Yeniden dene</UiButton></div> : null}
    {busy ? <div role="status" className="rounded-sunplex-panel border border-sunplex-info-line bg-sunplex-info-soft p-5 text-sm leading-6 text-sunplex-info-ink">Gümrük kayıtları dönem, ülke ve firma konumuna göre değerlendiriliyor. Büyük veri havuzunda ilk analiz biraz sürebilir.</div> : null}

    {data && !busy ? <>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-sunplex-muted-content"><span>HS6: {data.hsCode}</span><span>{formatDate(data.period?.start)} – {formatDate(data.period?.end)} (bitiş hariç)</span><span>Son analiz: {formatDate(data.computedAt)}</span><span>Analiz menşei: {countryDisplay(data.origin)}</span>{data.cache.hit ? <span>Kaydedilmiş analiz{data.cache.stale ? " · 24 saatten eski" : ""}</span> : null}</div>
      <section className="overflow-hidden rounded-sunplex-panel bg-sunplex-emphasis text-sunplex-on-emphasis" aria-label="Sektörel fırsat haritası"><div className="grid items-center lg:grid-cols-[.78fr_1.4fr]"><div className="p-7 sm:p-9"><h2 className="max-w-sm text-3xl font-black leading-tight tracking-tight sm:text-[36px]">Bir sonraki pazarınızı veriden seçin.</h2><p className="mt-5 text-sm leading-7 text-sunplex-muted-content">{opportunity ? <><b className="text-sunplex-live-ink">{countryLabel(opportunity.country)}</b>, incelenmeye değer pazarlarınız arasında. Son dönemde {nf.format(opportunity.buyers)} alıcı ve {nf.format(opportunity.current)} sevkiyat kaydı var; firmanız adına eşleşen satış görünmüyor.</> : "Mevcut satış izlerinizi, menşe ülkenizin ticaret bağlantılarını ve pazarların rekabet yapısını birlikte görün."}</p><div className="mt-7 flex gap-7"><MetricDark label="incelenebilir dış pazar" value={eligible.length} /><MetricDark label="firma adı eşleşmeli kayıt" value={markets.reduce((sum, market) => sum + market.ownCurrent, 0)} /></div></div><div className="pb-6 lg:py-6">{data.originCode ? <MarketMap origin={data.originCode} markets={eligible} onSelect={setSelected} /> : null}</div></div></section>
      {data.status === "empty" ? <p className="rounded-sunplex-panel border bg-sunplex-surface p-5 text-sm text-sunplex-secondary">Bu ürün ve dönemde analiz edilebilir pazar kaydı bulunamadı. Kayıt bulunmaması talebin olmadığı anlamına gelmez.</p> : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="min-w-0 rounded-sunplex-panel border bg-sunplex-surface p-5 sm:p-6"><h2 className="font-black text-sunplex-content">Sektörde hareket nerede?</h2><p className="mt-2 text-xs leading-5 text-sunplex-muted-content">Seçilen ürünün aylık sevkiyat kayıtları. Boş aylar veri boşluğudur.</p><div className="mt-6 h-[270px]"><ResponsiveContainer width="100%" height="100%"><AreaChart data={trend} margin={{ left: 0, right: 10, top: 10, bottom: 0 }}><defs><linearGradient id="sector-trend" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--ui-chart-1)" stopOpacity={0.18} /><stop offset="100%" stopColor="var(--ui-chart-1)" stopOpacity={0} /></linearGradient></defs><CartesianGrid strokeDasharray="3 4" vertical={false} stroke="var(--ui-line)" /><XAxis dataKey="month" tick={{ fontSize: 10, fill: "var(--ui-muted-content)" }} tickFormatter={(value) => String(value).slice(2)} minTickGap={25} axisLine={false} tickLine={false} /><YAxis tick={{ fontSize: 10, fill: "var(--ui-muted-content)" }} tickFormatter={(value) => compact.format(value)} width={42} axisLine={false} tickLine={false} /><Tooltip formatter={(value, name) => [nf.format(Number(value)), name]} contentStyle={{ borderRadius: "var(--radius-control)", border: "1px solid var(--ui-line)", fontSize: 12 }} /><Area type="monotone" dataKey="shipments" name="Tüm pazarlar" stroke="var(--ui-chart-1)" strokeWidth={2.5} fill="url(#sector-trend)" connectNulls={false} /><Area type="monotone" dataKey="originShipments" name="Analiz menşeinden" stroke="var(--ui-chart-6)" strokeWidth={2} fill="transparent" connectNulls={false} /></AreaChart></ResponsiveContainer></div><p className="mt-2 text-[11px] text-sunplex-muted-content"><span className="text-sunplex-info-ink">●</span> Tüm pazarlar <span className="ml-4 text-sunplex-live-ink">●</span> {countryLabel(data.origin)} menşeinden</p></section>
        <section className="min-w-0 rounded-sunplex-panel border bg-sunplex-surface p-5 sm:p-6"><h2 className="font-black text-sunplex-content">Dünyada fırsat ve rekabet</h2><p className="mt-2 text-xs leading-5 text-sunplex-muted-content">Ülkeler fırsat ve rekabet durumuna göre renklidir. Bir ülkeye tıklayarak inceleyin.</p><div className="mt-6 h-[270px]"><OpportunityMap markets={markets} origin={data.originCode} selected={selected} onSelect={setSelected} /></div><p className="mt-2 text-[11px] text-sunplex-muted-content"><span className="text-sunplex-live-ink">●</span> Fırsat <span className="ml-3 text-sunplex-info-ink">●</span> Menşe / satış izi <span className="ml-3 text-sunplex-warning-ink">●</span> Yoğun rekabet · Gri: veri yetersiz</p></section>
      </div>

      <div className="grid gap-4 md:grid-cols-3"><InsightCard icon={Target} title="Yeni pazar" headline={opportunity ? countryLabel(opportunity.country) : "Kanıt bekleniyor"} text={opportunity ? `${nf.format(opportunity.buyers)} kayıtlı alıcı. Firma adı eşleşmeli satışınız yok; ilk temas için inceleyin.` : "Yeterli kanıtla öne çıkan yeni bir pazar yok."} market={opportunity} onSelect={setSelected} /><InsightCard icon={TrendingUp} title="Mevcut konumunuz" headline={countryLabel(data.origin)} text={`${data.ownHistory ? `Aynanızda tüm ürün ve dönemlerde ${nf.format(data.ownHistory.shipments)} sevkiyat kaydı var.` : "Gümrük satış geçmişi konum bilginizden ayrı değerlendirilir."} Bu analizde seçili ürün ve dönemde ${nf.format(markets.reduce((sum, market) => sum + market.ownCurrent, 0))} firma adı eşleşmeli kayıt var.`} onSelect={setSelected} /><InsightCard icon={Building2} title="Rekabetin yoğun olduğu yer" headline={intense ? countryLabel(intense.country) : "Kanıt bekleniyor"} text={intense ? `${nf.format(intense.exporters)} ihracatçı, ${nf.format(intense.buyers)} alıcı. Fiyat kadar ürün farkı ve dağıtım kanalı da belirleyici olabilir.` : "Rekabeti karşılaştırmak için yeterli pazar kaydı yok."} market={intense} onSelect={setSelected} /></div>

      <section className="overflow-hidden rounded-sunplex-panel border bg-sunplex-surface"><div className="flex flex-wrap items-center justify-between gap-3 p-5 sm:p-6"><h2 className="font-black text-sunplex-content">Ülke fırsat sıralaması</h2><UiSelect aria-label="Pazar filtresi" value={filter} onChange={(event) => { setFilter(event.target.value); setShowAll(false); }} className="rounded-sunplex-control border px-3 py-2 text-xs font-bold text-sunplex-secondary"><option value="all">Tüm pazarlar</option><option value="opportunity">Yeni fırsatlar</option><option value="existing">Satış yaptığım / hedeflediğim</option><option value="competition">Yoğun rekabet</option></UiSelect></div><div className="overflow-x-auto"><UiTable className="w-full min-w-[900px] text-left"><thead className="border-y bg-sunplex-muted text-[10px] uppercase tracking-wide text-sunplex-muted-content"><tr>{["Ülke", "Kayıtlı talep", "Kayıt değişimi", "Rakip ihracatçı", "Kendi satış izi", "Öncelik", ""].map((title, index) => <th key={index} className="px-5 py-3 font-bold">{title}</th>)}</tr></thead><tbody>{(showAll ? visible : visible.slice(0, 10)).map((market) => <tr key={market.country} className="border-b text-xs hover:bg-sunplex-info-soft/40"><td className="px-5 py-4"><UiButton type="button" onClick={() => setSelected(market)} className="text-left font-bold text-sunplex-content">{countryDisplay(market.country)}<span className="mt-1 block text-[10px] font-medium text-sunplex-muted-content">{market.domestic ? "İç pazar" : market.targeted ? "Profilinizde hedef pazar" : market.strategy === "expand" ? "Mevcut satış eşleşmesi" : "Dış pazar"}</span></UiButton></td><td className="px-5 py-4 font-bold text-sunplex-content">{nf.format(market.current)}<span className="mt-1 block text-[10px] font-normal text-sunplex-muted-content">{nf.format(market.buyers)} alıcı</span></td><td className="px-5 py-4"><Change market={market} /></td><td className="px-5 py-4 font-semibold text-sunplex-content">{nf.format(market.exporters)}<span className={`mt-1 block text-[10px] font-normal ${market.competition === "high" ? "text-sunplex-warning-ink" : "text-sunplex-muted-content"}`}>{market.eligible ? market.concentration >= 0.7 ? "Tek ihracatçı baskın" : pressure[market.competition] : "Sınırlı kanıt"}</span></td><td className="px-5 py-4 font-semibold text-sunplex-content">{market.ownCurrent ? nf.format(market.ownCurrent) : "Eşleşme yok"}</td><td className="px-5 py-4"><span className={`rounded-sunplex-control px-2.5 py-1 font-bold ${market.score !== null ? "bg-sunplex-info-soft text-sunplex-info-ink" : "text-sunplex-muted-content"}`}>{market.score !== null ? `${market.score} / 100` : market.domestic ? "İç pazar" : "Veri yetersiz"}</span></td><td className="px-3 py-4"><UiButton type="button" onClick={() => setSelected(market)} aria-label={`${countryLabel(market.country)} detayları`} className="rounded-sunplex-control p-2 text-sunplex-info-ink hover:bg-sunplex-info-soft"><ChevronRight size={18} /></UiButton></td></tr>)}</tbody></UiTable></div>{!visible.length ? <p className="p-6 text-sm text-sunplex-muted-content">Bu filtreye uyan pazar yok.</p> : null}{visible.length > 10 ? <UiButton type="button" onClick={() => setShowAll((value) => !value)} className="w-full py-4 text-xs font-bold text-sunplex-info-ink">{showAll ? "İlk 10 pazarı göster" : `${visible.length} pazarın tamamını göster`}</UiButton> : null}</section>

      {missingTargets.length ? <div className="flex gap-3 rounded-sunplex-panel border border-sunplex-warning-line bg-sunplex-warning-soft p-4 text-xs leading-6 text-sunplex-warning-ink"><Info size={18} className="mt-1 shrink-0" /><p>Profilinizde hedeflenen {missingTargets.map(countryLabel).join(", ")} için bu dönemde ülke bazında kayıt bulunmuyor. Bu pazarlar düşük fırsat diye puanlanmadı; ek ticaret kaynaklarıyla araştırılmalı.</p></div> : null}

      <section className="space-y-4"><div><h2 className="text-lg font-black text-sunplex-content">Hangi ülkelerde yatırım ön incelemesi yapılabilir?</h2><p className="mt-2 text-sm leading-6 text-sunplex-muted-content">Önce pazar doğrulaması, ardından yerel varlık. Tekrar eden talep ve satış izinizden bir araştırma listesi.</p></div><div className="grid gap-4 lg:grid-cols-3">{data.investments.map((item, index) => <article key={item.country} className="flex flex-col overflow-hidden rounded-sunplex-panel border bg-sunplex-surface"><div className={`border-b p-5 ${index === 0 ? "bg-sunplex-live-soft" : index === 1 ? "bg-sunplex-info-soft" : "bg-sunplex-discovery-soft"}`}><p className="text-lg font-black text-sunplex-content">{countryDisplay(item.country)}</p><p className="mt-2 text-xs font-bold text-sunplex-info-ink">{item.mode === "sales-office" ? "Satış ofisi fizibilitesi" : "Distribütör ile pazar doğrulaması"}</p></div><div className="flex flex-1 flex-col p-5"><p className="text-xs leading-6 text-sunplex-secondary">{item.reason}</p>{item.indicators.some((indicator) => indicator.code === "GOV_WGI_PV_EST" && indicator.value < -1) ? <p className="mt-4 rounded-sunplex-control bg-sunplex-warning-soft p-3 text-xs leading-5 text-sunplex-warning-ink">İstikrar göstergesi zayıf. Güncel güvenlik, yaptırım ve tahsilat koşullarını doğrulayın.</p> : null}<h3 className="mt-5 text-xs font-bold text-sunplex-content">Ülkenin ekonomik zemini</h3>{item.indicators.length ? <dl className="mt-3 space-y-3">{item.indicators.map((indicator) => <div key={indicator.code} className="flex items-start justify-between gap-3 text-xs"><dt><a href={indicator.url} target="_blank" rel="noreferrer" className="text-sunplex-muted-content underline">{indicator.label} ↗</a><span className="mt-1 block text-[10px] text-sunplex-muted-content">Dünya Bankası · {indicator.year}</span></dt><dd className="whitespace-nowrap font-bold">{decimal.format(indicator.value)} {indicator.unit}</dd></div>)}</dl> : <p className="mt-3 text-xs text-sunplex-muted-content">Ülke göstergelerine şu anda erişilemiyor. Ticaret kanıtı ayrı gösteriliyor.</p>}<details className="mt-5 text-xs text-sunplex-secondary"><summary className="cursor-pointer font-bold text-sunplex-content">Karar öncesi doğrulanacaklar</summary><ul className="mt-3 list-disc space-y-2 pl-4 leading-5">{item.missing.map((value) => <li key={value}>{value}</li>)}</ul></details><UiButton type="button" onClick={() => setSelected(markets.find((market) => market.country === item.country) ?? null)} className="mt-6 flex items-center justify-between rounded-sunplex-panel border border-sunplex-info-line px-4 py-3 text-xs font-bold text-sunplex-info-ink">Pazar kanıtlarını incele<ArrowRight size={15} /></UiButton></div></article>)}</div>{!data.investments.length ? <p className="rounded-sunplex-panel border bg-sunplex-surface p-5 text-sm text-sunplex-muted-content">Düzenli talep ve alıcı çeşitliliği koşullarını karşılayan ülke henüz yok. Mevcut veriden yatırım ülkesi önerisi üretilmedi.</p> : null}</section>

      <details className="rounded-sunplex-panel border bg-sunplex-surface p-5 text-xs leading-6 text-sunplex-muted-content"><summary className="cursor-pointer font-bold text-sunplex-content">Veri kapsamı, hesaplama ve kaynaklar</summary><p className="mt-4">{nf.format(data.coverage.records)} dönem kaydı; {nf.format(data.coverage.unknownDestination)} kayıtta varış ülkesi çözümlenemedi, {nf.format(data.coverage.domesticRecords)} aynı ülke kaydı dış ticaret karşılaştırmasından çıkarıldı. Menşei bilinmeyen: {nf.format(data.coverage.unknownOrigin)}.</p><p className="mt-3">Öncelik: %35 kayıtlı talep + %20 alıcı çeşitliliği + %20 daha düşük ihracatçı/alıcı yoğunluğu + %15 karşılaştırılabilir kayıt hareketi + %10 menşe ülkenizin pazardaki varlığı. En az 20 kayıt, 3 alıcı, 3 aktif ay ve kayıtların en az yarısında tanımlı ihracatçı gerekir; iç pazar puanlanmaz. Tek ihracatçı payı %70 ve üzerindeyse yoğun rekabet işareti verilir. Bu puan ticari başarı olasılığı değildir.</p><ul className="mt-3 list-disc space-y-2 pl-4">{data.notes.map((note) => <li key={note}>{note}</li>)}</ul><p className="mt-3">Gümrük: mevcut ortak veri havuzu · Ülke göstergeleri: <a href="https://data.worldbank.org/" target="_blank" rel="noreferrer" className="underline">Dünya Bankası</a> · Ek araştırma: <a href="https://data.wto.org/en/dataset/commerchandise" target="_blank" rel="noreferrer" className="underline">WTO</a> · Harita: <a href="https://www.naturalearthdata.com/about/terms-of-use/" target="_blank" rel="noreferrer" className="underline">Natural Earth</a>.</p></details>
    </> : null}

    <SidePanel open={Boolean(selected)} title={selected ? `${countryDisplay(selected.country)} · Pazar dosyası` : ""} description={`HS Code ${data?.hsCode ?? hs} · ${formatDate(data?.period?.start)} – ${formatDate(data?.period?.end)} (bitiş hariç)`} onClose={() => setSelected(null)}>{selected ? <div className="space-y-6 p-5 sm:p-7"><div className="grid grid-cols-2 gap-3"><Metric label="Kayıtlı sevkiyat" value={selected.current} /><Metric label="Alıcı" value={selected.buyers} /><Metric label="Rakip ihracatçı" value={selected.exporters} /><Metric label="Firma adı eşleşmesi" value={selected.ownCurrent} /></div><div><h3 className="font-black text-sunplex-content">Konumunuz ne söylüyor?</h3><p className="mt-3 text-sm leading-7 text-sunplex-secondary">{selected.ownCurrent ? `Firmanızla eşleşen ${nf.format(selected.ownCurrent)} kayıt var. Mevcut alıcı ilişkilerini büyütme ve ürün çeşitlendirme için inceleyin.` : "Bu ürün ve dönemde firmanızla eşleşen satış görünmüyor. Alıcı doğrulaması ve ilk temas için araştırılabilir."} {countryLabel(data?.origin)} menşeinden {nf.format(selected.originCurrent)} kayıt var.</p></div><div className="rounded-sunplex-panel border p-4 text-sm leading-7 text-sunplex-secondary"><p><b>Kayıt hareketi:</b> <Change market={selected} /></p><p>Önceki dönem {nf.format(selected.previous)}, güncel dönem {nf.format(selected.current)} kayıt. Aktif ay: {selected.previousMonths} → {selected.activeMonths}.</p><p><b>Yoğunlaşma:</b> tanımlı ihracatçı kayıtlarının %{nf.format(Math.round(selected.concentration * 100))} kadarı en büyük ihracatçıya ait.</p><p><b>Rekabet:</b> alıcı başına {selected.density.toFixed(2)} ihracatçı; {selected.eligible ? pressure[selected.competition].toLocaleLowerCase("tr") : "kanıt sınırlı"}.</p></div><div><h3 className="font-black text-sunplex-content">Bu pazara akış nereden geliyor?</h3><p className="mt-1 text-xs text-sunplex-muted-content">Ürünün en büyük 80 ülke akışı içindeki kayıtlar.</p><div className="mt-4 space-y-3">{flows.map((flow) => <div key={`${flow.origin}-${flow.destination}`} className="flex items-center gap-3 text-xs"><span className="w-28 shrink-0 font-bold text-sunplex-secondary">{countryDisplay(flow.origin)}</span><div className="h-2 flex-1 overflow-hidden rounded-full bg-sunplex-muted"><div className="h-full rounded-full bg-sunplex-info" style={{ width: `${(flow.shipments / Math.max(1, ...flows.map((item) => item.shipments))) * 100}%` }} /></div><span className="w-16 text-right font-bold">{nf.format(flow.shipments)}</span></div>)}{!flows.length ? <p className="text-sm text-sunplex-muted-content">Ülke akışı için yeterli kayıt yok.</p> : null}</div></div><div className="rounded-sunplex-panel bg-sunplex-info-soft p-5"><h3 className="font-bold text-sunplex-info-ink">İlk adım</h3><p className="mt-2 text-sm leading-7 text-sunplex-info-ink">{selected.competition === "high" ? "Rakiplerin ürün ve müşteri kırılımını inceleyin; dağıtıcı veya ürün farklılaştırmasıyla giriş planını test edin." : "Potansiyel alıcıları doğrulayın, ürün uyumunu ve teslim maliyetini görüşün; ardından küçük bir pazar testi planlayın."}</p></div></div> : null}</SidePanel>
  </div>;
}

function Metric({ label, value }: { label: string; value: number }) { return <div className="rounded-sunplex-panel bg-sunplex-muted p-4"><p className="text-2xl font-black text-sunplex-content">{nf.format(value)}</p><p className="mt-1 text-xs text-sunplex-muted-content">{label}</p></div>; }
function MetricDark({ label, value }: { label: string; value: number }) { return <div><p className="text-2xl font-black">{nf.format(value)}</p><p className="mt-1 text-xs text-sunplex-muted-content">{label}</p></div>; }
function InsightCard({ icon: Icon, title, headline, text, market, onSelect }: { icon: typeof Target; title: string; headline: string; text: string; market?: SektorPazari; onSelect: (market: SektorPazari) => void }) { return <article className="rounded-sunplex-panel border bg-sunplex-surface p-5"><Icon size={20} className="text-sunplex-info-ink" /><h3 className="mt-4 text-xs font-bold text-sunplex-muted-content">{title}</h3><p className="mt-1 text-lg font-black text-sunplex-content">{headline}</p><p className="mt-3 text-xs leading-6 text-sunplex-secondary">{text}</p>{market ? <UiButton type="button" onClick={() => onSelect(market)} className="mt-3 inline-flex items-center gap-2 text-xs font-bold text-sunplex-info-ink">Pazarı incele<ArrowRight size={14} /></UiButton> : null}</article>; }
