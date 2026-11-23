import { baseApi } from '@/integrations/baseApi';
import type { PanelCatalog, PanelPreference } from '@panel-theme/admin-theme';

type Revision = { revision: string; parent_revision: string; actor_id: string | null; operation: string; created_at: string | null };
const url = '/admin/panel-theme';

export const panelThemeApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    panelCatalog: build.query<{ catalog: PanelCatalog }, string>({
      query: () => ({ url, params: { schema: 3 } }),
    }),
    panelPreference: build.query<{ preference: PanelPreference | null }, string>({
      query: () => url + '/preference',
    }),
    savePanelPreference: build.mutation<{ preference: PanelPreference }, PanelPreference>({
      query: (body) => ({ url: url + '/preference', method: 'PUT', body }),
    }),
    savePanelCatalog: build.mutation<{ catalog: PanelCatalog }, { catalog: PanelCatalog; operationId: string }>({
      query: (body) => ({ url, params: { schema: 3 }, method: 'PUT', body }),
    }),
    panelThemeHistory: build.query<{ revisions: Revision[] }, string>({
      query: () => url + '/history',
    }),
    restorePanelCatalog: build.mutation<{ catalog: PanelCatalog }, { revision: string; expectedRevision: string; operationId: string }>({
      query: (body) => ({ url: url + '/restore', method: 'POST', body }),
    }),
  }),
});
