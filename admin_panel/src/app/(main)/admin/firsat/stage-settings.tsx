'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { type CrmPipeline, useCrmAddStageMutation, useCrmRenameStageMutation } from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';

export default function StageSettings({ pipeline }: { pipeline: CrmPipeline }) {
  const [selection, setSelection] = useState<{ id: string; name: string }>({ id: '', name: '' });
  const [addStage, adding] = useCrmAddStageMutation();
  const [renameStage, renaming] = useCrmRenameStageMutation();

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = selection.name.trim();
    if (!name || adding.isLoading || renaming.isLoading) return;
    try {
      if (selection.id) await renameStage({ id: selection.id, name }).unwrap();
      else await addStage({ pipelineId: pipeline.id, name }).unwrap();
      toast.success(selection.id ? 'Aşama adı güncellendi.' : 'Aşama eklendi.');
      setSelection({ id: '', name: '' });
    } catch (error) {
      const status = error && typeof error === 'object' && 'status' in error ? error.status : null;
      toast.error(status === 409 ? 'Bu aşama adı zaten kullanılıyor.' : status === 403 ? 'Aşama yönetimi yetkiniz yok.' : 'Aşama kaydedilemedi.');
    }
  }

  return (
    <Dialog onOpenChange={() => setSelection({ id: '', name: '' })}>
      <DialogTrigger asChild><Button variant="outline" className="min-h-11">Aşamaları düzenle</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Aşamaları düzenle</DialogTitle><DialogDescription>{pipeline.name}</DialogDescription></DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <label className="block space-y-1 text-sm font-medium">
            İşlem
            <select aria-label="İşlem" value={selection.id} className="block min-h-11 w-full rounded-md border bg-background px-3"
              onChange={e => setSelection({ id: e.target.value, name: pipeline.stages.find(item => item.id === e.target.value)?.name ?? '' })}>
              <option value="">Yeni aşama oluştur</option>
              {pipeline.stages.map(stage => <option key={stage.id} value={stage.id}>{stage.name}</option>)}
            </select>
          </label>
          <label className="block space-y-1 text-sm font-medium">
            Aşama adı
            <Input className="min-h-11" maxLength={160} value={selection.name} onChange={e => setSelection(current => ({ ...current, name: e.target.value }))} required />
          </label>
          <Button type="submit" className="min-h-11" disabled={!selection.name.trim() || adding.isLoading || renaming.isLoading}>
            {selection.id ? 'Adı kaydet' : 'Aşamayı oluştur'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
