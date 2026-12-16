import { companySource } from '@/modules/crm-source/service';
import { countryCode, domainOf, emailValue, normalizeName, textValue, websiteUrl } from './identity';
import type { Field, ResearchGroup } from './types';
import type { snapshot } from './repository';

const fields = {
  contact: ['email', 'telefon', 'website_url', 'adres'],
  people: ['ilgili_kisi'],
  profile: ['legal_name', 'country_code', 'country_label', 'domain'],
  product: [],
} satisfies Record<ResearchGroup, Field[]>;

export function selectedFields(groups: readonly ResearchGroup[]) {
  return new Set<Field>(groups.flatMap(group => fields[group]));
}

export type CompanySnapshot = Awaited<ReturnType<typeof snapshot>>;

export async function sourceEvidence(id: string, state: CompanySnapshot, groups: readonly ResearchGroup[]) {
  const source = await companySource(id);
  const enabled = selectedFields(groups);
  const alternatives = [];
  const people = [];
  const highlights = [];
  for (const item of source.items) {
    const raw = item.payload.data?.company ?? item.payload.values;
    if (item.kind === 'company' && raw && typeof raw === 'object') {
      const url = websiteUrl(raw['Web sitesi']);
      const values: [Field, string | null][] = [
        ['email', emailValue(raw.companyEmail)],
        ['telefon', phoneValue(raw.companyPhone)],
        ['website_url', url],
        ['adres', textValue(raw['Adres']) || null],
        ['ilgili_kisi', textValue(raw['Yetkili adı']) || null],
        ['legal_name', textValue(raw['Yasal unvan']) || null],
        ['country_code', countryCode(raw['Ülke kodu'] ?? raw['Ülke'])],
        ['domain', domainOf(url)],
      ];
      for (const [field, value] of values) {
        if (!value || !enabled.has(field)) continue;
        const prior = textValue(state.company[field] ?? state.rawIdentity?.[field]);
        if (canonical(field, value) === canonical(field, prior)) continue;
        alternatives.push({ field, before: prior || null, value, sourceRef: item.sourceRef, sourceSystem: item.sourceSystem });
      }
      if (groups.includes('profile')) {
        for (const [key, label] of [
          ['activity','Faaliyet'], ['scale','Firma büyüklüğü'], ['fit','Uygunluk'],
          ['fitReason','Uygunluk gerekçesi'], ['Öncelik','Öncelik'], ['salesSummary','Satış yapısı'],
          ['sourcing','Tedarik yapısı'], ['importStatus','İthalat'],
        ]) {
          const value = textValue(raw[key]);
          if (value) highlights.push({ id: item.id + ':' + key, label, value, sourceRef: item.sourceRef });
        }
      }
    }
    if (groups.includes('people') && item.kind === 'contact') {
      const p = item.payload.values ?? item.payload;
      const name = textValue(p.ad ?? p['Ad Soyad']);
      if (name) people.push({ id: item.id, name, title: textValue(p.görev) || null, sourceRef: item.sourceRef });
    }
    if (groups.includes('product') && ['product_opportunity','research_product','supplier_relation','sales_channel'].includes(item.kind)) {
      const values = item.payload.values ?? item.payload;
      const keys = item.kind === 'research_product' ? ['Marka / model','Fiyat (RON)','KDV durumu','Kontrol tarihi','Ürün linki']
        : item.kind === 'sales_channel' ? ['Kanal türü','Platform','Doğrulama durumu','Kontrol tarihi']
        : item.kind === 'supplier_relation' ? ['Tedarikçi','İlişki türü','Doğrudanlık','Kanıt türü','Kontrol tarihi']
        : [];
      const proven = keys.flatMap(key => {
        const value = values[key];
        if (typeof value === 'number') return [key + ' ' + String(value)];
        if (typeof value !== 'string' || !value.trim()) return [];
        return [key + ' ' + (value.startsWith('=') ? 'Kaynak formülü' : value)];
      });
      highlights.push({ id: item.id, label: item.label, value: proven.join(' · '), sourceRef: item.sourceRef });
    }
  }
  return { alternatives, people, highlights };
}

function phoneValue(raw: unknown) {
  const value = textValue(raw);
  return value && /^\+?[\d ().-]{6,32}$/.test(value) && value.replace(/\D/g, '').length >= 6 ? value : null;
}

function canonical(field: Field, value: string) {
  if (field === 'email') return value.trim().toLowerCase();
  if (field === 'telefon') return value.replace(/[^+\d]/g, '').replace(/^00/, '+');
  if (field === 'website_url' || field === 'domain') return domainOf(value) ?? '';
  return normalizeName(value);
}
