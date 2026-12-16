'use client';

import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import type { PromatsMcpHistoryItem } from '@/integrations/endpoints/admin/promats_mcp.endpoints';
import { formatDate } from './promats-mcp-connection';

const statuses: Record<PromatsMcpHistoryItem['durum'], { name: string; variant: 'secondary' | 'outline' | 'destructive' }> = {
  yapildi: { name: 'Yapıldı', variant: 'secondary' },
  basarisiz: { name: 'Başarısız', variant: 'destructive' },
  sonuc_yok: { name: 'Onay kullanıldı · Sonuç kaydı yok', variant: 'outline' },
  onaylanmadi: { name: 'Onay süresi doldu', variant: 'outline' },
  bekliyor: { name: 'Onay bekliyor', variant: 'secondary' },
  suruyor: { name: 'İşleniyor', variant: 'secondary' },
};

export function PromatsMcpHistory({ items, loading, error, all }: {
  items?: PromatsMcpHistoryItem[]; loading: boolean; error: boolean; all: boolean;
}) {
  const [filter, setFilter] = useState('');
  const visible = items?.filter((item) => !filter || item.durum === filter);
  return <Card className="gap-3 p-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="font-semibold">Asistan işlem geçmişi</h2>
      <p className="mt-1 text-xs text-muted-foreground">Asistanın hazırladığı son 100 değişiklik, onay ve işlem sonucu.</p></div>
      {!!items?.length && <label className="flex items-center gap-2 text-sm">
        <span>Durum</span>
        <select value={filter} onChange={(event) => setFilter(event.target.value)}
          className="h-9 max-w-full rounded-md border bg-background px-2">
          <option value="">Tüm işlemler</option>
          {Object.entries(statuses).map(([code, status]) => <option value={code} key={code}>{status.name}</option>)}
        </select>
      </label>}
    </div>
    {error ? <p role="alert" className="text-sm text-destructive">Geçmiş alınamadı.</p>
      : loading ? <p className="text-sm text-muted-foreground">Geçmiş yükleniyor…</p>
      : !visible?.length ? <p className="text-sm text-muted-foreground">{filter ? 'Bu durumda işlem yok.' : 'Henüz işlem yok.'}</p>
      : <ul aria-label="Asistan işlem geçmişi" tabIndex={0} className="max-h-[34rem] divide-y overflow-auto rounded-xl border">
        {visible.map((item) => {
          const status = statuses[item.durum];
          return <li key={item.id} className="grid min-w-0 items-start gap-1.5 px-3 py-2.5 sm:grid-cols-[10rem_minmax(0,1fr)_auto] sm:gap-3">
            <div className="text-xs text-muted-foreground">
              <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
              {all && item.sahip && <p className="break-words">{item.sahip}</p>}
            </div>
            <div className="min-w-0">
              <p className="break-words text-sm font-medium">{item.baslik}</p>
              {item.ozet && <p className="break-words text-sm">{item.ozet}</p>}
              {item.baglanti && <p className="break-words text-xs text-muted-foreground">{item.baglanti}</p>}
              {item.sonucAt && <p className="text-xs text-muted-foreground">Sonuç {formatDate(item.sonucAt)}</p>}
            </div>
            <Badge variant={status?.variant ?? 'outline'} className="w-fit whitespace-normal">{status?.name ?? 'Durum bilinmiyor'}</Badge>
          </li>;
        })}
      </ul>}
  </Card>;
}
