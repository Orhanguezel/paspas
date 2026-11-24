// =============================================================
// FILE: src/navigation/sidebar/sidebar-items.ts
// Paspas Üretim ERP — Sidebar navigasyonu (gruplu)
// =============================================================

import {
  ArrowLeftRight, BookOpen, Bot, BriefcaseBusiness, Building2, CalendarDays, CalendarRange,
  ChartColumn, CircuitBoard, ClipboardList, Cpu, Factory, FilePenLine, FileSearch, Globe,
  Handshake, Inbox, Layers3, LayoutGrid, Link2, ListTodo, Package, PackageCheck, Palette,
  Play, Radar, ReceiptText, Ruler, Settings, ShoppingCart, SlidersHorizontal, Target,
  TimerOff, Truck, UserRound, Users, Warehouse, Wrench, type LucideIcon,
} from "lucide-react";

import type { TranslateFn } from "@/i18n";
import type { AdminNavKey, PanelRole } from "@/navigation/permissions";
import { getAdminNavRoles } from "@/navigation/permissions";

export interface NavSubItem {
  key: AdminNavItemKey;
  title: string;
  url: string;
  icon: LucideIcon;
  comingSoon?: boolean;
}

export interface NavMainItem extends NavSubItem {
  subItems?: NavSubItem[];
}

export interface NavGroup {
  id: number;
  key: AdminNavGroupKey | "favorites";
  menuKey: `group-${AdminNavGroupKey | "favorites"}`;
  icon: LucideIcon;
  label?: string;
  items: NavMainItem[];
}

export type AdminSidebarRole = PanelRole;

export type AdminNavItemKey = AdminNavKey;

export type AdminNavGroupKey = "overview" | "production" | "logistics" | "sales" | "teklif" | "website" | "system" | "other";

export type AdminNavConfigItem = {
  key: AdminNavItemKey;
  url: string;
  icon: LucideIcon;
  comingSoon?: boolean;
  roles?: AdminSidebarRole[];
  subItems?: AdminNavConfigItem[];
};

export type AdminNavConfigGroup = {
  id: number;
  key: AdminNavGroupKey;
  icon: LucideIcon;
  items: AdminNavConfigItem[];
};

const connections = (source: string): AdminNavConfigItem => ({
  key: "baglantilar",
  url: `/admin/sistem?tab=site-ayarlari&ayar=api&kaynak=${source}`,
  icon: Link2,
  roles: ["admin"],
});
const withConnections = (item: AdminNavConfigItem): AdminNavConfigItem => ({
  ...item,
  subItems: [item, connections(item.key)],
});

export const adminNavConfig: AdminNavConfigGroup[] = [
  // ─── Genel ───
  {
    id: 1,
    key: "overview",
    icon: LayoutGrid,
    items: [
      // V2: görevler (tasks/notifications) buraya eklenecek
      // { key: 'gorevler', url: '/admin/gorevler', icon: ClipboardList, roles: ['admin', 'operator', 'satin_almaci'] },
      {
        key: "is_ortaklari",
        url: "/admin/musteriler",
        icon: Handshake,
        roles: ["admin", "satin_almaci"],
        subItems: [
          { key: "musteriler", url: "/admin/musteriler", icon: Users, roles: ["admin"] },
          { key: "tedarikci", url: "/admin/tedarikci", icon: Building2, roles: ["admin", "satin_almaci"] },
          connections("is_ortaklari"),
        ],
      },
      { key: "urunler", url: "/admin/urunler", icon: Package, roles: ["admin"] },

      {
        key: "uretim_tanimlari",
        url: "/admin/makineler",
        icon: Wrench,
        roles: ["admin"],
        subItems: [
          { key: "makineler", url: "/admin/makineler", icon: CircuitBoard, roles: ["admin"] },
          { key: "kaliplar", url: "/admin/tanimlar?tab=kaliplar", icon: Layers3, roles: ["admin"] },
          { key: "durus_nedenleri", url: "/admin/tanimlar?tab=durus-nedenleri", icon: TimerOff, roles: ["admin"] },
          { key: "birimler", url: "/admin/tanimlar?tab=birimler", icon: Ruler, roles: ["admin"] },
        ],
      },
      {
        key: "calisma_planlari",
        url: "/admin/calisma-duzeni",
        icon: CalendarDays,
        roles: ["admin"],
        subItems: [
          {key:"calisma_duzeni",url:"/admin/calisma-duzeni",icon:CalendarDays,roles:["admin"]},
        ],
      },
    ],
  },
  // ─── Üretim Süreçleri ───
  {
    id: 2,
    key: "production",
    icon: Factory,
    items: [
      { key: "satis_siparisleri", url: "/admin/satis-siparisleri", icon: ShoppingCart, roles: ["admin"] },
      { key: "uretim_emirleri", url: "/admin/uretim-emirleri", icon: Factory, roles: ["admin"] },
      { key: "is_yukler", url: "/admin/is-yukler", icon: Cpu, roles: ["admin"] },
      { key: "operator", url: "/admin/operator", icon: Play, roles: ["admin", "operator"] },
      { key: "gantt", url: "/admin/gantt", icon: CalendarRange, roles: ["admin", "operator"] },
      { key: "uretim_ozeti", url: "/admin/uretim-ozeti", icon: ChartColumn, roles: ["admin"] },
    ],
  },
  // ─── Lojistik & Stok ───
  {
    id: 3,
    key: "logistics",
    icon: Truck,
    items: [
      { key: "sevkiyat", url: "/admin/sevkiyat", icon: Truck, roles: ["admin", "nakliyeci"] },
      { key: "stoklar", url: "/admin/stoklar", icon: Warehouse, roles: ["admin", "satin_almaci"] },
      { key: "satin_alma", url: "/admin/satin-alma", icon: ReceiptText, roles: ["admin", "satin_almaci"] },
      { key: "mal_kabul", url: "/admin/mal-kabul", icon: PackageCheck, roles: ["admin", "satin_almaci"] },
      { key: "hareketler", url: "/admin/hareketler", icon: ArrowLeftRight, roles: ["admin", "satin_almaci"] },
    ],
  },
  // ─── Seyrek kullanılan modüller ───
  {
    id: 4,
    key: "sales",
    icon: BriefcaseBusiness,
    items: [
      { key: "firma_kurulumu", url: "/admin/firma-kurulumu", icon: SlidersHorizontal, roles: ["admin"] },
      { key: "firma_bulma", url: "/admin/firma-bulma", icon: Radar, roles: ["admin", "nakliyeci"] },
      { key: "crm", url: "/admin/crm", icon: UserRound, roles: ["admin"] },
      { key: "crm_takip", url: "/admin/crm/takip", icon: ListTodo, roles: ["admin"] },
      { key: "firsat", url: "/admin/firsat", icon: Target, roles: ["admin", "nakliyeci"] },
      { key: "teklifler", url: "/admin/teklifler", icon: FilePenLine, roles: ["admin", "nakliyeci"] },
    ],
  },
  {
    id: 5,
    key: "other",
    icon: ClipboardList,
    items: [
      { key: "yazilim_gorevleri", url: "/admin/yazilim-gorevleri", icon: ClipboardList, roles: ["admin"] },
      { key: "iletisim_mesajlari", url: "/admin/contacts", icon: Inbox, roles: ["admin"] },
      { key: "teklif_talepleri", url: "/admin/teklif-talepleri", icon: FileSearch, roles: ["admin", "nakliyeci"] },
      { key: "panel_tema", url: "/admin/tema", icon: Palette, roles: ["admin"] },
      withConnections({ key: "web_sayfasi", url: "/admin/web-sayfasi", icon: Globe, roles: ["admin"] }),
      withConnections({ key: "site_settings", url: "/admin/sistem", icon: Settings, roles: ["admin"] }),
      { key: "promats_mcp", url: "/admin/sistem?tab=site-ayarlari&ayar=mcp", icon: Bot, roles: ["admin"] },
      { key: "admin_documentation", url: "/admin/dokumantasyon", icon: BookOpen, roles: ["admin"] },
    ],
  },
];

export type AdminNavCopy = {
  labels: Record<AdminNavGroupKey, string>;
  items: Record<AdminNavItemKey, string>;
};

const FALLBACK_GROUP_LABELS: Record<AdminNavGroupKey, string> = {
  overview: "Genel",
  production: "Üretim Süreçleri",
  logistics: "Lojistik & Stok",
  sales: "Satış ve CRM",
  other: "Diğer Modüller",
  teklif: "Teklif Modülü",
  website: "Web Sitesi",
  system: "Sistem Yönetimi",
};

const FALLBACK_TITLES: Record<AdminNavItemKey, string> = {
  dashboard: "Dashboard",
  iletisim_mesajlari: "İletişim Mesajları",
  gorevler: "Görevler",
  urunler: "Ürünler",
  musteriler: "Müşteriler",
  is_ortaklari: "İş Ortakları",
  makineler: "Makineler",
  kaliplar: "Kalıplar",
  tatil_gunleri: "Tatil Günleri",
  satis_siparisleri: "Satış Siparişleri",
  uretim_emirleri: "Üretim Emirleri",
  makine_havuzu: "Makine Havuzu",
  is_yukler: "Makine İş Yükleri",
  gantt: "Gantt Planı",
  stoklar: "Malzeme Stokları",
  satin_alma: "Satın Alma",
  hareketler: "Hareketler",
  operator: "Operatör",
  tanimlar: "Tanımlar",
  vardiyalar: "Vardiyalar",
  durus_nedenleri: "Duruş Nedenleri",
  birimler: "Birimler",
  hafta_sonu_planlari: "Takvim İstisnaları",
  makine_kapama: "Makine Kapama",
  calisma_planlari: "Çalışma Planları",
  calisma_duzeni: "Çalışma düzeni",
  uretim_tanimlari: "Üretim Tanımları",
  tedarikci: "Tedarikçiler",
  kategoriler: "Kategoriler",
  sevkiyat: "Sevkiyat",
  mal_kabul: "Mal Kabul",
  audit_logs: "Audit Logları",
  kullanicilar: "Kullanıcılar",
  giris_ayarlari: "Giriş Ayarları",
  storage: "Medyalar",
  site_settings: "Sistem & Ayarlar",
  baglantilar: "Bağlantılar",
  db_admin: "Veritabanı",
  admin_documentation: "Dokumantasyon",
  vardiya_analizi: "Vardiya Analizi",
  uretim_ozeti: "Üretim Özeti",
  panel_tema: "Tema Yönetimi",
  web_sayfasi: "Promats İçerik Yönetimi",
  yazilim_gorevleri: "Yazılım Görevleri",
  promats_mcp: "Promats Bağlantıları",
  teklif_talepleri: "Teklif Talepleri",
  teklifler: "Teklifler",
  firma_kurulumu: "Firma Kurulumu",
  crm: "Firmalar",
  firma_bulma: "Firma Bulma",
  crm_takip: "Görev ve Takip",
  firsat: "Satış Fırsatları",
};

export function buildAdminSidebarItems(
  copy?: Partial<AdminNavCopy> | null,
  t?: TranslateFn,
  role: AdminSidebarRole | AdminSidebarRole[] = "admin",
): NavGroup[] {
  const roles = Array.isArray(role) ? role : [role];
  const labels = copy?.labels ?? ({} as AdminNavCopy["labels"]);
  const items = copy?.items ?? ({} as AdminNavCopy["items"]);

  const getTitle = (item: AdminNavConfigItem): string => {
    const tKey = `admin.dashboard.items.${item.key}`;
    const translated = t ? t(tKey) : "";
    return (
      items[item.key] || (translated && translated !== tKey ? translated : "") || FALLBACK_TITLES[item.key] || item.key
    );
  };

  const mapSubItems = (subItems: AdminNavConfigItem[] | undefined): NavSubItem[] | undefined => {
    if (!subItems?.length) return undefined;
    return subItems
      .filter((sub) => {
        const allowed = sub.roles ?? getAdminNavRoles(sub.key);
        if (!allowed?.length) return roles.includes("admin");
        return roles.some((current) => allowed.includes(current));
      })
      .map((sub) => ({
        key: sub.key,
        title: getTitle(sub),
        url: sub.url,
        icon: sub.icon,
        comingSoon: sub.comingSoon,
      }));
  };

  return adminNavConfig
    .map((group) => {
      const label =
        labels[group.key] ||
        (() => {
          if (!t) return "";
          const key = `admin.sidebar.groups.${group.key}`;
          const translated = t(key);
          return translated && translated !== key ? translated : "";
        })() ||
        FALLBACK_GROUP_LABELS[group.key] ||
        "";

      return {
        id: group.id,
        key: group.key,
        menuKey: `group-${group.key}` as const,
        icon: group.icon,
        label,
        items: group.items
          .filter((item) => {
            const allowed = item.roles ?? getAdminNavRoles(item.key);
            if (!allowed?.length) return roles.includes("admin");
            return roles.some((current) => allowed.includes(current));
          })
          .map((item) => ({
            key: item.key,
            title: getTitle(item),
            url: item.url,
            icon: item.icon,
            comingSoon: item.comingSoon,
            subItems: mapSubItems(item.subItems),
          })),
      };
    })
    .filter((group) => group.items.length > 0);
}
