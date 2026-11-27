import { z } from 'zod';

export const feedbackStatusSchema = z.enum(['open', 'needs_info', 'in_review', 'planned', 'resolved', 'closed']);
export const feedbackPrioritySchema = z.enum(['low', 'normal', 'high', 'critical']);
export const feedbackMessageTypeSchema = z.enum(['report', 'comment', 'question', 'answer', 'solution', 'system']);

export const attachmentSchema = z.object({
  assetId: z.string().trim().min(1).max(36),
  url: z.string().trim().min(1).max(2000),
  name: z.string().trim().min(1).max(255),
  mime: z.string().trim().min(1).max(127),
  size: z.coerce.number().int().min(0).max(25 * 1024 * 1024),
});

export const listPageFeedbackQuerySchema = z.object({
  pagePath: z.string().trim().min(1).max(512).optional(),
  status: feedbackStatusSchema.optional(),
  sourceApp: z.enum(['paspas', 'promats-web']).optional(),
  activeOnly: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  q: z.string().trim().min(1).max(255).optional(),
  pagePathContains: z.string().trim().min(1).max(512).optional(),
  assignedToUserId: z.string().uuid().optional(),
  lastAuthorUserId: z.string().uuid().optional(),
  watching: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  last24Hours: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  needsDeveloper: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  solutionsOnly: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  actionParty: z.enum(['biz', 'talep_sahibi', 'baska', 'kimse', 'unclassified']).optional(),
  phase: z.enum(['completed', 'ongoing', 'approval', 'unclassified']).optional(),
  sort: z.enum(['last_activity', 'last_solution']).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});

export const createPageFeedbackSchema = z.object({
  pagePath: z.string().trim().min(1).max(512),
  pageTitle: z.string().trim().max(255).optional(),
  sourceApp: z.enum(['paspas', 'promats-web']).optional().default('paspas'),
  subject: z.string().trim().min(1).max(255),
  body: z.string().trim().min(1).max(10000),
  priority: feedbackPrioritySchema.optional().default('normal'),
  messageType: feedbackMessageTypeSchema.optional().default('report'),
  attachments: z.array(attachmentSchema).max(10).optional().default([]),
});

export const createPageFeedbackCommentSchema = z.object({
  body: z.string().trim().min(1).max(10000),
  messageType: feedbackMessageTypeSchema.optional().default('comment'),
  authorName: z.literal('Promats Desk').optional(),
  attachments: z.array(attachmentSchema).max(10).optional().default([]),
});

export const updatePageFeedbackSchema = z.object({
  status: feedbackStatusSchema.optional(),
  priority: feedbackPrioritySchema.optional(),
  assignedToUserId: z.string().trim().min(1).max(36).nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, { message: 'no_fields_to_update' });

export type ListPageFeedbackQuery = z.infer<typeof listPageFeedbackQuerySchema>;
export type CreatePageFeedbackBody = z.infer<typeof createPageFeedbackSchema>;
export type CreatePageFeedbackCommentBody = z.infer<typeof createPageFeedbackCommentSchema>;
export type UpdatePageFeedbackBody = z.infer<typeof updatePageFeedbackSchema>;
