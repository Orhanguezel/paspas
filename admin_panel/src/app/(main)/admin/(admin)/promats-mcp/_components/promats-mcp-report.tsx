'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, ChevronRight, MessageSquarePlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { PromatsMcpListe, PromatsMcpTest } from '@/integrations/endpoints/admin/promats_mcp.endpoints';
import { buildMcpModules, type McpModule } from './promats-mcp-modules';

type CheckItem = { label: string; checked: boolean };
const filters = { all: 'Tümü', active: 'MCP erişimi var', missing: 'Kapsam eksik', withoutTools: 'MCP aracı yok' } as const;
type Filter = keyof typeof filters;
const moduleColumns = 'lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)_minmax(0,1fr)]';

function PermissionBox({ label, checked, group }: CheckItem & { group: string }) {
  return <label className="flex items-start gap-1.5">
    <span className="relative mt-px flex size-4 shrink-0">
      <input type="checkbox" checked={checked} disabled aria-label={`${group} ${label}`}
        className="peer size-4 appearance-none rounded-sm border border-muted-foreground/60 bg-background checked:border-emerald-700 checked:bg-emerald-700" />
      <Check aria-hidden className="pointer-events-none absolute inset-0 size-4 p-0.5 text-white opacity-0 peer-checked:opacity-100" />
    </span>
    <span>{label}</span>
  </label>;
}

function PermissionGroup({ title, group, items, compact = false }: { title: string; group: string; items: readonly CheckItem[]; compact?: boolean }) {
  return <div className="min-w-0">
    <p className={`mb-1.5 text-xs font-medium text-muted-foreground ${compact ? 'lg:sr-only' : ''}`}>{title}</p>
    <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-xs">
      {items.map((item) => <PermissionBox key={item.label} group={group} {...item} />)}
    </div>
  </div>;
}

function toolCounts(modul: McpModule) {
  const available = modul.tools.filter((tool) => tool.active).length;
  return { available, total: modul.tools.length, missing: modul.tools.some((tool) => !tool.active && tool.missing.length > 0) };
}

function ModuleStatus({ modul, active }: { modul: McpModule; active: boolean }) {
  const { available, total, missing } = toolCounts(modul);
  const label = !active ? 'Bağlantı kapalı'
    : !total ? 'MCP aracı yok'
    : missing ? 'Kapsam eksik'
    : available ? 'MCP etkin' : 'Kataloğa kapalı';
  const color = !active || !total || (!missing && !available) ? 'bg-muted text-muted-foreground'
    : missing ? 'bg-amber-500/15 text-amber-900 dark:text-amber-200'
    : 'bg-emerald-500/15 text-emerald-900 dark:text-emerald-200';
  return <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
    <span className={`rounded-md px-2 py-0.5 font-medium ${color}`}>{label}</span>
    {!!total && <span className="text-muted-foreground">{available}/{total} araç</span>}
  </div>;
}

function summary(modul: McpModule) {
  const labels = (items: readonly CheckItem[]) => items.map(({ label, checked }) => `${label} ${checked ? '✓' : '☐'}`).join(', ');
  return `${modul.title}\nERP: ${labels(modul.erp)}\nMCP: ${labels(modul.actions)}`;
}

export function PromatsMcpReport({ test, scopeOptions, onReport }: {
  test: PromatsMcpTest;
  scopeOptions: PromatsMcpListe['kapsamSecenekleri'];
  onReport: (details: { module?: McpModule; text: string }) => void;
}) {
  const [selectedKey, setSelectedKey] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const modules = buildMcpModules(test);
  const selected = modules.find((modul) => modul.key === selectedKey);
  const scopeNames = new Map(scopeOptions.map(({ kod, ad }) => [kod, ad]));
  const active = test.durum === 'etkin';
  const groups = {
    all: modules,
    active: modules.filter((modul) => toolCounts(modul).available > 0),
    missing: active ? modules.filter((modul) => toolCounts(modul).missing) : [],
    withoutTools: modules.filter((modul) => modul.tools.length === 0),
  };
  const visible = groups[filter];

  function report() {
    const text = selected
      ? [summary(selected), ...selected.tools.map((tool) => {
        const missing = tool.missing.map((code) => scopeNames.get(code) ?? code).join(', ');
        return `- ${tool.baslik} · ${tool.active ? 'Katalogda' : 'Katalog dışında'}${missing ? ` · Eksik kapsam: ${missing}` : ''}`;
      })].join('\n')
      : [
          'ERP sırası: Görüntüleme, Oluşturma, Düzenleme, Silme',
          'MCP sırası: Görüntüleme, Düzenleme, Dosya, Silme',
          ...modules.map((modul) => {
            const boxes = (items: readonly CheckItem[]) => items.map(({ checked }) => checked ? '✓' : '☐').join(' ');
            return `${modul.title} · ERP ${boxes(modul.erp)} · MCP ${boxes(modul.actions)}`;
          }),
        ].join('\n');
    onReport({ module: selected, text });
  }

  return <section aria-label="Modül yetkileri" className="space-y-3 border-t pt-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h5 className="font-semibold">Modül yetkileri</h5>
        <p className="mt-1 text-xs text-muted-foreground">İşaretli kutu erişim olduğunu gösterir. Yazma araçları işlem onayı isteyebilir.</p>
      </div>
      <Button size="sm" variant="outline" type="button" onClick={report}><MessageSquarePlus aria-hidden className="size-4" />Yazılımcı notu olarak aç</Button>
    </div>
    <select aria-label="Modül seç" value={selectedKey} onChange={(event) => setSelectedKey(event.target.value)}
      className="h-9 max-w-full rounded-md border bg-background px-2 text-sm sm:w-64">
      <option value="">Tüm modüller</option>
      {modules.map((modul) => <option key={modul.key} value={modul.key}>{modul.title}</option>)}
    </select>
    {selected
      ? <article aria-label={selected.title} className="space-y-3 rounded-xl border p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h6 className="font-semibold">{selected.title}</h6>
            <Link href={selected.url} className="text-xs font-medium underline underline-offset-2">Modülü aç</Link>
          </div>
          <ModuleStatus modul={selected} active={active} />
          <div className="grid gap-3 rounded-lg bg-muted/40 p-3 sm:grid-cols-2">
            <PermissionGroup title={active && !selected.erpMatrixDefined ? 'ERP rol izinleri · Matris kaydı yok' : 'ERP rol izinleri'} group="ERP" items={selected.erp} />
            <PermissionGroup title="MCP işlem erişimi" group="MCP" items={selected.actions} />
          </div>
          {(selected.key === 'crm' || selected.key === 'crm_veri_tamamlama') && active &&
            selected.actions.some(({ key, checked }) => key === 'write' && checked) &&
            <p className="text-xs text-muted-foreground">Firma araştırması ve düzenleme taslaklarının onayı CRM panelinde verilir.</p>}
          {selected.key === 'firma_kurulumu' && active && selected.actions.some(({ key, checked }) => key === 'write' && checked) &&
            <p className="text-xs text-muted-foreground">Teklif kuralları ve maliyet değişiklikleri önce önizlenir, açık onaydan sonra uygulanır.</p>}
          {!!selected.tools.length && <ul aria-label="Modül MCP araçları" className="divide-y border-t">
            {selected.tools.map((tool) => {
              const missing = tool.missing.map((code) => scopeNames.get(code) ?? code).join(', ');
              return <li key={tool.ad} className="space-y-1 py-2 text-xs">
                <PermissionBox group="MCP aracı" label={tool.baslik} checked={tool.active} />
                <p className="pl-5 text-muted-foreground">{!active ? 'Bağlantı etkin değil'
                  : tool.active ? 'Katalogda' : missing ? `Eksik kapsam: ${missing}` : 'Bu bağlantının kataloğunda yok'}</p>
              </li>;
            })}
          </ul>}
        </article>
      : <>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Modül durumuna göre filtrele">
          {(Object.keys(filters) as Filter[]).map((key) => <Button key={key} type="button" size="sm"
            aria-pressed={filter === key} variant={filter === key ? 'secondary' : 'outline'} onClick={() => setFilter(key)}>
            {filters[key]} <span className="tabular-nums text-muted-foreground">{groups[key].length}</span>
          </Button>)}
        </div>
        <div tabIndex={0} aria-label="Modül listesi" className="max-h-[29rem] overflow-y-auto rounded-xl border">
          <div className={`sticky top-0 z-10 hidden gap-x-4 border-b bg-muted px-3 py-2 text-xs font-semibold lg:grid ${moduleColumns}`}>
            <span>Modül ve durum</span><span>ERP rol izinleri</span><span>MCP işlem erişimi</span>
          </div>
          {visible.length ? <ul aria-label="Tüm modüller" className="divide-y">
            {visible.map((modul) => <li key={modul.key} aria-label={modul.title}
              className={`grid gap-x-4 gap-y-2.5 px-3 py-3 even:bg-muted/25 sm:grid-cols-2 ${moduleColumns}`}>
              <div className="min-w-0 space-y-1 sm:col-span-2 lg:col-span-1">
                <button type="button" onClick={() => setSelectedKey(modul.key)} className="flex items-center gap-1 text-left font-semibold hover:underline">
                  {modul.title}<ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                </button>
                <ModuleStatus modul={modul} active={active} />
              </div>
              <PermissionGroup title="ERP rol izinleri" group="ERP" items={modul.erp} compact />
              <PermissionGroup title="MCP işlem erişimi" group="MCP" items={modul.actions} compact />
            </li>)}
          </ul> : <p role="status" className="p-4 text-sm text-muted-foreground">Bu durumda modül yok.</p>}
        </div>
      </>}
  </section>;
}
