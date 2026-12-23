/** Customer-fit classification. Pure: the same evidence and relations always give the same class. */
export const UYGUNLUK_SINIFLARI = ['dogrudan', 'guclu_komsu', 'arastirilmali', 'ilgisiz'] as const;
export type UygunlukSinifi = (typeof UYGUNLUK_SINIFLARI)[number];

export const FIRMA_ROLLERI = ['distributor', 'ithalatci', 'toptanci', 'uretici', 'perakendeci', 'son_kullanici', 'belirsiz'] as const;
export type FirmaRolu = (typeof FIRMA_ROLLERI)[number];

export const YAKINLIKLAR = ['guclu', 'orta', 'zayif'] as const;
export type Yakinlik = (typeof YAKINLIKLAR)[number];

export const BANKA_DURUMLARI = ['oneri', 'onayli', 'pasif'] as const;
export type BankaDurumu = (typeof BANKA_DURUMLARI)[number];

export type YakinlikIliskisi = {
  urunGrubu: string;
  komsuAile: string;
  komsuNorm: string;
  yakinlik: Yakinlik;
  durum: BankaDurumu;
};

export type FirmaKaniti = {
  firmaAnahtari: string;
  aileTuru: 'hedef' | 'komsu';
  aileAdi: string;
  aileNorm: string;
  kanitTuru: 'satis' | 'ithalat';
  sonuc: 'var' | 'yok';
  yalnizGtip: boolean;
  rol: FirmaRolu;
  durum: BankaDurumu;
};

export type MusteriUygunlugu = {
  sinif: UygunlukSinifi;
  /** Real product sale and cross-sell opportunity are never merged. */
  etiket: 'hedef_urun_kaniti' | 'capraz_satis_firsati' | null;
  hedefUrun: 'var' | 'yok' | 'celiskili' | 'dogrulanmadi';
  komsuAileler: string[];
  gerekce: string;
  sonrakiAdim: string;
};

const CHANNEL_ROLES: ReadonlySet<FirmaRolu> = new Set(['distributor', 'ithalatci', 'toptanci']);
const PROFILE_NOTES: Partial<Record<FirmaRolu, string>> = {
  uretici: 'Firma üretici veya rakip profilinde.',
  perakendeci: 'Firma perakendeci profilinde.',
  son_kullanici: 'Firma son kullanıcı profilinde.',
};

export const uygunlukSirasi = (sinif: UygunlukSinifi) => UYGUNLUK_SINIFLARI.indexOf(sinif);

const isPositive = (item: FirmaKaniti) => item.sonuc === 'var' && !item.yalnizGtip;
const inChannel = (items: FirmaKaniti[]) => items.some((item) => CHANNEL_ROLES.has(item.rol));

function roleNote(items: FirmaKaniti[]): string {
  const note = items.map((item) => PROFILE_NOTES[item.rol]).find(Boolean);
  return note ?? 'Firmanın satış kanalı doğrulanmadı.';
}

/** The same source type says both "sold" and "not sold" for one family. */
function isConflicting(items: FirmaKaniti[]): boolean {
  return items.some((a) => isPositive(a) && items.some((b) => b.sonuc === 'yok' && b.kanitTuru === a.kanitTuru));
}

function targetState(target: FirmaKaniti[]): MusteriUygunlugu['hedefUrun'] {
  if (isConflicting(target)) return 'celiskili';
  if (target.some(isPositive)) return 'var';
  const catalogueChecked = target.some((item) => item.sonuc === 'yok' && item.kanitTuru === 'satis');
  return catalogueChecked && !target.some((item) => item.sonuc === 'var') ? 'yok' : 'dogrulanmadi';
}

/** `evidence` holds one company's rows; `groupNorm` is the normalized product group name. */
export function classifyCompany(
  urunGrubu: string,
  groupNorm: string,
  evidence: FirmaKaniti[],
  relations: YakinlikIliskisi[],
): MusteriUygunlugu {
  const approved = evidence.filter((item) => item.durum === 'onayli');
  const groupRelations = relations.filter((item) => item.urunGrubu === urunGrubu && item.durum !== 'pasif');
  const relationByNorm = new Map(groupRelations.map((item) => [item.komsuNorm, item]));
  const target = approved.filter((item) => item.aileTuru === 'hedef' && item.aileNorm === groupNorm);
  const neighbours = approved.filter((item) => item.aileTuru === 'komsu' && relationByNorm.has(item.aileNorm));
  const pending = evidence.some((item) => item.durum === 'oneri' && item.sonuc === 'var'
    && (item.aileTuru === 'hedef' ? item.aileNorm === groupNorm : relationByNorm.has(item.aileNorm)));

  const hedefUrun = targetState(target);
  const byNorm = new Map<string, FirmaKaniti[]>();
  for (const item of neighbours) byNorm.set(item.aileNorm, [...(byNorm.get(item.aileNorm) ?? []), item]);
  const confirmed = [...byNorm].filter(([, items]) => items.some(isPositive) && !isConflicting(items));
  const komsuAileler = confirmed.map(([norm]) => relationByNorm.get(norm)!.komsuAile).sort((a, b) => a.localeCompare(b, 'tr'));
  const base = { hedefUrun, komsuAileler };
  const research = (gerekce: string, sonrakiAdim: string): MusteriUygunlugu =>
    ({ ...base, sinif: 'arastirilmali', etiket: hedefUrun === 'var' ? 'hedef_urun_kaniti' : null, gerekce, sonrakiAdim });

  if (hedefUrun === 'celiskili') {
    return research('Hedef ürün için birbiriyle çelişen kanıtlar var.', 'Çelişen kaynakları yeniden incele, yanlış kanıtı pasife al.');
  }
  if (hedefUrun === 'var') {
    const proof = target.filter(isPositive);
    if (!inChannel(proof)) return research(`Hedef ürün kanıtı var. ${roleNote(proof)}`, 'Firmanın distribütör, ithalatçı veya toptancı olup olmadığını doğrula.');
    const kinds = [...new Set(proof.map((item) => (item.kanitTuru === 'ithalat' ? 'ithalat' : 'satış')))].sort().join(' ve ');
    return { ...base, sinif: 'dogrudan', etiket: 'hedef_urun_kaniti', gerekce: `Hedef ürün için ${kinds} kanıtı var.`, sonrakiAdim: 'CRM kaydını ve yetkili kişiyi kontrol et.' };
  }

  const strong = confirmed.filter(([norm, items]) => {
    const relation = relationByNorm.get(norm)!;
    return relation.durum === 'onayli' && relation.yakinlik === 'guclu' && inChannel(items.filter(isPositive));
  });
  if (strong.length) {
    const names = strong.map(([norm]) => relationByNorm.get(norm)!.komsuAile).sort((a, b) => a.localeCompare(b, 'tr')).join(', ');
    return { ...base, sinif: 'guclu_komsu', etiket: 'capraz_satis_firsati',
      gerekce: `${names} için kanıt var. Hedef ürün satışı kanıtlanmadı.`, sonrakiAdim: 'Katalogda hedef ürünü ara, sonucu kanıt olarak kaydet.' };
  }
  if (confirmed.length) {
    const hasStrongRelation = confirmed.some(([norm]) => relationByNorm.get(norm)!.durum === 'onayli' && relationByNorm.get(norm)!.yakinlik === 'guclu');
    return hasStrongRelation
      ? research(`${komsuAileler.join(', ')} için kanıt var. ${roleNote(confirmed.flatMap(([, items]) => items.filter(isPositive)))}`, 'Firmanın satış kanalını doğrula.')
      : research(`${komsuAileler.join(', ')} için kanıt var, ancak ilişki onaylı ve güçlü değil.`, 'İlişkiyi incele, yeni firma kanıtı topla.');
  }
  if (neighbours.some((item) => item.sonuc === 'var') || target.some((item) => item.sonuc === 'var')) {
    return research('Eldeki kanıt yalnız GTİP koduna dayanıyor veya çelişiyor.', 'Ürün tanımını katalogdan veya gümrük açıklamasından doğrula.');
  }
  if (pending) return research('Onay bekleyen kanıt var.', 'Önerilen kanıtı incele, onayla veya pasife al.');
  if (hedefUrun === 'yok') {
    return { ...base, sinif: 'ilgisiz', etiket: null, gerekce: 'Katalog incelendi, hedef veya komşu ürün bulunmadı.', sonrakiAdim: 'Yeni kanıt çıkmadıkça işlem gerekmiyor.' };
  }
  return research('Bu ürün grubu için kanıt girilmedi.', 'Firmanın ürün kataloğunu ve gümrük kayıtlarını incele.');
}

export type IliskiKapsami = {
  incelenenFirma: number;
  komsuFirma: number;
  ikisiBirden: number;
  komsuSatis: number;
  komsuIthalat: number;
};

/** Sample coverage of one relation. Each company counts once; the numbers only describe this sample. */
export function relationCoverage(groupNorm: string, komsuNorm: string, evidence: FirmaKaniti[]): IliskiKapsami {
  const relevant = evidence.filter((item) => item.durum === 'onayli'
    && (item.aileTuru === 'hedef' ? item.aileNorm === groupNorm : item.aileNorm === komsuNorm));
  const firms = (items: FirmaKaniti[]) => new Set(items.map((item) => item.firmaAnahtari));
  const neighbour = relevant.filter((item) => item.aileTuru === 'komsu' && isPositive(item));
  const target = firms(relevant.filter((item) => item.aileTuru === 'hedef' && isPositive(item)));
  const neighbourFirms = firms(neighbour);
  return {
    incelenenFirma: firms(relevant).size,
    komsuFirma: neighbourFirms.size,
    ikisiBirden: [...neighbourFirms].filter((key) => target.has(key)).length,
    komsuSatis: firms(neighbour.filter((item) => item.kanitTuru === 'satis')).size,
    komsuIthalat: firms(neighbour.filter((item) => item.kanitTuru === 'ithalat')).size,
  };
}
