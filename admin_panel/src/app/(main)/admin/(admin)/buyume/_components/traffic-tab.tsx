'use client';

import { useGetGrowthTrafficAdminQuery, type GrowthTraffic } from '@/integrations/endpoints/admin/growth-admin-endpoints';
import { formatGrowthDay, formatGrowthNumber } from '@/integrations/shared/growth/growth-model';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { GrowthCard, GrowthCardHeader, GrowthEmpty, GrowthTableWrap } from '../growth-layout';

const sourceLabels: Record<string, string> = { google: 'Google', youtube: 'YouTube', instagram: 'Instagram', facebook: 'Facebook', x: 'X', bing: 'Bing', yandex: 'Yandex', telegram: 'Telegram', direct: 'Doğrudan', other: 'Diğer' };
const sourceName = (source: string) => sourceLabels[source] ?? source;
const fmt = (number: number) => formatGrowthNumber(number, 0);

function Sources({ data }: { data: GrowthTraffic }) {
  const sources = data.sources.filter((row) => row.pageviews > 0).sort((a, b) => b.pageviews - a.pageviews);
  return <div className="space-y-4">
    <GrowthCard>
      <GrowthCardHeader title="Trafik kaynakları" description={`${formatGrowthDay(data.from)} – ${formatGrowthDay(data.to)} · Google Analytics 4`} />
      <p className="p-4">{fmt(data.totalVisitors)} ölçülen kullanıcı</p>
      <GrowthTableWrap>
        <Table><TableHeader><TableRow><TableHead>Kaynak</TableHead><TableHead>Kullanıcı</TableHead><TableHead>Sayfa görüntüleme</TableHead></TableRow></TableHeader>
          <TableBody>{sources.map((row) => <TableRow key={row.source}>
            <TableCell>{sourceName(row.source)}</TableCell><TableCell>{fmt(row.visitors)}</TableCell><TableCell>{fmt(row.pageviews)}</TableCell>
          </TableRow>)}</TableBody>
        </Table>
      </GrowthTableWrap>
    </GrowthCard>
    <GrowthCard>
      <GrowthCardHeader title="Günlük kaynak dağılımı" description="Bir kullanıcı aynı gün birden fazla kaynağa yansıyabilir." />
      <GrowthTableWrap stickyHeader>
        <Table><TableHeader><TableRow><TableHead>Gün</TableHead><TableHead>Kaynak</TableHead><TableHead>Kullanıcı</TableHead><TableHead>Sayfa görüntüleme</TableHead></TableRow></TableHeader>
          <TableBody>{data.daily.map((row) => <TableRow key={`${row.day}:${row.source}`}>
            <TableCell>{formatGrowthDay(row.day)}</TableCell><TableCell>{sourceName(row.source)}</TableCell><TableCell>{fmt(row.visitors)}</TableCell><TableCell>{fmt(row.pageviews)}</TableCell>
          </TableRow>)}</TableBody>
        </Table>
      </GrowthTableWrap>
    </GrowthCard>
    <GrowthCard>
      <GrowthCardHeader title="UTM kampanyaları" />
      {data.campaigns.length ? <GrowthTableWrap stickyHeader>
        <Table><TableHeader><TableRow><TableHead>Gün</TableHead><TableHead>Kaynak</TableHead><TableHead>Kampanya</TableHead><TableHead>Kullanıcı</TableHead><TableHead>Sayfa görüntüleme</TableHead></TableRow></TableHeader>
          <TableBody>{data.campaigns.map((row) => <TableRow key={JSON.stringify([row.day, row.source, row.utmSource, row.utmCampaign])}>
            <TableCell>{formatGrowthDay(row.day)}</TableCell><TableCell>{row.utmSource || sourceName(row.source)}</TableCell><TableCell>{row.utmCampaign || '—'}</TableCell>
            <TableCell>{fmt(row.visitors)}</TableCell><TableCell>{fmt(row.pageviews)}</TableCell>
          </TableRow>)}</TableBody>
        </Table>
      </GrowthTableWrap> : <GrowthEmpty title="Bu dönemde UTM kaydı yok" />}
    </GrowthCard>
  </div>;
}

export function TrafficTab() {
  const { data, isLoading, isError, refetch } = useGetGrowthTrafficAdminQuery();
  if (isLoading) return <GrowthEmpty title="Trafik kaynakları yükleniyor" />;
  if (isError) return <GrowthEmpty title="Trafik kaynağı okunamadı"><Button onClick={() => void refetch()} variant="outline">Yeniden dene</Button></GrowthEmpty>;
  if (!data?.configured) return <GrowthEmpty title="Promats Google Analytics 4 bağlantısı yapılandırılmamış." />;
  if (!data.available) return <GrowthEmpty title="Son 28 günde ölçülmüş trafik bulunamadı." />;
  return <Sources data={data} />;
}
