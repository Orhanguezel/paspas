'use client';

import { ArrowDown, ArrowUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { CrmStage } from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';

export type BoardControls = {
  stages: CrmStage[];
  hidden: string[];
  disabled: boolean;
  status?: string;
  onVisibility: (id: string) => void;
  onReorder: (from: string, to: string) => void;
  onReset: () => void;
};

export function BoardPreferenceControls({ stages, hidden, disabled, status, onVisibility, onReorder, onReset }: BoardControls) {
  return <section className="space-y-2" aria-label="Kişisel pano görünümü">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-semibold">Kişisel pano görünümü</h3>
      <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={onReset}>Varsayılan görünüme dön</Button>
    </div>
    {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
    <ol className="space-y-1">
      {stages.map((stage, index) => <li key={stage.id} className="flex flex-wrap items-center gap-1 rounded-md border p-2">
        <label className="flex min-w-0 flex-1 items-center gap-2 text-sm">
          <input type="checkbox" checked={!hidden.includes(stage.id)} disabled={disabled} onChange={() => onVisibility(stage.id)}
            aria-label={`${stage.name} panoda göster`} />
          <span className="break-words">{stage.name}</span>
        </label>
        <Button type="button" size="icon" variant="ghost" disabled={disabled || index === 0}
          aria-label={`${stage.name} yukarı taşı`} onClick={() => onReorder(stage.id, stages[index - 1].id)}><ArrowUp size={16} /></Button>
        <Button type="button" size="icon" variant="ghost" disabled={disabled || index === stages.length - 1}
          aria-label={`${stage.name} aşağı taşı`} onClick={() => onReorder(stage.id, stages[index + 1].id)}><ArrowDown size={16} /></Button>
      </li>)}
    </ol>
  </section>;
}
