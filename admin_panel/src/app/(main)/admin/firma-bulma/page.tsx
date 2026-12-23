"use client";
import { HealthBanner } from './ui/HealthBanner';
import { PageShell as UiPageShell, Button as UiButton, SectionPanel as UiSectionPanel, Table as UiTable } from "./ui/Controls";

/**
 * Firma Bulma (MOD-28).
 * Arama motoru ERP backend'inde çalışır; gümrük havuzu salt okunur erişilir.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  BarChart3,
  Building2,
  Database,
  Loader2,
  Radar,
  Search,
  Users,
} from "./ui/icons";
import { PageHeader } from "./ui/PageHeader";
import { RadarTradeWorkspace } from "./RadarTradeWorkspace";
import { ProfilPotansiyel } from "./ProfilPotansiyel";
import { FirmaAynasi } from "./FirmaAynasi";
import WebArastirma from "./WebArastirma";

const SektorAnalizi = dynamic(() => import("./SektorAnalizi").then(module => module.SektorAnalizi));
const FirmaArastirmaCron = dynamic(() => import("./FirmaArastirmaCron"));
const KelimeGtipBankasi = dynamic(() => import("./KelimeGtipBankasi"));
const YakinlikBankasi = dynamic(() => import("./yakinlik/YakinlikBankasi"));
import { CompanyAvatar } from "./CompanyAvatar";
import { countryDisplay } from "./countries";
import { RadarFirmaDetayDrawer } from "./RadarFirmaDetayDrawer";
import { useFirmaBulma, type CompanyWebInput, type RadarAdayi } from "./firma-bulma-api";

function tarihYaz(deger: string | null | undefined) {
  if (!deger) return "—";
  const tarih = new Date(deger);
  return Number.isNaN(tarih.getTime())
    ? String(deger).slice(0, 10)
    : tarih.toLocaleDateString("tr-TR");
}

export default function FirmaBulmaPage() {
  const firmaBulma = useFirmaBulma();
  const [aktifSekme, setAktifSekme] = useState<
    "profil" | "ayna" | "sektor" | "ara" | "adaylar" | "web" | "cron" | "kelime-bankasi" | "yakinlik"
  >("profil");
  const [durum, setDurum] = useState<{
    yapilandirildi: boolean;
    kaynak: string;
    iletisimHavuzuHazir: boolean;
    ortakHavuzYazilabilir: boolean;
  } | null>(null);
  const [hata, setHata] = useState("");
  const [webInput, setWebInput] = useState<CompanyWebInput>({ name: "" });
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get("sekme") === "cron") {
      setAktifSekme("cron");
      return;
    }
    if (params.get("sekme") === "kelime-bankasi") {
      setAktifSekme("kelime-bankasi");
      return;
    }
    if (params.get("sekme") === "yakinlik") {
      setAktifSekme("yakinlik");
      return;
    }
    if (params.get("sekme") !== "web") return;
    setWebInput({ name: params.get("webFirma")?.slice(0,160) ?? "", country: params.get("webUlke")?.slice(0,80) });
    setAktifSekme("web");
  }, []);

  useEffect(() => {
    firmaBulma
      .durum()
      .then(setDurum)
      .catch((e) => setHata((e as Error).message));
  }, []);

  return (
    <div data-template="desktop" data-firma-bulma-surface>
      <div data-ui-workspace="page">
        <UiPageShell className="w-full space-y-6">
          <PageHeader
            title="Potansiyel Müşteriler"
            description="Firma profilinize göre potansiyel müşterileri bulun, iletişim bilgilerini zenginleştirin ve CRM'e aktarın."
            breadcrumbs={[{ label: "Firma ve Müşteri Bulma" }]}
          />

          <nav
            aria-label="Firma bulma bölümleri"
            className="flex flex-wrap gap-2 rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface p-3 shadow-sunplex-card"
          >
            {(
              [
                ["profil", "Potansiyel Müşteriler", Radar],
                ["ayna", "Firma Aynası", Building2],
                ["sektor", "Hedef Pazar Araştırması", BarChart3],
                ["ara", "Müşteri Arama", Search],
                ["web", "Web Araştırması", Search],
                ["adaylar", "CRM Adayları", Users],
                ["kelime-bankasi", "Anahtar Kelime & GTİP Bankası", Database],
                ["yakinlik", "Müşteri Yakınlık Bankası", Users],
                ["cron", "Araştırma ve cron", Database],
              ] as const
            ).map(([id, etiket, Ikon]) => (
              <UiButton
                key={id}
                type="button"
                onClick={() => setAktifSekme(id)}
                aria-current={aktifSekme === id ? "page" : undefined}
                className={`inline-flex items-center gap-2 rounded-sunplex-panel px-4 py-2.5 text-sm font-black transition ${aktifSekme === id ? "bg-sunplex-emphasis text-sunplex-on-emphasis" : "border border-sunplex-line bg-sunplex-surface text-sunplex-secondary hover:bg-sunplex-muted"}`}
              >
                <Ikon size={15} /> {etiket}
              </UiButton>
            ))}
          </nav>

          {hata ? (
            <p
              role="alert"
              className="rounded-sunplex-panel bg-sunplex-danger-soft p-4 text-sm font-bold text-sunplex-danger-ink"
            >
              {hata}
            </p>
          ) : null}
          {durum?.yapilandirildi === false ? (
            <div className="rounded-sunplex-panel border border-dashed border-sunplex-warning-line bg-sunplex-warning-soft p-6 text-sm text-sunplex-warning-ink">
              <p className="font-black">
                Gümrük veri havuzu bağlantısı hazır değil
              </p>
              <p className="mt-2 text-xs leading-5">
                ERP motoru etkin; gümrük veri havuzuna salt okunur bağlantı
                kurulamadı. Sistem yöneticisi bağlantıyı kontrol etmelidir.
              </p>
            </div>
          ) : null}
          {durum?.yapilandirildi ? (
            <HealthBanner tone={durum.iletisimHavuzuHazir ? "good" : "attention"} title="Veri havuzu bağlantısı"
              description={`Gümrük kayıtlarına erişiliyor · ${durum.ortakHavuzYazilabilir ? "Ortak iletişim havuzuna kayıt yapılabilir" : durum.iletisimHavuzuHazir ? "İletişim bilgileri görüntülenebilir" : "İletişim havuzu bağlı değil"}`} />
          ) : null}

          {aktifSekme === "ara" ? (
            <div className="rounded-sunplex-panel border border-sunplex-warning-line bg-sunplex-warning-soft p-4 text-sm text-sunplex-warning-ink">
              <strong className="font-black">
                Bu liste seçilen ürünün doğrulanmış kullanıcıları değildir.
              </strong>
              <p className="mt-1 text-xs leading-5">
                Gümrük kaydına göre seçilen HS kodundan <strong>ithal etmiş</strong>{" "}
                veya ihraç etmiş firmaları gösterir. Sevkiyat ve son sevkiyat kanıtı
                sonuç satırlarında açıkça yer alır.
              </p>
            </div>
          ) : null}

          {aktifSekme === "profil" && durum?.yapilandirildi ? (
            <ProfilPotansiyel />
          ) : null}
          {aktifSekme === "ayna" && durum?.yapilandirildi ? <FirmaAynasi /> : null}
          {aktifSekme === "sektor" && durum?.yapilandirildi ? (
            <SektorAnalizi onOpenProfile={() => setAktifSekme("profil")} />
          ) : null}
          {aktifSekme === "ara" && durum?.yapilandirildi ? (
            <RadarTradeWorkspace />
          ) : null}
          {aktifSekme === "web" ? <WebArastirma initial={webInput} /> : null}
          {aktifSekme === "adaylar" ? <AdaylarSekmesi /> : null}
          {aktifSekme === "kelime-bankasi" ? <KelimeGtipBankasi /> : null}
          {aktifSekme === "yakinlik" ? <YakinlikBankasi /> : null}
          {aktifSekme === "cron" ? <FirmaArastirmaCron /> : null}
        </UiPageShell>
      </div>
    </div>
  );
}

function AdaylarSekmesi() {
  const firmaBulma = useFirmaBulma();
  const [items, setItems] = useState<RadarAdayi[]>([]);
  const [selected, setSelected] = useState<RadarAdayi | null>(null);
  const [hata, setHata] = useState("");
  const [yukleniyor, setYukleniyor] = useState(true);

  useEffect(() => {
    let aktif = true;
    firmaBulma
      .adaylar()
      .then((cevap) => {
        if (aktif) setItems(cevap.items);
      })
      .catch((e) => {
        if (aktif) setHata((e as Error).message);
      })
      .finally(() => {
        if (aktif) setYukleniyor(false);
      });
    return () => {
      aktif = false;
    };
  }, []);

  if (yukleniyor)
    return (
      <UiSectionPanel className="flex items-center justify-center gap-2 rounded-sunplex-panel border bg-sunplex-surface p-10 text-sm font-bold text-sunplex-muted-content">
        <Loader2 size={17} className="animate-spin" /> Yükleniyor
      </UiSectionPanel>
    );
  if (hata)
    return (
      <p
        role="alert"
        className="rounded-sunplex-panel bg-sunplex-danger-soft p-4 text-sm font-bold text-sunplex-danger-ink"
      >
        {hata}
      </p>
    );
  return (
    <section className="overflow-hidden rounded-sunplex-panel border border-sunplex-line bg-sunplex-surface shadow-sunplex-card">
      <div className="border-b border-sunplex-line p-4">
        <h2 className="font-black text-sunplex-content">
          CRM'e aktarılan potansiyel müşteriler
        </h2>
        <p className="mt-1 text-xs text-sunplex-muted-content">
          Firma Bulma sonuçlarından satış takibi için CRM'e aktarılan firmalar.
        </p>
      </div>
      {!items.length ? (
        <div className="p-10 text-center text-sm font-bold text-sunplex-muted-content">
          Henüz CRM'e potansiyel müşteri aktarılmamış.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <UiTable className="w-full min-w-[980px] text-left text-sm">
            <thead className="bg-sunplex-muted text-[10px] font-black uppercase tracking-widest text-sunplex-muted-content">
              <tr>
                <th className="px-4 py-3">Firma</th>
                <th className="px-4 py-3">Ülke</th>
                <th className="px-4 py-3">Web</th>
                <th className="px-4 py-3">E-posta</th>
                <th className="px-4 py-3">Kanıt</th>
                <th className="px-4 py-3">Eklenme</th>
                <th className="px-4 py-3">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sunplex-line">
              {items.map((item) => (
                <tr
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelected(item)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") setSelected(item);
                  }}
                  className="cursor-pointer hover:bg-sunplex-action-soft"
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <CompanyAvatar name={item.unvan} domain={item.web} />
                      <span className="font-black text-sunplex-content">
                        {item.unvan}
                      </span>
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs font-bold text-sunplex-secondary">
                    {countryDisplay(item.ulke)}
                  </td>
                  <td className="max-w-[160px] truncate px-4 py-3 text-xs text-sunplex-muted-content">
                    {item.web ?? "—"}
                  </td>
                  <td className="px-4 py-3 text-xs text-sunplex-muted-content">
                    {item.eposta ?? "—"}
                  </td>
                  <td className="max-w-md px-4 py-3 text-xs text-sunplex-muted-content">
                    <span className="line-clamp-2">{item.notlar ?? "—"}</span>
                  </td>
                  <td className="px-4 py-3 text-xs text-sunplex-muted-content">
                    {tarihYaz(item.olusturulma)}
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/admin/crm?firma=${item.id}`}
                      onClick={(event) => event.stopPropagation()}
                      className="text-xs font-black text-sunplex-info-ink hover:underline"
                    >
                      CRM kartını aç
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </UiTable>
        </div>
      )}
      {selected ? (
        <RadarFirmaDetayDrawer
          company={{
            rol: "alici",
            ad: selected.unvan,
            ulke: selected.ulke,
            ulkeKodu: null,
            sevkiyat: 0,
            sonSevkiyatAyi: null,
          }}
          onClose={() => setSelected(null)}
          actions={
            <Link
              href={`/admin/crm?firma=${selected.id}`}
              className="inline-flex min-h-10 items-center rounded-sunplex-panel bg-sunplex-emphasis px-4 text-xs font-black text-sunplex-on-emphasis"
            >
              CRM firma kartını aç
            </Link>
          }
        />
      ) : null}
    </section>
  );
}
