import { baseApi } from '@/integrations/baseApi';

export type PageContent = {
  title: string;
  description: string;
  sections: { title: string; text: string }[];
};
type Draft = { slug: string; revision: string | null; content: PageContent };
type PageRecord = { slug: string; revision: string; draft: PageContent; published: PageContent | null };
type PageSummary = { slug: string; revision: string; title: string; publishedTitle: string | null };
type PageRevision = { slug: string; revision: string };

const url = '/admin/panel-pages';

export const panelPagesApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    panelPages: build.query<{ items: PageSummary[] }, void>({ query: () => url }),
    panelPage: build.query<PageRecord, string>({ query: (slug) => `${url}/${encodeURIComponent(slug)}` }),
    savePanelDraft: build.mutation<PageRevision, Draft>({ query: (body) => ({ url, method: 'PUT', body }) }),
    publishPanelPage: build.mutation<PageRevision, PageRevision & { publish: boolean }>({
      query: (body) => ({ url: `${url}/publication`, method: 'POST', body }),
    }),
  }),
});

export function pageHref(slug: string) {
  return `/admin/ozel-sayfalar/${encodeURIComponent(slug)}`;
}
