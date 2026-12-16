"use client";
import { Button as UiButton, Select as UiSelect, SectionPanel as UiSectionPanel, Input as UiInput } from "./ui/Controls";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useDialogFocus } from "./ui/useDialogFocus";
import { createOverlayPortal } from "./ui/OverlayPortal";
import {
  ArrowLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  Mail,
  Package,
  Phone,
  Search,
  ShieldCheck,
  TrendingUp,
  Truck,
  UserCheck,
  X,
} from "./ui/icons";
import { useFirmaBulma, type FirmaBulmaPotansiyeli, type RadarTradeResult } from "./firma-bulma-api";
import { CompanyAvatar } from "./CompanyAvatar";
import { OrtakIletisimEditor } from "./OrtakIletisimEditor";
import { countryDisplay } from "./countries";

const nf = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 3 });
const EMPTY_DESCRIPTIONS = new Set([
  "",
  "null",
  "n/a",
  "nan",
  "undefined",
  "-",
]);
const EVIDENCE_LABELS: Record<string, string> = {
  website: "Web sitesi",
  logo: "Logo",
  address: "Adres",
  social: "Sosyal hesap",
  email: "E-posta",
  phone: "Telefon",
  person: "Yetkili",
  product: "Ürün",
  material_claim: "Malzeme beyanı",
  export_claim: "İhracat",
  capability: "Üretim kabiliyeti",
  certificate_claim: "Sertifika",
  distribution_claim: "Dağıtım",
  catalog_url: "Katalog",
  annual_export_declaration: "Yıllık ihracat araştırması",
  legal_identity_candidate: "Olası sicil kaydı",
  catalog_status: "Katalog okuma durumu",
};

function country(value?: string | null) {
  return countryDisplay(value);
}
function number(value?: number | null) {
  return value == null || !Number.isFinite(Number(value))
    ? "—"
    : nf.format(Number(value));
}
function period(value?: string | null, fallback?: string | null) {
  const raw = value || fallback;
  if (!raw) return "—";
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? raw : date.toLocaleDateString("tr-TR");
}
function description(value: unknown) {
  const text = typeof value === "string" ? value.trim() : "";
  return EMPTY_DESCRIPTIONS.has(text.toLowerCase()) ? "" : text;
}
function evidenceValue(field: string, value: unknown, excerpt: string) {
  if (typeof value === "string") return value;
  if (Array.isArray(value))
    return (
      value
        .filter((item): item is string => typeof item === "string")
        .join(", ") || excerpt
    );
  const row =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  if (field === "email")
    return `${String(row.address ?? "")} · Kaynakta yayımlanmış; teslim edilebilirliği doğrulanmadı`;
  if (field === "person")
    return [
      row.fullName ?? row.name,
      row.role ?? row.title ?? row.jobTitle,
      row.email,
    ]
      .filter(Boolean)
      .join(" · ");
  return excerpt;
}

type KayitliAday = Pick<FirmaBulmaPotansiyeli, "hsKodlari" | "sevkiyat" | "sonSevkiyat">;

type Identity = {
  ad: string;
  ulke: string | null;
  rol: "alici" | "tedarikci";
  productCode?: string | null;
  kayitliAday?: KayitliAday;
};
type DetailPage = {
  offset: number;
  limit: number;
  total: number;
  hasMore: boolean;
  search: string;
};

export function RadarFirmaDetayDrawer({
  company,
  onClose,
  actions,
  kayitliAday,
}: {
  company: Pick<RadarTradeResult, "ad" | "ulke" | "rol" | "lastShipment"> & Partial<RadarTradeResult>;
  onClose: () => void;
  actions?: ReactNode;
  kayitliAday?: KayitliAday;
}) {
  const [history, setHistory] = useState<Identity[]>([
    {
      ad: company.ad,
      ulke: company.ulke,
      rol: company.rol,
      productCode: company.lastShipment?.hsCode ?? null,
      kayitliAday,
    },
  ]);
  const current = history[history.length - 1];
  return (
    <FirmaDetayKarti
      key={`${history.length}-${current.ad}-${current.ulke}-${current.rol}`}
      company={current}
      onClose={onClose}
      onBack={
        history.length > 1
          ? () => setHistory((items) => items.slice(0, -1))
          : undefined
      }
      previous={history.at(-2)?.ad}
      onNavigate={(next) => setHistory((items) => [...items, next])}
      actions={actions}
    />
  );
}

function FirmaDetayKarti({
  company,
  onClose,
  onBack,
  previous,
  onNavigate,
  actions,
}: {
  company: Identity;
  onClose: () => void;
  onBack?: () => void;
  previous?: string;
  onNavigate: (next: Identity) => void;
  actions?: ReactNode;
}) {
  const firmaBulma = useFirmaBulma();
  const [sending, setSending] = useState(false);
  const [role, setRole] = useState(company.rol);
  const [data, setData] = useState<any>(null);
  const [known, setKnown] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [visible, setVisible] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [evaluation, setEvaluation] = useState("dogru");
  const [message, setMessage] = useState("");
  const request = useRef(0);
  const panelRef = useDialogFocus(onClose, false, mounted);
  const hsAilesi = company.productCode?.replace(/\D/g, "").slice(0, 6) ?? "";
  const selectedCode = hsAilesi.length === 6 ? hsAilesi : "";

  const close = () => {
    setVisible(false);
    window.setTimeout(onClose, 200);
  };
  useEffect(() => {
    setMounted(true);
    const raf = requestAnimationFrame(() => setVisible(true));
    return () => {
      cancelAnimationFrame(raf);
    };
  }, []);

  async function load(
    options: {
      shipmentsOffset?: number;
      counterpartOffset?: number;
      productOffset?: number;
      counterpartSearch?: string;
      productSearch?: string;
    } = {},
    first = false,
  ) {
    const id = ++request.current;
    first ? setLoading(true) : setDetailLoading(true);
    setError("");
    setDetailError("");
    try {
      const result = await firmaBulma.firmaDetay(
        company.ad,
        company.ulke,
        role,
        {
          shipmentsOffset: data?.shipments?.offset ?? 0,
          counterpartOffset: data?.counterpartPage?.offset ?? 0,
          productOffset: data?.productPage?.offset ?? 0,
          counterpartSearch: data?.counterpartPage?.search ?? "",
          productSearch: data?.productPage?.search ?? "",
          hsCode: selectedCode || undefined,
          ...options,
        },
      );
      if (id === request.current) setData(result);
    } catch (reason) {
      if (id === request.current)
        (first ? setError : setDetailError)((reason as Error).message);
    } finally {
      if (id === request.current) {
        setLoading(false);
        setDetailLoading(false);
      }
    }
  }

  useEffect(() => {
    setData(null);
    setKnown(null);
    setMessage("");
    void load({}, true);
    firmaBulma
      .firmaBilgileri(company.ad, company.ulke)
      .then((response: any) => {
        setKnown(response?.items?.[company.ad] ?? null);
      })
      .catch(() => setKnown(null));
    return () => {
      ++request.current;
    };
  }, [company.ad, company.ulke, role]);

  const matches = data?.companyMatch?.matches ?? [];
  const roleCounts = useMemo(
    () => ({
      alici: matches
        .filter((item: any) => item.role === "alici")
        .reduce(
          (sum: number, item: any) => sum + Number(item.shipments || 0),
          0,
        ),
      tedarikci: matches
        .filter((item: any) => item.role === "tedarikci")
        .reduce(
          (sum: number, item: any) => sum + Number(item.shipments || 0),
          0,
        ),
    }),
    [matches],
  );
  const productMatched = data?.hsKapsami?.firmadaVar ?? matches.some((item: any) => item.hsCodes?.some((code: string) => code.startsWith(selectedCode)));
  const kodArsivdeYok = data?.hsKapsami?.arsivdeVar === false;
  const peak = Math.max(
    1,
    ...(data?.timeline ?? []).map((item: any) => Number(item.shipments || 0)),
  );
  const companyName = data?.buyer?.name ?? company.ad;

  const save = async () => {
    if (evaluation === "ilgisiz") {
      setMessage("Değerlendirme bu oturum için kaydedildi.");
      return;
    }
    setSending(true);
    try {
      const result = await firmaBulma.adayAktar({
        buyerName: companyName,
        country: company.ulke,
        hsCode: selectedCode || null,
        role,
      });
      setMessage(
        result.zatenVardi
          ? "Firma zaten CRM potansiyel müşteri kayıtlarında."
          : "Firma CRM potansiyel müşteri kayıtlarına aktarıldı.",
      );
    } catch (reason) {
      setMessage((reason as Error).message);
    } finally {
      setSending(false);
    }
  };
  const openCounterpart = (name: string, countryValue?: string | null) =>
    onNavigate({
      ad: name,
      ulke: countryValue ?? null,
      rol: role === "alici" ? "tedarikci" : "alici",
      productCode: selectedCode || null,
    });

  if (!mounted) return null;
  return createOverlayPortal(
    <div
      className={`fixed inset-0 z-sunplex-overlay flex justify-end bg-sunplex-emphasis/45 transition-opacity duration-200 ${visible ? "opacity-100" : "opacity-0"}`}
      onClick={close}
    >
      <aside
        ref={panelRef} tabIndex={-1} role="dialog"
        aria-modal="true"
        aria-label={`${company.ad} detayı`}
        onClick={(event) => event.stopPropagation()}
        className={`h-full w-full max-w-2xl overflow-y-auto bg-sunplex-muted shadow-2xl transition-transform duration-200 ${visible ? "translate-x-0" : "translate-x-full"}`}
      >
        <header className="sticky top-0 z-20 flex items-start gap-4 border-b border-sunplex-line bg-sunplex-surface px-6 py-5">
          <CompanyAvatar
            name={companyName}
            domain={known?.domain ?? data?.directory?.domain}
            logoUrl={known?.logoUrl}
            size={48}
          />
          <div className="min-w-0 flex-1">
            {onBack ? (
              <UiButton
                type="button"
                onClick={onBack}
                title={previous}
                className="mb-2 inline-flex items-center gap-1 text-xs font-bold text-sunplex-action-ink hover:underline"
              >
                <ArrowLeft size={14} /> Önceki firmaya dön
              </UiButton>
            ) : null}
            <h2 className="break-words text-base font-black leading-6 text-sunplex-content">
              {companyName}
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs font-bold text-sunplex-muted-content">
              <span>{country(company.ulke)}</span>
              {data?.directory?.city ? (
                <span>· {data.directory.city}</span>
              ) : null}
              <a href={"/admin/firma-bulma?" + new URLSearchParams({ sekme: "web", webFirma: companyName, webUlke: company.ulke ?? "" })}
                target="_blank" rel="noreferrer" className="text-xs font-bold text-sunplex-secondary underline">Web’de araştır</a>
              {(data?.directory?.website ?? known?.website) ? (
                <a
                  href={data?.directory?.website ?? known.website}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-sunplex-action-ink hover:underline"
                >
                  {data?.directory?.domain ?? known?.domain}
                  <ExternalLink size={11} />
                </a>
              ) : null}
            </p>
          </div>
          <UiButton
            type="button"
            onClick={close}
            aria-label="Kapat"
            className="rounded-sunplex-control p-2 text-sunplex-muted-content hover:bg-sunplex-muted"
          >
            <X size={18} />
          </UiButton>
        </header>

        {actions ? (
          <div className="border-b border-sunplex-line bg-sunplex-surface px-6 py-4">
            {actions}
          </div>
        ) : null}
        {loading ? (
          <div className="flex min-h-[320px] items-center justify-center">
            <Loader2 className="animate-spin text-sunplex-muted-content" />
          </div>
        ) : error ? (
          <p className="m-6 rounded-sunplex-panel bg-sunplex-danger-soft p-4 text-sm font-bold text-sunplex-danger-ink">
            {error}
          </p>
        ) : data ? (
          <div className="space-y-5 p-6">
            {company.ulke && data.companyMatch?.status === "matched" && <OrtakIletisimEditor
              key={JSON.stringify([company.ad, company.ulke, role])}
              company={{ name: company.ad, country: company.ulke, role }}
              onSaved={setKnown}
            />}
            <section className="rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface p-4">
              <h3 className="text-sm font-black">Gümrük ürün eşleşmesi</h3>
              {company.kayitliAday ? (
                <p className="mt-2 text-xs leading-5 text-sunplex-secondary">
                  <strong>Kayıtlı aday verisi</strong>
                  {company.kayitliAday.hsKodlari.length ? ` · GTİP ${company.kayitliAday.hsKodlari.join(", ")}` : ""}
                  {" · "}{number(company.kayitliAday.sevkiyat)} kaynak kaydı
                  {company.kayitliAday.sonSevkiyat ? ` · Son kayıt ${period(company.kayitliAday.sonSevkiyat)}` : ""}
                </p>
              ) : null}
              <span
                className={`mt-3 inline-block rounded-sunplex-control px-3 py-2 text-xs font-black ${productMatched ? "bg-sunplex-success-soft text-sunplex-success-ink" : "bg-sunplex-muted text-sunplex-secondary"}`}
              >
                {productMatched
                  ? "✓ Ürün eşleşmesi var"
                  : kodArsivdeYok ? "GTİP bağlı gümrük arşivinde yok"
                    : selectedCode ? "GTİP arşivde var, bu firmayla eşleşmedi" : "— Ürün eşleşmesi yok"}
              </span>
              {selectedCode ? (
                <p className="mt-2 text-[11px] text-sunplex-muted-content">
                  Karşılaştırılan GTİP {selectedCode}
                </p>
              ) : null}
            </section>

            {data.companyMatch ? (
              <section className="rounded-sunplex-panel border border-sunplex-action-line bg-sunplex-action-soft p-4 text-xs leading-5 text-sunplex-secondary">
                <p className="font-black">
                  {data.companyMatch.status === "matched"
                    ? "Gümrük kaydı eşleşti"
                    : data.companyMatch.status === "possible"
                      ? "Olası gümrük eşleşmesi — doğrulama gerekli"
                      : "Bağlı gümrük arşivinde doğrulanmış firma kaydı bulunamadı"}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {(["alici", "tedarikci"] as const).map((value) => (
                    <UiButton
                      key={value}
                      type="button"
                      onClick={() => setRole(value)}
                      className={`rounded-sunplex-control border px-3 py-2 font-black ${role === value ? "bg-sunplex-action text-sunplex-on-action" : "bg-sunplex-surface"}`}
                    >
                      {value === "alici" ? "Alımları" : "Satışları"} (
                      {number(roleCounts[value])})
                    </UiButton>
                  ))}
                </div>
                {data.companyMatch.candidates?.length ? (
                  <details className="mt-3">
                    <summary className="cursor-pointer font-bold">
                      Diğer olası kayıtlar (
                      {data.companyMatch.candidates.length})
                    </summary>
                    {data.companyMatch.candidates.map(
                      (item: any, index: number) => (
                        <p key={`${item.name}-${index}`} className="mt-1">
                          {item.name} ·{" "}
                          {item.role === "alici" ? "Alıcı" : "Tedarikçi"} ·{" "}
                          {country(item.country)}
                        </p>
                      ),
                    )}
                  </details>
                ) : null}
              </section>
            ) : null}

            <section className="rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface p-4">
              <h3 className="text-sm font-black">Firma değerlendirmeniz</h3>
              <p className="mt-2 text-xs text-sunplex-muted-content">
                Çalışma alanınıza özel değerlendirme. Kaynak firma bilgilerini
                değiştirmez.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <UiSelect
                  value={evaluation}
                  onChange={(event) => setEvaluation(event.target.value)}
                  className="rounded-sunplex-control border px-3 py-2 text-sm"
                >
                  <option value="dogru">Doğru firma</option>
                  <option value="aday">Potansiyel müşteri</option>
                  <option value="ilgisiz">İlgisiz</option>
                </UiSelect>
                <UiButton
                  type="button"
                  onClick={() => void save()}
                  disabled={sending || !data?.totals?.shipments}
                  className="rounded-sunplex-control bg-sunplex-emphasis px-4 py-2 text-sm font-black text-sunplex-on-emphasis"
                >
                  CRM potansiyel müşterilerine aktar
                </UiButton>
              </div>
              {message ? (
                <p className="mt-3 text-xs font-bold text-sunplex-success-ink">
                  {message}
                </p>
              ) : null}
            </section>

            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat
                label="Kaynak kaydı"
                value={number(data.totals?.shipments)}
              />
              <Stat
                label="Net ağırlık (kg)"
                value={number(data.totals?.netWeight)}
              />
              <Stat
                label={role === "alici" ? "Tedarikçi" : "Alıcı"}
                value={number(data.totals?.suppliers)}
              />
              <Stat label="Ürün kodu" value={number(data.totals?.products)} />
            </section>

            <section className="rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface p-5">
              <SectionTitle
                icon={<TrendingUp size={17} />}
                title={
                  role === "alici"
                    ? "Yıllara göre alım (kaynak kaydı)"
                    : "Yıllara göre satış (kaynak kaydı)"
                }
              />
              {data.timeline?.length ? (
                <div className="mt-4 space-y-2">
                  {data.timeline.map((item: any) => (
                    <div key={item.period} className="flex items-center gap-3">
                      <span className="w-12 text-xs font-black">
                        {item.period}
                      </span>
                      <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-sunplex-muted">
                        <span
                          className="block h-full rounded-full bg-sunplex-action"
                          style={{
                            width: `${(Number(item.shipments || 0) / peak) * 100}%`,
                          }}
                        />
                      </span>
                      <span className="w-16 text-right text-xs font-bold text-sunplex-muted-content">
                        {number(item.shipments)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-xs text-sunplex-muted-content">
                  Tarihli kayıt yok.
                </p>
              )}
              <p className="mt-3 text-[11px] text-sunplex-muted-content">
                Veri aralığı: {period(data.totals?.firstDate)} →{" "}
                {period(data.totals?.lastDate)}
              </p>
            </section>

            <section className="rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface p-5">
              <SectionTitle
                icon={<Truck size={17} />}
                title={
                  role === "alici"
                    ? "Kimden alıyor (tedarikçiler)"
                    : "Kime satıyor (alıcıları)"
                }
              />
              <DetailPageControls
                label="Firma ara"
                page={data.counterpartPage}
                loading={detailLoading}
                onChange={(offset, search) =>
                  void load({
                    counterpartOffset: offset,
                    counterpartSearch: search,
                  })
                }
              />
              <div className="mt-3 divide-y divide-sunplex-line">
                {(data.suppliers ?? []).map((item: any, index: number) => (
                  <UiButton
                    type="button"
                    key={`${item.name}-${index}`}
                    onClick={() => openCounterpart(item.name, item.country)}
                    className="flex w-full items-center justify-between gap-3 rounded-sunplex-control px-2 py-2.5 text-left hover:bg-sunplex-action-soft"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-black">
                        {item.name}
                      </span>
                      <span className="text-[11px] text-sunplex-muted-content">
                        {country(item.country)}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2 text-xs font-bold text-sunplex-muted-content">
                      {number(item.shipments)} kayıt <ChevronRight size={14} />
                    </span>
                  </UiButton>
                ))}
                {!data.suppliers?.length ? (
                  <p className="py-3 text-xs text-sunplex-muted-content">
                    Karşı firma kaydı yok.
                  </p>
                ) : null}
              </div>
            </section>

            <section className="rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface p-5">
              <SectionTitle
                icon={<Package size={17} />}
                title={
                  role === "alici"
                    ? "Aldığı ürün kodları"
                    : "Sattığı ürün kodları"
                }
              />
              <DetailPageControls
                label="HS Code veya ürün ara"
                page={data.productPage}
                loading={detailLoading}
                onChange={(offset, search) =>
                  void load({ productOffset: offset, productSearch: search })
                }
              />
              <div className="mt-3 space-y-2">
                {(data.products ?? []).map((item: any) => (
                  <div
                    key={item.hsCode}
                    className="rounded-sunplex-control border bg-sunplex-muted px-3 py-2 text-xs"
                  >
                    <div className="flex justify-between gap-3 font-bold">
                      <span>HS Code {item.hsCode}</span>
                      <span>{number(item.shipments)} kayıt</span>
                    </div>
                    {description(item.description) ? (
                      <p className="mt-1 leading-5 text-sunplex-muted-content">
                        {description(item.description)}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface p-5">
              <SectionTitle
                icon={<Truck size={17} />}
                title="Sevkiyat detayları"
              />
              <p className="mt-2 text-xs text-sunplex-muted-content">
                Miktar, net ağırlık ve kaynak tutarı yalnız kaynakta bulunduğu
                ölçüde gösterilir; eski kayıtlardaki sıfır değerler doğrulanmış
                gerçek sıfır kabul edilmez.
              </p>
              <div className="mt-3 space-y-3" aria-busy={detailLoading}>
                {(data.shipments?.items ?? []).map((item: any) => (
                  <article key={item.id} className="rounded-sunplex-panel border p-3">
                    <div className="flex flex-wrap justify-between gap-2 text-xs font-bold">
                      <span>Dönem: {period(item.date, item.period)}</span>
                      <span className="rounded bg-sunplex-action-soft px-2 py-1 text-sunplex-action-ink">
                        HS Code {item.hsCode}
                      </span>
                    </div>
                    <UiButton
                      type="button"
                      onClick={() =>
                        openCounterpart(
                          role === "alici" ? item.exporter : item.buyer,
                          role === "alici"
                            ? item.originCountry
                            : item.buyerCountry,
                        )
                      }
                      disabled={
                        !(role === "alici" ? item.exporter : item.buyer)
                      }
                      className="mt-2 text-left text-xs font-black text-sunplex-action-ink hover:underline disabled:text-sunplex-muted-content"
                    >
                      {role === "alici"
                        ? item.exporter || "Karşı firma belirtilmemiş"
                        : item.buyer || "Karşı firma belirtilmemiş"}
                    </UiButton>
                    <p className="mt-1 text-[11px] text-sunplex-muted-content">
                      {country(
                        role === "alici"
                          ? item.originCountry
                          : item.buyerCountry,
                      )}
                    </p>
                    {description(item.description) ? (
                      <p className="mt-2 text-xs leading-5">
                        {description(item.description)}
                      </p>
                    ) : null}
                    <dl className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
                      <MiniStat
                        label={`Miktar${item.quantityUnit ? ` (${item.quantityUnit})` : ""}`}
                        value={number(item.quantity)}
                      />
                      <MiniStat
                        label="Net ağırlık (kg)"
                        value={number(item.netWeight)}
                      />
                      <MiniStat
                        label={`Kaynak tutarı${item.currency ? ` (${item.currency})` : ""}`}
                        value={number(item.value)}
                      />
                    </dl>
                    {item.source ? (
                      <p className="mt-2 text-[10px] text-sunplex-muted-content">
                        Kaynak: {item.source}
                      </p>
                    ) : null}
                  </article>
                ))}
              </div>
              <PageButtons
                page={data.shipments}
                loading={detailLoading}
                onChange={(offset) => void load({ shipmentsOffset: offset })}
              />
              {detailError ? (
                <p
                  role="alert"
                  className="mt-3 text-xs font-bold text-sunplex-danger-ink"
                >
                  {detailError}
                </p>
              ) : null}
            </section>

            {data.tradeAnalysis ? (
              <section className="rounded-sunplex-panel border bg-sunplex-surface p-5 text-xs">
                <h3 className="text-sm font-black">Ticaret dağılımı</h3>
                <p className="mt-2 text-sunplex-muted-content">
                  Paylar {number(data.tradeAnalysis.totalRecords)} kaynak
                  kaydına göredir.
                </p>
                <div className="mt-3 max-h-48 space-y-2 overflow-auto">
                  {data.tradeAnalysis.countries?.map((item: any) => (
                    <div
                      key={item.country ?? "unknown"}
                      className="flex justify-between gap-3"
                    >
                      <span>{country(item.country)}</span>
                      <span>
                        {number(item.records)} kayıt ·{" "}
                        {item.share == null
                          ? "—"
                          : `%${number(item.share * 100)}`}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="mt-3">
                  En büyük karşı taraf payı:{" "}
                  {data.tradeAnalysis.concentration?.largestCounterpartShare ==
                  null
                    ? "—"
                    : `%${number(data.tradeAnalysis.concentration.largestCounterpartShare * 100)}`}
                </p>
                <p className="mt-2 text-sunplex-muted-content">
                  {data.tradeAnalysis.trendNotice}
                </p>
              </section>
            ) : null}

            {data.profileEvidence?.length ? (
              <section className="rounded-sunplex-panel border bg-sunplex-surface p-5">
                <h3 className="text-sm font-black">
                  İhracat ve üretim profili
                </h3>
                <p className="mt-2 text-xs text-sunplex-muted-content">
                  Firma beyanları ve yayımlanmış bilgiler kaynaklarıyla
                  gösterilir; sertifika beyanı bağımsız doğrulama değildir.
                </p>
                {data.profileEvidence.map((item: any) => (
                  <div key={item.id} className="mt-3 border-t pt-3 text-xs">
                    <p className="font-bold">
                      {EVIDENCE_LABELS[item.field] ?? item.field} ·{" "}
                      {item.kind === "company_claim"
                        ? "Firma beyanı"
                        : item.kind === "inference"
                          ? "Çıkarım"
                          : "Yayımlanmış bilgi"}
                    </p>
                    <p className="mt-1 break-words leading-5">
                      {evidenceValue(item.field, item.value, item.excerpt)}
                    </p>
                    <a
                      href={item.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-block text-sunplex-action-ink hover:underline"
                    >
                      Kaynak · {period(item.observedAt)}
                    </a>
                  </div>
                ))}
              </section>
            ) : null}

            {data.identity ? (
              <details className="rounded-sunplex-panel border bg-sunplex-surface p-4 text-xs">
                <summary className="cursor-pointer font-bold">
                  Firma kimliği ve kaynak bağlantıları
                </summary>
                <p className="mt-2 break-all text-sunplex-muted-content">
                  {data.identity.entity?.name}
                </p>
                {data.identity.aliases?.map((item: any) => (
                  <p key={item.alias_id} className="mt-2">
                    {item.source} · {item.source_name} ·{" "}
                    {country(item.source_country)}
                  </p>
                ))}
              </details>
            ) : null}

            {known ? (
              <section className="rounded-sunplex-panel border bg-sunplex-surface p-5">
                <SectionTitle
                  icon={<Search size={17} />}
                  title="Firma bilgileri"
                />
                <p className="mt-2 text-xs text-sunplex-muted-content">
                  Radar iletişim havuzu ve web taramasında bulunan firma
                  dosyası.
                </p>
                {known.summary ? (
                  <p className="mt-4 rounded-sunplex-panel bg-sunplex-muted p-4 text-xs leading-5 text-sunplex-secondary">
                    {known.summary}
                  </p>
                ) : null}
                <dl className="mt-4 space-y-3">
                  {known.website ? (
                    <InfoRow
                      icon={<ExternalLink size={14} />}
                      label="Web sitesi"
                    >
                      <a
                        href={known.website}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sunplex-action-ink hover:underline"
                      >
                        {known.domain || known.website}
                      </a>
                    </InfoRow>
                  ) : null}
                  {(known.emails ?? []).length ? (
                    <InfoRow icon={<Mail size={14} />} label="E-posta">
                      {known.emails.map((email: string) => (
                        <a
                          key={email}
                          href={`mailto:${email}`}
                          className="block text-sunplex-action-ink hover:underline"
                        >
                          {email}
                        </a>
                      ))}
                    </InfoRow>
                  ) : null}
                  {(known.phones ?? []).length ? (
                    <InfoRow icon={<Phone size={14} />} label="Telefon">
                      {known.phones.map((phone: string) => (
                        <a
                          key={phone}
                          href={`tel:${phone.replace(/[^+0-9]/g, "")}`}
                          className="block hover:underline"
                        >
                          {phone}
                        </a>
                      ))}
                    </InfoRow>
                  ) : null}
                  {known.address ? (
                    <InfoRow icon={<Package size={14} />} label="Adres">
                      {known.address}
                    </InfoRow>
                  ) : null}
                  {(known.products ?? []).length ? (
                    <InfoRow icon={<Package size={14} />} label="Ürünler ve kabiliyetler">{known.products.join(" · ")}</InfoRow>
                  ) : null}
                  {(known.categories ?? []).length ? (
                    <InfoRow icon={<Package size={14} />} label="Kategoriler">{known.categories.join(" · ")}</InfoRow>
                  ) : null}
                  {(known.certificates ?? []).length ? (
                    <InfoRow icon={<ShieldCheck size={14} />} label="Sertifikalar">{known.certificates.join(" · ")}</InfoRow>
                  ) : null}
                  {(known.languages ?? []).length ? (
                    <InfoRow icon={<ExternalLink size={14} />} label="Diller">{known.languages.join(" · ")}</InfoRow>
                  ) : null}
                  {(known.socialLinks ?? []).length ? (
                    <InfoRow
                      icon={<ExternalLink size={14} />}
                      label="Sosyal profiller"
                    >
                      {known.socialLinks.map((item: any) => (
                        <a
                          key={item.url}
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          className="block text-sunplex-action-ink hover:underline"
                        >
                          {item.platform || "Sosyal profil"}
                        </a>
                      ))}
                    </InfoRow>
                  ) : null}
                  {(known.sources ?? []).length ? (
                    <InfoRow
                      icon={<ShieldCheck size={14} />}
                      label="Veri kaynakları"
                    >
                      {known.sources.join(" · ")}
                    </InfoRow>
                  ) : null}
                  {known.enrichedAt ? (
                    <InfoRow
                      icon={<ShieldCheck size={14} />}
                      label="Son zenginleştirme"
                    >
                      {period(known.enrichedAt)}
                    </InfoRow>
                  ) : null}
                </dl>
                {(known.sourceUrls ?? []).length ? (
                  <details className="mt-4 rounded-sunplex-panel border bg-sunplex-muted p-3 text-xs">
                    <summary className="cursor-pointer font-black">
                      Kaynak bağlantıları ({known.sourceUrls.length})
                    </summary>
                    {known.sourceUrls.map((url: string) => (
                      <a
                        key={url}
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 block break-all text-sunplex-action-ink hover:underline"
                      >
                        {url}
                      </a>
                    ))}
                  </details>
                ) : null}
                {(known.catalogs ?? []).length ? (
                  <details className="mt-4 rounded-sunplex-panel border bg-sunplex-muted p-3 text-xs">
                    <summary className="cursor-pointer font-black">Kataloglar ve belgeler ({known.catalogs.length})</summary>
                    {known.catalogs.map((item: any) => <a key={item.url} href={item.url} target="_blank" rel="noreferrer" className="mt-2 block break-all text-sunplex-action-ink hover:underline">{item.title || item.url}</a>)}
                  </details>
                ) : null}
                {known.errorMessage ? (
                  <p className="mt-3 rounded-sunplex-control bg-sunplex-warning-soft p-3 text-xs text-sunplex-warning-ink">
                    Son tarama notu: {known.errorMessage}
                  </p>
                ) : null}
              </section>
            ) : null}

            <section className="rounded-sunplex-panel border bg-sunplex-surface p-5">
              <SectionTitle
                icon={<UserCheck size={17} />}
                title="Yetkili kişiler"
              />
              {known?.people?.length ? (
                <div className="mt-3 divide-y">
                  {known.people.map((person: any, index: number) => (
                    <div key={`${person.fullName}-${index}`} className="py-3">
                      <p className="text-xs font-black">
                        {person.fullName || "—"}
                      </p>
                      {person.title ? (
                        <p className="text-[11px] text-sunplex-muted-content">
                          {person.title}
                        </p>
                      ) : null}
                      {person.email ? (
                        <p className="mt-1 flex items-center gap-2 text-[11px] font-bold text-sunplex-success-ink">
                          {person.email}
                          {person.mxValid ? (
                            <span className="inline-flex items-center gap-1 text-sunplex-muted-content">
                              <ShieldCheck size={10} /> MX var
                            </span>
                          ) : null}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-xs text-sunplex-muted-content">
                  Radar'da kayıtlı yetkili kişi bulunamadı.
                </p>
              )}
            </section>

            {data.coverage ? (
              <section className="rounded-sunplex-panel border border-sunplex-warning-line bg-sunplex-warning-soft p-4 text-xs text-sunplex-warning-ink">
                <p>{data.coverage.notice}</p>
                <p className="mt-2">
                  Kontrol: {period(data.coverage.checkedAt)} · Mükerrerlik
                  doğrulanmadı
                </p>
                {data.coverage.sources?.map((item: any) => (
                  <p key={item.source ?? "unknown"} className="mt-1">
                    {item.source || "Kaynak belirtilmemiş"} ·{" "}
                    {number(item.records)} kayıt · {period(item.firstDate)} →{" "}
                    {period(item.lastDate)}
                  </p>
                ))}
              </section>
            ) : null}
            <p className="text-[11px] text-sunplex-muted-content">
              Kaynak: Gümrük veri havuzu
              {data.directory ? " + firma dizini" : ""}.
            </p>
          </div>
        ) : null}
      </aside>
    </div>,
  );
}

function SectionTitle({ icon, title }: { icon: ReactNode; title: string }) {
  return (
    <div className="flex items-center gap-2 text-sunplex-action-ink">
      {icon}
      <h3 className="text-sm font-black text-sunplex-content">{title}</h3>
    </div>
  );
}
function Stat({ label, value }: { label: string; value: string }) {
  return (
    <UiSectionPanel className="rounded-sunplex-panel border bg-sunplex-surface p-4">
      <p className="text-lg font-black">{value}</p>
      <p className="mt-1 text-[10px] font-black uppercase text-sunplex-muted-content">
        {label}
      </p>
    </UiSectionPanel>
  );
}
function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sunplex-muted-content">{label}</dt>
      <dd className="font-bold">{value}</dd>
    </div>
  );
}
function InfoRow({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 text-sunplex-muted-content">{icon}</span>
      <div className="min-w-0">
        <dt className="text-[10px] font-black uppercase text-sunplex-muted-content">
          {label}
        </dt>
        <dd className="mt-1 break-words text-xs font-bold text-sunplex-secondary">
          {children}
        </dd>
      </div>
    </div>
  );
}
function DetailPageControls({
  label,
  page,
  loading,
  onChange,
}: {
  label: string;
  page?: DetailPage;
  loading: boolean;
  onChange: (offset: number, search: string) => void;
}) {
  if (!page) return null;
  return (
    <div className="mt-3 space-y-2 text-xs">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onChange(
            0,
            String(new FormData(event.currentTarget).get("search") ?? ""),
          );
        }}
        className="flex gap-2"
      >
        <UiInput
          key={page.search}
          name="search"
          defaultValue={page.search}
          aria-label={label}
          placeholder={label}
          maxLength={100}
          className="min-w-0 flex-1 rounded-sunplex-control border p-2"
        />
        <UiButton
          disabled={loading}
          className="rounded-sunplex-control border px-3 disabled:opacity-50"
        >
          Ara
        </UiButton>
      </form>
      <PageButtons
        page={page}
        loading={loading}
        onChange={(offset) => onChange(offset, page.search)}
      />
    </div>
  );
}
function PageButtons({
  page,
  loading,
  onChange,
}: {
  page?: { offset: number; limit: number; total: number; hasMore: boolean };
  loading: boolean;
  onChange: (offset: number) => void;
}) {
  if (!page || page.total <= 0) return null;
  return (
    <div className="mt-3 flex items-center justify-between gap-2 text-xs">
      <UiButton
        type="button"
        disabled={loading || page.offset === 0}
        onClick={() => onChange(Math.max(0, page.offset - page.limit))}
        className="rounded-sunplex-control border px-3 py-2 font-bold disabled:opacity-40"
      >
        Önceki
      </UiButton>
      <span className="text-sunplex-muted-content">
        {page.offset + 1}–{Math.min(page.offset + page.limit, page.total)} /{" "}
        {number(page.total)}
        {loading ? " · Yükleniyor" : ""}
      </span>
      <UiButton
        type="button"
        disabled={loading || !page.hasMore}
        onClick={() => onChange(page.offset + page.limit)}
        className="rounded-sunplex-control border px-3 py-2 font-bold disabled:opacity-40"
      >
        Sonraki
      </UiButton>
    </div>
  );
}
