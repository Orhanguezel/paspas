'use client';

import * as React from 'react';

const PANEL_STATE_KEY = '__promatsDeskPanelHistory';

/** A mobile Back press consumes only the open panel's history entry. */
export function usePanelBrowserBack(open: boolean, onBack: () => void) {
  const id = React.useRef(`panel-${Math.random().toString(36).slice(2)}`);
  const onBackRef = React.useRef(onBack);
  onBackRef.current = onBack;

  // Geçmiş adımı panelin ilk çiziminden önce kurulur; açılış ile normal effect
  // arasındaki kısa sürede gelen Back alttaki sayfaya ulaşamaz.
  React.useLayoutEffect(() => {
    if (!open) return;
    const marker = id.current;
    if (window.history.state?.[PANEL_STATE_KEY] !== marker) window.history.pushState({ ...window.history.state, [PANEL_STATE_KEY]: marker }, '', window.location.href);
    const handlePopState = () => {
      // Panel açıkken başka bir iç gezinme adımı eklenmişse ilk Back bizi hâlâ
      // panelin işaretli adımına getirir. Bu durumda paneli kapatmayız.
      if (window.history.state?.[PANEL_STATE_KEY] !== marker) onBackRef.current();
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [open]);

  return React.useCallback(() => {
    onBackRef.current();
    if (window.history.state?.[PANEL_STATE_KEY] === id.current) {
      window.history.back();
    }
  }, []);
}
