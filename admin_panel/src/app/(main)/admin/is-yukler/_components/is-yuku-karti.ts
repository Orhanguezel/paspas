import type { IsYukuDto } from '@/integrations/shared/erp/is_yukler.types';

type UrunAdlari = Pick<IsYukuDto, 'operasyonAdi' | 'urunAd' | 'mamulAd' | 'taraf'>;
type SureKaynagi = Pick<IsYukuDto, 'miktarHesabi' | 'planlananMiktar' | 'uretilenMiktar' | 'planlananSureDk'>;
type BitisKaynagi = Pick<IsYukuDto, 'tahminAciklama' | 'tahminiBitis' | 'planlananBitis'>;

const STOK_MUSTERI_OZETLERI = new Set(['manuel üretim']);
const TARAF_ETIKETI: Record<string, string> = { sag: 'Sağ', sol: 'Sol' };
const TARAF_DESENI = /(^|[^\p{L}])(sağ|sol)(?=$|[^\p{L}])/iu;
const TUM_TARAFLAR = new RegExp(TARAF_DESENI.source, 'giu');

function sadeAd(value: string) {
  return value.toLocaleLowerCase('tr-TR').replace(TUM_TARAFLAR, '$1').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** Ürün adını bir kez gösterir; sağ/sol ayrımı başlıkta kalır. */
export function urunBasligi(item: UrunAdlari) {
  const ana = item.operasyonAdi || item.urunAd || item.mamulAd || '—';
  const taraf = item.taraf ? TARAF_ETIKETI[item.taraf] : undefined;
  const baslik = taraf && !TARAF_DESENI.test(ana) ? `${ana} - ${taraf}` : ana;
  const ust = [item.mamulAd, item.urunAd].find((ad): ad is string => !!ad && ad !== ana);
  if (!ust) return { baslik, altBaslik: null };
  const sadeBaslik = sadeAd(baslik), sadeUst = sadeAd(ust);
  const tekrar = !sadeUst || sadeBaslik.includes(sadeUst) || sadeUst.includes(sadeBaslik);
  return { baslik, altBaslik: tekrar ? null : ust };
}

/** Siparişe bağlı olmayan üretimler müşteri yerine stok etiketiyle gösterilir. */
export function musteriEtiketi(musteriAd: string | null) {
  const ad = musteriAd?.trim();
  if (!ad || STOK_MUSTERI_OZETLERI.has(ad.toLocaleLowerCase('tr-TR'))) return 'Stoğa Üretim';
  return ad;
}

export function netKalanSaat(item: SureKaynagi) {
  if (item.miktarHesabi?.hesaplanabilir) return item.miktarHesabi.kalanSureSaniye / 3600;
  return Math.max(0, item.planlananMiktar - item.uretilenMiktar) / Math.max(1, item.planlananMiktar) * item.planlananSureDk / 60;
}

export function isBitisi(item: BitisKaynagi) {
  return (item.tahminAciklama ? item.tahminiBitis : item.planlananBitis) ?? null;
}

export function saatMetni(saat: number) {
  return `${saat.toLocaleString('tr-TR', { maximumFractionDigits: 2 })} saat`;
}

export function baslamadi(item: Pick<IsYukuDto, 'durum' | 'uretilenMiktar'>) {
  return item.durum === 'bekliyor' && item.uretilenMiktar <= 0;
}

/** Makinenin net kalan süresini en yüklü makineye göre yüzde olarak verir. */
export function yukOrani(saat: number, enYuksek: number) {
  if (!(enYuksek > 0) || !(saat > 0)) return 0;
  return Math.min(100, Math.round(saat / enYuksek * 100));
}
