import type { ReactNode } from 'react';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';

export const GrowthCard = Card;

export function GrowthPage({ children }: { children: ReactNode }) {
  return <main className="min-w-0 space-y-4">{children}</main>;
}

export function GrowthPageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return <header className="flex flex-wrap items-start justify-between gap-3">
    <div><h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}</div>
    {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
  </header>;
}

export function GrowthCardHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return <CardHeader className="flex flex-wrap items-start justify-between gap-2">
    <div className="min-w-0"><CardTitle>{title}</CardTitle>{description && <CardDescription>{description}</CardDescription>}</div>
    {actions}
  </CardHeader>;
}

export function GrowthTabs({ sekmeler }: { sekmeler: { deger: string; etiket: string; sayac?: number }[] }) {
  return <TabsList className="h-auto max-w-full flex-wrap justify-start gap-1" aria-label="Büyüme günlüğü">
    {sekmeler.map(({ deger, etiket, sayac }) => <TabsTrigger key={deger} value={deger}>
      {etiket}{Boolean(sayac) && <Badge variant="secondary">{sayac}</Badge>}
    </TabsTrigger>)}
  </TabsList>;
}

export function GrowthEmpty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4 text-sm text-muted-foreground">
    <p>{title}</p>{children}
  </div>;
}

export function GrowthTableWrap({ children, stickyHeader }: { children: ReactNode; stickyHeader?: boolean }) {
  return <div className={stickyHeader ? 'min-w-0 [&_[data-slot=table-container]]:max-h-96 [&_thead]:sticky [&_thead]:top-0 [&_thead]:bg-card' : 'min-w-0'}>
    {children}
  </div>;
}

export function GrowthStatGrid({ children }: { children: ReactNode }) {
  return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{children}</div>;
}

export function GrowthStatCard({ label, value, hint, hintTone }: {
  label: string; value: ReactNode; hint?: string; hintTone?: string;
}) {
  return <Card className="min-w-0 gap-1 px-4 py-3">
    <p className="text-sm text-muted-foreground">{label}</p>
    <p className="text-xl font-semibold tabular-nums">{value}</p>
    {hint && <p className={'text-xs text-muted-foreground ' + (hintTone ?? '')}>{hint}</p>}
  </Card>;
}
