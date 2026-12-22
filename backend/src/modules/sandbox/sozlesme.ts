import { z } from 'zod';

export const sandboxDurum = z.enum(['bekliyor', 'uygulaniyor', 'gecti', 'kaldi', 'engelli']);
const sonucDurumu = z.enum(['uygulaniyor', 'gecti', 'kaldi', 'engelli']);

export const sandboxPlanAlanlari = {
  baslik: z.string().trim().min(2).max(200),
  kapsam: z.string().trim().max(100).default(''),
  adimlar: z.string().trim().min(1).max(10000),
  beklenen: z.string().trim().max(5000).default(''),
  notId: z.string().uuid().nullable().default(null),
};

export const sandboxPlan = z.object(sandboxPlanAlanlari).strict();
export const sandboxOlustur = z.object({ ...sandboxPlanAlanlari, istekId: z.string().uuid() }).strict();
export const sandboxDuzenle = z.object({ ...sandboxPlanAlanlari, surum: z.number().int().positive() }).strict();

export const sandboxSonuc = z.object({
  surum: z.number().int().positive(),
  durum: sonucDurumu,
  sonuc: z.string().trim().max(8000).default(''),
  kanit: z.string().trim().max(4000).default(''),
  uygulamaTarihi: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
}).strict().refine(
  (form) => form.durum === 'uygulaniyor' || Boolean(form.sonuc),
  { message: 'Test sonucunu veya engelin nedenini yazın.' },
);

export const sandboxSorgu = z.object({
  q: z.string().trim().max(100).default(''),
  durum: sandboxDurum.optional(),
  notId: z.string().uuid().optional(),
  siralama: z.enum(['guncel', 'eski']).default('guncel'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});
