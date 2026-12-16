'use client';

import { useState } from 'react';

import { Input } from '@/components/ui/input';
import type { Appearance } from '@panel-theme/appearance';

export function AppearanceFields({ defaults, values, onChange }: {
  defaults: Appearance;
  values: Appearance;
  onChange: (value: Appearance) => void;
}) {
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const matching = Object.entries(defaults).filter(([key, val]) => (key + ' ' + val).toLowerCase().includes(query));
  return (
    <details className="rounded-md border p-3">
      <summary className="cursor-pointer font-medium">Ayrıntılı görünüm değerleri</summary>
      <div className="mt-3 grid gap-3">
        <label className="grid gap-1 text-sm">
          Stil ara
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Örn. red-700, font-size, #ffffff" />
        </label>
        <p className="text-sm text-muted-foreground">{matching.length} değer{matching.length > 24 ? ' · İlk 24 sonuç' : ''}</p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {matching.slice(0, 24).map(([key, fallback]) => (
            <label className="grid min-w-0 gap-1 text-sm" key={key}>
              <span className="break-all">{key}</span>
              <Input
                value={values[key] ?? ''}
                placeholder={fallback}
                onChange={(event) => {
                  const next = { ...values };
                  if (event.target.value) next[key] = event.target.value;
                  else delete next[key];
                  onChange(next);
                }}
              />
            </label>
          ))}
        </div>
      </div>
    </details>
  );
}
