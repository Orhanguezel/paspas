'use client';

import { useLayoutEffect } from 'react';
import { useSearchParams } from 'next/navigation';

const PANEL_STATE_KEY = '__promatsDeskPanelHistory';

function openPanel(id: string) {
  const url = new URL(window.location.href);
  url.searchParams.set('thread', id);
  window.history.pushState({ [PANEL_STATE_KEY]: id }, '', url);
}

function closePanel() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('thread')) return;
  if (window.history.state?.[PANEL_STATE_KEY] === url.searchParams.get('thread')) {
    window.history.back();
    return;
  }
  url.searchParams.delete('thread');
  window.history.replaceState(null, '', url);
}

export function usePanelBrowserBack() {
  const thread = useSearchParams().get('thread');
  const selectedId = thread && /^[a-zA-Z0-9_-]{1,36}$/.test(thread) ? thread : undefined;

  useLayoutEffect(() => {
    // Doğrudan bağlantıda da ilk geri adımı listeye döner. Yenilemede aynı adımı tekrar ekleme.
    if (!selectedId || window.history.state?.[PANEL_STATE_KEY] === selectedId) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('thread') !== selectedId) return;
    url.searchParams.delete('thread');
    window.history.replaceState(window.history.state, '', url);
    openPanel(selectedId);
  }, [selectedId]);

  return { selectedId, openPanel, closePanel };
}
