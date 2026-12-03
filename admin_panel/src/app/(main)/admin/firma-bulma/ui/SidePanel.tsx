'use client';
import { Button as UiButton } from "./Controls";

/**
 * Sagdan acilan detay paneli (drawer). Diger projelerdeki shadcn `Sheet` ile ayni
 * kullanim deneyimini verir; bu projede radix bagimliligi olmadigi icin mevcut
 * `useDialogFocus` primitifi uzerine kuruldu (Esc ile kapanma, odak tuzagi,
 * kapaninca odagi geri verme).
 */

import { X } from './icons';
import { createOverlayPortal } from "./OverlayPortal";
import { useDialogFocus } from './useDialogFocus';

const PANEL_WIDTHS = { narrow: 'sm:max-w-lg', wide: 'sm:max-w-3xl', large: 'sm:max-w-6xl' };

export function SidePanel({
  open,
  title,
  description,
  width = 'wide',
  busy = false,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  width?: keyof typeof PANEL_WIDTHS;
  busy?: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <OpenSidePanel
      title={title}
      description={description}
      width={width}
      busy={busy}
      onClose={onClose}
    >
      {children}
    </OpenSidePanel>
  );
}

function OpenSidePanel({
  title,
  description,
  width,
  busy,
  onClose,
  children,
}: {
  title: string;
  description?: string;
  width: keyof typeof PANEL_WIDTHS;
  busy: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const panelRef = useDialogFocus(onClose, busy);

  return createOverlayPortal(
    <div
      role="presentation"
      data-side-panel="shared"
      className="fixed inset-0 z-sunplex-overlay flex justify-end bg-sunplex-emphasis/55 backdrop-blur-[1px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <section
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`sunplex-erp-side-panel flex h-full max-h-none w-full flex-col overflow-hidden border-l border-sunplex-line bg-sunplex-surface shadow-sunplex-modal outline-none ${PANEL_WIDTHS[width]}`}
      >

        <header className="flex items-start justify-between gap-3 border-b border-sunplex-line bg-sunplex-muted px-5 py-4">
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-lg font-black text-sunplex-content">{title}</h2>
            {description ? (
              <p className="mt-0.5 text-xs font-semibold text-sunplex-muted-content">{description}</p>
            ) : null}
          </div>
          <UiButton
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Paneli kapat"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-sunplex-panel border border-sunplex-line text-sunplex-secondary disabled:opacity-40"
          >
            <X size={18} />
          </UiButton>
        </header>
        <div data-side-panel-body className="min-h-0 min-w-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">{children}</div>
      </section>
    </div>,
  );
}
