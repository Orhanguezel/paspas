import { z } from 'zod';

const channel = z.enum(['call', 'meeting', 'email', 'whatsapp']);
const contactFields = {
  contactId: z.string().guid().nullable(),
  topic: z.string().trim().max(255).nullable(),
  channel,
};
export const planContactSchema = z.object({
  ...contactFields,
  nextAction: z.string().trim().min(1).max(255),
  plannedAt: z.string().datetime(),
});
export const actualContactSchema = z.object({
  ...contactFields,
  subject: z.string().trim().min(1).max(255),
  occurredAt: z.string().datetime(),
});
