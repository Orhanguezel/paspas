"use client";
import { FormField as UiFormField, Button as UiButton, Input as UiInput, Select as UiSelect, Table as UiTable } from "./ui/Controls";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Building2,
  Check,
  CheckCircle2,
  Loader2,
  Search,
  UserPlus,
  XCircle,
} from "./ui/icons";
import {
  useFirmaBulma,
  type FirmaBulmaPotansiyeli,
  type FirmaBulmaProfili,
} from "./firma-bulma-api";
import { CompanyAvatar } from "./CompanyAvatar";
import { countryFlag, countryLabel } from "./countries";
import { RadarFirmaDetayDrawer } from "./RadarFirmaDetayDrawer";
import { UygunlukHucresi, UygunlukSuzgeci } from "./yakinlik/UygunlukSuzgeci";
import type { UygunlukFiltresi } from "@/integrations/endpoints/admin/erp/yakinlik_bankasi.endpoints";

const STATUS: Record<string, string> = {
  aday: "Aday",
  nitelikli: "Nitelikli",
  crm_aktarildi: "CRM'e aktarıldı",
  elenmis: "Elenmiş",
};
const split = (v: string) => [
  ...new Set(
    v
      .split(/[\n,;]+/)
      .map((x) => x.trim())
      .filter(Boolean),
  ),
];
const date = (v?: string | null) =>
  v ? new Date(v).toLocaleDateString("tr-TR") : "—";

export function ProfilPotansiyel() {
  const firmaBulma = useFirmaBulma();
  const [profile, setProfile] = useState<FirmaBulmaProfili | null>(null),
    [sector, setSector] = useState(""),
    [codes, setCodes] = useState(""),
    [countries, setCountries] = useState("");
  const [productCodes, setProductCodes] = useState<Array<{ code: string; productCount: number; ownShipments: number; observedCodes: string[] }>>([]);
  const [hsSuggestions, setHsSuggestions] = useState<
    Array<{ kod: string; aciklama: string | null }>
  >([]);
  const [items, setItems] = useState<FirmaBulmaPotansiyeli[]>([]),
    [selected, setSelected] = useState<FirmaBulmaPotansiyeli | null>(null),
    [filter, setFilter] = useState("tumu"),
    [fit, setFit] = useState<UygunlukFiltresi>({});
  const [busy, setBusy] = useState(""),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
  const load = useCallback(
    async (status = filter) => {
      const r = await firmaBulma.potansiyeller(status, fit);
      setItems(r.items);
      setSelected((old) =>
        old ? (r.items.find((x) => x.id === old.id) ?? null) : null,
      );
    },
    [filter, fit],
  );
  useEffect(() => {
    let active = true;
    Promise.all([firmaBulma.profil(), firmaBulma.potansiyeller("tumu"), firmaBulma.gtipKaynaklari()])
      .then(([p, l, sources]) => {
        if (!active) return;
        const registered = sources.codes;
        setProductCodes(registered);
        setProfile(p);
        setSector(p.sektor ?? "");
        setCodes((p.hsKodlari.length ? p.hsKodlari : registered.slice(0, 20).map((item) => item.code)).join(", "));
        setCountries(p.hedefUlkeler.join(", "));
        setItems(l.items);
      })
      .catch((e) => active && setError((e as Error).message));
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    const current = codes.split(/[;,]/).at(-1)?.replace(/\D/g, "") ?? "";
    if (current.length < 3) {
      setHsSuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      firmaBulma
        .oneriler(current)
        .then((r) => setHsSuggestions(r.gtip))
        .catch(() => setHsSuggestions([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [codes]);
  async function run(
    key: string,
    action: () => Promise<string | void>,
    success: string,
  ) {
    setBusy(key);
    setError("");
    setMessage("");
    try {
      setMessage((await action()) || success);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  async function save() {
    await run(
      "save",
      async () =>
        setProfile(
          await firmaBulma.profilKaydet({
            sektor: sector.trim() || null,
            hsKodlari: split(codes)
              .map((x) => x.replace(/\D/g, ""))
              .filter((x) => x.length >= 6),
            hedefUlkeler: split(countries),
          }),
        ),
      "Arama profili kaydedildi.",
    );
  }
  async function scan() {
    await run(
      "scan",
      async () => {
        await firmaBulma.profilKaydet({
          sektor: sector.trim() || null,
          hsKodlari: split(codes).map((x) => x.replace(/\D/g, "")).filter((x) => x.length >= 6),
          hedefUlkeler: split(countries),
        });
        const r = await firmaBulma.profilTara(100);
        return `${r.bulunan} potansiyel müşteri güncellendi.`;
      },
      "Tarama tamamlandı.",
    );
  }
  async function changeFilter(v: string, nextFit: UygunlukFiltresi = fit) {
    setFilter(v);
    setFit(nextFit);
    setError("");
    setBusy("filter");
    try {
      const r = await firmaBulma.potansiyeller(v, nextFit);
      setItems(r.items);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  if (!profile && !error)
    return (
      <p
        role="status"
        className="flex items-center justify-center gap-2 rounded-sunplex-panel border bg-sunplex-surface p-12 text-sm font-bold text-sunplex-muted-content"
      >
        <Loader2 size={17} className="animate-spin" />
        Profil yükleniyor
      </p>
    );
  return (
    <div className="space-y-5">
      <section className="rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface p-5 shadow-sunplex-card">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h2 className="text-lg font-black text-sunplex-content">
              Müşteri arama profili
            </h2>
            <p className="mt-1 text-sm text-sunplex-secondary">
              Ürün kodlarınız ve hedef pazarlarınıza göre satın alma kanıtı
              bulunan firmaları listeler.
            </p>
          </div>
          <UiButton
            disabled={Boolean(busy) || !profile}
            onClick={() => void scan()}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-sunplex-panel bg-sunplex-action px-5 text-sm font-black text-sunplex-on-action disabled:opacity-50"
          >
            {busy === "scan" ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Search size={16} />
            )}
            Potansiyel müşteri bul
          </UiButton>
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <Field
            label="Sektör / ürün ailesi"
            value={sector}
            onChange={setSector}
            placeholder="Ürün ailesi veya sektör"
          />
          <Field
            label="HS Code'lar"
            value={codes}
            onChange={setCodes}
            placeholder="6–12 haneli HS kodları"
            help="İlk 3 rakamdan sonra eşleşen tam kodlar gösterilir."
            listId="profil-hs-kodlari"
            suggestions={hsSuggestions.map((x) => ({
              value: x.kod,
              label: x.aciklama ?? "",
            }))}
          />
          <Field
            label="Hedef ülkeler"
            value={countries}
            onChange={setCountries}
            placeholder="GERMANY, USA, FRANCE"
          />
        </div>
        <div className="mt-4 rounded-sunplex-panel border border-sunplex-line bg-sunplex-muted p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-bold text-sunplex-content">Ürün ve satış kayıtlarındaki GTİP’ler</p><Link href="/admin/firma-kurulumu#urunler" className="text-xs font-bold text-sunplex-info-ink hover:underline">GTİP kaynaklarını gör</Link></div>
          <p className="mt-1 text-xs text-sunplex-secondary">Profil taraması 6 haneli HS ailelerini ve bunların tüm alt kodlarını arar.</p>
          {productCodes.length ? <div className="mt-3 flex flex-wrap gap-2">{productCodes.map(({ code, productCount, ownShipments, observedCodes }) => {
            const checked = split(codes).map((item) => item.replace(/\D/g, '')).includes(code);
            return <label key={code} title={observedCodes.length ? `Kayıtlı kodlar: ${observedCodes.join(', ')}` : `${productCount} ürün kartı`} className={`inline-flex cursor-pointer items-center gap-2 rounded-sunplex-control border px-3 py-2 text-xs font-bold ${checked ? 'border-sunplex-info-line bg-sunplex-info-soft text-sunplex-info-ink' : 'border-sunplex-line bg-sunplex-surface text-sunplex-secondary'}`}><UiInput type="checkbox" checked={checked} onChange={() => { const next = new Set(split(codes).map((item) => item.replace(/\D/g, ''))); if (!checked && next.size >= 20) { setError('Profil taramasında en fazla 20 GTİP seçebilirsiniz.'); return; } checked ? next.delete(code) : next.add(code); setError(''); setCodes([...next].join(', ')); }} />{code}<span className="font-medium text-sunplex-muted-content">{productCount ? `${productCount} ürün` : ''}{productCount && ownShipments ? ' · ' : ''}{ownShipments ? `${ownShipments} satış kaydı` : ''}</span></label>;
          })}</div> : <p className="mt-2 text-xs text-sunplex-warning-ink">Henüz ürün kartı veya firma satış kaydında GTİP bulunamadı.</p>}
        </div>
        <UiButton
          disabled={Boolean(busy)}
          onClick={() => void save()}
          className="mt-4 rounded-sunplex-panel border px-4 py-2.5 text-sm font-black"
        >
          {busy === "save" ? "Kaydediliyor…" : "Profili kaydet"}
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
      {message ? (
        <p
          role="status"
          className="rounded-sunplex-panel bg-sunplex-success-soft p-4 text-sm font-bold text-sunplex-success-ink"
        >
          {message}
        </p>
      ) : null}
      <section className="overflow-hidden rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface shadow-sunplex-card">
        <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-black text-sunplex-content">Potansiyel müşteriler</h2>
            <p className="mt-1 text-xs text-sunplex-muted-content">
              Satıra tıklayın; firma detayı sağda açılır.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
          <UygunlukSuzgeci value={fit} onChange={(next) => void changeFilter(filter, next)} />
          <UiSelect
            aria-label="Potansiyel müşteri durumu"
            value={filter}
            onChange={(e) => void changeFilter(e.target.value)}
            className="min-h-10 rounded-sunplex-panel border px-3 text-sm font-bold"
          >
            <option value="tumu">Tüm durumlar</option>
            {Object.entries(STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </UiSelect>
          </div>
        </div>
        {busy === "filter" ? (
          <p className="p-8 text-center text-sm text-sunplex-muted-content">Yükleniyor…</p>
        ) : !items.length ? (
          <div className="p-10 text-center">
            <Building2 className="mx-auto text-sunplex-muted-content" />
            <p className="mt-3 text-sm font-bold text-sunplex-muted-content">
              {fit.uygunluk ? "Bu uygunluk sınıfında firma yok." : "Henüz potansiyel müşteri bulunmadı."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <UiTable className="w-full min-w-[1320px] text-left text-sm">
              <thead className="bg-sunplex-muted text-[10px] font-black uppercase tracking-wide text-sunplex-muted-content">
                <tr>
                  <th className="px-4 py-3">Firma</th>
                  <th className="px-4 py-3">Ülke</th>
                  <th className="px-4 py-3">Web</th>
                  <th className="px-4 py-3">HS Code</th>
                  <th className="px-4 py-3 text-right">Sevkiyat</th>
                  <th className="px-4 py-3">Son sevkiyat</th>
                  <th className="px-4 py-3">E-posta</th>
                  <th className="px-4 py-3">Gümrük puanı</th>
                  <th className="px-4 py-3">Müşteri uygunluğu</th>
                  <th className="px-4 py-3">Durum</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {items.map((item) => (
                  <tr
                    key={item.id}
                    tabIndex={0}
                    role="button"
                    onClick={() => setSelected(item)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelected(item);
                      }
                    }}
                    className="cursor-pointer hover:bg-sunplex-action-soft/60 focus:bg-sunplex-action-soft focus:outline-none"
                  >
                    <td className="max-w-[320px] px-4 py-3">
                      <div className="flex items-center gap-3">
                        <CompanyAvatar
                          name={item.firmaAdi}
                          domain={item.iletisim?.domain}
                          logoUrl={item.iletisim?.logoUrl}
                        />
                        <div className="min-w-0">
                          <p className="truncate font-black text-sunplex-content">
                            {item.firmaAdi}
                          </p>
                          {item.iletisim?.emails?.[0] ? (
                            <p className="truncate text-[11px] text-sunplex-muted-content">
                              {item.iletisim.emails[0]}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs font-bold text-sunplex-secondary">
                      <span className="mr-1.5">{countryFlag(item.ulke)}</span>
                      {countryLabel(item.ulke) || "Ülke belirtilmemiş"}
                    </td>
                    <td className="max-w-[160px] truncate px-4 py-3 text-xs text-sunplex-muted-content">
                      {item.iletisim?.domain ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-xs font-bold">
                      {item.hsKodlari.join(", ") || "—"}
                    </td>
                    <td className="px-4 py-3 text-right font-black">
                      {item.sevkiyat}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {date(item.sonSevkiyat)}
                    </td>
                    <td className="px-4 py-3">
                      {item.iletisim?.emails?.length ? (
                        <Check
                          size={15}
                          strokeWidth={3}
                          className="text-sunplex-success-ink"
                          aria-label="E-posta var"
                        />
                      ) : (
                        <span
                          className="text-sunplex-muted-content"
                          aria-label="E-posta yok"
                        >
                          —
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-sunplex-action-soft px-2.5 py-1 text-xs font-black text-sunplex-action-ink">
                        {item.uygunlukPuani}/100
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <UygunlukHucresi value={item.musteriUygunlugu} />
                    </td>
                    <td className="px-4 py-3 text-xs font-bold">
                      {STATUS[item.durum]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </UiTable>
          </div>
        )}
      </section>
      <PotentialDetail
        item={selected}
        busy={busy}
        onClose={() => setSelected(null)}
        onRun={run}
      />
    </div>
  );
}

function PotentialDetail({
  item,
  busy,
  onClose,
  onRun,
}: {
  item: FirmaBulmaPotansiyeli | null;
  busy: string;
  onClose: () => void;
  onRun: (
    key: string,
    action: () => Promise<string | void>,
    success: string,
  ) => Promise<void>;
}) {
  const firmaBulma = useFirmaBulma();
  if (!item) return null;
  return (
    <RadarFirmaDetayDrawer
      key={`${item.id}-${item.updatedAt}`}
      kayitliAday={item}
      company={{
        rol: "alici",
        ad: item.firmaAdi,
        ulke: item.ulke,
        ulkeKodu: null,
        sevkiyat: item.sevkiyat,
        sonSevkiyatAyi: item.sonSevkiyat,
        lastShipment: {
          id: item.id,
          date: item.sonSevkiyat,
          period: null,
          buyer: item.firmaAdi,
          buyerCountry: item.ulke,
          exporter: null,
          originCountry: null,
          hsCode: item.hsKodlari[0] ?? "",
          quantity: null,
          quantityUnit: null,
          netWeight: null,
        },
      }}
      onClose={onClose}
      actions={
        <div>
          <div className="mb-3 flex flex-wrap gap-2 text-xs">
            <span className="rounded-sunplex-control bg-sunplex-action-soft px-3 py-2 font-black text-sunplex-action-ink">
              Kayıtlı uygunluk {item.uygunlukPuani}/100
            </span>
          </div>
          {item.uygunlukNedenleri.length ? (
            <details className="mb-3 text-xs text-sunplex-secondary">
              <summary className="cursor-pointer font-bold">Önceki tarama notları</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {item.uygunlukNedenleri.map((neden) => <li key={neden}>{neden}</li>)}
              </ul>
            </details>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {item.durum !== "elenmis" ? (
              <>
                {item.durum !== "crm_aktarildi" ? (
                  <UiButton
                    disabled={Boolean(busy)}
                    onClick={() =>
                      void onRun(
                        `crm:${item.id}`,
                        async () => {
                          await firmaBulma.potansiyelCrmAktar(item.id);
                        },
                        "Potansiyel müşteri CRM'e aktarıldı.",
                      )
                    }
                    className="inline-flex min-h-10 items-center gap-2 rounded-sunplex-panel bg-sunplex-emphasis px-3 text-xs font-black text-sunplex-on-emphasis"
                  >
                    <UserPlus size={14} />
                    CRM'e aktar
                  </UiButton>
                ) : item.crmFirmaId ? (
                  <Link
                    href={`/admin/crm?firma=${item.crmFirmaId}`}
                    className="rounded-sunplex-panel bg-sunplex-action-soft px-4 py-3 text-xs font-black text-sunplex-action-ink"
                  >
                    CRM firma kartını aç
                  </Link>
                ) : null}
                {item.durum !== "crm_aktarildi" &&
                item.durum !== "nitelikli" ? (
                  <UiButton
                    onClick={() =>
                      void onRun(
                        `status:${item.id}`,
                        async () => {
                          await firmaBulma.potansiyelDurum(
                            item.id,
                            "nitelikli",
                          );
                        },
                        "Nitelikli olarak işaretlendi.",
                      )
                    }
                    className="grid h-10 w-10 place-items-center rounded-sunplex-panel border text-sunplex-success-ink"
                    aria-label="Nitelikli olarak işaretle"
                  >
                    <CheckCircle2 size={16} />
                  </UiButton>
                ) : null}
                {item.durum !== "crm_aktarildi" ? (
                  <UiButton
                    onClick={() =>
                      void onRun(
                        `status:${item.id}`,
                        async () => {
                          await firmaBulma.potansiyelDurum(item.id, "elenmis");
                        },
                        "Potansiyel müşteri elendi.",
                      )
                    }
                    className="grid h-10 w-10 place-items-center rounded-sunplex-panel border text-sunplex-danger-ink"
                    aria-label="Ele"
                  >
                    <XCircle size={16} />
                  </UiButton>
                ) : null}
              </>
            ) : null}
          </div>
        </div>
      }
    />
  );
}
function Field({
  label,
  value,
  onChange,
  placeholder,
  help,
  listId,
  suggestions = [],
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  help?: string;
  listId?: string;
  suggestions?: Array<{ value: string; label: string }>;
}) {
  return (
    <UiFormField label={label} className="text-xs font-black text-sunplex-secondary">

      <UiInput
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        list={listId}
        className="mt-2 min-h-11 w-full rounded-sunplex-panel border px-3 text-sm"
      />
      {listId ? (
        <datalist id={listId}>
          {suggestions.map((x) => (
            <option key={x.value} value={x.value}>
              {x.label}
            </option>
          ))}
        </datalist>
      ) : null}
      {help ? (
        <span className="mt-1 block text-[11px] font-medium text-sunplex-muted-content">
          {help}
        </span>
      ) : null}
    </UiFormField>
  );
}
