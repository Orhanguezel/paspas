import type { MiktarHesabi } from '@/integrations/shared/erp/uretim-miktar.types';

type Operation = {
  planlananMiktar: number;
  uretilenMiktar: number;
  operasyonBirim?: string | null;
  birim?: string;
  miktarHesabi?: MiktarHesabi;
};

export function operationAmounts(item: Operation): Pick<Operation, 'planlananMiktar' | 'uretilenMiktar' | 'birim'> {
  const basis = item.miktarHesabi;
  const unit = item.operasyonBirim || item.birim || 'adet';
  return {
    planlananMiktar: item.planlananMiktar,
    uretilenMiktar: unit === 'adet' && basis?.hesaplanabilir ? basis.uretilenBaski : item.uretilenMiktar,
    birim: unit === 'takim' ? 'takım' : unit,
  };
}
