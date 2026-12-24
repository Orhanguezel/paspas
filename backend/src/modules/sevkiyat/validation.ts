import { z } from 'zod';

export const bekleyenlerQuerySchema = z.object({
  q: z.string().trim().optional(),
  siparisId: z.string().trim().optional(),
  musteriId: z.string().trim().optional(),
  stokFiltre: z.enum(['stoklu', 'tumu']).default('stoklu'),
  limit: z.coerce.number().int().min(1).max(500).default(200),
  offset: z.coerce.number().int().min(0).default(0),
});

// Stokta olup siparişi olmayan ürünler (siparişsiz sevk için)
export const siparissizQuerySchema = z.object({
  q: z.string().trim().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
  offset: z.coerce.number().int().min(0).default(0),
});

export const sevkEmriCreateSchema = z.object({
  siparisId: z.string().trim().optional(),
  siparisKalemId: z.string().trim().optional(),
  musteriId: z.string().trim().min(1),
  urunId: z.string().trim().min(1),
  miktar: z.coerce.number().min(0.0001),
  tarih: z.string().trim().optional(), // default: bugün
  notlar: z.string().trim().max(500).optional(),
});

const packageFields = {
  koli: z.number().int().min(0).max(99999999).optional(),
  takim: z.number().finite().min(0).max(99999999.9999).optional(),
  beklenenKoliCarpan: z.number().finite().positive().nullable().optional(),
};
export const sevkEmriPatchSchema = z.object({
  ...packageFields,
  requestId: z.string().guid().optional(),
  durum: z.enum(['bekliyor', 'onaylandi', 'sevk_edildi', 'iptal']),
  miktar: z.coerce.number().min(0.0001).optional(),
  tarih: z.string().trim().optional(),
});

export const sevkEmriListQuerySchema = z.object({
  q: z.string().trim().optional(),
  durum: z.enum(['bekliyor', 'onaylandi', 'sevk_edildi', 'iptal']).optional(),
  musteriId: z.string().trim().optional(),
  dateFrom: z.string().date().optional(),
  dateTo: z.string().date().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).default(0),
  sort: z.enum(['tarih', 'created_at']).default('created_at'),
  order: z.enum(['asc', 'desc']).default('desc'),
});

export type BekleyenlerQuery = z.infer<typeof bekleyenlerQuerySchema>;
export type SiparissizQuery = z.infer<typeof siparissizQuerySchema>;
export type SevkEmriCreate = z.infer<typeof sevkEmriCreateSchema>;
export type SevkEmriPatch = z.infer<typeof sevkEmriPatchSchema>;
export type SevkEmriListQuery = z.infer<typeof sevkEmriListQuerySchema>;

export const shipmentSettingsSchema=z.object({planlamaAktif:z.boolean()}).strict();
export const directShipmentSchema=z.object({requestId:z.string().guid(),siparisId:z.string().min(1),planIds:z.array(z.string().min(1)).min(1).max(100).optional(),kalemler:z.array(z.object({...packageFields,planId:z.string().min(1).optional(),siparisKalemId:z.string().min(1),miktar:z.number().finite().positive().max(99999999.9999)}).strict()).min(1).max(100),notlar:z.string().trim().max(500).optional()}).strict();

export const shipmentOrdersQuerySchema = z.object({
  q: z.string().trim().max(150).optional(),
  kapsam: z.enum(['bekleyen', 'tumu', 'gecmis']).default('bekleyen'),
  siparisId: z.string().min(1).optional(),
  planDurum: z.enum(['bekliyor','onaylandi','sevk_edildi','iptal']).optional(),
  dateFrom: z.string().date().optional(), dateTo: z.string().date().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
}).refine(q => !q.dateFrom || !q.dateTo || q.dateFrom <= q.dateTo, {message:'invalid_date_range'});
export type ShipmentOrdersQuery = z.infer<typeof shipmentOrdersQuerySchema>;

export const shipmentLineHistoryQuerySchema=z.object({
 period:z.enum(['yesterday','today','week','month','all']).optional(),
 q:z.string().trim().max(150).optional(),dateFrom:z.string().date().optional(),dateTo:z.string().date().optional(),
 group:z.enum(['tarih','musteri','siparis','yok']).default('tarih'),
 limit:z.coerce.number().int().min(1).max(100).default(50),offset:z.coerce.number().int().min(0).default(0),
}).refine(q=>!q.dateFrom||!q.dateTo||q.dateFrom<=q.dateTo,{message:'invalid_date_range'});
export type ShipmentLineHistoryQuery=z.infer<typeof shipmentLineHistoryQuerySchema>;
