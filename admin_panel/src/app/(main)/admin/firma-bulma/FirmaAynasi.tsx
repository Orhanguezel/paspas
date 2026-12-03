"use client";
import { Button as UiButton, Input as UiInput, Table as UiTable, SectionPanel as UiSectionPanel } from "./ui/Controls";

import { useEffect, useState } from "react";
import { Check, Loader2, Plus, Search, X } from "./ui/icons";
import { useFirmaBulma, type FirmaAynasiSonucu } from "./firma-bulma-api";
import { CompanyAvatar } from "./CompanyAvatar";
import { countryFlag, countryLabel } from "./countries";
import { RadarFirmaDetayDrawer } from "./RadarFirmaDetayDrawer";
const nf = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 });
const date = (v?: string | null) =>
  v ? new Date(v).toLocaleDateString("tr-TR") : "—";
export function FirmaAynasi() {
  const firmaBulma = useFirmaBulma();
  const [aliases, setAliases] = useState<string[]>([]),
    [input, setInput] = useState(""),
    [data, setData] = useState<FirmaAynasiSonucu | null>(null),
    [selected, setSelected] = useState<
      FirmaAynasiSonucu["buyers"][number] | null
    >(null),
    [busy, setBusy] = useState(true),
    [error, setError] = useState("");
  useEffect(() => {
    firmaBulma.aynaIz()
      .then(result => { setAliases(result.names); setData(result); })
      .catch((e) => setError((e as Error).message))
      .finally(() => setBusy(false));
  }, [firmaBulma]);
  async function scan() {
    setBusy(true);
    setError("");
    try {
      const result = await firmaBulma.aynaTara(aliases);
      setAliases(result.names);
      setData(result);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function add() {
    const v = input.trim();
    if (v && !aliases.includes(v)) setAliases([...aliases, v].slice(0, 10));
    setInput("");
  }
  return (
    <div className="space-y-5">
      <section className="rounded-sunplex-panel border bg-sunplex-surface p-5 shadow-sunplex-card">
        <h2 className="font-black">Firma Aynası</h2>
        <p className="mt-1 text-sm text-sunplex-secondary">
          Kendi firmanızın gümrük kayıtlarındaki gerçek ihracat izini,
          alıcılarını ve ürünlerini gösterir.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {aliases.map((a) => (
            <span
              key={a}
              className="inline-flex items-center gap-1 rounded-sunplex-control bg-sunplex-muted px-3 py-2 text-xs font-black"
            >
              {a}
              <UiButton
                aria-label={`${a} adını kaldır`}
                onClick={() => setAliases(aliases.filter((x) => x !== a))}
              >
                <X size={13} />
              </UiButton>
            </span>
          ))}
          <UiInput
            aria-label="Diğer firma yazımı"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") add();
            }}
            placeholder="Diğer firma yazımı"
            className="min-h-10 rounded-sunplex-control border px-3 text-xs font-bold"
          />
          <UiButton
            type="button" aria-label="Firma unvanı ekle"
            onClick={add}
            className="rounded-sunplex-control border px-3 text-xs font-black"
          >
            <Plus size={14} />
          </UiButton>
        </div>
        <UiButton
          onClick={() => void scan()}
          disabled={busy || !aliases.length}
          className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-sunplex-panel bg-sunplex-emphasis px-5 text-sm font-black text-sunplex-on-emphasis disabled:opacity-50"
        >
          {busy ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <Search size={16} />
          )}
          İzimi tara
        </UiButton>
      </section>
      {error ? (
        <p
          role="alert"
          className="rounded-sunplex-panel bg-sunplex-danger-soft p-4 text-sm font-bold text-sunplex-danger-ink"
        >
          {error}
        </p>
      ) : null}
      {data?.totals ? (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            <Metric label="Sevkiyat" value={nf.format(data.totals.shipments)} />
            <Metric label="Alıcı firma" value={nf.format(data.totals.buyers)} />
            <Metric label="Pazar" value={nf.format(data.totals.markets)} />
            <Metric
              label={`Toplam değer${data.totals.valueCurrency ? ` (${data.totals.valueCurrency === "USD" ? "$" : data.totals.valueCurrency})` : ""}`}
              value={data.totals.valueCurrency ? nf.format(data.totals.totalValue) : "—"}
            />
          </div>
          <section className="overflow-hidden rounded-sunplex-panel border bg-sunplex-surface shadow-sunplex-card">
            <div className="border-b p-4">
              <h3 className="font-black">Sizden alan firmalar</h3>
              <p className="text-xs text-sunplex-muted-content">
                Satıra tıklayın; tam firma dosyası sağda açılır.
              </p>
            </div>
            <div className="overflow-x-auto">
              <UiTable className="w-full min-w-[980px] text-left text-sm">
                <thead className="bg-sunplex-muted text-[10px] font-black uppercase text-sunplex-muted-content">
                  <tr>
                    <th className="px-4 py-3">Alıcı</th>
                    <th className="px-4 py-3">Ülke</th>
                    <th className="px-4 py-3">Web</th>
                    <th className="px-4 py-3">E-posta</th>
                    <th className="px-4 py-3">Sevkiyat</th>
                    <th className="px-4 py-3">Değer ($)</th>
                    <th className="px-4 py-3">İlk</th>
                    <th className="px-4 py-3">Son</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.buyers.map((b, i) => (
                    <tr
                      key={`${b.name}-${i}`}
                      tabIndex={0}
                      role="button"
                      onClick={() => setSelected(b)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") setSelected(b);
                      }}
                      className="cursor-pointer hover:bg-sunplex-action-soft"
                    >
                      <td className="max-w-[320px] px-4 py-3">
                        <div className="flex items-center gap-3">
                          <CompanyAvatar
                            name={b.name}
                            domain={b.contact?.domain}
                            logoUrl={b.contact?.logoUrl}
                          />
                          <p className="truncate font-black">{b.name}</p>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs font-bold">
                        <span className="mr-1.5">{countryFlag(b.country)}</span>
                        {countryLabel(b.country) || "Ülke belirtilmemiş"}
                      </td>
                      <td className="max-w-[160px] truncate px-4 py-3 text-xs">
                        {b.contact?.domain ?? "—"}
                      </td>
                      <td className="px-4 py-3">
                        {b.contact?.emails?.length ? (
                          <Check
                            size={15}
                            strokeWidth={3}
                            className="text-sunplex-success-ink"
                            aria-label="E-posta var"
                          />
                        ) : (
                          <span className="text-sunplex-muted-content">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-black">
                        {nf.format(b.shipments)}
                      </td>
                      <td className="px-4 py-3">{b.valueCurrency ? nf.format(b.totalValue) : "—"}</td>
                      <td className="px-4 py-3 text-xs">{date(b.firstDate)}</td>
                      <td className="px-4 py-3 text-xs">{date(b.lastDate)}</td>
                    </tr>
                  ))}
                </tbody>
              </UiTable>
            </div>
          </section>
          <section className="rounded-sunplex-panel border bg-sunplex-surface p-5 shadow-sunplex-card">
            <h3 className="font-black">Kayıtlardaki ürünleriniz</h3>
            <div className="mt-3 overflow-x-auto">
              <UiTable className="w-full min-w-[560px] text-left text-sm">
                <thead>
                  <tr className="text-xs text-sunplex-muted-content">
                    <th className="py-2">HS Code</th>
                    <th>Ürün</th>
                    <th>Sevkiyat</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.products.map((p) => (
                    <tr key={p.hsCode}>
                      <td className="py-3 font-black">{p.hsCode}</td>
                      <td>{p.description ?? "—"}</td>
                      <td>{nf.format(p.shipments)}</td>
                    </tr>
                  ))}
                </tbody>
              </UiTable>
            </div>
          </section>
        </>
      ) : busy ? (
        <p className="p-8 text-center text-sm">Firma izi hazırlanıyor…</p>
      ) : null}
      {selected ? (
        <RadarFirmaDetayDrawer
          company={{
            rol: "alici",
            ad: selected.name,
            ulke: selected.country,
            ulkeKodu: null,
            sevkiyat: selected.shipments,
            sonSevkiyatAyi: selected.lastDate,
          }}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </div>
  );
}
function Metric({ label, value }: { label: string; value: string }) {
  return (
    <UiSectionPanel className="rounded-sunplex-panel border bg-sunplex-surface p-4">
      <p className="text-2xl font-black">{value}</p>
      <p className="mt-1 text-[10px] font-black uppercase text-sunplex-muted-content">
        {label}
      </p>
    </UiSectionPanel>
  );
}
