'use client';

import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useDecidePageFeedbackDraftMutation, useListPageFeedbackDraftsQuery } from '@/integrations/hooks';
import type { PageFeedbackDraft } from '@/integrations/shared';

const surface = 'space-y-2 rounded-2xl border border-[var(--state-warning-border)] bg-[var(--state-warning-soft)] p-3';

export function DraftQueue({ onOpen }: { onOpen: (threadId: string) => void }) {
  const { data } = useListPageFeedbackDraftsQuery(undefined, { pollingInterval: 60_000 });
  const drafts = (data?.items ?? []).filter((item) => item.state === 'draft');
  if (!drafts.length) return null;
  return (
    <section aria-label="Onay bekleyen yanıtlar" className={surface}>
      <h2 className="text-sm font-semibold">Onayınızı bekleyen yanıtlar ({drafts.length})</h2>
      <ul className="flex flex-wrap gap-2">
        {drafts.map((item) => (
          <li key={item.threadId}>
            <Button variant="outline" size="sm" className="h-auto max-w-full whitespace-normal text-left" onClick={() => onOpen(item.threadId)}>
              {item.threadId.slice(0, 8).toUpperCase()} · {item.subject}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function DraftEditor({ draft }: { draft: PageFeedbackDraft }) {
  const [body, setBody] = useState(draft.body ?? '');
  const [decide, { isLoading }] = useDecidePageFeedbackDraftMutation();

  async function send(decision: 'approve' | 'reject') {
    try {
      await decide(decision === 'approve' ? { id: draft.threadId, decision, body: body.trim() } : { id: draft.threadId, decision }).unwrap();
      toast.success(decision === 'approve' ? 'Yanıt nota eklendi.' : 'Taslak reddedildi.');
    } catch {
      toast.error('İşlem yapılamadı. Sayfayı yenileyip tekrar deneyin.');
    }
  }

  return (
    <section aria-label="Koordinatör yanıtı taslağı" className={surface}>
      <h3 className="text-sm font-semibold">Koordinatör yanıtı taslağı</h3>
      <p className="text-xs text-muted-foreground">Bu metni yalnız siz görüyorsunuz. Onayladığınızda nota Desk yanıtı olarak eklenir.</p>
      <Textarea aria-label="Taslak metni" className="min-h-32 resize-y bg-background" maxLength={4000} value={body} onChange={(event) => setBody(event.target.value)} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" size="sm" disabled={isLoading} onClick={() => void send('reject')}>Reddet</Button>
        <Button size="sm" className="bg-blue-600 text-white hover:bg-blue-700" disabled={isLoading || !body.trim()} onClick={() => void send('approve')}>Onayla ve ekle</Button>
      </div>
    </section>
  );
}

export function DraftReply({ threadId }: { threadId: string }) {
  const { data } = useListPageFeedbackDraftsQuery();
  const draft = data?.items.find((item) => item.threadId === threadId);
  if (!draft) return null;
  if (draft.state === 'waiting') return <output className="block text-xs text-muted-foreground">Koordinatörün yanıtı bekleniyor.</output>;
  return <DraftEditor key={draft.threadId} draft={draft} />;
}
