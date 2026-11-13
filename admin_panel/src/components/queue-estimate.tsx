type Props = { compact?: boolean; tahminiBaslangic?: string | null; tahminiBitis?: string | null; tahminAciklama?: string; sureAsildi?: boolean };
const fmt = (v: string) => new Date(v).toLocaleString('tr-TR', {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'});
export function QueueEstimate(p: Props) {
  if (!p.tahminAciklama) return null;
  return <div className="mt-1 text-xs text-muted-foreground" title={p.tahminAciklama}>
    {p.sureAsildi && <p className="font-medium text-amber-700">Planlanan süre aşıldı</p>}
    <p>Güncel tahmin: {p.tahminiBaslangic ? fmt(p.tahminiBaslangic) : 'Başlangıç belirsiz'} → {p.tahminiBitis ? fmt(p.tahminiBitis) : 'Bitiş belirsiz'}</p>
    {!p.compact && <p>{p.tahminAciklama}</p>}
  </div>;
}
