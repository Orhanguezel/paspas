import type { LucideIcon } from "./icons";
import { AlertTriangle, CheckCircle2, Clock3, DatabaseZap, Info } from "./icons";
import type { ReactNode } from "react";

export type HealthTone = "good" | "attention" | "critical" | "waiting" | "insufficient-data";

const meta: Record<HealthTone, { label: string; icon: LucideIcon; className: string }> = {
  good: { label: "İyi", icon: CheckCircle2, className: "border-sunplex-success-line bg-sunplex-success-soft text-sunplex-success-ink" },
  attention: { label: "Dikkat", icon: AlertTriangle, className: "border-sunplex-warning-line bg-sunplex-warning-soft text-sunplex-warning-ink" },
  critical: { label: "Kritik", icon: AlertTriangle, className: "border-sunplex-danger-line bg-sunplex-danger-soft text-sunplex-danger-ink" },
  waiting: { label: "Bekliyor", icon: Clock3, className: "border-sunplex-attention-line bg-sunplex-attention-soft text-sunplex-attention-ink" },
  "insufficient-data": { label: "Yetersiz veri", icon: DatabaseZap, className: "border-sunplex-line bg-sunplex-muted text-sunplex-content" },
};

export function HealthBanner({ tone, title, description, action, className = "" }: { tone: HealthTone; title?: string; description: string; action?: ReactNode; className?: string }) {
  const state = meta[tone] ?? { label: "Bilgi", icon: Info, className: "border-sunplex-info-line bg-sunplex-info-soft text-sunplex-info-ink" };
  const Icon = state.icon;
  return <section role={tone === "critical" ? "alert" : "status"} className={`flex flex-col gap-4 rounded-sunplex-panel border px-5 py-4 shadow-sunplex-card sm:flex-row sm:items-center sm:justify-between ${state.className} ${className}`}>
    <div className="flex min-w-0 items-start gap-3"><Icon size={21} className="mt-0.5 shrink-0" aria-hidden="true" /><div><h2 className="text-sm font-black">{title || state.label}</h2><p className="mt-1 text-sm font-medium leading-6">{description}</p></div></div>
    {action ? <div className="shrink-0">{action}</div> : null}
  </section>;
}
