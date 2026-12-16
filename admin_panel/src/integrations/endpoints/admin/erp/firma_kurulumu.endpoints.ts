import { baseApi } from '@/integrations/baseApi';

type NumberSeries = { year: number; series: Array<{ type: string; lastUsed: number; next: number }> };

export const quoteCurrencies = ['TRY', 'EUR', 'USD'] as const;
export type QuoteCurrency = typeof quoteCurrencies[number];
export type QuoteUnitCost = { productId: string; unit: string; currency: QuoteCurrency; date: string; amount: number };
export type QuotePolicy = {
  minimumMargin: number;
  approvalThreshold: number;
  thresholdCurrency: QuoteCurrency | null;
  thresholdBase: 'net_products' | 'total';
  dateBasis: 'quote_date' | 'fixed_date';
  fixedDate: string | null;
  unitCosts: QuoteUnitCost[];
};
type QuotePolicyState = { policy: QuotePolicy; revision: string };

export const firmaKurulumuApi = baseApi.injectEndpoints({
  endpoints: (b) => ({
    firmaTeklifKurallari: b.query<QuotePolicyState, void>({
      query: () => '/admin/firma-kurulumu/teklif-kurallari',
    }),
    firmaTeklifKurallariKaydet: b.mutation<QuotePolicyState, QuotePolicyState>({
      query: (body) => ({ url: '/admin/firma-kurulumu/teklif-kurallari', method: 'PATCH', body }),
    }),
    firmaNumaraSerisi: b.query<NumberSeries, void>({ query: () => '/admin/firma-kurulumu/numara-serisi', providesTags: ['FirmaNumaraSerisi'] }),
    firmaNumaraDevri: b.mutation<{ year: number; lastUsed: number; next: number }, { year: number; lastUsed: number }>({ query: (body) => ({ url: '/admin/firma-kurulumu/numara-serisi/devir', method: 'POST', body }), invalidatesTags: ['FirmaNumaraSerisi'] }),
  }),
});

export const { useFirmaNumaraSerisiQuery, useFirmaNumaraDevriMutation, useFirmaTeklifKurallariQuery, useFirmaTeklifKurallariKaydetMutation } = firmaKurulumuApi;
