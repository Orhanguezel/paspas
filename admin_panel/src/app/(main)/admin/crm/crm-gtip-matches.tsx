'use client';

import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { type CrmGtipMatch, useCompanyGtipCandidatesQuery } from '@/integrations/endpoints/admin/erp/crm_company_desk.endpoints';
import CustomsCompanyDrawer, { type CustomsCompany } from '../firma-bulma/customs-company-drawer';

const countries = new Intl.DisplayNames(['tr'], { type: 'region' });
const number = new Intl.NumberFormat('tr-TR');
const date = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeZone: 'UTC' });

function MatchList({ matches, onOpen, consistent }: {
  matches: CrmGtipMatch[];
  onOpen: (match: CrmGtipMatch) => void;
  consistent: boolean;
}) {
  return (
    <ul className="grid min-w-0 gap-2 sm:grid-cols-2">
      {matches.map((match) => (
        <li key={JSON.stringify([match.name, match.role, match.country])} className="min-w-0">
          <button type="button" aria-haspopup="dialog" className="w-full rounded-lg border p-3 text-left hover:border-primary focus-visible:ring-2 focus-visible:ring-primary"
            onClick={() => onOpen(match)}>
            <strong className="block break-words">{match.name}</strong>
            <span className="mt-1 block text-xs text-muted-foreground">
              {match.role === 'alici' ? 'Alıcı' : 'Tedarikçi'} · {match.countryCode ? countries.of(match.countryCode) : 'Ülke doğrulanamadı'} · {number.format(match.recordCount)} kaynak kaydı
            </span>
            <span className="mt-1 block text-xs text-muted-foreground">
              {consistent ? 'Unvan ve ülke tutarlı' : match.matchType === 'name_prefix' ? 'Unvan benzer, ülke aynı' : 'Ülke farklı veya eksik'}
              {match.lastShipment ? ` · Son kayıt: ${date.format(new Date(match.lastShipment))}` : ''}
            </span>
            {!!match.hsCodes?.length && (
              <span className="mt-2 flex flex-wrap items-center gap-1">
                <span className="mr-1 text-xs text-muted-foreground">GTİP</span>
                {match.hsCodes.map((code) => <Badge key={code} variant="outline">{code}</Badge>)}
              </span>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

export default function CrmGtipMatches({ id }: { id: string }) {
  const [selected, setSelected] = useState<CustomsCompany | null>(null);
  const { currentData: data, isFetching, isError, refetch } = useCompanyGtipCandidatesQuery(id);
  const review = data?.review ?? [];
  const matches = data?.matches ?? [];
  function open(match: CrmGtipMatch) {
    setSelected({ name: match.name, role: match.role, country: match.country || null, queryCountry: match.country || '__unknown__' });
  }

  return (
    <Card className="min-w-0">
      <CardHeader className="pb-2"><CardTitle className="text-sm">GTİP / gümrük kayıtları</CardTitle></CardHeader>
      <CardContent className="min-w-0 space-y-3 text-sm">
        {isFetching && !data && <p role="status">GTİP kayıtları aranıyor…</p>}
        {isError && <div className="flex flex-wrap items-center gap-2"><span className="text-destructive" role="alert">Gümrük havuzuna erişilemedi.</span><Button size="sm" variant="outline" onClick={() => refetch()}>Yeniden dene</Button></div>}
        {data && !isError && <>
          {!data.country && <p className="text-muted-foreground">Firma kartında ülke bilgisi eksik. Olası kayıtların firmaya ait olduğunu doğrulamak için önce ülkeyi kontrol edin.</p>}
          <p>Bu firmaya ait olduğu doğrulanmış gümrük kaydı bulunamadı.</p>
          {matches.length > 0 && <details className="space-y-2 rounded-lg border p-3">
            <summary className="cursor-pointer font-semibold">Unvanı ve ülkesi eşleşen kaynak kayıtları ({matches.length})</summary>
            <p className="text-xs text-muted-foreground">Firma kimliğini doğrulamak için kaynak kaydını inceleyin.</p>
            <MatchList matches={matches} onOpen={open} consistent />
          </details>}
          {!!review.length && (
            <details className="space-y-2 rounded-lg border p-3">
              <summary className="cursor-pointer font-semibold">Kimliği incelenecek kayıtlar ({review.length})</summary>
              <p className="text-xs text-muted-foreground">Eşleşmenin dayanağını ve firma ayrıntılarını inceleyin.</p>
              <MatchList matches={review} onOpen={open} consistent={false} />
            </details>
          )}
          {data.hasMore && <p className="text-xs text-muted-foreground">Diğer sonuçları Firma Bulma’da unvanla arayabilirsiniz.</p>}
        </>}
        {selected && <CustomsCompanyDrawer company={selected} onClose={() => setSelected(null)} />}
      </CardContent>
    </Card>
  );
}
