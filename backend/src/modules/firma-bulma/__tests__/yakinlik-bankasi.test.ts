import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { normalizeTerm } from '../kelime-bankasi';
import { classifyCompany, relationCoverage } from '../musteri-uygunlugu';
import { attachFits, companyKey, fitsForCompany, kanitEkleSchema, relationsWithCoverage, selectFit } from '../yakinlik-bankasi';
import type { IliskiKaydi, KanitKaydi, UygunlukVerisi } from '../yakinlik-bankasi';

const relation = (urunGrubu: string, komsuAile: string, patch: Partial<IliskiKaydi> = {}): IliskiKaydi => ({
  id: `${urunGrubu}-${komsuAile}`, urunGrubu, komsuAile, komsuNorm: normalizeTerm(komsuAile), yakinlik: 'guclu', durum: 'onayli',
  gerekce: 'Aynı kanal', kararAt: null, updatedAt: '2026-12-23', ...patch,
});
const RELATIONS = [
  relation('Promats', 'Koltuk kılıfı'), relation('Promats', 'Direksiyon kılıfı'), relation('Mefatech', 'Kar çorabı'),
  relation('SmartPalet', 'Kar çorabı'), relation('Wogen', 'Motosiklet kaskı'), relation('Wogen', 'Motosiklet aksesuarı'),
];
const GROUPS = ['Mefatech', 'Promats', 'SmartPalet', 'Wogen'];
let sequence = 0;
const evidence = (aileTuru: 'hedef' | 'komsu', aileAdi: string, patch: Partial<KanitKaydi> = {}): KanitKaydi => ({
  id: String(++sequence), firmaAdi: 'Örnek Dağıtım', firmaAnahtari: companyKey(patch.firmaAdi ?? 'Örnek Dağıtım', 'DE'), ulke: 'DE', aileTuru, aileAdi,
  aileNorm: normalizeTerm(aileAdi), kanitTuru: 'satis', sonuc: 'var', yalnizGtip: false, rol: 'distributor',
  kaynakUrl: 'https://example.invalid/katalog', kanitMetni: 'Katalog satırı', incelemeTarihi: '2026-12-20', durum: 'onayli', ...patch,
});
const data = (kanitlar: KanitKaydi[], iliskiler = RELATIONS): UygunlukVerisi => ({ gruplar: GROUPS, iliskiler, kanitlar });
const fit = (group: string, items: KanitKaydi[], relations = RELATIONS) => classifyCompany(group, normalizeTerm(group), items, relations);

describe('müşteri uygunluğu', () => {
  it('koltuk ve direksiyon kılıfı distribütörü paspas için yalnız yakın adaydır', () => {
    const result = fit('Promats', [evidence('komsu', 'Koltuk kılıfı'), evidence('komsu', 'Direksiyon kılıfı')]);
    expect(result).toMatchObject({ sinif: 'guclu_komsu', etiket: 'capraz_satis_firsati', hedefUrun: 'dogrulanmadi' });
    expect(result.komsuAileler).toEqual(['Direksiyon kılıfı', 'Koltuk kılıfı']);
    expect(result.gerekce).toContain('Hedef ürün satışı kanıtlanmadı');
  });

  it('kar çorabı distribütörü zincir ve SmartPalet için çapraz satış adayıdır, doğrudan alıcı değildir', () => {
    const fits = fitsForCompany(data([]), [evidence('komsu', 'Kar çorabı')]);
    expect(Object.fromEntries(fits.map((item) => [item.urunGrubu, item.sinif]))).toEqual({
      Mefatech: 'guclu_komsu', SmartPalet: 'guclu_komsu', Promats: 'arastirilmali', Wogen: 'arastirilmali',
    });
  });

  it('kask ve aksesuar distribütörü topcase için yakın adaydır', () => {
    expect(fit('Wogen', [evidence('komsu', 'Motosiklet kaskı'), evidence('komsu', 'Motosiklet aksesuarı')]).sinif).toBe('guclu_komsu');
  });

  it('hedef ürün kanıtı ve uygun kanal doğrudan adaydır; komşu ürün bunu değiştirmez', () => {
    const result = fit('Promats', [evidence('hedef', 'Promats', { kanitTuru: 'ithalat', rol: 'ithalatci' }), evidence('komsu', 'Koltuk kılıfı')]);
    expect(result).toMatchObject({ sinif: 'dogrudan', etiket: 'hedef_urun_kaniti', hedefUrun: 'var', gerekce: 'Hedef ürün için ithalat kanıtı var.' });
  });

  it('üretici, perakendeci ve kanalı belirsiz firma distribütör sayılmaz', () => {
    for (const rol of ['uretici', 'perakendeci', 'son_kullanici', 'belirsiz'] as const) {
      expect(fit('Promats', [evidence('hedef', 'Promats', { rol })]).sinif).toBe('arastirilmali');
      expect(fit('Promats', [evidence('komsu', 'Koltuk kılıfı', { rol })]).sinif).toBe('arastirilmali');
    }
  });

  it('yalnız GTİP koduna dayanan kayıt hedef ürün kanıtı değildir', () => {
    const result = fit('Promats', [evidence('hedef', 'Promats', { kanitTuru: 'ithalat', yalnizGtip: true })]);
    expect(result).toMatchObject({ sinif: 'arastirilmali', hedefUrun: 'dogrulanmadi', etiket: null });
  });

  it('onaylanmamış ilişki, zayıf ilişki ve onaylanmamış kanıt güçlü komşu yapmaz', () => {
    const item = evidence('komsu', 'Koltuk kılıfı');
    expect(fit('Promats', [item], [relation('Promats', 'Koltuk kılıfı', { durum: 'oneri' })]).sinif).toBe('arastirilmali');
    expect(fit('Promats', [item], [relation('Promats', 'Koltuk kılıfı', { yakinlik: 'orta' })]).sinif).toBe('arastirilmali');
    expect(fit('Promats', [{ ...item, durum: 'oneri' }])).toMatchObject({ sinif: 'arastirilmali', gerekce: 'Onay bekleyen kanıt var.' });
    expect(fit('Promats', [{ ...item, durum: 'pasif' }]).gerekce).toBe('Bu ürün grubu için kanıt girilmedi.');
  });

  it('ilgisiz yalnız katalog incelendiyse verilir; komşu ürünü olan firma ilgisiz sayılmaz', () => {
    const absent = evidence('hedef', 'Promats', { sonuc: 'yok' });
    expect(fit('Promats', []).sinif).toBe('arastirilmali');
    expect(fit('Promats', [absent]).sinif).toBe('ilgisiz');
    expect(fit('Promats', [{ ...absent, kanitTuru: 'ithalat' }]).sinif).toBe('arastirilmali');
    expect(fit('Promats', [absent, evidence('komsu', 'Koltuk kılıfı')]).sinif).toBe('guclu_komsu');
    expect(fit('Promats', [absent, evidence('komsu', 'Koltuk kılıfı', { durum: 'oneri' })]).sinif).toBe('arastirilmali');
  });

  it('çelişen kanıt karar vermez', () => {
    const result = fit('Promats', [evidence('hedef', 'Promats'), evidence('hedef', 'Promats', { sonuc: 'yok' })]);
    expect(result).toMatchObject({ sinif: 'arastirilmali', hedefUrun: 'celiskili' });
  });
});

describe('örneklem ve liste', () => {
  it('aynı firmayı bir kez sayar, satış ve ithalat kanıtını ayırır', () => {
    const items = [
      evidence('komsu', 'Kar çorabı'), evidence('komsu', 'Kar çorabı', { kanitTuru: 'ithalat' }), evidence('hedef', 'Mefatech'),
      evidence('komsu', 'Kar çorabı', { firmaAdi: 'İkinci Firma' }), evidence('hedef', 'Mefatech', { firmaAdi: 'Üçüncü Firma', sonuc: 'yok' }),
      evidence('komsu', 'Kar çorabı', { firmaAdi: 'Bekleyen Firma', durum: 'oneri' }),
    ];
    expect(relationCoverage('mefatech', 'kar corabi', items)).toEqual({ incelenenFirma: 3, komsuFirma: 2, ikisiBirden: 1, komsuSatis: 2, komsuIthalat: 1 });
    expect(relationsWithCoverage(data(items)).find((item) => item.urunGrubu === 'SmartPalet')?.kapsam.ikisiBirden).toBe(0);
  });

  it('firma adındaki noktalama ve ülke dili aynı firmayı bölmez', () => {
    expect(companyKey('Örnek Oto A.Ş.', 'Almanya')).toBe(companyKey('ORNEK OTO AŞ', 'GERMANY'));
    expect(companyKey('Örnek Oto', 'DE')).not.toBe(companyKey('Örnek Oto', 'FR'));
  });

  it('listeyi dört sınıfa göre süzer ve kanıtlıları öne alır', () => {
    const rows = [{ ad: 'Boş Firma' }, { ad: 'İlgisiz Firma' }, { ad: 'Komşu Firma' }, { ad: 'Doğrudan Firma' }];
    const source = data([
      evidence('komsu', 'Koltuk kılıfı', { firmaAdi: 'Komşu Firma' }), evidence('hedef', 'Promats', { firmaAdi: 'Doğrudan Firma' }),
      evidence('hedef', 'Promats', { firmaAdi: 'İlgisiz Firma', sonuc: 'yok' }),
    ]);
    const names = (filter: Parameters<typeof attachFits>[3]) =>
      attachFits(source, rows, (row) => ({ ad: row.ad, ulke: 'GERMANY' }), filter).map(({ row }) => row.ad);
    expect(names({ urunGrubu: 'Promats' })).toEqual(['Doğrudan Firma', 'Komşu Firma', 'Boş Firma', 'İlgisiz Firma']);
    expect(names({ urunGrubu: 'Promats', uygunluk: 'dogrudan' })).toEqual(['Doğrudan Firma']);
    expect(names({ urunGrubu: 'Promats', uygunluk: 'guclu_komsu' })).toEqual(['Komşu Firma']);
    expect(names({ urunGrubu: 'Promats', uygunluk: 'arastirilmali' })).toEqual(['Boş Firma']);
    expect(names({ urunGrubu: 'Promats', uygunluk: 'ilgisiz' })).toEqual(['İlgisiz Firma']);
    // Bir grupta ilgisiz olan firma diğer gruplarda araştırılmadı.
    expect(names({ uygunluk: 'ilgisiz' })).toEqual([]);
  });

  it('grup seçilmezse en iyi sınıfı gösterir', () => {
    const fits = fitsForCompany(data([]), [evidence('komsu', 'Kar çorabı'), evidence('hedef', 'Wogen')]);
    expect(selectFit(fits)).toMatchObject({ urunGrubu: 'Wogen', sinif: 'dogrudan' });
    expect(selectFit([])).toBeNull();
  });
});

describe('kanıt girişi', () => {
  const valid = { firmaAdi: 'Örnek', ulke: 'Almanya', aileTuru: 'hedef', aileAdi: 'Promats', kanitTuru: 'satis', kaynakUrl: 'https://example.invalid/a', kanitMetni: 'Katalog', incelemeTarihi: '2026-12-01' };
  it('kaynaksız satışı, güvensiz adresi, tanınmayan ülkeyi ve ileri tarihi reddeder', () => {
    expect(kanitEkleSchema.safeParse(valid).success).toBe(true);
    expect(kanitEkleSchema.safeParse({ ...valid, kaynakUrl: undefined }).success).toBe(false);
    expect(kanitEkleSchema.safeParse({ ...valid, kaynakUrl: undefined, kanitTuru: 'ithalat' }).success).toBe(true);
    expect(kanitEkleSchema.safeParse({ ...valid, kaynakUrl: 'javascript:alert(1)' }).success).toBe(false);
    expect(kanitEkleSchema.safeParse({ ...valid, ulke: 'Olmayan Ülke' }).success).toBe(false);
    expect(kanitEkleSchema.safeParse({ ...valid, incelemeTarihi: '2999-01-01' }).success).toBe(false);
    expect(kanitEkleSchema.safeParse({ ...valid, yalnizGtip: true }).success).toBe(false);
  });
});

describe('başlangıç önerileri', () => {
  const sql = readFileSync(new URL('../../../db/seed/sql/307_musteri_yakinlik_bankasi.sql', import.meta.url), 'utf8');
  const groupsSql = readFileSync(new URL('../../../db/seed/sql/308_yakinlik_hedef_urun_gruplari.sql', import.meta.url), 'utf8');
  const rows = [...sql.matchAll(/\('a307[^']+', '([^']+)', '([^']+)', '([^']+)'/g)];
  it('normalleştirilmiş adlar kodla aynıdır ve hiçbir satır onaylı başlamaz', () => {
    expect(rows).toHaveLength(8);
    for (const [, , family, norm] of rows) expect(normalizeTerm(family)).toBe(norm);
    expect(new Set(rows.map(([, group]) => group))).toEqual(new Set(['Promats', 'Mefatech', 'SmartPalet', 'Wogen']));
    expect(sql.slice(sql.indexOf('INSERT IGNORE'))).not.toContain('onayli');
    for (const [, group] of rows) expect(groupsSql).toContain(`('${group}')`);
  });
  it('göçler karakter setini kendisi belirler, metin kabuğun yerel ayarına bağlı kalmaz', () => {
    expect(sql.startsWith('SET NAMES utf8mb4;')).toBe(true);
    expect(groupsSql.startsWith('SET NAMES utf8mb4;')).toBe(true);
  });
});
