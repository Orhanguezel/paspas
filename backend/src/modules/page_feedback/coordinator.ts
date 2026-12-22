import type { FastifyBaseLogger } from 'fastify';

import { sendNoteToCoordinator } from '@/modules/promats_mcp/office';

import type { PageFeedbackThreadRow } from './schema';

// Ofis erişilemezse not kaydı geçerli kalır. Hata günlüğe not kimliğiyle yazılır.
export async function notifyCoordinator(log: FastifyBaseLogger, thread: PageFeedbackThreadRow, body: string): Promise<void> {
  try {
    await sendNoteToCoordinator({ id: thread.id, pagePath: thread.page_path, subject: thread.subject, body });
  } catch (error) {
    log.error({ event: 'page_feedback_coordinator_failed', err: error, noteId: thread.id });
  }
}
