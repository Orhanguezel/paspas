import { describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/baseApi', () => ({
  baseApi: {
    injectEndpoints: ({ endpoints }: { endpoints: (builder: Record<string, (config: unknown) => unknown>) => unknown }) => ({
      endpoints: endpoints({ query: (config) => config, mutation: (config) => config }),
    }),
  },
}));

import { musterilerAdminApi } from '../musteriler_admin.endpoints';

describe('Firma listesi API filtresi', () => {
  const { query } = musterilerAdminApi.endpoints.listMusterilerAdmin as unknown as {
    query: (params: { isActive?: boolean; search: string; gorunum: string; crmOzet: boolean }) => { params: Record<string, string> };
  };

  it.each([true, false, undefined])('aktiflik %s iken arama, sekme ve CRM özetini korur', (isActive) => {
    expect(query({ isActive, search: 'MUS-123', gorunum: 'aktif_ve_adaylar', crmOzet: true }).params).toEqual({
      q: 'MUS-123',
      gorunum: 'aktif_ve_adaylar',
      crmOzet: 'true',
      ...(isActive === undefined ? {} : { isActive: String(isActive) }),
    });
  });
});
