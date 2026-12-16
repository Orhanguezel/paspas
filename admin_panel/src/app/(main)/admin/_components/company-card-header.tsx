import type { ReactNode } from 'react';
import { Building2 } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { MusteriDto } from '@/integrations/shared/erp/musteriler.types';

type CompanyStatus = 'Aday' | 'Müşteri' | 'Pasif müşteri' | 'Tedarikçi' | 'Pasif tedarikçi';

export function companyStatus({ tur, musteriDurumu }: Pick<MusteriDto, 'tur' | 'musteriDurumu'>): CompanyStatus {
  if (tur === 'tedarikci') return musteriDurumu === 'pasif' ? 'Pasif tedarikçi' : 'Tedarikçi';
  if (musteriDurumu === 'aday') return 'Aday';
  return musteriDurumu === 'pasif' ? 'Pasif müşteri' : 'Müşteri';
}

type CompanyCardHeaderProps = {
  name: string;
  code?: string | null;
  country?: string | null;
  buyerType?: string | null;
  status: CompanyStatus;
  actions?: ReactNode;
  heading?: 'h1' | 'h2';
  className?: string;
};

export default function CompanyCardHeader({
  name, code, country, buyerType, status, actions, heading: Heading = 'h1', className,
}: CompanyCardHeaderProps) {
  return (
    <header data-slot="company-card-header" className={cn(
      'flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-3 rounded-xl border border-primary/20 bg-linear-to-br from-primary/8 via-card to-card p-3 font-[family-name:var(--font-sans)] text-card-foreground sm:p-4',
      className,
    )}>
      <div className="flex min-w-0 flex-[1_1_16rem] items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-primary/15 bg-primary/10 text-primary sm:size-12">
          <Building2 className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <Heading data-slot="company-card-name" className="text-xl leading-tight font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-2xl">{name}</Heading>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted-foreground">
            <Badge variant={status.startsWith('Pasif') ? 'secondary' : 'outline'}>{status}</Badge>
            {code && <span className="tabular-nums [overflow-wrap:anywhere]">Firma ID <span className="font-medium text-card-foreground">{code}</span></span>}
            {country && <span className="min-w-0 [overflow-wrap:anywhere]">{country}</span>}
            {buyerType && <span className="min-w-0 [overflow-wrap:anywhere]">{buyerType}</span>}
          </div>
        </div>
      </div>
      {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
