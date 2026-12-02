export const AUDIT_MODULES = [
  ['oturum', 'Oturum', '/auth/token'],
  ['dashboard', 'Genel Bakış', '/admin/dashboard'],
  ['musteriler', 'Müşteriler', '/admin/musteriler'],
  ['urunler', 'Ürünler', '/admin/urunler', '/admin/receteler'],
  ['satis_siparisleri', 'Satış Siparişleri', '/admin/satis-siparisleri'],
  ['uretim_emirleri', 'Üretim Emirleri', '/admin/uretim-emirleri'],
  ['makine_havuzu', 'Makineler', '/admin/makine-havuzu', '/admin/makineler'],
  ['is_yukler', 'Makine İş Yükleri', '/admin/is-yukler'],
  ['gantt', 'Gantt Planı', '/admin/gantt'],
  ['stoklar', 'Stoklar', '/admin/stoklar'],
  ['satin_alma', 'Satın Alma', '/admin/satin-alma'],
  ['hareketler', 'Stok Hareketleri', '/admin/hareketler'],
  ['operator', 'Operatör', '/admin/operator'],
  ['tanimlar', 'Tanımlar', '/admin/tanimlar'],
  ['tedarikci', 'Tedarikçiler', '/admin/tedarikci'],
  ['kullanicilar', 'Kullanıcılar', '/admin/users', '/admin/user_roles', '/user_roles'],
  ['site_ayarlari', 'Site Ayarları', '/admin/site_settings', '/admin/site-settings'],
  ['medyalar', 'Medya', '/admin/storage'],
  ['veritabani', 'Veritabanı', '/admin/db'],
  ['audit', 'İşlem Geçmişi', '/admin/audit-logs'],
  ['tema', 'Panel Teması', '/admin/panel-theme'],
  ['crm', 'Firma ve Satış Takibi', '/admin/crm'],
  ['yazilim_gorevleri', 'Yazılım Görevleri', '/admin/page-feedback'],
  ['sevkiyat', 'Sevkiyat', '/admin/sevkiyat'],
  ['mal_kabul', 'Mal Kabul', '/admin/mal-kabul'],
  ['web_sayfasi', 'Promats İçerik Yönetimi', '/admin/web/promats', '/admin/contacts'],
  ['baglantilar', 'Bağlantılar', '/admin/promats-mcp', '/admin/promats/oauth'],
] as const;

type KnownModuleKey = typeof AUDIT_MODULES[number][0];
export type AuditModuleKey = KnownModuleKey | 'diger';
export const AUDIT_MODULE_KEYS: [AuditModuleKey, ...AuditModuleKey[]] = [
  'diger', ...AUDIT_MODULES.map(([key]) => key),
];

const activityRules: Record<string, string> = {
  'AUTH_SIGN_IN': 'Panele giriş yaptı.',
  'PANEL_THEME_MCP_SAVED': 'MCP üzerinden panel temasını kaydetti.',
  'PANEL_THEME_MCP_RESTORED': 'MCP üzerinden önceki panel temasını geri yükledi.',
  'CRM_RESEARCH_CREATED': 'Firma araştırması başlattı.',
  'CRM_ENRICHMENT_APPLIED': 'Firma bilgilerine araştırma sonuçlarını uyguladı.',
  'CRM_DEAL_STAGE_CHANGED': 'Satış fırsatının aşamasını değiştirdi.',
  'CRM_STAGE_RENAMED': 'Satış aşamasının adını değiştirdi.',
  'CRM_DEAL_CREATED': 'Satış fırsatı oluşturdu.',
  'CRM_DEAL_UPDATED': 'Satış fırsatını güncelledi.',
  'CRM_TASK_ASSIGNED': 'Satış takip görevini atadı.',
  'CRM_LEAD_CREATED': 'Satış talebi oluşturdu.',
  'CRM_OFFER_EXPIRED': 'Süresi dolan teklifi kapattı.',
  'CRM_SOURCE_PACKAGE_APPLIED': 'Firma adaylarını içe aktardı.',
  'PUT /admin/panel-theme': 'Panel temasını kaydetti.',
  'PUT /admin/panel-theme/preference': 'Kendi panel tema tercihini değiştirdi.',
  'POST /admin/panel-theme/restore': 'Önceki panel temasını geri yükledi.',
  'POST /admin/stoklar/:id/duzelt': 'Stok miktarını düzeltti.',
  'PUT /admin/urunler/:id/medya': 'Ürünün görsellerini güncelledi.',
  'POST /admin/crm/sirketler/:id/arastirmalar': 'Firma araştırması başlattı.',
  'POST /admin/crm/veri-tamamlama/isler/:id/uygula': 'Firma bilgilerine araştırma sonuçlarını uyguladı.',
  'POST /admin/crm/veri-tamamlama/bulgu-onizle': 'Firma bilgisi değişikliklerini önizledi.',
  'POST /admin/crm/veri-tamamlama/kimlik-onizle': 'Firma kimlik bilgilerini önizledi.',
  'POST /admin/crm/veri-tamamlama/arastir': 'Firma bilgilerini araştırdı.',
  'PATCH /admin/crm/firsatlar/:id/asama': 'Satış fırsatının aşamasını değiştirdi.',
  'PATCH /admin/crm/asamalar/:id': 'Satış aşamasını güncelledi.',
  'POST /admin/page-feedback': 'Yazılım görevi oluşturdu.',
  'PATCH /admin/page-feedback/:id': 'Yazılım görevini güncelledi.',
  'POST /admin/page-feedback/:id/comments': 'Yazılım görevine yorum ekledi.',
  'POST /admin/storage/assets': 'Medya dosyası ekledi.',
  'POST /admin/makine-havuzu/ata': 'Makine ataması yaptı.',
  'PUT /admin/tanimlar/kaliplar/:id/uyumlu-makineler': 'Kalıbın uyumlu makinelerini güncelledi.',
  'POST /admin/users/:id/roles': 'Kullanıcının yetkilerini değiştirdi.',
  'POST /admin/users/:id/active': 'Kullanıcının hesap durumunu değiştirdi.',
  'POST /admin/users/:id/password': 'Kullanıcının parolasını değiştirdi.',
  'POST /admin/operator/gunluk-giris': 'Operatör günlük kaydı girdi.',
  'POST /admin/operator/baslat': 'Üretim işini başlattı.',
  'POST /admin/operator/bitir': 'Üretim işini tamamladı.',
  'POST /admin/operator/kalip-degisimi/baslat': 'Kalıp değişimini başlattı.',
  'POST /admin/satis-siparisleri/islemler/uretime-aktar': 'Satış siparişini üretime aktardı.',
  'POST /admin/promats-mcp/jetonlar': 'Bir MCP erişim anahtarı oluşturdu.',
  'PATCH /admin/promats-mcp/jetonlar/:id/kapsamlar': 'MCP bağlantısının kapsamlarını güncelledi.',
  'DELETE /admin/promats-mcp/jetonlar/:id': 'Bir MCP erişim anahtarını iptal etti.',
  'PUT /admin/site_settings/:key': 'Site ayarını güncelledi.',
  'POST /admin/site_settings/bulk-upsert': 'Site ayarlarını toplu olarak güncelledi.',
  'POST /admin/web/promats/revalidate': 'Promats site önbelleğini yenileme isteği gönderdi.',
};

function withoutApiPrefix(path: string): string {
  return path.replace(/^\/api(?:\/v\d+)?(?=\/)/, '');
}

export function detectAuditModule(path: string): { key: AuditModuleKey; label: string } {
  const relativePath = withoutApiPrefix(path);
  for (const [key, label, ...prefixes] of AUDIT_MODULES) {
    if (prefixes.some((prefix) => relativePath === prefix || relativePath.startsWith(prefix + '/'))) {
      return { key, label };
    }
  }
  return { key: 'diger', label: 'Diğer İşlemler' };
}

type Activity = { action: string; method: string; path: string; route: string | null; status_code: number };

export function describeAuditActivity(item: Activity): string {
  const module = detectAuditModule(item.path);
  const route = withoutApiPrefix(item.route ?? item.path);
  const specific = activityRules[item.action] ?? activityRules[`${item.method} ${route}`];
  if (item.status_code >= 400) {
    return module.key === 'diger'
      ? 'Paneldeki işlem tamamlanamadı.'
      : `${module.label} bölümündeki işlem tamamlanamadı.`;
  }
  if (specific) return specific;
  const area = module.key === 'diger' ? 'Panelde' : `${module.label} bölümünde`;
  if (item.method === 'DELETE') return `${area} bir kaydı sildi.`;
  if (item.method === 'PUT' || item.method === 'PATCH') return `${area} bir kaydı güncelledi.`;
  const moduleRoots = AUDIT_MODULES.find(([key]) => key === module.key)?.slice(2);
  if (item.method === 'POST' && moduleRoots?.some((root) => root === route)) return `${area} yeni bir kayıt oluşturdu.`;
  return `${area} bir işlem yaptı.`;
}
