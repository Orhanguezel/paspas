import { buildAdminSidebarItems } from '@/navigation/sidebar/sidebar-items';
import type { PromatsMcpTest, PromatsScope } from '@/integrations/endpoints/admin/promats_mcp.endpoints';

export const erpActions = { view: 'Görüntüleme', create: 'Oluşturma', update: 'Düzenleme', delete: 'Silme' } as const;
export const mcpActions = { read: 'Görüntüleme', write: 'Düzenleme', file: 'Dosya', delete: 'Silme' } as const;
type McpAction = keyof typeof mcpActions;

type Module = { key: string; title: string; url: string; permission?: string; comingSoon?: boolean };
const extraModules: Module[] = [
  { key: 'dashboard', title: 'Gösterge Paneli', url: '/admin/dashboard' },
  { key: 'musteriler', title: 'Müşteriler', url: '/admin/musteriler' },
  { key: 'receteler', title: 'Ürün Reçeteleri', url: '/admin/urunler' },
  { key: 'makineler', title: 'Makineler', url: '/admin/makineler', permission: 'makine_havuzu' },
  { key: 'makine_havuzu', title: 'Makine Havuzu', url: '/admin/makine-havuzu' },
  { key: 'is_yukler', title: 'Makine İş Yükleri', url: '/admin/is-yukler' },
  { key: 'gantt', title: 'Gantt Planı', url: '/admin/gantt' },
  { key: 'calisma_duzeni', title: 'Çalışma Düzeni', url: '/admin/calisma-duzeni', permission: 'makine_havuzu' },
  { key: 'tanimlar', title: 'Tanımlar', url: '/admin/tanimlar' },
  { key: 'vardiyalar', title: 'Vardiyalar', url: '/admin/tanimlar?tab=vardiyalar', permission: 'tanimlar' },
  { key: 'tatil_gunleri', title: 'Tatil Günleri', url: '/admin/calisma-duzeni', permission: 'makine_havuzu' },
  { key: 'hafta_sonu_planlari', title: 'Takvim İstisnaları', url: '/admin/calisma-duzeni', permission: 'makine_havuzu' },
  { key: 'makine_kapama', title: 'Makine Kapama', url: '/admin/tanimlar?tab=makine-kapama', permission: 'makine_havuzu' },
  { key: 'kategoriler', title: 'Kategoriler', url: '/admin/urunler', permission: 'urunler' },
  { key: 'vardiya_analizi', title: 'Vardiya Analizi', url: '/admin/vardiya-analizi' },
  { key: 'gorevler', title: 'Görevler', url: '/admin/gorevler' },
  { key: 'crm_veri_tamamlama', title: 'CRM Veri Tamamlama ve Aktarım', url: '/admin/musteriler/arastirma', permission: 'crm_pipeline' },
  { key: 'promats_mcp', title: 'Promats Bağlantıları', url: '/admin/site-settings?ayar=mcp' },
];

const permissions: Record<string, string> = {
  is_ortaklari: 'musteriler',
  calisma_planlari: 'makine_havuzu',
  uretim_tanimlari: 'tanimlar',
  kaliplar: 'tanimlar',
  durus_nedenleri: 'tanimlar',
  birimler: 'tanimlar',
  crm: 'crm_pipeline',
  crm_takip: 'crm_aktiviteler',
  firsat: 'crm_firsatlar',
  kullanicilar: 'users',
  site_settings: 'app_settings',
  baglantilar: 'app_settings',
  audit_logs: 'audit',
  iletisim_mesajlari: 'contacts',
};

const sidebarModules: Module[] = buildAdminSidebarItems().flatMap((group) =>
  group.items.flatMap(({ subItems, ...item }) => [item, ...(subItems ?? [])]),
);
const allModules = [...new Map([...sidebarModules, ...extraModules].map((modul) => [modul.key, modul])).values()];

type ToolGroup = { action: McpAction; scopes: readonly PromatsScope[]; names: readonly string[] };
const erpRead: ToolGroup = { action: 'read', scopes: ['okuma'], names: ['erp_listele', 'erp_kayit_oku'] };
const crmRead: ToolGroup = {
  action: 'read', scopes: ['crm_okuma'],
  names: ['crm_adaylari_listele', 'crm_firmalari_ara', 'crm_firma_oku', 'crm_firma_calismasi_oku', 'crm_kaynak_celiskileri_oku', 'crm_is_durumu_oku'],
};
const crmResearch: ToolGroup = {
  action: 'write', scopes: ['crm_okuma', 'crm_arastirma'],
  names: ['crm_kaynak_uzlastirma_onizle', 'crm_bilgileri_doldur_onizle', 'crm_kimlik_onizle', 'crm_arastirma_bulgusu_onizle'],
};
const crmFile: ToolGroup = { action: 'file', scopes: ['crm_okuma', 'crm_aktarim'], names: ['crm_excel_onizle'] };

const moduleTools: Record<string, ToolGroup[]> = {
  ajan_ofisi: [
    { action:'read', scopes:['ofis_oku'], names:['lola_ofis_durumu','lola_projeleri_listele','lola_ajanlari_listele','lola_gorevleri_listele','lola_gorev_oku','lola_bildirimleri_listele'] },
    { action:'write', scopes:['ofis_oku','ofis_yaz'], names:['lola_ofis_rehberi','lola_gorev_olustur','lola_gorev_yorum_ekle','lola_ceo_talimat_ver','lola_islemi_onayla'] },
  ],
  urunler: [erpRead],
  satis_siparisleri: [erpRead],
  stoklar: [erpRead],
  uretim_emirleri: [erpRead],
  crm: [crmRead, crmResearch, crmFile],
  crm_veri_tamamlama: [crmRead, crmResearch, crmFile],
  firma_kurulumu: [
    { action: 'read', scopes: ['teklif_kurali_oku'], names: ['teklif_kurali_oku'] },
    { action: 'write', scopes: ['teklif_kurali_oku', 'teklif_kurali_yaz'], names: ['teklif_kurali_onizle'] },
  ],
  yazilim_gorevleri: [
    { action: 'read', scopes: ['okuma'], names: ['notlari_listele', 'not_oku'] },
    { action: 'write', scopes: ['not'], names: ['not_ac_onizle', 'not_yorum_onizle', 'not_durum_onizle'] },
  ],
  ozel_sayfalar: [
    { action: 'read', scopes: ['panel_sayfa'], names: ['panel_sayfalari_listele', 'panel_sayfa_oku'] },
    { action: 'write', scopes: ['panel_sayfa'], names: ['panel_sayfa_taslak_onizle'] },
  ],
  panel_tema: [
    { action: 'read', scopes: ['tema_oku'], names: ['tema_listele', 'tema_oku', 'tema_rolleri', 'tema_gecmisi'] },
    { action: 'write', scopes: ['tema_oku', 'tema_yaz'], names: ['tema_degistir_onizle', 'tema_geri_yukle_onizle'] },
  ],
  promats_mcp: [{ action: 'read', scopes: [], names: ['baglanti_testi'] }],
};

const approvalTools: Record<string, string> = {
  firma_kurulumu: 'islemi_onayla',
  yazilim_gorevleri: 'islemi_onayla',
  ozel_sayfalar: 'islemi_onayla',
  panel_tema: 'islemi_onayla',
  crm: 'crm_onizlemeyi_uygula',
  crm_veri_tamamlama: 'crm_onizlemeyi_uygula',
};

export function buildMcpModules(test: PromatsMcpTest) {
  const active = test.durum === 'etkin';
  const katalog = new Map((test.tumAraclar ?? []).map((tool) => [tool.ad, tool]));
  const enabled = new Set((active ? test.katalog?.araclar ?? [] : []).map((tool) => tool.ad));
  const erpPermissions = new Set(active ? test.erpIzinleri ?? [] : []);
  const given = new Set(test.kapsamlar);
  const knownTools = new Set([
    ...Object.values(moduleTools).flatMap((groups) => groups.flatMap((group) => group.names)),
    ...Object.values(approvalTools),
  ]);
  return allModules.map((modul) => {
    const groups = moduleTools[modul.key] ?? [];
    const actions = (Object.keys(mcpActions) as McpAction[]).map((action) => {
      const group = groups.find((candidate) => candidate.action === action);
      return {
        key: action, label: mcpActions[action],
        checked: !modul.comingSoon && !!group?.names.some((name) => enabled.has(name)),
      };
    });
    const tools = groups.flatMap((group) => group.names.flatMap((name) => {
      const matched = katalog.get(name);
      return matched ? [{ ...matched, active: enabled.has(name), missing: group.scopes.filter((scope) => !given.has(scope)) }] : [];
    }));
    const approval = katalog.get(approvalTools[modul.key]);
    if (approval) {
      tools.push({ ...approval, active: enabled.has(approval.ad) && actions.some((action) => action.key !== 'read' && action.checked), missing: [] });
    }
    if (modul.key === 'promats_mcp') {
      tools.push(...[...katalog.values()].filter((tool) => !knownTools.has(tool.ad))
        .map((tool) => ({ ...tool, active: enabled.has(tool.ad), missing: [] })));
    }
    const permissionKey = `admin.${modul.permission ?? permissions[modul.key] ?? modul.key}`;
    const erp = Object.entries(erpActions).map(([action, label]) => ({
      label, checked: !modul.comingSoon && erpPermissions.has(`${permissionKey}.${action}`),
    }));
    return { ...modul, actions, erp, tools, erpMatrixDefined: erpPermissions.has(`${permissionKey}.view`) };
  });
}
export type McpModule = ReturnType<typeof buildMcpModules>[number];
