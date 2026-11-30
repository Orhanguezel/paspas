'use client';

import type { CSSProperties, ReactNode } from 'react';
import { ClipboardList } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import {
  GrowthCard, GrowthEmpty, GrowthStatCard, GrowthStatGrid, GrowthTableWrap,
} from './growth-layout';

export function SidePanel({ open, onClose, size, children }: {
  open: boolean; onClose: () => void; size: 'md' | 'lg'; children: ReactNode;
}) {
  return <Sheet open={open} onOpenChange={(value) => { if (!value) onClose(); }}>
    <SheetContent style={size === 'lg' ? { '--panel-sheet-width': '54rem' } as CSSProperties : undefined}>
      {children}
    </SheetContent>
  </Sheet>;
}

export function SidePanelHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return <SheetHeader><SheetTitle>{title}</SheetTitle><SheetDescription>{subtitle}</SheetDescription></SheetHeader>;
}

export function SidePanelBody({ children }: { children: ReactNode }) {
  return <div className="overflow-y-auto px-4 pb-4">{children}</div>;
}

export const TABLE_HEAD_ROW = '';

export function TableFrame({ loading, empty, loadingText, emptyText, children }: {
  loading: boolean; empty: boolean; loadingText: string; emptyText: string; children: ReactNode;
}) {
  if (loading || empty) return <GrowthEmpty title={loading ? loadingText : emptyText} />;
  return <GrowthTableWrap>{children}</GrowthTableWrap>;
}

type Tile = { key: string; label: string; value: ReactNode; tone?: string; hint?: string; onClick?: () => void };

export function SummaryTiles({ tiles }: { tiles: Tile[] }) {
  return <GrowthStatGrid>{tiles.map(({ key, label, value, tone, hint, onClick }) => onClick
    ? <Button key={key} variant="outline" onClick={onClick}><ClipboardList />{label} {value}<span>{hint}</span></Button>
    : <GrowthStatCard key={key} label={label} value={value} hint={hint} hintTone={tone} />)}
  </GrowthStatGrid>;
}

export function GrowthSection({ children }: { children: ReactNode }) {
  return <GrowthCard><div className="space-y-3 p-4">{children}</div></GrowthCard>;
}
