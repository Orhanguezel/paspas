// =============================================================
// FILE: src/app/(main)/admin/(admin)/db/fullDb/full-db-header.tsx
// =============================================================
'use client';

import React, { useState } from 'react';
import { toast } from 'sonner';

import {
  useCreateDbSnapshotMutation,
  useExportSqlMutation,
} from '@/integrations/hooks';

import { buildDownloadName, triggerDownload } from '../shared/download';
import { useAdminT } from '@/app/(main)/admin/_components/common/useAdminT';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2, Download } from 'lucide-react';

export type FullDbHeaderProps = {
  onChanged?: () => void; // ✅ optional
};

export const FullDbHeader: React.FC<FullDbHeaderProps> = ({ onChanged }) => {
  const t = useAdminT('admin.db.fullDb');
  const [label, setLabel] = useState('');
  const [note, setNote] = useState('');

  const [createSnapshot, { isLoading: isCreating }] = useCreateDbSnapshotMutation();
  const [exportSql, { isLoading: isExportingSql }] = useExportSqlMutation();

  const busy = isCreating || isExportingSql;

  const handleCreateSnapshot = async () => {
    try {
      const body: { label?: string; note?: string } = {};
      if (label.trim()) body.label = label.trim();
      if (note.trim()) body.note = note.trim();

      const snap = await createSnapshot(body).unwrap();
      toast.success(t('snapshotCreated', { label: snap.label || snap.filename || snap.id }));

      setLabel('');
      setNote('');

      // ✅ call only if provided
      onChanged?.();
    } catch (err: any) {
      toast.error(err?.data?.error || err?.message || t('snapshotError'));
    }
  };

  const handleExportSql = async () => {
    try {
      const blob = await exportSql().unwrap();
      triggerDownload(blob, buildDownloadName('db_backup', 'sql'));
      toast.success(t('exportSuccess'));
      onChanged?.();
    } catch (err: any) {
      toast.error(err?.data?.error || err?.message || t('exportError'));
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('title')}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="max-w-lg space-y-4">
          <div className="space-y-2">
            <Label htmlFor="db-snapshot-label">{t('snapshotLabel')}</Label>
            <Input
              id="db-snapshot-label"
              placeholder={t('snapshotPlaceholder')}
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              disabled={busy}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="db-snapshot-note">{t('noteLabel')}</Label>
            <Input
              id="db-snapshot-note"
              placeholder={t('notePlaceholder')}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              disabled={busy}
            />
          </div>
          <Button disabled={busy} onClick={handleCreateSnapshot}>
            {isCreating && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
            {t(isCreating ? 'creating' : 'createButton')}
          </Button>
        </div>

        <div className="space-y-3 border-t pt-5">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold">{t('downloadTitle')}</h3>
            <p className="text-sm text-muted-foreground">{t('downloadDesc')}</p>
          </div>
          <Button variant="outline" disabled={busy} onClick={handleExportSql}>
            {isExportingSql ? (
              <Loader2 aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <Download aria-hidden="true" className="size-4" />
            )}
            {t(isExportingSql ? 'sqlPreparing' : 'sqlButton')}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};
