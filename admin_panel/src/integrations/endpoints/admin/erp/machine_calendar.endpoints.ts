import { baseApi } from "@/integrations/baseApi";
export type Week = { modelId?:string;modelVersionId?:string;modelName?:string;workdayStart?:string; days?: string[][]; legacy24?: boolean; legacyStart?: string | null; legacyEnd?: string | null };
export type CalendarVersion = {
  id: string;
  makine_id: string;
  gecerli_baslangic: string;
  gecerli_bitis: string | null;
  haftalik: Week;
  kaynak: string;
};
export type CalendarException = {
  id: string;
  makine_id: string;
  baslangic: string;
  bitis: string;
  vardiyalar: string[];
  saatler: { start: string; end: string }[];
  aciklama: string;
};
export type CalendarData = {
  versions: CalendarVersion[];
  exceptions: CalendarException[];
  shifts: { id: string; ad: string; baslangic_saati: string; bitis_saati: string; is_active: number }[];
  revision: string;
  precedence: string;
};
const BASE = "/admin/makine-havuzu/takvim";
const api = baseApi.injectEndpoints({
  endpoints: (b) => ({
    machineCalendar: b.query<CalendarData, void>({
      query: () => BASE,
      providesTags: [{ type: "Makineler", id: "CALENDAR" }],
    }),
    saveMachineCalendar: b.mutation<
      { ok: boolean },
      {
        id: string;
        body: { effective: string; until?: string | null; days?: string[][]; restore?: string; closedConfirmed?:boolean; modelVersionId?:string; revision: string };
      }
    >({
      query: ({ id, body }) => ({ url: `${BASE}/${id}`, method: "POST", body }),
      invalidatesTags: ["Makineler", "MakineCapacity", "Gantt", "MakineKuyrugu"],
    }),
    saveCalendarException: b.mutation<
      { ok: boolean },
      {
        machines: string[];
        start: string;
        end: string;
        shifts: string[];
        hours: { start: string; end: string }[];
        description: string;
        revision: string;
      }
    >({
      query: (body) => ({ url: `${BASE}/istisnalar`, method: "POST", body }),
      invalidatesTags: ["Makineler", "MakineCapacity", "Gantt", "MakineKuyrugu"],
    }),
    cancelCalendarException: b.mutation<{ ok: boolean }, string>({
      query: (id) => ({ url: `${BASE}/istisnalar/${id}`, method: "DELETE" }),
      invalidatesTags: ["Makineler", "MakineCapacity", "Gantt", "MakineKuyrugu"],
    }),
    machineCalendarWindows: b.query<
      { days: { date: string; intervals: { start: string; end: string }[] }[] },
      { id: string; from: string }
    >({
      query: ({ id, from }) => ({ url: `${BASE}/araliklar/${id}`, params: { from } }),
      providesTags: [{ type: "Makineler", id: "CALENDAR" }],
    }),
  }),
});
export const {
  useMachineCalendarQuery,
  useSaveMachineCalendarMutation,
  useSaveCalendarExceptionMutation,
  useCancelCalendarExceptionMutation,
  useMachineCalendarWindowsQuery,
} = api;
