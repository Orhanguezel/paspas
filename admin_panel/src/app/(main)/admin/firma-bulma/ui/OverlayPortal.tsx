'use client';
import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';

/** Every overlay shares the document theme and one stacking level; latest portal wins. */
export function createOverlayPortal(children: ReactNode) {
  if (typeof document === 'undefined') return null;
  return createPortal(<div data-firma-bulma-surface data-template="desktop" data-ui-overlay="shared" className="relative z-sunplex-overlay">{children}</div>,document.body);
}
