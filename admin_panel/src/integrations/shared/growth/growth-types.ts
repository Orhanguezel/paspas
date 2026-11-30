// =============================================================
// FILE: src/integrations/shared/growth/growth-types.ts
// Büyüme günlüğü (backend modules/growth, seed 143)
// =============================================================

export type GrowthJournalKind = 'yapildi' | 'gozlem' | 'karar' | 'olcum';
export type GrowthTaskOwner = 'ekip' | 'codex';
export type GrowthTaskStatus = 'acik' | 'yapildi' | 'iptal';

export interface GrowthTarget {
  id: number;
  targetDate: string;
  indexedUrls: number;
  impressionsPerDay: number;
  clicksPerDay: number;
  label: string;
}

export interface GrowthDailyPoint {
  date: string;
  clicks: number;
  impressions: number;
  position: number | null;
  visitors?: number;
  google?: number | null;
}

export interface GrowthPageRow { key: string; clicks: number; impressions: number; position: number | null }
export interface GrowthPriorityRow { path: string; state: string; impressions: number; clicks: number; position: number | null }

export interface GrowthMeasurementData {
  alignedPeriods?: boolean;
  gscFinalThrough?: string;
  googlePeriodStart?: string;
  googlePeriodEnd?: string;
  daily?: GrowthDailyPoint[];
  topPages?: GrowthPageRow[];
  topQueries?: GrowthPageRow[];
  priority?: GrowthPriorityRow[];
  coverage?: Array<{ state: string; n: number }>;
}

export interface GrowthMeasurement {
  id: number;
  measuredOn: string;
  periodStart: string;
  periodEnd: string;
  clicks: number;
  impressions: number;
  avgPosition: number | null;
  prevClicks: number;
  prevImpressions: number;
  pagesWithImpressions: number;
  indexedUrls: number | null;
  priorityIndexed: number | null;
  priorityTotal: number;
  googleVisitors: number | null;
  summary: string;
  source: 'panel' | 'betik' | 'elle';
  updatedAt: string | null;
  data?: GrowthMeasurementData | null;
}

export interface GrowthJournalEntry {
  id: number;
  entryDate: string;
  kind: GrowthJournalKind;
  title: string;
  body: string;
  taskId: number | null;
  author: string;
}

export interface GrowthTask {
  id: number;
  dueDate: string;
  title: string;
  detail: string;
  owner: GrowthTaskOwner;
  status: GrowthTaskStatus;
  doneAt: string | null;
  doneNote: string;
}

export interface GrowthState {
  providers: { searchConsole: boolean; analytics: boolean };
  today: string;
  targets: GrowthTarget[];
  measurements: GrowthMeasurement[];
  journal: GrowthJournalEntry[];
  tasks: GrowthTask[];
}

export interface GrowthJournalInput { entryDate: string; kind: GrowthJournalKind; title: string; body?: string | null }
export interface GrowthTaskInput { dueDate: string; title: string; detail?: string | null; owner: GrowthTaskOwner }
