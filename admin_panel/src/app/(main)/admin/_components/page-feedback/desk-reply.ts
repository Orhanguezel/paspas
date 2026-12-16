const PROMATS_DESK_USER_ID = 'cbb8454c-c1be-4f69-8b01-8ae638c09958';

export const deskReplySurface =
  'border-[var(--state-info-border)] border-s-4 border-s-[color:var(--state-info)] bg-[var(--state-info-soft)] text-[color:var(--panel-info-soft-ink)]';

export const deskReplyBadge =
  'border-transparent bg-[var(--state-info)] text-[color:var(--state-on-info)]';

export function isPromatsDeskReply(authorId?: string | null) {
  return authorId === PROMATS_DESK_USER_ID;
}
