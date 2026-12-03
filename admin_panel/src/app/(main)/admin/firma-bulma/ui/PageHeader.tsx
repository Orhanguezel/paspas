import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight } from "./icons";

export type BreadcrumbItem = { label: string; href?: string };

export function getVisibleBreadcrumbs(title: string, breadcrumbs: BreadcrumbItem[]) {
  const normalizedTitle = title.trim().toLocaleLowerCase("tr-TR");
  const lastItem = breadcrumbs.at(-1);
  return lastItem?.label.trim().toLocaleLowerCase("tr-TR") === normalizedTitle ? breadcrumbs.slice(0, -1) : breadcrumbs;
}

export function PageHeader({ title, description, breadcrumbs = [], primaryAction, freshness, className = "" }: { title: string; description?: string; breadcrumbs?: BreadcrumbItem[]; primaryAction?: ReactNode; freshness?: ReactNode; className?: string }) {
  const visibleBreadcrumbs = getVisibleBreadcrumbs(title, breadcrumbs);
  return <header className={`sunplex-erp-page-header flex flex-col gap-4 pb-1 lg:flex-row lg:items-end lg:justify-between ${className}`}>
    <div className="min-w-0 lg:flex-1">
      {visibleBreadcrumbs.length ? <nav aria-label="Sayfa yolu" className="mb-2 flex flex-wrap items-center gap-1 text-[11px] font-bold text-sunplex-muted-content">{visibleBreadcrumbs.map((item, index) => <span key={`${item.label}-${index}`} className="inline-flex items-center gap-1">{index ? <ChevronRight size={12} aria-hidden="true" /> : null}{item.href ? <Link href={item.href} className="rounded-xs hover:text-sunplex-action-ink focus-visible:outline">{item.label}</Link> : <span>{item.label}</span>}</span>)}</nav> : null}
      <h1 className="type-page-title break-words text-sunplex-content">{title}</h1>
      {description ? <p className="type-description mt-2 max-w-3xl break-words text-sunplex-secondary">{description}</p> : null}
      {freshness ? <div className="mt-3">{freshness}</div> : null}
    </div>
    {primaryAction ? <div className="flex min-w-0 max-w-full flex-wrap items-center gap-3">{primaryAction}</div> : null}
  </header>;
}
