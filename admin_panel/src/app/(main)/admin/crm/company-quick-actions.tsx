'use client';

import { useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { getApiErrorMessage } from '@/integrations/api-error';
import { useCompanyDeskQuery } from '@/integrations/endpoints/admin/erp/crm_company_desk.endpoints';
import { useCrmCreateDealMutation, useCrmDealsQuery } from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';
import { CrmActivityForm } from './workspace-activities';

export type CompanyQuickAction = 'task' | 'deal';
const normalized = (name: string) => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr-TR');

export default function CompanyQuickActions({ id, name, action, onClose }: {
  id: string; name: string; action: CompanyQuickAction; onClose: () => void;
}) {
  const { currentData: deals, isError } = useCrmDealsQuery({ musteriId: id, limit: 500 });
  const { currentData: company } = useCompanyDeskQuery(id, { skip: action !== 'task' });
  const [create, state] = useCrmCreateDealMutation();
  const [title, setTitle] = useState('');
  const saving = useRef(false);
  const requestId = useRef<string | null>(null);
  const active = (deals?.items ?? []).filter((deal) => ['open', 'on_hold'].includes(deal.status));
  const duplicate = active.some((deal) => normalized(deal.title) === normalized(title));

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || !deals || !title.trim() || duplicate) return;
    saving.current = true;
    const values = new FormData(event.currentTarget);
    try {
      await create({
        musteriId: id, title: title.trim(), expectedCloseDate: String(values.get('expectedClose') ?? '') || null,
        requestId: requestId.current ?? (requestId.current = crypto.randomUUID()), preventDuplicateOpen: true,
      }).unwrap();
      toast.success('Satış fırsatı eklendi.');
      onClose();
    } catch (error) {
      toast.error(getApiErrorMessage(error) ?? 'Fırsat eklenemedi.');
    } finally { saving.current = false; }
  }

  if (action === 'task' && company) return <CrmActivityForm companyName={name} mode="task" target={{ id, refType: 'musteri' }}
    opportunities={active} contacts={company.contacts} onClose={onClose} />;
  return <Dialog open onOpenChange={(open) => { if (!open && !saving.current) onClose(); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>{action === 'task' ? 'Görev ekle' : 'Satış fırsatı ekle'}</DialogTitle><DialogDescription>{name}</DialogDescription></DialogHeader>
      {action === 'task' ? <p role="status">Firma bilgileri yükleniyor…</p> : <form className="space-y-4" onSubmit={(event) => void save(event)}>
        <div className="space-y-2 rounded-md border p-3">
          <h3 className="text-sm font-medium">Mevcut açık fırsatlar</h3>
          {isError ? <p role="alert" className="text-sm text-destructive">Fırsatlar yüklenemedi.</p> : !deals ? <p className="text-sm">Yükleniyor…</p>
            : !active.length ? <p className="text-sm text-muted-foreground">Açık fırsat yok.</p>
              : <ul className="space-y-1 text-sm">{active.map((deal) => <li key={deal.id}>
                <Link target="_blank" rel="noreferrer" className="underline" href={`/admin/firsat?firsat=${deal.id}`}>{deal.title}</Link> · {deal.stage_name}
              </li>)}</ul>}
        </div>
        <label className="block text-sm">Fırsat başlığı<Input required maxLength={255} value={title}
          onChange={(event) => { requestId.current = null; setTitle(event.target.value); }} /></label>
        {duplicate && <p role="alert" className="text-sm text-destructive">Bu başlıkla açık bir fırsat var.</p>}
        <label className="block text-sm">Beklenen kapanış<Input type="date" name="expectedClose" onChange={() => { requestId.current = null; }} /></label>
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={state.isLoading} onClick={onClose}>Vazgeç</Button>
          <Button type="submit" disabled={!deals || !title.trim() || duplicate || state.isLoading}>Kaydet</Button></div>
      </form>}
    </DialogContent>
  </Dialog>;
}
