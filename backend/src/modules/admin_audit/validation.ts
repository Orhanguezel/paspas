import { z } from 'zod';
import { AUDIT_MODULE_KEYS } from './activity';

const methodEnum = z.enum(['POST', 'PUT', 'PATCH', 'DELETE']);
const orderEnum = z.enum(['asc', 'desc']);
const moduleEnum = z.enum(AUDIT_MODULE_KEYS);
const entityIdSchema = z.string().trim().min(1);

export const listAuditQuerySchema = z.object({
  q: z.string().trim().min(1).optional(),
  actorUserId: entityIdSchema.optional(),
  method: methodEnum.optional(),
  moduleKey: moduleEnum.optional(),
  resource: z.string().trim().min(1).optional(),
  result: z.enum(['success', 'failed']).optional(),
  statusCode: z.coerce.number().int().min(100).max(599).optional(),
  dateFrom: z.string().date().optional(),
  dateTo: z.string().date().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).default(0),
  order: orderEnum.default('desc'),
});

export type ListAuditQuery = z.infer<typeof listAuditQuerySchema>;
