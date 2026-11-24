import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

import { PROMATS_WEB_SETTINGS_PREFIX, settingDetailPath } from '@/navigation/settings-routes';

const fields = {
  general: [
    ['contact_info', 'İletişim bilgileri', 'Adres, telefon, e-posta ve WhatsApp'],
    ['socials', 'Sosyal medya bağlantıları', 'Web sitesindeki sosyal medya adresleri'],
    ['contact_map_embed_url', 'İletişim haritası', 'Harita yerleştirme adresi'],
    ['ekatalog_url', 'E-katalog', 'Varsayılan katalog bağlantısı'],
    ['ekatalog_url.locale.tr', 'Türkçe e-katalog', 'Türkçe sayfada açılan katalog'],
    ['ekatalog_url.locale.en', 'İngilizce e-katalog', 'İngilizce sayfada açılan katalog'],
    ['footer_copyright', 'Alt bilgi telif metni', 'Web sitesinin alt kısmında gösterilen metin'],
  ],
  brand_media: [
    ['site_logo', 'Web sitesi logosu', 'Ana logo dosyasının adresi'],
    ['site_logo_light', 'Açık görünüm logosu', 'Açık görünümde kullanılan logo'],
    ['site_logo_dark', 'Koyu görünüm logosu', 'Koyu görünümde kullanılan logo'],
    ['site_favicon', 'Tarayıcı simgesi', 'Tarayıcı sekmesindeki simge'],
    ['site_og_default_image', 'Paylaşım görseli', 'Varsayılan sosyal paylaşım görseli'],
  ],
  analytics: [
    ['ga4_measurement_id', 'Google Analytics ölçüm kimliği', 'G- ile başlayan GA4 kimliği'],
    ['ga4_property_id', 'Google Analytics mülk kimliği', 'Raporlamada kullanılan mülk kimliği'],
    ['gtm_container_id', 'Google Tag Manager', 'GTM ile başlayan kapsayıcı kimliği'],
    ['facebook_pixel_id', 'Meta Pixel', 'Meta ölçüm kimliği'],
    ['google_site_verification', 'Google site doğrulaması', 'Site sahipliği doğrulama değeri'],
    ['cookie_consent', 'Çerez izni', 'Web sitesindeki çerez tercihleri yapılandırması'],
  ],
} as const;

export function WebSettingsLinks({ tab }: { tab: keyof typeof fields }) {
  return (
    <ul className="divide-y rounded-lg border">
      {fields[tab].map(([key, title, description]) => (
        <li key={key}>
          <Link
            className="flex items-center justify-between gap-3 rounded-md px-4 py-3 hover:bg-muted focus-visible:outline-ring"
            href={settingDetailPath(PROMATS_WEB_SETTINGS_PREFIX + key, '*', tab)}
            prefetch={false}
          >
            <span className="min-w-0">
              <span className="block text-sm font-medium">{title}</span>
              <span className="block text-xs text-muted-foreground">{description}</span>
            </span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
