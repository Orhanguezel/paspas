import type { MiktarHesabi } from '@/integrations/shared/erp/uretim-miktar.types';
type Props = { miktarHesabi?:MiktarHesabi; tahminiKalanBaslangic?:string|null; compact?: boolean; tahminiBaslangic?: string | null; tahminiBitis?: string | null; tahminAciklama?: string; sureAsildi?: boolean };
const fmt = (v: string) => new Date(v).toLocaleString('tr-TR', {timeZone:'Europe/Istanbul',day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'});
export function QueueEstimate(p: Props) {
  if (!p.tahminAciklama) return null;
  return <div className="mt-1 text-xs text-muted-foreground" title={p.tahminAciklama}>
    {p.sureAsildi && <p className="font-medium text-amber-700">Planlanan süre aşıldı</p>}
    <p>Güncel tahmin: {(p.tahminiKalanBaslangic??p.tahminiBaslangic) ? fmt((p.tahminiKalanBaslangic??p.tahminiBaslangic)!) : 'Başlangıç belirsiz'} → {p.tahminiBitis ? fmt(p.tahminiBitis) : 'Bitiş belirsiz'}</p>
    {p.miktarHesabi?.hesaplanabilir&&<p>{p.miktarHesabi.baskiCarpani} baskı = 1 takım · Kalan {p.miktarHesabi.kalanTakim.toLocaleString('tr-TR')} takım / {p.miktarHesabi.kalanBaski.toLocaleString('tr-TR')} baskı · {p.miktarHesabi.saniyeBaski} sn/baskı</p>}{!p.compact && <p>{p.tahminAciklama}</p>}
  </div>;
}
