'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, ChevronRight, MessageSquarePlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { PromatsMcpListe, PromatsMcpTest } from '@/integrations/endpoints/admin/promats_mcp.endpoints';
import { buildMcpModules, type McpModule } from './promats-mcp-modules';

function PermissionBox({ label, checked, group }: { label: string; checked: boolean; group: string }) {
  return <label className="flex items-start gap-1.5">
    <span className="relative mt-px flex size-4 shrink-0">
      <input type="checkbox" checked={checked} disabled aria-label={`${group} ${label}`}
        className="peer size-4 appearance-none rounded-sm border border-muted-foreground/60 bg-background checked:border-primary checked:bg-primary" />
      <Check aria-hidden className="pointer-events-none absolute inset-0 size-4 p-0.5 text-primary-foreground opacity-0 peer-checked:opacity-100" />
    </span>
    <span>{label}</span>
  </label>;
}

function ModuleChecks({ modul, active }: { modul: McpModule; active: boolean }) {
  const catalogCount = modul.tools.filter((tool) => tool.active).length;
  return <>
    <div className="grid gap-x-4 gap-y-2 lg:grid-cols-2">
      <div className="space-y-1">
        <p className="text-xs font-medium text-muted-foreground">ERP rol izinleri{active && !modul.erpMatrixDefined ? ' · Ayrı matris kaydı yok' : ''}</p>
        <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-xs sm:flex sm:flex-wrap sm:gap-x-3">
          {modul.erp.map(({ label, checked }) => <PermissionBox key={label} group="ERP" label={label} checked={checked} />)}
        </div>
      </div>
      <div className="space-y-1">
        <p className="text-xs font-medium text-muted-foreground">MCP işlem erişimi</p>
        <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-xs sm:flex sm:flex-wrap sm:gap-x-3">
          {modul.actions.map(({ label, checked }) => <PermissionBox key={label} group="MCP" label={label} checked={checked} />)}
        </div>
      </div>
    </div>
    <p className="text-xs text-muted-foreground">{modul.tools.length
      ? `${catalogCount}/${modul.tools.length} araç bu bağlantının sunucu kataloğunda`
      : 'Bu modüle özel MCP aracı yok.'}</p>
  </>;
}

function summary(modul: McpModule) {
  const labels = (items: readonly { label: string; checked: boolean }[]) => items.map(({ label, checked }) => `${label} ${checked ? '✓' : '☐'}`).join(', ');
  return `${modul.title}\nERP: ${labels(modul.erp)}\nMCP: ${labels(modul.actions)}`;
}

export function PromatsMcpReport({ test, scopeOptions, onReport }: {
  test: PromatsMcpTest;
  scopeOptions: PromatsMcpListe['kapsamSecenekleri'];
  onReport: (details: { module?: McpModule; text: string }) => void;
}) {
  const [selectedKey, setSelectedKey] = useState('');
  const modules = buildMcpModules(test);
  const selected = modules.find((modul) => modul.key === selectedKey);
  const covered = modules.filter((modul) => modul.actions.some((action) => action.checked)).length;
  const scopeNames = new Map(scopeOptions.map(({ kod, ad }) => [kod, ad]));
  const active = test.durum === 'etkin';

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
            const boxes = (items: readonly { checked: boolean }[]) => items.map(({ checked }) => checked ? '✓' : '☐').join(' ');
            return `${modul.title} · ERP ${boxes(modul.erp)} · MCP ${boxes(modul.actions)}`;
          }),
        ].join('\n');
    onReport({ module: selected, text });
  }

  return <section aria-label="Modül yetkileri" className="space-y-3 border-t pt-3">
    <h5 className="font-semibold">Modül yetkileri</h5>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <select aria-label="Modül seç" value={selectedKey} onChange={(event) => setSelectedKey(event.target.value)}
        className="h-9 max-w-full rounded-md border bg-background px-2 text-sm sm:w-64">
        <option value="">Tüm modüller</option>
        {modules.map((modul) => <option key={modul.key} value={modul.key}>{modul.title}</option>)}
      </select>
      <Button size="sm" variant="outline" type="button" onClick={report}><MessageSquarePlus aria-hidden className="size-4" />Yazılımcı notu olarak aç</Button>
    </div>
    <p className="text-xs text-muted-foreground">{modules.length} modül · {covered} modülde MCP erişimi var. Katalogdaki düzenleme araçları önizleme veya onay isteyebilir.</p>
    {selected
      ? <article aria-label={selected.title} className="space-y-3 rounded-xl border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h6 className="font-medium">{selected.title}</h6>
            <Link href={selected.url} className="text-xs font-medium underline underline-offset-2">Modülü aç</Link>
          </div>
          <ModuleChecks modul={selected} active={active} />
          {(selected.key === 'crm' || selected.key === 'crm_veri_tamamlama') && active &&
            selected.actions.some(({ key, checked }) => key === 'write' && checked) &&
            <p className="text-xs text-muted-foreground">Firma araştırması ve düzenleme taslaklarının onayı CRM panelinde verilir.</p>}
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
      : <ul aria-label="Tüm modüller" tabIndex={0} className="max-h-96 divide-y overflow-y-auto rounded-xl border">
          {modules.map((modul) => <li key={modul.key} className="space-y-2 p-3" aria-label={modul.title}>
            <button type="button" onClick={() => setSelectedKey(modul.key)} className="flex items-center gap-1 text-left font-medium hover:underline">
              {modul.title}<ChevronRight aria-hidden className="size-3.5 text-muted-foreground" />
            </button>
            <ModuleChecks modul={modul} active={active} />
          </li>)}
        </ul>}
  </section>;
}
