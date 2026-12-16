export const WEB_ADMIN_PATH = '/admin/web-sayfasi';

export const WEB_SECTIONS = {
  urunler: 'products',
  sayfalar: 'pages',
  'sayfa-icerikleri': 'page-content',
  makaleler: 'articles',
  seo: 'seo',
  menu: 'menu',
  'sabit-yazilar': 'texts',
  tema: 'theme',
  'ana-sayfa': 'home-sections',
  dosyalar: 'files',
} as const;

type WebSection = keyof typeof WEB_SECTIONS;
export type ContentTab = typeof WEB_SECTIONS[WebSection];

export function contentTab(section: string): ContentTab | undefined {
  return Object.hasOwn(WEB_SECTIONS, section) ? WEB_SECTIONS[section as WebSection] : undefined;
}

export function sectionPath(tab: ContentTab) {
  const section = Object.keys(WEB_SECTIONS).find((key) => contentTab(key) === tab);
  return `${WEB_ADMIN_PATH}/${section}`;
}
