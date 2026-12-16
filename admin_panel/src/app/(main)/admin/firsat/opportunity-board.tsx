'use client';

import { useState } from 'react';
import { DndContext, DragOverlay, MouseSensor, TouchSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { GripHorizontal, GripVertical } from 'lucide-react';
import type { CrmDeal, CrmStage } from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';

const cardClass = 'min-w-0 rounded-xl border bg-card text-card-foreground shadow-sm';

function OpportunitySummary({ deal }: { deal: CrmDeal }) {
  return (
    <>
      <strong className="block break-words text-sm">{deal.title}</strong>
      <span className="block break-words text-xs text-muted-foreground">{[deal.musteri_adi || 'Firma belirtilmedi', deal.product_group].filter(Boolean).join(' · ')}</span>
      <span className="mt-2 block break-words text-xs">
        {deal.next_action || 'Sonraki adım yok'}
        {deal.next_action_date && <span className="ml-1 text-muted-foreground">{deal.next_action_date.slice(0, 10).split('-').reverse().join('.')}</span>}
      </span>
    </>
  );
}

function OpportunityCard({ deal, busy, onOpen }: { deal: CrmDeal; busy: boolean; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({ id: deal.id, disabled: busy, data: { kind: 'deal' } });
  return (
    <article ref={setNodeRef} className={`flex ${cardClass} ${isDragging ? 'opacity-[var(--panel-appearance-opacity-f3e360d89)]' : ''}`}>
      <button type="button" className="min-w-0 flex-1 rounded-l-xl p-3 text-left hover:bg-muted/[var(--panel-appearance-color-opacity-28fdae8de)]" onClick={onOpen}>
        <OpportunitySummary deal={deal} />
      </button>
      <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`${deal.title} kartını taşı`}
        className="flex w-11 shrink-0 touch-none cursor-grab items-center justify-center rounded-r-xl text-muted-foreground hover:bg-muted disabled:cursor-not-allowed"
        disabled={busy}>
        <GripVertical className="size-4" aria-hidden="true" />
      </button>
    </article>
  );
}

function StageColumn({ stage, deals, busy, reorderDisabled, onOpen }: {
  stage: CrmStage; deals: CrmDeal[]; busy: boolean; reorderDisabled: boolean; onOpen: (id: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });
  const column = useDraggable({ id: `stage:${stage.id}`, disabled: reorderDisabled, data: { kind: 'stage', stageId: stage.id } });
  return (
    <section ref={setNodeRef} aria-label={stage.name}
      className={`min-h-80 w-64 shrink-0 space-y-2 rounded-xl border p-2 ${isOver ? 'border-primary bg-primary/[var(--panel-appearance-color-opacity-3ccce1f4d)] ring-[length:var(--panel-appearance-ring-93e20626b)] ring-primary' : 'bg-muted/[var(--panel-appearance-color-opacity-aa57740de)]'}`}>
      <h2 className="flex items-start justify-between gap-2 px-2 py-2 text-sm font-semibold">
        <span className="min-w-0 flex-1 break-words">{stage.name}</span><span className="text-muted-foreground">{deals.length}</span>
        <button type="button" ref={column.setNodeRef} {...column.attributes} {...column.listeners}
          aria-label={`${stage.name} sütununu taşı`} aria-describedby={undefined} disabled={reorderDisabled}
          className="touch-none cursor-grab rounded p-0.5 text-muted-foreground hover:bg-muted disabled:opacity-40">
          <GripHorizontal className="size-4" aria-hidden="true" />
        </button>
      </h2>
      {deals.map(deal => <OpportunityCard key={deal.id} deal={deal} onOpen={() => onOpen(deal.id)} busy={busy} />)}
    </section>
  );
}

export default function OpportunityBoard({ stages, deals, busy, reorderDisabled, onOpen, onMove, onReorderStage }: {
  stages: CrmStage[];
  deals: CrmDeal[];
  busy: boolean;
  reorderDisabled: boolean;
  onReorderStage: (from: string, to: string) => void;
  onOpen: (id: string) => void;
  onMove: (id: string, stage: CrmStage) => void;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
  );
  const activeStage = stages.find(stage => `stage:${stage.id}` === activeId);
  const active = deals.find(deal => deal.id === activeId);
  const byStage = new Map<string, CrmDeal[]>();
  for (const deal of deals) {
    const list = byStage.get(deal.stage_id) ?? [];
    list.push(deal);
    byStage.set(deal.stage_id, list);
  }
  return (
    <DndContext sensors={sensors} collisionDetection={pointerWithin}
      onDragStart={({ active }) => setActiveId(String(active.id))}
      onDragCancel={() => setActiveId(null)}
      onDragEnd={({ active, over }) => {
        setActiveId(null);
        const stage = stages.find(item => item.id === over?.id);
        if (active.data.current?.kind === 'stage') {
          const sourceId: string = active.data.current.stageId;
          if (!reorderDisabled && stage && stage.id !== sourceId) onReorderStage(sourceId, stage.id);
          return;
        }
        const deal = deals.find(item => item.id === active.id);
        if (!busy && stage && deal && stage.id !== deal.stage_id) onMove(deal.id, stage);
      }}>
      <div className="flex min-w-0 max-w-full gap-3 overflow-x-auto overscroll-x-contain pb-3" role="region" tabIndex={0} aria-label="Aşama panosu">
        {stages.map(stage => <StageColumn key={stage.id} stage={stage} deals={byStage.get(stage.id) ?? []} busy={busy} reorderDisabled={reorderDisabled} onOpen={onOpen} />)}
      </div>
      <DragOverlay dropAnimation={null}>
        {activeStage && <div className={`w-40 p-2 text-sm font-semibold ${cardClass}`}>{activeStage.name}</div>}
        {active && <div className={`w-60 p-3 ${cardClass}`}><OpportunitySummary deal={active} /></div>}
      </DragOverlay>
    </DndContext>
  );
}
