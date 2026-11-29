'use client';

import { useState } from 'react';
import { BoardPreferenceControls, type BoardControls } from './board-preference-controls';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { type CrmPipeline, useCrmAddStageMutation, useCrmRenameStageMutation, useCrmApplyStageLifecycleMutation, useCrmStageLifecyclePreviewQuery } from '@/integrations/endpoints/admin/erp/crm_firsatlar.endpoints';

export default function StageSettings({ pipeline, canManage, board }: { pipeline: CrmPipeline; canManage: boolean; board: BoardControls }) {
  const [selection, setSelection] = useState<{ id: string; name: string }>({ id: '', name: '' });
  const [addStage, adding] = useCrmAddStageMutation();
  const [renameStage, renaming] = useCrmRenameStageMutation();

  const [targetId, setTargetId] = useState('');
  const [lifecycleOpen, setLifecycleOpen] = useState(false);
  const archivedStages = pipeline.archivedStages ?? [];
  const archived = archivedStages.some(stage => stage.id === selection.id);
  const preview = useCrmStageLifecyclePreviewQuery({ id: selection.id, targetId: targetId || undefined }, { skip: !selection.id || !lifecycleOpen });
  const [changeLifecycle, changingLifecycle] = useCrmApplyStageLifecycleMutation();
  const action = preview.currentData;
  const targetRequired = action?.action === 'archive' && action.affectedCount > 0;
  const targetName = action?.targets.find(target => target.id === targetId)?.name;

  function reset(id = '') {
    setSelection({ id, name: pipeline.stages.find(stage => stage.id === id)?.name ?? '' });
    setLifecycleOpen(false);
    setTargetId('');
  }

  async function submitLifecycle() {
    if (!action || action.blocked || (targetRequired && !targetName) || preview.isFetching || changingLifecycle.isLoading) return;
    try {
      const result = await changeLifecycle({ id: selection.id, targetId: targetId || undefined, token: action.token }).unwrap();
      toast.success(result.action === 'archive' ? `Aşama arşivlendi. ${result.movedCount} fırsat taşındı.` : result.action === 'delete' ? 'Aşama silindi.' : 'Aşama yeniden etkinleştirildi.');
      reset();
    } catch {
      toast.error('Aşama işlemi uygulanamadı. Güncel önizlemeyi kontrol edin.');
      void preview.refetch();
    }
  }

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
    <Dialog onOpenChange={() => reset()}>
      <DialogTrigger asChild><Button variant="outline" className="min-h-11">Aşamaları düzenle</Button></DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>Aşamaları düzenle</DialogTitle><DialogDescription>{pipeline.name}</DialogDescription></DialogHeader>
        {canManage && <><form onSubmit={save} className="space-y-3">
          <label className="block space-y-1 text-sm font-medium">
            İşlem
            <select aria-label="İşlem" value={selection.id} className="block min-h-11 w-full rounded-md border bg-background px-3"
              onChange={e => reset(e.target.value)}>
              <option value="">Yeni aşama oluştur</option>
              {pipeline.stages.map(stage => <option key={stage.id} value={stage.id}>{stage.name}</option>)}
              {archivedStages.length > 0 && <optgroup label="Arşivlenen aşamalar">
                {archivedStages.map(stage => <option key={stage.id} value={stage.id}>{stage.name}</option>)}
              </optgroup>}
            </select>
          </label>
          {!archived && <><label className="block space-y-1 text-sm font-medium">
            Aşama adı
            <Input className="min-h-11" maxLength={160} value={selection.name} onChange={e => setSelection(current => ({ ...current, name: e.target.value }))} required />
          </label>
          <Button type="submit" className="min-h-11" disabled={!selection.name.trim() || adding.isLoading || renaming.isLoading}>
            {selection.id ? 'Adı kaydet' : 'Aşamayı oluştur'}
          </Button></>}
        </form>
        {selection.id && !lifecycleOpen && <Button type="button" variant="outline" onClick={() => setLifecycleOpen(true)}>
          {archived ? 'Yeniden etkinleştir' : 'Aşamayı kaldır'}
        </Button>}
        {lifecycleOpen && <div className="space-y-3 rounded-md border p-3 text-sm">
          {preview.isFetching && <p role="status">Aşama kontrol ediliyor…</p>}
          {preview.isError && <p role="alert">Aşama bilgileri alınamadı.</p>}
          {action?.blocked && <p role="status">{action.blocked === 'sistem_asamasi' ? 'Sistem aşaması kaldırılamaz.' : 'En az bir aktif satış aşaması kalmalı.'}</p>}
          {action && !action.blocked && <>
            {action.action === 'delete' && <p>Fırsat ve geçiş geçmişi olmayan bu aşama kalıcı olarak silinecek.</p>}
            {action.action === 'archive' && <p>{action.affectedCount} açık fırsat · {action.historicalCount} geçmiş fırsat. Geçmiş kayıtlar arşivde korunacak.</p>}
            {action.action === 'restore' && <p>Aşama panoda ve yeni fırsat seçimlerinde yeniden görünecek.</p>}
            {targetRequired && <label className="block space-y-1">Hedef aşama
              <select value={targetId} onChange={event => setTargetId(event.target.value)} className="block min-h-11 w-full rounded-md border bg-background px-3">
                <option value="">Hedef aşama seçin</option>
                {action.targets.map(target => <option key={target.id} value={target.id}>{target.name}</option>)}
              </select>
            </label>}
            {targetRequired && targetName && <p>{action.affectedCount} fırsat {targetName} aşamasına taşınacak.</p>}
            <Button type="button" variant={action.action === 'delete' ? 'destructive' : 'default'} disabled={preview.isFetching || changingLifecycle.isLoading || (targetRequired && !targetName)} onClick={() => void submitLifecycle()}>
              {action.action === 'delete' ? 'Silmeyi onayla' : action.action === 'restore' ? 'Etkinleştirmeyi onayla' : 'Arşivlemeyi onayla'}
            </Button>
          </>}
        </div>}
        </>}
        <BoardPreferenceControls {...board} />
      </DialogContent>
    </Dialog>
  );
}
