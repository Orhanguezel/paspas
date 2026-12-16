import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useGetTerminRiskiDetayAdminQuery } from '@/integrations/endpoints/admin/erp/satis_siparisleri_admin.endpoints';

const finishFormat = new Intl.DateTimeFormat('tr-TR', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Istanbul',
});
const formatDueDate = (date: string | null) => date?.split('-').reverse().join('.') ?? '—';

function TerminRiskiDetayi({ siparisId }: { siparisId: string }) {
  const { currentData: detail, isError, refetch } = useGetTerminRiskiDetayAdminQuery(siparisId, {
    pollingInterval: 30_000,
    skipPollingIfUnfocused: true,
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });

  if (isError) return (
    <div className="space-y-2">
      <p role="status">Üretim ayrıntısı güncellenemedi.</p>
      <Button variant="outline" size="sm" onClick={() => refetch()}>Tekrar dene</Button>
    </div>
  );
  if (!detail) return <p role="status">Üretim ayrıntısı yükleniyor…</p>;

  return (
    <>
      <p>Sipariş termini <strong>{formatDueDate(detail.terminTarihi)}</strong> (Türkiye saati)</p>
      {detail.kalemler.length === 0 && <p>Sipariş kalemi bulunamadı.</p>}
      <ul className="space-y-2">
        {detail.kalemler.map((kalem) => (
          <li key={kalem.id} className="space-y-1 border-t pt-2">
            <p className="break-words font-medium">
              {kalem.sira + 1}. {[kalem.urunKod, kalem.urunAd].filter(Boolean).join(' · ') || 'Ürün bilgisi yok'}
            </p>
            {kalem.emirler.length === 0 && <p>Bağlı üretim emri bulunamadı.</p>}
            {kalem.emirler.map((emir) => (
              <div key={emir.id} className="rounded-md bg-muted/[var(--panel-appearance-color-opacity-f35864389)] p-2">
                <Link className="font-medium underline underline-offset-2 focus-visible:ring-[length:var(--panel-appearance-ring-747614001)] focus-visible:ring-ring"
                  href={`/admin/uretim-emirleri/${emir.id}`}>
                  {emir.emirNo}
                </Link>
                {emir.tamamlandi ? <p>Üretim tamamlandı.</p> : emir.tahminiBitis ? (
                  <>
                    <p>Tahmini bitiş {finishFormat.format(new Date(emir.tahminiBitis))}</p>
                    {emir.gecikmeGun != null && (emir.gecikmeGun > 0 ? (
                      <p className="font-medium text-red-700 dark:text-red-300">Beklenen gecikme {emir.gecikmeGun} gün</p>
                    ) : <p>Tahmini bitiş termini aşmıyor.</p>)}
                  </>
                ) : <p>Tahmini bitiş hesaplanamadı.</p>}
              </div>
            ))}
          </li>
        ))}
      </ul>
    </>
  );
}

export default function TerminRiski({ siparisId, siparisNo }: { siparisId: string; siparisNo: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label={`${siparisNo} termin riski ayrıntısı`}
          className="inline-flex min-h-7 items-center gap-1 rounded px-1 text-xs font-medium text-red-700 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-[length:var(--panel-appearance-ring-747614001)] focus-visible:ring-ring dark:text-red-300 dark:hover:bg-red-950">
          <AlertTriangle className="size-3.5" aria-hidden="true" /> Termin riski
        </button>
      </PopoverTrigger>
      <PopoverContent aria-label="Termin riski ayrıntısı" className="w-80 max-w-[calc(100vw-1rem)] max-h-[var(--radix-popover-content-available-height)] space-y-2 overflow-auto text-sm">
        <p className="font-semibold">Termin riski · {siparisNo}</p>
        <p className="text-xs text-muted-foreground">Açık siparişlerde terminine üç gün veya daha az kalan ya da termini geçenler uyarı alır.</p>
        <TerminRiskiDetayi siparisId={siparisId} />
      </PopoverContent>
    </Popover>
  );
}
