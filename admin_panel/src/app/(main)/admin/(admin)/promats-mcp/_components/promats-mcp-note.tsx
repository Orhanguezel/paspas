'use client';

import { useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { useCreatePageFeedbackMutation } from '@/integrations/endpoints/admin/page_feedback.endpoints';
import type { McpNote } from './promats-mcp-connection';

export function PromatsMcpNote({ note, onClose }: { note: McpNote; onClose: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const descriptionLimit = Math.min(7000, 9998 - note.diagnostics.length);
  const [description, setDescription] = useState('');
  const [create, { isLoading }] = useCreatePageFeedbackMutation();

  async function submit() {
    if (isLoading) return;
    try {
      const saved = await create({
        pagePath: note.pagePath ?? pathname,
        pageTitle: note.pageTitle ?? 'Promats Bağlantıları',
        sourceApp: 'paspas',
        subject: note.subject,
        body: [description.trim(), note.diagnostics].filter(Boolean).join('\n\n'),
        priority: 'normal',
        messageType: 'report',
      }).unwrap();
      toast.success('Yazılımcı notu kaydedildi.', { action: {
        label: 'Notu aç',
        onClick: () => router.push(`/admin/yazilim-gorevleri?thread=${encodeURIComponent(saved.id)}`),
      } });
      onClose();
    } catch {
      toast.error('Not kaydedilemedi. Yeniden deneyin.');
    }
  }

  return <Sheet open onOpenChange={(open) => { if (!open && !isLoading) onClose(); }}>
    <SheetContent>
      <SheetHeader>
        <SheetTitle>Yazılımcı notu</SheetTitle>
        <SheetDescription>Bağlantı testinin özeti nota eklenecek. Yaşadığınız sorunu da yazabilirsiniz.</SheetDescription>
      </SheetHeader>
      <SheetBody asChild>
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          <div className="space-y-2">
            <Label htmlFor="mcp-note-description">Sorunun açıklaması</Label>
            <Textarea id="mcp-note-description" placeholder="Hangi işlemi yaparken takıldınız?" value={description}
              onChange={(event) => setDescription(event.target.value)} maxLength={Math.max(0, descriptionLimit)} rows={4} />
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Eklenecek test sonucu</p>
            <p className="whitespace-pre-wrap break-words rounded-lg bg-muted p-3 text-xs">{note.diagnostics}</p>
          </div>
          <Button type="submit" disabled={isLoading}>{isLoading ? 'Kaydediliyor…' : 'Notu kaydet'}</Button>
        </form>
      </SheetBody>
    </SheetContent>
  </Sheet>;
}
