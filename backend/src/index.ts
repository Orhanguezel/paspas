// src/index.ts
import {startCrmResearchWorker,stopCrmResearchWorker} from '@/modules/crm-enrichment/research';
import { startCrmGmailFollowupWorker } from '@/modules/crm/gmail-drafts';
import { createApp } from './app';
import { env } from '@/core/env';
import { startShiftAutoCloseScheduler, stopShiftAutoCloseScheduler } from '@/modules/operator/shift_scheduler';
import { startDraftCollector, stopDraftCollector } from '@/modules/page_feedback/drafts';
import { startOfficeData, stopOfficeData } from '@/modules/notifications/office-data';
import { startOfficeEvents, stopOfficeEvents } from '@/modules/notifications/office-events';
import { startOfferExpiryScheduler, stopOfferExpiryScheduler } from '@/modules/teklifler/scheduler';

async function main() {
  const app: any = await createApp();
  await app.listen({ port: env.PORT, host: '0.0.0.0' });
  console.log(`API listening :${env.PORT}`);

  // Vardiya otomatik kapanma scheduler'ı (NODE_ENV=test'te no-op)
  startShiftAutoCloseScheduler({
    log: (info) => {
      if (info.error) {
        app.log.error({ error: info.error }, 'shift_scheduler_error');
      } else if (info.closed > 0) {
        app.log.info({ closed: info.closed }, 'shift_scheduler_closed_expired_shifts');
      }
    },
  });
  startOfferExpiryScheduler((info)=>info.error?app.log.error({error:info.error},'offer_expiry_scheduler_error'):info.expired>0?app.log.info({expired:info.expired},'offer_expiry_scheduler_completed'):undefined);

  startDraftCollector((error, noteId) => app.log.error({ event: 'page_feedback_draft_collect_failed', err: error, noteId }));

  startOfficeEvents(app.log);
  startOfficeData(app.log);

  startCrmResearchWorker(error=>app.log.error({error},'crm_research_worker_error'));

  const stopGmailFollowups = startCrmGmailFollowupWorker(error => app.log.error({ error }, 'crm_gmail_followup_worker_error'));
  const shutdown = async () => {
    stopGmailFollowups?.();
    stopCrmResearchWorker();
    stopShiftAutoCloseScheduler();
    stopOfferExpiryScheduler();
    stopDraftCollector();
    stopOfficeEvents();
    stopOfficeData();
    await app.close();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((e) => {
  console.error('Server failed', e);
  process.exit(1);
});
